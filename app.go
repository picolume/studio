package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/picolume/studio/internal/access"
	"github.com/picolume/studio/internal/audiostore"
	"github.com/picolume/studio/internal/device"
	"github.com/picolume/studio/internal/lumfile"
	"github.com/picolume/studio/internal/showbin"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Version is the PicoLume Studio version reported to the UI.
const Version = "0.3.0-beta.16"

// App is the backend bound to the frontend. Its exported methods become
// JavaScript functions under window.go.main.App.
//
// The backend owns only what a browser cannot do: files, dialogs and devices.
// Show semantics (tempo, drill, effects, compiling to events) live in the
// TypeScript core so the desktop app and the web build behave identically.
type App struct {
	assistant    assistantSession
	accessOnce   sync.Once
	accessLink   *access.Host
	accessSuffix string // keeps the package check apart from a running Studio
	ctx          context.Context
	recoveryDir  string
	devices      *device.Manager
	ledger       *device.Ledger
	// audio holds the open show's audio files and serves them at audiostore.URLPrefix.
	audio       *audiostore.Store
	filesMu     sync.Mutex
	pending     *pendingProject
	sequence    uint64
	recentPath  string
	effectsPath string
	launchFile  string
	current     fileRevision
	dirty       atomic.Bool
	// reloadTimeout overrides how long uploads wait for receivers to reload (tests).
	reloadTimeout time.Duration
}

// NewApp creates the backend.
func NewApp() *App {
	if dir, err := os.UserConfigDir(); err == nil {
		return newAppAt(filepath.Join(dir, "PicoLumeStudio"))
	}
	return newAppAt("")
}

func newAppAt(config string) *App {
	ledgerPath := ""
	if config != "" {
		ledgerPath = filepath.Join(config, "receivers.json")
	}
	app := &App{devices: device.NewManager(), ledger: device.OpenLedger(ledgerPath), audio: audiostore.New()}
	if ledgerPath != "" {
		app.recoveryDir = filepath.Join(filepath.Dir(ledgerPath), "Recovery")
		app.recentPath = filepath.Join(filepath.Dir(ledgerPath), "recent.json")
		app.effectsPath = filepath.Join(filepath.Dir(ledgerPath), "effects.json")
	}
	app.ResetAudio()
	return app
}

// ResetAudio starts a fresh project with both bundled scores available.
func (a *App) ResetAudio() {
	scores := make(map[string][]byte)
	for _, file := range []string{"FieldLights.wav", "Afterglow.wav"} {
		if data, err := assets.ReadFile("frontend/dist/" + file); err == nil {
			scores["audio/"+file] = data
		}
	}
	a.filesMu.Lock()
	defer a.filesMu.Unlock()
	a.audio.Reset(scores)
	a.pending = nil
	a.current = fileRevision{}
}

type fileRevision struct {
	path   string
	digest [32]byte
}

type pendingProject struct {
	revision fileRevision
	audio    map[string][]byte
	token    uint64
}

// AcceptProject changes audio, file identity and history together after validation.
func (a *App) AcceptProject(token uint64) error {
	a.filesMu.Lock()
	defer a.filesMu.Unlock()
	if a.pending == nil || a.pending.token != token {
		return errors.New("another project was opened first")
	}
	a.audio.Reset(a.pending.audio)
	a.current = a.pending.revision
	a.pending = nil
	a.remember(a.current.path)
	return nil
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	hideWindowCaption()
	fitWindow(ctx)
}

// SetDirty tracks the editor's last save point for the desktop close guard.
func (a *App) SetDirty(dirty bool) { a.dirty.Store(dirty) }

func (a *App) beforeClose(ctx context.Context) bool {
	if !a.dirty.Load() {
		return false
	}
	answer, err := runtime.MessageDialog(ctx, runtime.MessageDialogOptions{
		Type: runtime.QuestionDialog, Title: "Unsaved changes", Message: "Close PicoLume Studio and discard unsaved changes?", Buttons: []string{"Yes", "No"}, DefaultButton: "No", CancelButton: "No",
	})
	return err != nil || answer != "Yes"
}

// OpenResult is a project read from disk.
type OpenResult struct {
	Token      uint64   `json:"token"`
	Path       string   `json:"path"`
	Kind       string   `json:"kind"` // "legacy" or "next"
	JSON       string   `json:"json"`
	AudioNames []string `json:"audioNames"`
	Lighting   []byte   `json:"lighting,omitempty"` // Only present when opening a rehearsal copy.
}

// CompileResult describes a written show.bin.
type CompileResult struct {
	Bytes      []byte `json:"bytes"` // base64 in JSON
	EventCount int    `json:"eventCount"`
	Size       int    `json:"size"`
	// Hash identifies this show.bin; receivers holding the same hash are current.
	Hash string `json:"hash"`
}

// GetVersion returns the app version.
func (a *App) GetVersion() string { return Version }

// OpenStartupProject consumes the file passed by Explorer or the command line once.
func (a *App) OpenStartupProject() (*OpenResult, error) {
	a.filesMu.Lock()
	p := a.launchFile
	a.launchFile = ""
	a.filesMu.Unlock()
	if p == "" {
		return nil, nil
	}
	full, err := filepath.Abs(p)
	if err != nil {
		return nil, err
	}
	return a.openShow(full)
}

// OpenProject asks for a .lum file or a rehearsal ZIP. Returns nil when cancelled.
func (a *App) OpenProject() (*OpenResult, error) {
	p, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title:   "Open show",
		Filters: []runtime.FileFilter{{DisplayName: "PicoLume shows and rehearsal packs (*.lum, *.zip)", Pattern: "*.lum;*.zip"}},
	})
	if err != nil || p == "" {
		return nil, err
	}
	return a.openShow(p)
}

