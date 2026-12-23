package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"github.com/picolume/studio/internal/lumfile"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Effects kept for every show live in their own file beside Studio's other settings.
// The browser storage inside the window follows the name of the program file, so a
// renamed or updated Studio would lose them there.
const maxEffectsBytes = 10 << 20

var effectsMu sync.Mutex
var errEffectsChanged = errors.New("another Studio window changed My effects")

func readEffectsFile(p string) (string, error) {
	fi, err := os.Stat(p)
	if err != nil {
		return "", err
	}
	if !fi.Mode().IsRegular() || fi.Size() > maxEffectsBytes {
		return "", errors.New("unexpected effects file type or size")
	}
	b, err := os.ReadFile(p)
	return string(b), err
}

// ReadEffects returns the kept effects, or "" when there are none yet.
func (a *App) ReadEffects() (string, error) {
	if a.effectsPath == "" {
		return "", errors.New("no user configuration folder")
	}
	s, err := readEffectsFile(a.effectsPath)
	if os.IsNotExist(err) {
		return "", nil
	}
	return s, err
}

// WriteEffects replaces the kept effects only if they are still what the caller read.
// It returns false when another window changed them first.
func (a *App) WriteEffects(before, after string) (bool, error) {
	if len(after) > maxEffectsBytes {
		return false, errors.New("My effects has reached 10 MB. Remove an effect first")
	}
	if !json.Valid([]byte(after)) {
		return false, errors.New("invalid effects data")
	}
	effectsMu.Lock()
	defer effectsMu.Unlock()
	unchanged := func() error {
		now, err := a.ReadEffects()
		if err == nil && now != before {
			err = errEffectsChanged
		}
		return err
	}
	err := unchanged()
	if err == nil {
		err = os.MkdirAll(filepath.Dir(a.effectsPath), 0700)
	}
	if err == nil {
		err = lumfile.Commit(a.effectsPath, []byte(after), unchanged)
	}
	if errors.Is(err, errEffectsChanged) {
		return false, nil
	}
	return err == nil, err
}

var effectFilters = []runtime.FileFilter{{DisplayName: "PicoLume effects (*.lumeffects)", Pattern: "*.lumeffects"}}

// OpenEffects asks for an effects file and returns its contents, or "" when cancelled.
func (a *App) OpenEffects() (string, error) {
	p, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{Title: "Add effects from a file", Filters: effectFilters})
	if err != nil || p == "" {
		return "", err
	}
	s, err := readEffectsFile(p)
	if err == nil && s == "" {
		err = errors.New("this effects file is empty")
	}
	return s, err
}

// ExportEffects asks where to save an effects file. Returns "" when cancelled.
func (a *App) ExportEffects(name, data string) (string, error) {
	if !json.Valid([]byte(data)) {
		return "", errors.New("invalid effects data")
	}
	p, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title: "Save effects to a file", DefaultFilename: name, Filters: effectFilters,
	})
	if err != nil || p == "" {
		return "", err
	}
	if !strings.EqualFold(filepath.Ext(p), ".lumeffects") {
		p += ".lumeffects"
	}
	if err := lumfile.WriteBytes(p, []byte(data)); err != nil {
		return "", fmt.Errorf("could not write %s: %w", filepath.Base(p), err)
	}
	return p, nil
}
