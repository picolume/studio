// Package device finds PicoLume receivers connected over USB, reads what they
// hold, writes show.bin to them and asks them to reload.
//
// A receiver in upload mode appears as a removable drive containing INDEX.HTM
// and show.bin. In the same mode it listens on its USB serial port for "r",
// which makes it flush the drive and reboot into the new show. Generic USB
// serial ports cannot be identified reliably and require manual ejection.
//
// CONFIG mode reports firmware, format, physical board and EEPROM prop ID via PICOLUME.TXT.
package device

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"time"

	"go.bug.st/serial"
	"go.bug.st/serial/enumerator"
)

const (
	// InfoFile is the identity file on a receiver's upload drive.
	InfoFile = "PICOLUME.TXT"
	showFile = "show.bin"
	// maxShowBytes bounds how much of an existing show.bin Studio reads to hash it.
	maxShowBytes = 4 << 20
)

// Mode is how a receiver is connected.
type Mode string

const (
	ModeUpload     Mode = "upload"     // USB drive, ready for show.bin
	ModeBootloader Mode = "bootloader" // RP2040 UF2 bootloader (firmware flashing)
)

// Receiver is one connected receiver drive.
type Receiver struct {
	Drive string `json:"drive"` // e.g. "E:/" or "/Volumes/PICOLUME"
	Mode  Mode   `json:"mode"`
	// PropID is nil until the receiver is tagged (or firmware reports it).
	PropID *int `json:"propId"`
	// IDSource is "device" when firmware wrote the identity, "studio" when Studio did.
	IDSource string `json:"idSource"`
	Firmware string `json:"firmware"`
	Format   int    `json:"format"`
	// Formats and Features are what firmware declares it plays. See support.go.
	Formats  []int    `json:"formats"`
	Features []string `json:"features"`
	Board    string   `json:"board"`
	TestPort string   `json:"testPort"`
	// ShowHash identifies the show.bin on the drive; "" when it is empty or missing.
	ShowHash string `json:"showHash"`
	ShowSize int    `json:"showSize"`
}

// SerialPort is a USB serial port that looks like a PicoLume receiver.
type SerialPort struct {
	Name string `json:"name"`
}

// ShowHash returns the identifier Studio uses to compare show.bin files.
func ShowHash(data []byte) string {
	if len(data) == 0 {
		return ""
	}
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:8])
}

// ---------------------------------------------------------------- interfaces

// DriveLister returns candidate drive roots (removable volumes).
type DriveLister interface {
	Roots() []string
}

// PortEnumerator lists serial ports.
type PortEnumerator interface {
	GetDetailedPortsList() ([]*enumerator.PortDetails, error)
}

// PortOpener opens a serial port.
type PortOpener interface {
	Open(name string, mode *serial.Mode) (Port, error)
}

// Port is an open serial connection.
type Port interface {
	SetDTR(bool) error
	SetRTS(bool) error
	Write([]byte) (int, error)
	Close() error
}

type realPorts struct{}

func (realPorts) GetDetailedPortsList() ([]*enumerator.PortDetails, error) {
	return enumerator.GetDetailedPortsList()
}

func (realPorts) Open(name string, mode *serial.Mode) (Port, error) { return serial.Open(name, mode) }

// Manager talks to receivers. The zero value is not usable; call NewManager.
type Manager struct {
	Drives DriveLister
	Ports  PortEnumerator
	Opener PortOpener
	// Sleep is replaceable in tests.
	Sleep func(time.Duration)
}

// NewManager returns a Manager wired to the real system.
func NewManager() *Manager {
	return &Manager{Drives: systemDrives{}, Ports: realPorts{}, Opener: realPorts{}, Sleep: time.Sleep}
}

// ---------------------------------------------------------------- scanning

// Scan finds connected receivers and their serial ports.
func (m *Manager) Scan() ([]Receiver, []SerialPort) {
	var recv []Receiver
	for _, root := range m.Drives.Roots() {
		if r, ok := inspectDrive(root); ok {
			recv = append(recv, r)
		}
	}
	var ports []SerialPort
	if list, err := m.Ports.GetDetailedPortsList(); err == nil {
		for i := range recv {
			recv[i].TestPort = matchPort(recv[i], list)
		}
		for _, p := range list {
			if isReceiverPort(p) {
				ports = append(ports, SerialPort{Name: p.Name})
			}
		}
	}
	return recv, ports
}

