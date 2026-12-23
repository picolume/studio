package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/picolume/studio/internal/device"
	"github.com/picolume/studio/internal/showbin"

	"go.bug.st/serial"
	"go.bug.st/serial/enumerator"
)

// fakeRig simulates receivers: each serial port maps to a drive directory, and
// sending "r" to the port "reboots" the receiver by unmounting its drive.
type fakeRig struct {
	drives            []string
	portOf            map[string]string // port name -> drive
	captured          map[string][]byte // drive -> show.bin at reboot
	locked            map[string]bool
	generic           bool
	disconnectOnWrite string
	scanned           bool
}

func (f *fakeRig) Roots() []string {
	var out []string
	for _, d := range f.drives {
		if f.scanned && d == f.disconnectOnWrite {
			continue
		}
		if _, err := os.Stat(d); err == nil {
			out = append(out, d)
		}
	}
	return out
}

func (f *fakeRig) GetDetailedPortsList() ([]*enumerator.PortDetails, error) {
	f.scanned = true
	var out []*enumerator.PortDetails
	product := "PicoLume Receiver"
	if f.generic {
		product = "Pico"
	}
	for name := range f.portOf {
		out = append(out, &enumerator.PortDetails{Name: name, IsUSB: true, VID: "2E8A", Product: product})
	}
	return out, nil
}

func (f *fakeRig) Open(name string, _ *serial.Mode) (device.Port, error) {
	if f.locked[name] {
		return nil, errors.New("Access is denied.")
	}
	return &fakeRigPort{rig: f, drive: f.portOf[name]}, nil
}

type fakeRigPort struct {
	rig   *fakeRig
	drive string
}

func (p *fakeRigPort) SetDTR(bool) error { return nil }
func (p *fakeRigPort) SetRTS(bool) error { return nil }
func (p *fakeRigPort) Close() error      { return nil }
func (p *fakeRigPort) Write(b []byte) (int, error) {
	if len(b) > 0 && b[0] == 'r' {
		data, _ := os.ReadFile(filepath.Join(p.drive, "show.bin"))
		p.rig.captured[p.drive] = data
		if err := os.RemoveAll(p.drive); err != nil {
			return 0, err
		}
	}
	return len(b), nil
}

func newRig(t *testing.T, n int) *fakeRig {
	t.Helper()
	rig := &fakeRig{portOf: map[string]string{}, captured: map[string][]byte{}, locked: map[string]bool{}}
	base := t.TempDir()
	for i := 0; i < n; i++ {
		d := filepath.Join(base, string(rune('E'+i)))
		if err := os.MkdirAll(d, 0o755); err != nil {
			t.Fatal(err)
		}
		os.WriteFile(filepath.Join(d, "INDEX.HTM"), []byte("<title>PicoLume Receiver</title>"), 0o644)
		os.WriteFile(filepath.Join(d, "show.bin"), nil, 0o644)
		setTestIdentity(t, d, i+1, 5)
		rig.drives = append(rig.drives, d)
		rig.portOf["COM"+string(rune('5'+i))] = d
	}
	return rig
}

func setTestIdentity(t *testing.T, d string, prop, format int) {
	t.Helper()
	info := fmt.Sprintf("source=device\nfirmware=0.3.0\nformat=%d\nprop=%d\nboard=%016X\n", format, prop, prop)
	if err := os.WriteFile(filepath.Join(d, device.InfoFile), []byte(info), 0644); err != nil {
		t.Fatal(err)
	}
}
func testApp(t *testing.T, rig *fakeRig) *App {
	t.Helper()
	return &App{
		devices: &device.Manager{Drives: rig, Ports: rig, Opener: rig, Sleep: func(time.Duration) {}},
		ledger:  device.OpenLedger(filepath.Join(t.TempDir(), "receivers.json")),
	}
}

var testShow = showbin.Show{Events: []showbin.Event{{StartMs: 0, DurationMs: 1000, Effect: "solid", Color: "#ff0000", Props: []int{1, 2}}}}