func (a *App) openShow(p string) (*OpenResult, error) {
	switch strings.ToLower(filepath.Ext(p)) {
	case ".lum":
		return a.openArchive(p, false)
	case ".zip":
		arc, lighting, err := lumfile.ReadRehearsal(p)
		if err != nil {
			return nil, fmt.Errorf("could not open rehearsal ZIP: %w", err)
		}
		// Keep the source pack read-only. Save always asks for a new .lum path.
		return a.stageProject("", arc, lighting), nil
	default:
		return nil, errors.New("choose a .lum project or rehearsal ZIP")
	}
}

func (a *App) openArchive(p string, recovered bool) (*OpenResult, error) {
	arc, err := lumfile.Read(p)
	if err != nil {
		return nil, fmt.Errorf("could not open %s: %w", filepath.Base(p), err)
	}
	if recovered {
		p = ""
	}
	return a.stageProject(p, arc, nil), nil
}

func (a *App) stageProject(p string, arc *lumfile.Archive, lighting []byte) *OpenResult {
	a.filesMu.Lock()
	defer a.filesMu.Unlock()
	a.sequence++
	a.pending = &pendingProject{fileRevision{p, arc.Digest}, arc.Audio, a.sequence}
	return &OpenResult{Token: a.sequence, Path: p, Kind: string(arc.Kind), JSON: arc.JSON, AudioNames: arc.AudioNames, Lighting: lighting}
}

// SaveProject writes the show to path, or asks for a path when path is empty
// or points at a legacy project (legacy files are never overwritten).
// Returns the saved path, or "" when cancelled.
func (a *App) SaveProject(path string, showJSON string, isLegacySource bool) (string, error) {
	if path == "" || isLegacySource {
		suggested := "Untitled.lum"
		if path != "" {
			suggested = strings.TrimSuffix(filepath.Base(path), filepath.Ext(path)) + " (PicoLume Studio).lum"
		}
		p, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
			Title:           "Save show",
			DefaultFilename: suggested,
			Filters:         []runtime.FileFilter{{DisplayName: "PicoLume shows (*.lum)", Pattern: "*.lum"}},
		})
		if err != nil || p == "" {
			return "", err
		}
		path = p
	}
	if !strings.EqualFold(filepath.Ext(path), ".lum") {
		path += ".lum"
	}
	if !filepath.IsAbs(path) {
		return "", errors.New("choose an absolute .lum file path")
	}
	a.filesMu.Lock()
	defer a.filesMu.Unlock()
	audio, err := a.audioFor(showJSON)
	if err != nil {
		return "", err
	}
	data, err := lumfile.Encode(showJSON, audio)
	if err != nil {
		return "", err
	}
	if err := lumfile.Commit(path, data, func() error { return a.backupExisting(path) }); err != nil {
		return "", fmt.Errorf("could not save %s. %w Use Save as with a different name.", filepath.Base(path), err)
	}
	a.current = fileRevision{path, sha256.Sum256(data)}
	a.remember(path)
	return path, nil
}

// audioFor returns the audio entries the show refers to, for saving.
func (a *App) audioFor(showJSON string) (map[string][]byte, error) {
	var ref struct {
		Audio *struct {
			File     string `json:"file"`
			Segments []struct {
				File string `json:"file"`
			} `json:"segments"`
		} `json:"audio"`
	}
	if err := json.Unmarshal([]byte(showJSON), &ref); err != nil {
		return nil, fmt.Errorf("the show could not be read for saving: %w", err)
	}
	if ref.Audio == nil || ref.Audio.File == "" {
		return nil, nil
	}
	entries := []string{ref.Audio.File}
	for _, part := range ref.Audio.Segments {
		entries = append(entries, part.File)
	}
	return a.audio.Subset(entries...)
}

// AudioRef is an audio file added to the open show.
type AudioRef struct {
	File string `json:"file"` // archive entry, also the key for audiostore.URLPrefix
	Name string `json:"name"` // original file name
}

// ImportAudio asks for a music file and adds it to the open show's audio. Returns nil when cancelled.
func (a *App) ImportAudio() (*AudioRef, error) {
	p, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title:   "Choose music",
		Filters: []runtime.FileFilter{{DisplayName: "Audio (*.mp3, *.wav, *.ogg, *.m4a, *.aac, *.flac)", Pattern: "*.mp3;*.wav;*.ogg;*.m4a;*.aac;*.flac"}},
	})
	if err != nil || p == "" {
		return nil, err
	}
	entry, err := a.audio.AddFile(p)
	if err != nil {
		return nil, err
	}
	return &AudioRef{File: entry, Name: filepath.Base(p)}, nil
}

// CompileShow lays out a compiled show as show.bin bytes.
func (a *App) CompileShow(show showbin.Show) (*CompileResult, error) {
	res, err := showbin.Write(&show)
	if err != nil {
		return nil, err
	}
	return &CompileResult{Bytes: res.Bytes, EventCount: res.EventCount, Size: len(res.Bytes), Hash: device.ShowHash(res.Bytes)}, nil
}

// ExportShowBin compiles the show and asks where to save show.bin.
// Returns the saved path, or "" when cancelled.
func (a *App) ExportShowBin(show showbin.Show) (string, error) {
	res, err := showbin.Write(&show)
	if err != nil {
		return "", err
	}
	p, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:           "Export show.bin",
		DefaultFilename: "show.bin",
		Filters:         []runtime.FileFilter{{DisplayName: "Show binary (*.bin)", Pattern: "*.bin"}},
	})
	if err != nil || p == "" {
		return "", err
	}
	if err := lumfile.WriteBytes(p, res.Bytes); err != nil {
		return "", errors.New("could not write " + filepath.Base(p) + ": " + err.Error())
	}
	return p, nil
}
