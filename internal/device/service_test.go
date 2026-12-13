package device

import (
	"bytes"
	"encoding/binary"
	"os"
	"path/filepath"
	"testing"
	"time"

	"go.bug.st/serial/enumerator"
)

func TestFirmwareTransfer(t *testing.T) {
	b := make([]byte, 512)
	for i, w := range []uint32{0x0a324655, 0x9e5d5157, 0x2000, 0x10000000, 256, 0, 1, 0xe48bff56} {
		binary.LittleEndian.PutUint32(b[4*i:], w)
	}
	binary.LittleEndian.PutUint32(b[508:], 0x0ab16f30)
	for _, i := range []int{0, 4, 8, 12, 16, 20, 24, 28, 508} {
		b[i] ^= 1
		if ValidImage(b) {
			t.Fatalf("accepted malformed UF2 at %d", i)
		}
		b[i] ^= 1
	}
	boot := receiverDrive(t, map[string]string{"INFO_UF2.TXT": "UF2 Bootloader v3.0\r\nModel: Raspberry Pi RP2\r\nBoard-ID: RPI-RP2\r\n"})
	other := receiverDrive(t, map[string]string{"INFO_UF2.TXT": "UF2 Bootloader other"})
	m := newTestManager([]string{boot, other}, &fakeSerial{})
	devices, _ := m.Scan()
	if m.Install(devices[0], b) == nil || m.Install(devices[1], b) == nil {
		t.Fatal("wrong or ambiguous board")
	}
	m.Drives = fakeDrives{boot}
	if err := m.Install(devices[0], b); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(boot, "PICOLUME.UF2"))
	if err != nil || !bytes.Equal(data, b) {
		t.Fatal("image transfer failed")
	}
	if m.Install(devices[0], b) == nil {
		t.Fatal("overwrote existing image")
	}
}

func (p *fakePort) ResetInputBuffer() error            { return nil }
func (p *fakePort) SetReadTimeout(time.Duration) error { return nil }
func (p *fakePort) Read(b []byte) (int, error)         { return copy(b, "OK5 0123456789ABCDEF 7 2\n"), nil }

func TestAddressedLightCheck(t *testing.T) {
	d := receiverDrive(t, map[string]string{"INDEX.HTM": "<title>PicoLume Receiver</title>", "show.bin": "unchanged", InfoFile: "source=device\nprop=7\nboard=0123456789ABCDEF\nfirmware=0.3.0\nformat=5\n"})
	s := &fakeSerial{ports: []*enumerator.PortDetails{{Name: "COM8", IsUSB: true, VID: "2E8A", SerialNumber: "0123456789abcdef"}}, open: map[string]*fakePort{}}
	m := newTestManager([]string{d}, s)
	rs, _ := m.Scan()
	r := rs[0]
	req := LightRequest{Pattern: 2, Total: 164, Cap: 100, Offset: 72, Count: 20, Color: "#123456"}
	if err := m.TestLights(r, req); err != nil {
		t.Fatal(err)
	}
	if got := string(s.open["COM8"].written); got != "\nPL5 0123456789ABCDEF 7 2 164 0 0 100 72 20 123456\n" {
		t.Fatal(got)
	}
	req.Pattern = 3
	if m.TestLights(r, req) == nil {
		t.Fatal("ignored mismatched response")
	}
	req.Pattern = 2
	req.Count = 100
	if m.TestLights(r, req) == nil {
		t.Fatal("accepted overflow")
	}
	req.Count = 20
	s.ports[0].SerialNumber = "1234567890abcdef"
	if m.TestLights(r, req) == nil {
		t.Fatal("sent to changed board")
	}
	data, _ := os.ReadFile(filepath.Join(d, "show.bin"))
	if string(data) != "unchanged" {
		t.Fatal("changed show during test")
	}
}
