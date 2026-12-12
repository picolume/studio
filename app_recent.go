package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	goruntime "runtime"
	"strings"
	"time"

	"github.com/picolume/studio/internal/lumfile"
)

const recentLimit = 8

type RecentFile struct {
	Path    string `json:"path"`
	Updated int64  `json:"updated"`
}

func sameProject(a, b string) bool {
	a, b = filepath.Clean(a), filepath.Clean(b)
	return a == b || (goruntime.GOOS == "windows" && strings.EqualFold(a, b))
}

// Only collect local history. Avoid probing external volumes on every launch.
func (a *App) recentFiles() []RecentFile {
	files := []RecentFile{}
	if a.recentPath == "" {
		return files
	}
	fi, err := os.Lstat(a.recentPath)
	if err != nil || !fi.Mode().IsRegular() || fi.Size() > 1<<20 {
		return files
	}
	b, err := os.ReadFile(a.recentPath)
	var entries []RecentFile
	if err != nil || json.Unmarshal(b, &entries) != nil {
		return files
	}
	for _, entry := range entries {
		if filepath.IsAbs(entry.Path) && strings.EqualFold(filepath.Ext(entry.Path), ".lum") {
			files = append(files, entry)
			if len(files) >= recentLimit {
				break
			}
		}
	}
	return files
}

func (a *App) ListRecent() []RecentFile {
	a.filesMu.Lock()
	defer a.filesMu.Unlock()
	return a.recentFiles()
}

func (a *App) OpenRecent(path string) (*OpenResult, error) {
	for _, file := range a.ListRecent() {
		if file.Path == path {
			return a.openArchive(file.Path, false)
		}
	}
	return nil, errors.New("this project is no longer in recent files. Use Open show to locate it")
}

// The caller holds filesMu. A failed history write must never invalidate a project save.
func (a *App) remember(path string) {
	if path == "" || a.recentPath == "" {
		return
	}
	files := []RecentFile{{path, time.Now().UnixMilli()}}
	for _, f := range a.recentFiles() {
		if !sameProject(f.Path, path) {
			files = append(files, f)
		}
		if len(files) == recentLimit {
			break
		}
	}
	b, err := json.Marshal(files)
	if err == nil && os.MkdirAll(filepath.Dir(a.recentPath), 0700) == nil {
		_ = lumfile.WriteBytes(a.recentPath, b)
	}
}

func (a *App) ClearRecent() error {
	a.filesMu.Lock()
	defer a.filesMu.Unlock()
	if a.recentPath == "" {
		return nil
	}
	err := os.Remove(a.recentPath)
	if os.IsNotExist(err) {
		return nil
	}
	return err
}
