package device

import (
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"time"

	"go.bug.st/serial"
	"go.bug.st/serial/enumerator"
)

func picoBootloader(info []byte) bool {
	var model, board, header bool
	for _, line := range strings.Split(string(info), "\n") {
		s := strings.TrimSpace(line)
		if strings.HasPrefix(s, "UF2 Bootloader ") {
			header = true
		}
		if s == "Model: Raspberry Pi RP2" {
			model = true
		}
		if s == "Board-ID: RPI-RP2" {
			board = true
		}
	}
	return header && model && board
}

// Validate the exact contiguous 256-byte flash pages produced by build-receiver.ps1.
// The embedded image may not write into the filesystem or EEPROM.
func ValidImage(b []byte) bool {
	if len(b) < 512 || len(b)%512 != 0 || len(b) > 2*1044480 {
		return false
	}
	for i := 0; i < len(b)/512; i++ {
		block := b[i*512:]
		word := func(off int) uint32 { return binary.LittleEndian.Uint32(block[off:]) }
		if word(0) != 0x0a324655 || word(4) != 0x9e5d5157 || word(8) != 0x2000 ||
			word(12) != 0x10000000+uint32(i)*256 || word(16) != 256 || word(20) != uint32(i) ||
			word(24) != uint32(len(b)/512) || word(28) != 0xe48bff56 || word(508) != 0x0ab16f30 {
			return false
		}
	}
	return true
}

func (m *Manager) Install(target Receiver, image []byte) error {
	if !ValidImage(image) {
		return errors.New("invalid RP2040 firmware bundle")
	}
	if target.Mode != ModeBootloader || target.Board != "RPI-RP2" {
		return errors.New("select the RP2040 BOOTSEL drive")
	}
	var count int
	for _, root := range m.Drives.Roots() {
		r, ok := inspectDrive(root)
		if !ok || r.Mode != ModeBootloader {
			continue
		}
		count++
		if !reflect.DeepEqual(r, target) {
			return errors.New("bootloader drives changed. Connect just one RP2040 receiver and review again")
		}
	}
	if count != 1 {
		return errors.New("connect one receiver in BOOTSEL mode")
	}
	// Do not overwrite an existing file. BOOTSEL normally unmounts as soon as the final block arrives.
	f, err := os.OpenFile(filepath.Join(target.Drive, "PICOLUME.UF2"), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0644)
	if err != nil {
		return err
	}
	n, err := f.Write(image)
	if err == nil && n != len(image) {
		err = io.ErrShortWrite
	}
	if err == nil {
		err = f.Sync()
	}
	closed := f.Close()
	if err != nil {
		return fmt.Errorf("transfer interrupted or drive restarted. Reconnect in CONFIG to verify firmware. %w", err)
	}
	return closed
}

// The Arduino Pico core uses the flash ID as its USB serial. Never try
// candidate ports by sending commands to them.
func matchPort(r Receiver, ports []*enumerator.PortDetails) string {
	if r.Mode != ModeUpload || r.Board == "" || r.IDSource != "device" || r.PropID == nil || !slices.Contains(r.Formats, 5) {
		return ""
	}
	found := ""
	for _, p := range ports {
		if p != nil && p.IsUSB && strings.EqualFold(p.VID, "2e8a") && strings.EqualFold(p.SerialNumber, r.Board) {
			if found != "" {
				return ""
			}
			found = p.Name
		}
	}
	return found
}

type LightRequest struct {
	Pattern int    `json:"pattern"`
	Total   int    `json:"total"`
	Type    int    `json:"type"`
	Order   int    `json:"order"`
	Cap     int    `json:"cap"`
	Offset  int    `json:"offset"`
	Count   int    `json:"count"`
	Color   string `json:"color"`
}

type duplex interface {
	Port
	io.Reader
	SetReadTimeout(time.Duration) error
	ResetInputBuffer() error
}

func (m *Manager) TestLights(r Receiver, t LightRequest) error {
	if r.TestPort == "" || r.PropID == nil || !m.isKnownDrive(r.Drive, &r) {
		return errors.New("reconnect the selected receiver in CONFIG mode")
	}
	rgb, err := hex.DecodeString(strings.TrimPrefix(t.Color, "#"))
	if err != nil || len(rgb) != 3 || t.Pattern < 0 || t.Pattern > 3 || t.Total < 1 || t.Total > 4096 || t.Type < 0 || t.Type > 5 || t.Order < 0 || t.Order > 5 || t.Cap < 0 || t.Cap > 255 || t.Offset < 0 || t.Count < 1 || t.Count > t.Total || t.Offset > t.Total-t.Count {
		return errors.New("invalid LED test parameters")
	}
	list, err := m.Ports.GetDetailedPortsList()
	if err != nil || matchPort(r, list) != r.TestPort {
		return errors.New("receiver serial connection changed")
	}
	raw, err := m.Opener.Open(r.TestPort, &serial.Mode{BaudRate: 115200})
	if err != nil {
		return err
	}
	defer raw.Close()
	p, ok := raw.(duplex)
	if !ok {
		return errors.New("cannot read receiver response")
	}
	if err = p.SetReadTimeout(150 * time.Millisecond); err != nil {
		return err
	}
	if err = p.SetDTR(true); err != nil {
		return err
	}
	m.Sleep(100 * time.Millisecond)
	if err = p.ResetInputBuffer(); err != nil {
		return err
	}
	msg := fmt.Sprintf("\nPL5 %s %d %d %d %d %d %d %d %d %x\n", r.Board, *r.PropID, t.Pattern, t.Total, t.Type, t.Order, t.Cap, t.Offset, t.Count, rgb)
	n, err := p.Write([]byte(msg))
	if err != nil {
		return err
	}
	if n != len(msg) {
		return io.ErrShortWrite
	}
	want := fmt.Sprintf("OK5 %s %d %d", r.Board, *r.PropID, t.Pattern)
	var buf [256]byte
	until := time.Now().Add(2 * time.Second)
	for used := 0; used < len(buf) && time.Now().Before(until); {
		n, err = p.Read(buf[used:])
		if err != nil {
			return err
		}
		used += n
		if strings.Contains(string(buf[:used]), "\n") {
			if strings.TrimSpace(string(buf[:used])) == want {
				return nil
			}
			break
		}
	}
	return errors.New("receiver did not confirm the light test. Check the prop ID and reconnect in CONFIG mode")
}