func TestUploadShowWritesTagsAndReloads(t *testing.T) {
	rig := newRig(t, 2)
	app := testApp(t, rig)
	if err := app.TagReceiver(rig.drives[0], 1); err == nil {
		t.Fatal("replaced hardware ID")
	}

	scan := app.ScanReceivers()
	if len(scan.Receivers) != 2 || len(scan.SerialPorts) != 2 {
		t.Fatalf("scan = %+v", scan)
	}

	res, err := app.UploadShow(testShow, app.ScanReceivers().Receivers)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Drives) != 2 || !res.Drives[0].OK || !res.Drives[1].OK {
		t.Fatalf("drives = %+v", res.Drives)
	}
	if len(res.Reset.Sent) != 2 || len(res.StillMounted) != 0 {
		t.Fatalf("reset = %+v, still = %v", res.Reset, res.StillMounted)
	}
	for _, d := range rig.drives {
		if device.ShowHash(rig.captured[d]) != res.Hash {
			t.Errorf("%s held %d bytes at reboot, want the uploaded show", d, len(rig.captured[d]))
		}
	}
	known := app.ledger.Records()
	if len(known) != 2 || known[0].PropID != 1 || known[0].ShowHash != res.Hash || known[0].UploadedAt.IsZero() {
		t.Fatalf("ledger = %+v", known)
	}
}

func TestUploadShowReportsLockedPorts(t *testing.T) {
	rig := newRig(t, 1)
	rig.locked["COM5"] = true
	app := testApp(t, rig)
	app.reloadTimeout = 50 * time.Millisecond

	res, err := app.UploadShow(testShow, app.ScanReceivers().Receivers)
	if err != nil {
		t.Fatal(err)
	}
	if !res.Drives[0].OK || len(res.Reset.Locked) != 1 || len(res.StillMounted) != 1 {
		t.Fatalf("res = %+v", res)
	}
}

func TestUploadShowErrors(t *testing.T) {
	app := testApp(t, newRig(t, 0))
	if _, err := app.UploadShow(testShow, app.ScanReceivers().Receivers); err == nil {
		t.Error("expected an error with no receivers")
	}
	app = testApp(t, newRig(t, 1))
	if _, err := app.UploadShow(showbin.Show{Events: []showbin.Event{{DurationMs: 1, Effect: "nope", Props: []int{1}}}}, nil); err == nil {
		t.Error("expected a compile error")
	}
}

func TestUploadGenericUSBRequiresManualEject(t *testing.T) {
	rig := newRig(t, 1)
	rig.generic = true
	app := testApp(t, rig)
	review := app.ScanReceivers()
	res, err := app.UploadShow(testShow, review.Receivers)
	if err != nil {
		t.Fatal(err)
	}
	if !res.Drives[0].OK || len(res.StillMounted) != 1 || len(rig.captured) != 0 {
		t.Fatal(res)
	}
}

func TestPartialUploadDoesNotResetAnyReceiver(t *testing.T) {
	rig := newRig(t, 2)
	app := testApp(t, rig)
	review := app.ScanReceivers()
	rig.scanned = false
	rig.disconnectOnWrite = rig.drives[1]
	res, err := app.UploadShow(testShow, review.Receivers)
	if err != nil {
		t.Fatal(err)
	}
	if !res.Drives[0].OK || res.Drives[1].OK || res.Drives[1].Error == "" || len(res.StillMounted) != 1 || len(rig.captured) != 0 {
		t.Fatal(res)
	}
}

func TestEighteenPropUpload(t *testing.T) {
	rig := newRig(t, 18)
	app := testApp(t, rig)
	show := showbin.Show{Events: []showbin.Event{testShow.Events[0]}}
	show.Events[0].Props = nil
	for i := range rig.drives {
		show.Events[0].Props = append(show.Events[0].Props, i+1)
	}
	res, err := app.UploadShow(show, app.ScanReceivers().Receivers)
	if err != nil {
		t.Fatal(err)
	}
	if len(rig.captured) != 18 || len(res.StillMounted) != 0 {
		t.Fatal(res)
	}
	for drive, data := range rig.captured {
		if device.ShowHash(data) != res.Hash {
			t.Fatal(drive)
		}
	}
}