func exists(p string) bool { _, err := os.Stat(p); return err == nil }

func readRegular(path string, limit int64) ([]byte, error) {
	fi, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if !fi.Mode().IsRegular() || fi.Size() > limit {
		return nil, errors.New("unexpected receiver file type or size")
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, limit+1))
	if int64(len(b)) > limit {
		return nil, errors.New("receiver file is too large")
	}
	return b, err
}

func inspectDrive(root string) (Receiver, bool) {
	if exists(filepath.Join(root, "INFO_UF2.TXT")) {
		r := Receiver{Drive: root, Mode: ModeBootloader}
		if data, err := readRegular(filepath.Join(root, "INFO_UF2.TXT"), 4096); err == nil && picoBootloader(data) {
			r.Board = "RPI-RP2"
		}
		return r, true
	}
	page, err := readRegular(filepath.Join(root, "INDEX.HTM"), 64<<10)
	if err != nil || !bytes.Contains(page, []byte("<title>PicoLume Receiver</title>")) {
		return Receiver{}, false
	}
	show, err := readRegular(filepath.Join(root, showFile), maxShowBytes)
	if err != nil {
		return Receiver{}, false
	}
	r := Receiver{Drive: root, Mode: ModeUpload}
	if info, err := ReadInfo(root); err == nil {
		r.PropID, r.IDSource, r.Firmware = info.PropID, info.Source, info.Firmware
		if info.Source == "device" {
			r.Format, r.Formats, r.Features = info.Format, info.Formats, info.Features
			r.Board = info.Board
		}
	} else if !os.IsNotExist(err) {
		return Receiver{}, false
	}
	r.ShowSize = len(show)
	r.ShowHash = ShowHash(show)
	return r, true
}

func isReceiverPort(p *enumerator.PortDetails) bool {
	return p != nil && p.IsUSB && strings.EqualFold(strings.TrimSpace(p.Product), "PicoLume Receiver")
}

// ---------------------------------------------------------------- identity

// Info is the content of PICOLUME.TXT.
type Info struct {
	PropID   *int
	Source   string // "device" or "studio"
	Firmware string
	Format   int
	Formats  []int
	Features []string
	Board    string
}

// ReadInfo parses PICOLUME.TXT on a drive.
func ReadInfo(root string) (Info, error) {
	b, err := readRegular(filepath.Join(root, InfoFile), 4096)
	if err != nil {
		return Info{}, err
	}
	var info Info
	var plays declaration
	sc := bufio.NewScanner(bytes.NewReader(b))
	for sc.Scan() {
		k, v, ok := strings.Cut(strings.TrimSpace(sc.Text()), "=")
		if !ok {
			continue
		}
		k, v = strings.ToLower(strings.TrimSpace(k)), strings.TrimSpace(v)
		switch k {
		case "prop":
			if n, err := strconv.Atoi(v); err == nil && n >= 1 && n <= 224 {
				info.PropID = &n
			}
		case "source":
			info.Source = v
		case "format", "formats", "features":
			plays.line(k, v)
		case "board":
			if id, err := hex.DecodeString(v); err == nil && len(id) == 8 {
				info.Board = v
			}
		case "firmware":
			info.Firmware = v
		}
	}
	info.Format, info.Formats, info.Features = plays.result()
	if info.Source == "" && info.PropID != nil {
		info.Source = "studio"
	}
	return info, nil
}

// ErrDeviceOwnsID means firmware reported the prop ID and Studio must not change it.
var ErrDeviceOwnsID = errors.New("this receiver reports its own prop ID; change it on the receiver")

// Tag records which prop a receiver belongs to.
func (m *Manager) Tag(root string, propID int) error {
	if propID < 1 || propID > 224 {
		return fmt.Errorf("prop ID %d is outside 1-224", propID)
	}
	if !m.isKnownDrive(root, nil) {
		return fmt.Errorf("%s is not a connected receiver", root)
	}
	if info, err := ReadInfo(root); err == nil && info.Source == "device" {
		return ErrDeviceOwnsID
	}
	body := fmt.Sprintf("prop=%d\nsource=studio\n", propID)
	return writeSynced(filepath.Join(root, InfoFile), []byte(body))
}

