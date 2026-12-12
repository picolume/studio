package device

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
)

// Record is what Studio last knew about one prop's receiver.
type Record struct {
	PropID     int       `json:"propId"`
	ShowHash   string    `json:"showHash"`
	Firmware   string    `json:"firmware"`
	LastSeen   time.Time `json:"lastSeen"`
	UploadedAt time.Time `json:"uploadedAt,omitempty"`
}

// Ledger remembers receivers across sessions so Studio can report props that
// are not plugged in. It is a cache, not a source of truth: a connected
// receiver's drive always wins.
type Ledger struct {
	mu      sync.Mutex
	path    string
	records map[int]Record
}

// OpenLedger loads the ledger at path, starting empty when the file is missing or unreadable.
func OpenLedger(path string) *Ledger {
	l := &Ledger{path: path, records: map[int]Record{}}
	b, err := os.ReadFile(path)
	if err != nil {
		return l
	}
	var list []Record
	if json.Unmarshal(b, &list) == nil {
		for _, r := range list {
			if r.PropID >= 1 && r.PropID <= 224 {
				l.records[r.PropID] = r
			}
		}
	}
	return l
}

// Observe records connected, identified receivers.
func (l *Ledger) Observe(receivers []Receiver, now time.Time) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	changed := false
	for _, r := range receivers {
		if r.PropID == nil || r.Mode != ModeUpload {
			continue
		}
		rec := l.records[*r.PropID]
		if rec.ShowHash != r.ShowHash || rec.Firmware != r.Firmware || now.Sub(rec.LastSeen) > time.Minute {
			changed = true
		}
		rec.PropID, rec.ShowHash, rec.LastSeen = *r.PropID, r.ShowHash, now
		if r.Firmware != "" {
			rec.Firmware = r.Firmware
		}
		l.records[*r.PropID] = rec
	}
	if !changed {
		return nil
	}
	return l.saveLocked()
}

// RecordUpload notes that a prop received a show.
func (l *Ledger) RecordUpload(propID int, hash string, now time.Time) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	rec := l.records[propID]
	rec.PropID, rec.ShowHash, rec.LastSeen, rec.UploadedAt = propID, hash, now, now
	l.records[propID] = rec
	return l.saveLocked()
}

// Records returns all known props sorted by ID.
func (l *Ledger) Records() []Record {
	l.mu.Lock()
	defer l.mu.Unlock()
	out := make([]Record, 0, len(l.records))
	for _, r := range l.records {
		out = append(out, r)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].PropID < out[j].PropID })
	return out
}

func (l *Ledger) saveLocked() error {
	if l.path == "" {
		return nil
	}
	list := make([]Record, 0, len(l.records))
	for _, r := range l.records {
		list = append(list, r)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].PropID < list[j].PropID })
	b, err := json.MarshalIndent(list, "", " ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(l.path), 0o755); err != nil && !errors.Is(err, fs.ErrExist) {
		return err
	}
	tmp := l.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, l.path)
}