func TestMixedFormatsBlockTheEntireUpload(t *testing.T) {
	for _, format := range []string{
		"", "format=6", "format=5,6", "format=6\nformat=5", "formats=5", "format=5\nformats=6",
		"format=5\nformats=5,5", "format=5\nformats=5,", "format=5\nformats=5\nformats=5,6",
		"format=6\nformats=6,7\nfeatures=L1", "format=5\nfeatures=L1,L1", "format=5\nfeatures=no spaces",
	} {
		t.Run(format, func(t *testing.T) {
			rig := newRig(t, 2)
			app := testApp(t, rig)
			info := "source=device\nfirmware=0.3.0\nprop=2\nboard=0000000000000002\n" + format + "\n"
			if err := os.WriteFile(filepath.Join(rig.drives[1], device.InfoFile), []byte(info), 0644); err != nil {
				t.Fatal(err)
			}
			review := app.ScanReceivers().Receivers
			if len(review) != 2 {
				t.Fatal(review)
			}
			if _, err := app.UploadShow(testShow, review); err == nil {
				t.Fatal("accepted unconfirmed v5 support")
			}
			for _, drive := range rig.drives {
				if data, err := os.ReadFile(filepath.Join(drive, "show.bin")); err != nil || len(data) != 0 {
					t.Fatal("unexpected write", drive, err)
				}
			}
			if len(rig.captured) != 0 {
				t.Fatal("unexpected reset")
			}
		})
	}
}

// A show with custom looks goes to updated receivers. One older receiver stops the upload for all.
func TestLayeredShowNeedsUpdatedReceivers(t *testing.T) {
	data, err := os.ReadFile("internal/showbin/testdata/looks_wire.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct{ Show showbin.Show }
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	for _, updated := range []int{1, 2} {
		rig := newRig(t, 2)
		app := testApp(t, rig)
		for i := range updated {
			info := fmt.Sprintf("source=device\nfirmware=0.4.0\nprop=%d\nboard=%016X\nformat=5\nformats=5,7\n", i+1, i+1)
			if err := os.WriteFile(filepath.Join(rig.drives[i], device.InfoFile), []byte(info), 0644); err != nil {
				t.Fatal(err)
			}
		}
		res, err := app.UploadShow(fixture.Show, app.ScanReceivers().Receivers)
		if updated == 1 {
			if err == nil || !strings.Contains(err.Error(), "firmware update") || len(rig.captured) != 0 {
				t.Fatal("wrote to a receiver that cannot play it", err)
			}
			continue
		}
		if err != nil || len(rig.captured) != 2 {
			t.Fatal(res, err)
		}
		for _, file := range rig.captured {
			if file[4] != showbin.LayeredVersion || device.ShowHash(file) != res.Hash {
				t.Fatal("wrong file")
			}
		}
	}
}

// A receiver that plays more than v5 takes today's shows beside one that does not.
func TestNewerReceiversStillTakeTodaysShow(t *testing.T) {
	rig := newRig(t, 2)
	app := testApp(t, rig)
	info := "source=device\nfirmware=0.4.0\nprop=2\nboard=0000000000000002\nformat=5\nformats=5, 6\nfeatures=L1\n"
	if err := os.WriteFile(filepath.Join(rig.drives[1], device.InfoFile), []byte(info), 0644); err != nil {
		t.Fatal(err)
	}
	// The window sends back what it was given, as JSON.
	sent, err := json.Marshal(app.ScanReceivers().Receivers)
	if err != nil {
		t.Fatal(err)
	}
	var review []device.Receiver
	if err := json.Unmarshal(sent, &review); err != nil {
		t.Fatal(err)
	}
	res, err := app.UploadShow(testShow, review)
	if err != nil || len(res.Drives) != 2 || !res.Drives[0].OK || !res.Drives[1].OK {
		t.Fatal(res, err)
	}
}

func TestRefuseChangesBeforeWriting(t *testing.T) {
	rig := newRig(t, 2)
	app := testApp(t, rig)
	before := app.ScanReceivers().Receivers
	if _, err := app.UploadShow(testShow, before[:1]); err == nil {
		t.Fatal("unexpected extra drive")
	}
	for _, d := range rig.drives {
		setTestIdentity(t, d, 7, 5)
	}
	if _, err := app.UploadShow(testShow, before); err == nil {
		t.Fatal("changed tags")
	}
	if _, err := app.UploadShow(testShow, app.ScanReceivers().Receivers); err == nil {
		t.Fatal("duplicate tags")
	}
	for _, r := range app.ScanReceivers().Receivers {
		if r.ShowSize != 0 {
			t.Fatal("unexpected write")
		}
	}
	if len(rig.captured) != 0 {
		t.Fatal("unexpected reset")
	}
}