func (m *Manager) isKnownDrive(root string, expected *Receiver) bool {
	for _, r := range m.Drives.Roots() {
		if r == root {
			if expected != nil {
				snapshot := *expected
				snapshot.TestPort = ""
				expected = &snapshot
			}
			rec, ok := inspectDrive(r)
			return ok && rec.Mode == ModeUpload && (expected == nil || reflect.DeepEqual(rec, *expected))
		}
	}
	return false
}

// ---------------------------------------------------------------- upload

// WriteShow writes show.bin to a connected receiver drive.
func (m *Manager) WriteShow(target Receiver, data []byte) error {
	root := target.Drive
	if !m.isKnownDrive(root, &target) {
		return fmt.Errorf("%s disconnected or changed since review", root)
	}
	if err := writeSynced(filepath.Join(root, showFile), data); err != nil {
		return err
	}
	// Read back to catch drives that accept writes but drop them.
	got, err := readRegular(filepath.Join(root, showFile), maxShowBytes)
	if err != nil {
		return fmt.Errorf("could not verify the upload: %w", err)
	}
	if !bytes.Equal(got, data) {
		return errors.New("the receiver's drive did not keep the new show; try again")
	}
	return nil
}

func writeSynced(path string, data []byte) error {
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o666)
	if err != nil {
		return err
	}
	if _, err := f.Write(data); err != nil {
		f.Close()
		return err
	}
	// FAT volumes on receivers must be flushed before the device reboots.
	syncErr := f.Sync()
	if err := f.Close(); err != nil {
		return err
	}
	if syncErr != nil {
		return fmt.Errorf("could not flush to the receiver: %w", syncErr)
	}
	return nil
}

// ResetResult reports the reload request to each port.
type ResetResult struct {
	Sent   []string `json:"sent"`
	Locked []string `json:"locked"` // held by another program (Arduino IDE, serial monitor)
	Failed []string `json:"failed"`
}

// ResetReviewed only contacts explicitly identified ports present at the initial scan.
func (m *Manager) ResetReviewed(ports []SerialPort) ResetResult {
	var res ResetResult
	list, err := m.Ports.GetDetailedPortsList()
	if err != nil {
		return res
	}
	available := make(map[string]bool)
	for _, p := range list {
		if isReceiverPort(p) {
			available[p.Name] = true
		}
	}
	for _, p := range ports {
		if !available[p.Name] {
			continue
		}
		switch m.resetPort(p.Name) {
		case nil:
			res.Sent = append(res.Sent, p.Name)
		case errLocked:
			res.Locked = append(res.Locked, p.Name)
		default:
			res.Failed = append(res.Failed, p.Name)
		}
	}
	return res
}

var errLocked = errors.New("port in use")

func (m *Manager) resetPort(name string) error {
	var last error
	for attempt := 0; attempt < 3; attempt++ {
		if attempt > 0 {
			m.Sleep(350 * time.Millisecond)
		}
		s, err := m.Opener.Open(name, &serial.Mode{BaudRate: 115200})
		if err != nil {
			if isLockedErr(err) {
				last = errLocked
			} else {
				last = err
			}
			continue
		}
		// Some USB CDC stacks only deliver data once DTR is asserted.
		_ = s.SetDTR(true)
		_ = s.SetRTS(true)
		m.Sleep(250 * time.Millisecond)
		_, werr := s.Write([]byte("r\n"))
		m.Sleep(250 * time.Millisecond)
		_ = s.Close()
		if werr == nil {
			return nil
		}
		last = werr
	}
	return last
}

func isLockedErr(err error) bool {
	s := strings.ToLower(err.Error())
	return strings.Contains(s, "access") || strings.Contains(s, "denied") || strings.Contains(s, "busy") || strings.Contains(s, "in use")
}

// WaitForRemoval waits until none of the drives are mounted, returning those still present at the deadline.
func (m *Manager) WaitForRemoval(roots []string, timeout time.Duration) []string {
	deadline := time.Now().Add(timeout)
	for {
		var still []string
		for _, r := range roots {
			if exists(r) && (exists(filepath.Join(r, "INDEX.HTM")) || exists(filepath.Join(r, showFile))) {
				still = append(still, r)
			}
		}
		if len(still) == 0 || time.Now().After(deadline) {
			return still
		}
		m.Sleep(250 * time.Millisecond)
	}
}
