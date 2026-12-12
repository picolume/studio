package main

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"

	"github.com/picolume/studio/internal/lumfile"
)

type Draft struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Updated int64  `json:"updated"`
}

var recoveryMu sync.Mutex
var recoveryID = regexp.MustCompile("^(draft_[a-z0-9]{10}|backup_[0-9a-f]{32})$")

func (a *App) recoveryPath(id string) (string, error) {
	if a.recoveryDir == "" || !recoveryID.MatchString(id) {
		return "", errors.New("invalid recovery location")
	}
	if err := os.MkdirAll(a.recoveryDir, 0700); err != nil {
		return "", err
	}
	p := filepath.Join(a.recoveryDir, id+".lum")
	if fi, err := os.Lstat(p); err == nil && !fi.Mode().IsRegular() {
		return "", errors.New("unexpected recovery file type")
	}
	return p, nil
}

func (a *App) ListDrafts() ([]Draft, error) {
	out := []Draft{}
	if a.recoveryDir == "" {
		return nil, errors.New("no user configuration folder")
	}
	files, err := os.ReadDir(a.recoveryDir)
	if os.IsNotExist(err) {
		return out, nil
	}
	if err != nil {
		return nil, err
	}
	for _, f := range files {
		if !strings.HasSuffix(f.Name(), ".lum") || !f.Type().IsRegular() {
			continue
		}
		id := strings.TrimSuffix(f.Name(), ".lum")
		if !recoveryID.MatchString(id) {
			continue
		}
		fi, err := f.Info()
		if err != nil || fi.Size() > lumfile.MaxArchiveBytes {
			continue
		}
		b, err := lumfile.Manifest(filepath.Join(a.recoveryDir, f.Name()))
		var meta struct{ Name string }
		if err == nil && json.Unmarshal(b, &meta) == nil {
			out = append(out, Draft{id, meta.Name, fi.ModTime().UnixMilli()})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Updated > out[j].Updated })
	return out, nil
}

// Keep the most recent five edit sessions and five pre-save copies separately.
func (a *App) trimRecovery(current string) {
	files, err := a.ListDrafts()
	if err != nil {
		return
	}
	remaining := 4
	for _, f := range files {
		if f.ID == current || strings.HasPrefix(f.ID, "draft_") != strings.HasPrefix(current, "draft_") {
			continue
		}
		if remaining > 0 {
			remaining--
			continue
		}
		if p, err := a.recoveryPath(f.ID); err == nil {
			_ = os.Remove(p)
		}
	}
}

func (a *App) SaveDraft(id, manifest string) error {
	recoveryMu.Lock()
	defer recoveryMu.Unlock()
	if !strings.HasPrefix(id, "draft_") {
		return errors.New("invalid draft ID")
	}
	p, err := a.recoveryPath(id)
	if err != nil {
		return err
	}
	audio, err := a.audioFor(manifest)
	if err != nil {
		return err
	}
	if err := lumfile.Write(p, manifest, audio); err != nil {
		return err
	}
	a.trimRecovery(id)
	return nil
}

func (a *App) OpenDraft(id string) (*OpenResult, error) {
	p, err := a.recoveryPath(id)
	if err != nil {
		return nil, err
	}
	return a.openArchive(p, true)
}

func (a *App) backupExisting(file string) error {
	recoveryMu.Lock()
	defer recoveryMu.Unlock()
	same := a.current.path != "" && sameProject(a.current.path, file)
	fi, err := os.Lstat(file)
	if os.IsNotExist(err) {
		if same {
			return errors.New("The project was moved or removed.")
		}
		return nil
	}
	if err != nil {
		return err
	}
	if !fi.Mode().IsRegular() || fi.Size() > lumfile.MaxArchiveBytes {
		return errors.New("unexpected file type or size")
	}
	if _, err := lumfile.Manifest(file); err != nil {
		return err
	}
	sum := sha256.Sum256([]byte(filepath.Clean(file)))
	id := fmt.Sprintf("backup_%x", sum[:16])
	p, err := a.recoveryPath(id)
	if err != nil {
		return err
	}
	data, err := os.ReadFile(file)
	if err != nil {
		return err
	}
	if same && sha256.Sum256(data) != a.current.digest {
		return errors.New("The project changed on disk after you opened it.")
	}
	if err = lumfile.WriteBytes(p, data); err != nil {
		return err
	}
	a.trimRecovery(id)
	return nil
}
