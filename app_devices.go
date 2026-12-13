package main

import (
	"errors"
	"fmt"
	"reflect"
	"sync"
	"time"

	"github.com/picolume/studio/internal/device"
	"github.com/picolume/studio/internal/showbin"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// ReceiverScan is everything Studio knows about receivers right now.
type ReceiverScan struct {
	Receivers   []device.Receiver   `json:"receivers"`
	SerialPorts []device.SerialPort `json:"serialPorts"`
	// Known lists every prop seen before, connected or not.
	Known  []device.Record `json:"known"`
	Bundle *FirmwareBundle `json:"bundle"`
}

// DriveUpload is the outcome for one receiver.
type DriveUpload struct {
	Drive  string `json:"drive"`
	PropID *int   `json:"propId"`
	OK     bool   `json:"ok"`
	Error  string `json:"error"`
}

// UploadResult summarizes an upload to every connected receiver.
type UploadResult struct {
	Hash       string             `json:"hash"`
	EventCount int                `json:"eventCount"`
	Drives     []DriveUpload      `json:"drives"`
	Reset      device.ResetResult `json:"reset"`
	// StillMounted lists drives that did not disconnect after the reload request;
	// eject those before unplugging.
	StillMounted []string `json:"stillMounted"`
}

// UploadProgress is emitted as "upload:progress" while an upload runs.
type UploadProgress struct {
	Drive   string `json:"drive"`
	State   string `json:"state"` // "writing", "done", "failed", "reloading", "finished"
	Message string `json:"message"`
}

var uploadMu sync.Mutex

// reloadWait is how long to wait for receivers to unmount after the reload request.
func (a *App) reloadWait() time.Duration {
	if a.reloadTimeout > 0 {
		return a.reloadTimeout
	}
	return 15 * time.Second
}

func (a *App) emitProgress(p UploadProgress) {
	if a.ctx != nil {
		runtime.EventsEmit(a.ctx, "upload:progress", p)
	}
}

// ScanReceivers lists connected receivers and updates the ledger.
func (a *App) ScanReceivers() ReceiverScan {
	recv, ports := a.devices.Scan()
	_ = a.ledger.Observe(recv, time.Now()) // the ledger is a cache; a failed save must not block scanning
	return ReceiverScan{Bundle: bundle, Receivers: recv, SerialPorts: ports, Known: a.ledger.Records()}
}

// TagReceiver records which prop a connected receiver belongs to.
func (a *App) TagReceiver(drive string, propID int) error {
	if !uploadMu.TryLock() {
		return errors.New("an upload is already running")
	}
	defer uploadMu.Unlock()
	return a.devices.Tag(drive, propID)
}

// UploadShow writes the show to every receiver in upload mode, then asks them to reload.
func (a *App) UploadShow(show showbin.Show, reviewed []device.Receiver) (*UploadResult, error) {
	if !uploadMu.TryLock() {
		return nil, errors.New("an upload is already running")
	}
	defer uploadMu.Unlock()

	bin, err := showbin.Write(&show)
	if err != nil {
		return nil, err
	}
	res := &UploadResult{Hash: device.ShowHash(bin.Bytes), EventCount: bin.EventCount}

	recv, ports := a.devices.Scan()
	var targets []device.Receiver
	for _, r := range recv {
		if r.Mode == device.ModeUpload {
			targets = append(targets, r)
		}
	}
	if len(targets) == 0 {
		return nil, errors.New("no receivers are in upload mode. Hold CONFIG on a receiver while plugging it in, then try again")
	}

	changed := errors.New("connected receivers changed. Review the drives again before uploading")
	if len(reviewed) != len(targets) {
		return nil, changed
	}
	expected := make(map[string]device.Receiver)
	for _, r := range reviewed {
		expected[r.Drive] = r
	}
	seen := make(map[int]bool)
	for _, r := range targets {
		if !reflect.DeepEqual(expected[r.Drive], r) {
			return nil, changed
		}
		delete(expected, r.Drive)
		if r.Format != showbin.FormatVersion || r.Firmware == "" || r.PropID == nil || r.Board == "" {
			return nil, fmt.Errorf("%s needs a receiver reporting v%d before upload", r.Drive, showbin.FormatVersion)
		}
		if r.PropID != nil {
			if seen[*r.PropID] {
				return nil, fmt.Errorf("duplicate prop #%d. Check receiver tags", *r.PropID)
			}
			seen[*r.PropID] = true
		}
	}
	var written []string
	for _, r := range targets {
		a.emitProgress(UploadProgress{Drive: r.Drive, State: "writing", Message: "Writing show.bin"})
		du := DriveUpload{Drive: r.Drive, PropID: r.PropID}
		if err := a.devices.WriteShow(r, bin.Bytes); err != nil {
			du.Error = err.Error()
			a.emitProgress(UploadProgress{Drive: r.Drive, State: "failed", Message: du.Error})
		} else {
			du.OK = true
			written = append(written, r.Drive)
			if r.PropID != nil {
				_ = a.ledger.RecordUpload(*r.PropID, res.Hash, time.Now())
			}
			a.emitProgress(UploadProgress{Drive: r.Drive, State: "done", Message: "Written"})
		}
		res.Drives = append(res.Drives, du)
	}

	if len(written) == len(targets) && len(ports) == len(targets) {
		a.emitProgress(UploadProgress{State: "reloading", Message: fmt.Sprintf("Asking %d receiver%s to reload", len(written), plural(len(written)))})
		res.Reset = a.devices.ResetReviewed(ports)
	}
	if len(res.Reset.Sent) > 0 {
		res.StillMounted = a.devices.WaitForRemoval(written, a.reloadWait())
	} else {
		res.StillMounted = written
	}
	a.emitProgress(UploadProgress{State: "finished"})
	return res, nil
}

func plural(n int) string {
	if n == 1 {
		return ""
	}
	return "s"
}
