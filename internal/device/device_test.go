package device

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	"go.bug.st/serial"
	"go.bug.st/serial/enumerator"
)

type fakeDrives []string

func (f fakeDrives) Roots() []string { return f }

type fakePort struct {
	written []byte
	failW   bool
}

func (p *fakePort) SetDTR(bool) error { return nil }
func (p *fakePort) SetRTS(bool) error { return nil }
func (p *fakePort) Write(b []byte) (int, error) {
	if p.failW {
		return 0, errors.New("write failed")
	}
	p.written = append(p.written, b...)
	return len(b), nil
}
func (p *fakePort) Close() error { return nil }

type fakeSerial struct {
	ports  []*enumerator.PortDetails
	open   map[string]*fakePort
	locked map[string]bool
}

func (f *fakeSerial) GetDetailedPortsList() ([]*enumerator.PortDetails, error) { return f.ports, nil }
func (f *fakeSerial) Open(name string, _ *serial.Mode) (Port, error) {
	if f.locked[name] {
		return nil, errors.New("Access is denied.")
	}
	p := &fakePort{}
	f.open[name] = p
	return p, nil
}

func receiverDrive(t *testing.T, files map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func newTestManager(drives []string, s *fakeSerial) *Manager {
	return &Manager{Drives: fakeDrives(drives), Ports: s, Opener: s, Sleep: func(time.Duration) {}}
}

func TestScanIdentifiesDrivesAndPorts(t *testing.T) {
	tagged := receiverDrive(t, map[string]string{"INDEX.HTM": "<title>PicoLume Receiver</title>", "show.bin": "PICO...", InfoFile: "prop=12\nsource=device\nfirmware=0.2.0\n"})
	blank := receiverDrive(t, map[string]string{"INDEX.HTM": "<title>PicoLume Receiver</title>", "show.bin": ""})
	boot := receiverDrive(t, map[string]string{"INFO_UF2.TXT": "UF2"})
	other := receiverDrive(t, map[string]string{"INDEX.HTM": "other device", "show.bin": "personal file"})
	s := &fakeSerial{ports: []*enumerator.PortDetails{
		{Name: "COM5", IsUSB: true, VID: "2E8A", Product: "PicoLume Receiver"},
		{Name: "COM1", IsUSB: false},
		{Name: "COM9", IsUSB: true, VID: "0403"},
	}, open: map[string]*fakePort{}}

	recv, ports := newTestManager([]string{tagged, blank, boot, other}, s).Scan()
	if len(recv) != 3 {
		t.Fatalf("receivers = %d, want 3: %+v", len(recv), recv)
	}
	if recv[0].PropID == nil || *recv[0].PropID != 12 || recv[0].IDSource != "device" || recv[0].Firmware != "0.2.0" {
		t.Errorf("tagged = %+v", recv[0])
	}
	if recv[0].ShowHash != ShowHash([]byte("PICO...")) || recv[0].ShowSize != 7 {
		t.Errorf("hash/size = %s/%d", recv[0].ShowHash, recv[0].ShowSize)
	}
	if recv[1].PropID != nil || recv[1].ShowHash != "" {
		t.Errorf("blank = %+v", recv[1])
	}
	if recv[2].Mode != ModeBootloader {
		t.Errorf("boot mode = %s", recv[2].Mode)
	}
	if len(ports) != 1 || ports[0].Name != "COM5" {
		t.Errorf("ports = %+v", ports)
	}
}

func TestTag(t *testing.T) {
	d := receiverDrive(t, map[string]string{"INDEX.HTM": "<title>PicoLume Receiver</title>", "show.bin": ""})
	devOwned := receiverDrive(t, map[string]string{"INDEX.HTM": "<title>PicoLume Receiver</title>", "show.bin": "", InfoFile: "prop=3\nsource=device\n"})
	m := newTestManager([]string{d, devOwned}, &fakeSerial{open: map[string]*fakePort{}})

	if err := m.Tag(d, 7); err != nil {
		t.Fatal(err)
	}
	info, err := ReadInfo(d)
	if err != nil || info.PropID == nil || *info.PropID != 7 || info.Source != "studio" {
		t.Fatalf("info = %+v, %v", info, err)
	}
	if err := m.Tag(d, 0); err == nil {
		t.Error("expected range error")
	}
	if err := m.Tag(devOwned, 9); !errors.Is(err, ErrDeviceOwnsID) {
		t.Errorf("err = %v, want ErrDeviceOwnsID", err)
	}
	if err := m.Tag(t.TempDir(), 4); err == nil {
		t.Error("expected error for a drive that is not a receiver")
	}
}

func TestWriteShowVerifies(t *testing.T) {
	d := receiverDrive(t, map[string]string{"INDEX.HTM": "<title>PicoLume Receiver</title>", "show.bin": "old"})
	m := newTestManager([]string{d}, &fakeSerial{open: map[string]*fakePort{}})
	if err := m.WriteShow(Receiver{Drive: d, Mode: ModeUpload, ShowSize: 3, ShowHash: ShowHash([]byte("old"))}, []byte("new show")); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(filepath.Join(d, "show.bin"))
	if string(b) != "new show" {
		t.Fatalf("show.bin = %q", b)
	}
	if err := m.WriteShow(Receiver{Drive: t.TempDir()}, []byte("x")); err == nil {
		t.Error("expected error for an unknown drive")
	}
}

func TestResetReviewed(t *testing.T) {
	s := &fakeSerial{
		ports: []*enumerator.PortDetails{
			{Name: "COM5", IsUSB: true, VID: "2E8A", Product: "PicoLume Receiver"},
			{Name: "COM6", IsUSB: true, Product: "Pico"},
			{Name: "COM7", IsUSB: true, VID: "2E8A", Product: "PicoLume Receiver"},
		},
		open:   map[string]*fakePort{},
		locked: map[string]bool{"COM7": true},
	}
	res := newTestManager(nil, s).ResetReviewed([]SerialPort{{"COM5"}, {"COM6"}, {"COM7"}})
	if len(res.Sent) != 1 || len(res.Locked) != 1 || res.Locked[0] != "COM7" {
		t.Fatalf("result = %+v", res)
	}
	if string(s.open["COM5"].written) != "r\n" {
		t.Errorf("COM5 got %q", s.open["COM5"].written)
	}
}

func TestLedger(t *testing.T) {
	path := filepath.Join(t.TempDir(), "sub", "receivers.json")
	l := OpenLedger(path)
	id := 4
	now := time.Date(2026, 11, 3, 20, 0, 0, 0, time.UTC)
	if err := l.Observe([]Receiver{{Mode: ModeUpload, PropID: &id, ShowHash: "aa", Firmware: "0.2.0"}, {Mode: ModeUpload}}, now); err != nil {
		t.Fatal(err)
	}
	if err := l.RecordUpload(9, "bb", now); err != nil {
		t.Fatal(err)
	}
	re := OpenLedger(path).Records()
	if len(re) != 2 || re[0].PropID != 4 || re[0].ShowHash != "aa" || re[1].PropID != 9 || re[1].UploadedAt.IsZero() {
		t.Fatalf("records = %+v", re)
	}
	if got := OpenLedger(filepath.Join(t.TempDir(), "missing.json")).Records(); len(got) != 0 {
		t.Errorf("missing ledger should be empty, got %+v", got)
	}
}
