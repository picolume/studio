package main

import (
	"archive/zip"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func TestSaveProjectToPathReturnsStructuredResult(t *testing.T) {
	tempDir := t.TempDir()
	targetPath := filepath.Join(tempDir, "project.lum")

	app := &App{}
	result := app.SaveProjectToPath(targetPath, `{"name":"Test Project","tracks":[]}`, map[string]string{
		"buffer1": "data:audio/wav;base64," + base64.StdEncoding.EncodeToString([]byte("RIFF")),
	})

	if result.Status != ResultStatusOK {
		t.Fatalf("expected ok status, got %q", result.Status)
	}
	if result.Code != "saved" {
		t.Fatalf("expected saved code, got %q", result.Code)
	}
	if result.Message != "Saved" {
		t.Fatalf("expected Saved message, got %q", result.Message)
	}

	reader, err := zip.OpenReader(targetPath)
	if err != nil {
		t.Fatalf("expected project archive to be readable: %v", err)
	}
	defer reader.Close()

	var foundProjectJSON bool
	var foundAudio bool
	for _, file := range reader.File {
		switch file.Name {
		case "project.json":
			foundProjectJSON = true
		case "audio/buffer1.wav":
			foundAudio = true
		}
	}

	if !foundProjectJSON {
		t.Fatal("expected project.json in saved archive")
	}
	if !foundAudio {
		t.Fatal("expected audio/buffer1.wav in saved archive")
	}
}

// readZipEntry returns the contents of one entry in a zip file on disk.
func readZipEntry(t *testing.T, zipPath string, name string) string {
	t.Helper()
	reader, err := zip.OpenReader(zipPath)
	if err != nil {
		t.Fatalf("expected %s to be a readable archive: %v", zipPath, err)
	}
	defer reader.Close()

	for _, file := range reader.File {
		if file.Name != name {
			continue
		}
		rc, err := file.Open()
		if err != nil {
			t.Fatalf("open %s: %v", name, err)
		}
		defer rc.Close()
		content, err := io.ReadAll(rc)
		if err != nil {
			t.Fatalf("read %s: %v", name, err)
		}
		return string(content)
	}
	t.Fatalf("expected %s in %s", name, zipPath)
	return ""
}

// assertOnlyFile fails if dir contains anything other than the named file
// (for example a leftover temp file from a save).
func assertOnlyFile(t *testing.T, dir string, name string) {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatalf("read dir: %v", err)
	}
	for _, entry := range entries {
		if entry.Name() != name {
			t.Fatalf("unexpected file left behind: %s", entry.Name())
		}
	}
}

func TestSaveProjectToPathFailsOnAudioErrorsAndKeepsExistingFile(t *testing.T) {
	tempDir := t.TempDir()
	targetPath := filepath.Join(tempDir, "project.lum")

	app := &App{}
	goodAudio := "data:audio/wav;base64," + base64.StdEncoding.EncodeToString([]byte("RIFF"))

	first := app.SaveProjectToPath(targetPath, `{"name":"Original"}`, map[string]string{"good": goodAudio})
	if first.Status != ResultStatusOK {
		t.Fatalf("expected first save to succeed, got %q: %s", first.Status, first.Message)
	}

	result := app.SaveProjectToPath(targetPath, `{"name":"Changed"}`, map[string]string{
		"good": goodAudio,
		"bad":  "not-a-data-url",
	})

	if result.Status != ResultStatusError {
		t.Fatalf("expected error status, got %q", result.Status)
	}
	if result.Code != "audio_failed" {
		t.Fatalf("expected audio_failed code, got %q", result.Code)
	}
	if !strings.Contains(result.Message, "bad") {
		t.Fatalf("expected failing audio id in message, got %q", result.Message)
	}

	// The failed save must not have touched the file already on disk.
	if got := readZipEntry(t, targetPath, "project.json"); got != `{"name":"Original"}` {
		t.Fatalf("expected original project to survive a failed save, got %s", got)
	}
	if got := readZipEntry(t, targetPath, "audio/good.wav"); got != "RIFF" {
		t.Fatalf("expected original audio to survive a failed save, got %q", got)
	}
	assertOnlyFile(t, tempDir, "project.lum")
}

func TestSaveProjectToPathReplacesExistingFile(t *testing.T) {
	tempDir := t.TempDir()
	targetPath := filepath.Join(tempDir, "project.lum")

	app := &App{}
	for _, name := range []string{"First", "Second"} {
		result := app.SaveProjectToPath(targetPath, `{"name":"`+name+`"}`, nil)
		if result.Status != ResultStatusOK {
			t.Fatalf("save %s: expected ok status, got %q: %s", name, result.Status, result.Message)
		}
	}

	if got := readZipEntry(t, targetPath, "project.json"); got != `{"name":"Second"}` {
		t.Fatalf("expected the second save to replace the first, got %s", got)
	}
	assertOnlyFile(t, tempDir, "project.lum")
}

// zipEntryNames lists the entries of a zip file on disk, sorted.
func zipEntryNames(t *testing.T, zipPath string) []string {
	t.Helper()
	reader, err := zip.OpenReader(zipPath)
	if err != nil {
		t.Fatalf("expected %s to be a readable archive: %v", zipPath, err)
	}
	defer reader.Close()

	var names []string
	for _, file := range reader.File {
		names = append(names, file.Name)
	}
	sort.Strings(names)
	return names
}

func audioDataURL(mime string, content string) string {
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString([]byte(content))
}

func TestSaveProjectKeepingAudioReusesAudioFromTheExistingFile(t *testing.T) {
	tempDir := t.TempDir()
	targetPath := filepath.Join(tempDir, "project.lum")
	app := &App{}

	first := app.SaveProjectToPath(targetPath, `{"name":"v1"}`, map[string]string{
		"song":   audioDataURL("audio/mpeg", "the song"),
		"unused": audioDataURL("audio/wav", "dropped clip"),
	})
	if first.Status != ResultStatusOK {
		t.Fatalf("first save: %s", first.Message)
	}

	// Second save: "song" is not sent again, "click" is new, "unused" is gone.
	result := app.SaveProjectKeepingAudio(targetPath, `{"name":"v2"}`,
		map[string]string{"click": audioDataURL("audio/wav", "the click")},
		[]string{"song"})

	if result.Status != ResultStatusOK {
		t.Fatalf("expected ok status, got %q: %s", result.Status, result.Message)
	}
	if got := readZipEntry(t, targetPath, "project.json"); got != `{"name":"v2"}` {
		t.Fatalf("expected the new project.json, got %s", got)
	}
	if got := readZipEntry(t, targetPath, "audio/song.mp3"); got != "the song" {
		t.Fatalf("expected the kept audio to be carried over intact, got %q", got)
	}
	if got := readZipEntry(t, targetPath, "audio/click.wav"); got != "the click" {
		t.Fatalf("expected the new audio to be written, got %q", got)
	}
	want := "audio/click.wav,audio/song.mp3,project.json"
	if got := strings.Join(zipEntryNames(t, targetPath), ","); got != want {
		t.Fatalf("expected entries %s, got %s", want, got)
	}
	assertOnlyFile(t, tempDir, "project.lum")
}

func TestSaveProjectKeepingAudioPrefersFreshlySentAudio(t *testing.T) {
	targetPath := filepath.Join(t.TempDir(), "project.lum")
	app := &App{}
	app.SaveProjectToPath(targetPath, `{}`, map[string]string{"song": audioDataURL("audio/wav", "old take")})

	result := app.SaveProjectKeepingAudio(targetPath, `{}`,
		map[string]string{"song": audioDataURL("audio/wav", "new take")},
		[]string{"song"})

	if result.Status != ResultStatusOK {
		t.Fatalf("expected ok status, got %q: %s", result.Status, result.Message)
	}
	if got := readZipEntry(t, targetPath, "audio/song.wav"); got != "new take" {
		t.Fatalf("expected the freshly sent audio to win, got %q", got)
	}
	if got := strings.Join(zipEntryNames(t, targetPath), ","); got != "audio/song.wav,project.json" {
		t.Fatalf("expected a single copy of the audio, got %s", got)
	}
}

func TestSaveProjectKeepingAudioFailsCleanlyWhenAudioIsNotInTheFile(t *testing.T) {
	t.Run("id missing from the existing file", func(t *testing.T) {
		tempDir := t.TempDir()
		targetPath := filepath.Join(tempDir, "project.lum")
		app := &App{}
		app.SaveProjectToPath(targetPath, `{"name":"v1"}`, map[string]string{"song": audioDataURL("audio/wav", "the song")})

		result := app.SaveProjectKeepingAudio(targetPath, `{"name":"v2"}`, nil, []string{"song", "ghost"})

		if result.Status != ResultStatusError || result.Code != "audio_missing" {
			t.Fatalf("expected audio_missing error, got %q/%q", result.Status, result.Code)
		}
		if got := readZipEntry(t, targetPath, "project.json"); got != `{"name":"v1"}` {
			t.Fatalf("expected the existing file to be untouched, got %s", got)
		}
		assertOnlyFile(t, tempDir, "project.lum")
	})

	t.Run("no existing file", func(t *testing.T) {
		tempDir := t.TempDir()
		targetPath := filepath.Join(tempDir, "project.lum")

		result := (&App{}).SaveProjectKeepingAudio(targetPath, `{}`, nil, []string{"song"})

		if result.Status != ResultStatusError || result.Code != "audio_missing" {
			t.Fatalf("expected audio_missing error, got %q/%q", result.Status, result.Code)
		}
		entries, err := os.ReadDir(tempDir)
		if err != nil {
			t.Fatalf("read dir: %v", err)
		}
		if len(entries) != 0 {
			t.Fatalf("expected nothing to be written, found %d file(s)", len(entries))
		}
	})
}

func TestSaveProjectToPathFailsWhenFolderIsMissing(t *testing.T) {
	targetPath := filepath.Join(t.TempDir(), "missing", "project.lum")

	result := (&App{}).SaveProjectToPath(targetPath, `{}`, nil)

	if result.Status != ResultStatusError {
		t.Fatalf("expected error status, got %q", result.Status)
	}
	if result.Code != "create_failed" {
		t.Fatalf("expected create_failed code, got %q", result.Code)
	}
}

func TestBeforeClose(t *testing.T) {
	t.Run("allows close when not dirty", func(t *testing.T) {
		app := &App{
			messageDialogFn: func(_ context.Context, _ runtime.MessageDialogOptions) (string, error) {
				t.Fatal("dialog should not be shown when state is clean")
				return "", nil
			},
		}

		if prevent := app.beforeClose(context.Background()); prevent {
			t.Fatal("expected clean state to allow close")
		}
	})

	t.Run("prompts when dirty and respects answer", func(t *testing.T) {
		tests := []struct {
			answer      string
			wantPrevent bool
		}{
			{answer: "Yes", wantPrevent: false},
			{answer: "No", wantPrevent: true},
		}

		for _, tt := range tests {
			app := &App{
				messageDialogFn: func(_ context.Context, _ runtime.MessageDialogOptions) (string, error) {
					return tt.answer, nil
				},
			}
			app.SetDirty(true)

			if prevent := app.beforeClose(context.Background()); prevent != tt.wantPrevent {
				t.Fatalf("answer %q: expected prevent=%v, got %v", tt.answer, tt.wantPrevent, prevent)
			}
		}
	})

	t.Run("allows close if dialog fails", func(t *testing.T) {
		app := &App{
			messageDialogFn: func(_ context.Context, _ runtime.MessageDialogOptions) (string, error) {
				return "", errors.New("dialog unavailable")
			},
		}
		app.SetDirty(true)

		if prevent := app.beforeClose(context.Background()); prevent {
			t.Fatal("expected dialog failure to allow close rather than trap the user")
		}
	})
}

func TestSaveProjectToPathRejectsInvalidPath(t *testing.T) {
	app := &App{}
	result := app.SaveProjectToPath("relative.lum", `{}`, nil)

	if result.Status != ResultStatusError {
		t.Fatalf("expected error status, got %q", result.Status)
	}
	if result.Code != "invalid_path" {
		t.Fatalf("expected invalid_path code, got %q", result.Code)
	}
	if !strings.Contains(result.Message, "Invalid path") {
		t.Fatalf("expected invalid path message, got %q", result.Message)
	}
}

func TestSaveBinaryDataReturnsStructuredResults(t *testing.T) {
	t.Run("success", func(t *testing.T) {
		tempDir := t.TempDir()
		targetPath := filepath.Join(tempDir, "show.bin")

		app := &App{
			saveFileDialogFn: func(_ context.Context, _ runtime.SaveDialogOptions) (string, error) {
				return targetPath, nil
			},
		}
		result := app.SaveBinaryData(base64.StdEncoding.EncodeToString([]byte{0x01, 0x02, 0x03}))

		if result.Status != ResultStatusOK {
			t.Fatalf("expected ok status, got %q", result.Status)
		}
		if result.Code != "saved" {
			t.Fatalf("expected saved code, got %q", result.Code)
		}

		data, err := os.ReadFile(targetPath)
		if err != nil {
			t.Fatalf("expected binary to be written: %v", err)
		}
		if string(data) != string([]byte{0x01, 0x02, 0x03}) {
			t.Fatalf("unexpected binary contents: %v", data)
		}
	})

	t.Run("cancelled", func(t *testing.T) {
		app := &App{
			saveFileDialogFn: func(_ context.Context, _ runtime.SaveDialogOptions) (string, error) {
				return "", nil
			},
		}
		result := app.SaveBinaryData(base64.StdEncoding.EncodeToString([]byte{0x01}))

		if result.Status != ResultStatusCancelled {
			t.Fatalf("expected cancelled status, got %q", result.Status)
		}
		if result.Code != "cancelled" {
			t.Fatalf("expected cancelled code, got %q", result.Code)
		}
	})
}

func TestSaveBinaryDataRejectsInvalidBase64(t *testing.T) {
	app := &App{}
	result := app.SaveBinaryData("%%%not-base64%%%")

	if result.Status != ResultStatusError {
		t.Fatalf("expected error status, got %q", result.Status)
	}
	if result.Code != "decode_failed" {
		t.Fatalf("expected decode_failed code, got %q", result.Code)
	}
	if !strings.Contains(result.Message, "Error decoding binary data") {
		t.Fatalf("expected decode error message, got %q", result.Message)
	}
}

func TestUploadToPicoReturnsStructuredResults(t *testing.T) {
	t.Run("success", func(t *testing.T) {
		tempDir := t.TempDir()
		var wroteDrive string
		var wroteData []byte

		app := &App{
			drives: mockDriveScanner{drives: []DriveSearchResult{{Drive: tempDir, Mode: "USB"}}},
			generateBinaryFn: func(string) ([]byte, int, error) {
				return []byte{0xAA, 0xBB}, 12, nil
			},
			writeBinaryFn: func(drive string, data []byte) error {
				wroteDrive = drive
				wroteData = append([]byte(nil), data...)
				return nil
			},
			serialResetFn: func([]string, PortEnumerator, PortOpener, func(string), func(string, string)) SerialResetResult {
				return SerialResetResult{Success: true}
			},
		}

		result := app.UploadToPico(`{"name":"demo"}`)

		if result.Status != ResultStatusOK {
			t.Fatalf("expected ok status, got %q", result.Status)
		}
		if result.Code != "uploaded" {
			t.Fatalf("expected uploaded code, got %q", result.Code)
		}
		if wroteDrive != tempDir {
			t.Fatalf("expected binary to be written to %q, got %q", tempDir, wroteDrive)
		}
		if string(wroteData) != string([]byte{0xAA, 0xBB}) {
			t.Fatalf("unexpected uploaded bytes: %v", wroteData)
		}
	})

	t.Run("manual eject warning", func(t *testing.T) {
		tempDir := t.TempDir()

		app := &App{
			drives: mockDriveScanner{drives: []DriveSearchResult{{Drive: tempDir, Mode: "USB"}}},
			generateBinaryFn: func(string) ([]byte, int, error) {
				return []byte{0xCC}, 7, nil
			},
			writeBinaryFn: func(string, []byte) error {
				return nil
			},
			serialResetFn: func([]string, PortEnumerator, PortOpener, func(string), func(string, string)) SerialResetResult {
				return SerialResetResult{}
			},
		}

		result := app.UploadToPico(`{"name":"demo"}`)

		if result.Status != ResultStatusWarning {
			t.Fatalf("expected warning status, got %q", result.Status)
		}
		if result.Code != "manual_eject_required" {
			t.Fatalf("expected manual_eject_required code, got %q", result.Code)
		}
		if !strings.Contains(result.Message, "Manual eject required") {
			t.Fatalf("expected manual eject message, got %q", result.Message)
		}
	})
}

func TestUploadToPicoWritesToEveryReceiverInUSBMode(t *testing.T) {
	var wroteDrives []string
	var resetDrives []string

	app := &App{
		drives: mockDriveScanner{drives: []DriveSearchResult{
			{Drive: "E:/", Mode: "USB"},
			{Drive: "F:/", Mode: "BOOTLOADER"},
			{Drive: "G:/", Mode: "USB"},
		}},
		generateBinaryFn: func(string) ([]byte, int, error) {
			return []byte{0xAA}, 12, nil
		},
		writeBinaryFn: func(drive string, _ []byte) error {
			wroteDrives = append(wroteDrives, drive)
			return nil
		},
		serialResetFn: func(drives []string, _ PortEnumerator, _ PortOpener, _ func(string), _ func(string, string)) SerialResetResult {
			resetDrives = append([]string(nil), drives...)
			return SerialResetResult{Success: true, ResetCount: 2}
		},
	}

	result := app.UploadToPico(`{"name":"demo"}`)

	if result.Status != ResultStatusOK {
		t.Fatalf("expected ok status, got %q: %s", result.Status, result.Message)
	}
	if strings.Join(wroteDrives, ",") != "E:/,G:/" {
		t.Fatalf("expected show.bin on both USB-mode drives and not the bootloader drive, got %v", wroteDrives)
	}
	if strings.Join(resetDrives, ",") != "E:/,G:/" {
		t.Fatalf("expected both drives to be passed to the reset, got %v", resetDrives)
	}
	if !strings.Contains(result.Message, "2 receivers") {
		t.Fatalf("expected the receiver count in the message, got %q", result.Message)
	}
}

func TestUploadToPicoDoesNotReloadWhenAnyReceiverFails(t *testing.T) {
	resetCalled := false

	app := &App{
		drives: mockDriveScanner{drives: []DriveSearchResult{
			{Drive: "E:/", Mode: "USB"},
			{Drive: "G:/", Mode: "USB"},
		}},
		generateBinaryFn: func(string) ([]byte, int, error) {
			return []byte{0xAA}, 12, nil
		},
		writeBinaryFn: func(drive string, _ []byte) error {
			if drive == "G:/" {
				return errors.New("failed to write to G:/: disk full")
			}
			return nil
		},
		serialResetFn: func([]string, PortEnumerator, PortOpener, func(string), func(string, string)) SerialResetResult {
			resetCalled = true
			return SerialResetResult{Success: true}
		},
	}

	result := app.UploadToPico(`{"name":"demo"}`)

	if result.Status != ResultStatusError {
		t.Fatalf("expected error status, got %q", result.Status)
	}
	if result.Code != "write_failed" {
		t.Fatalf("expected write_failed code, got %q", result.Code)
	}
	if !strings.Contains(result.Message, "1 of 2") || !strings.Contains(result.Message, "G:/") {
		t.Fatalf("expected the message to say which receiver failed, got %q", result.Message)
	}
	if resetCalled {
		t.Fatal("expected no receiver to be reloaded when one did not get the show")
	}
}

func TestUploadToPicoReturnsStructuredErrors(t *testing.T) {
	t.Run("generate failure", func(t *testing.T) {
		app := &App{
			generateBinaryFn: func(string) ([]byte, int, error) {
				return nil, 0, errors.New("generator offline")
			},
			drives: mockDriveScanner{},
		}

		result := app.UploadToPico(`{"name":"demo"}`)

		if result.Status != ResultStatusError {
			t.Fatalf("expected error status, got %q", result.Status)
		}
		if result.Code != "generate_failed" {
			t.Fatalf("expected generate_failed code, got %q", result.Code)
		}
		if !strings.Contains(result.Message, "generator offline") {
			t.Fatalf("expected generator error in message, got %q", result.Message)
		}
	})

	t.Run("no drive found and chooser cancelled", func(t *testing.T) {
		app := &App{
			drives: mockDriveScanner{},
			generateBinaryFn: func(string) ([]byte, int, error) {
				return []byte{0x01}, 1, nil
			},
			openDirectoryDialogFn: func(_ context.Context, _ runtime.OpenDialogOptions) (string, error) {
				return "", nil
			},
		}

		result := app.UploadToPico(`{"name":"demo"}`)

		if result.Status != ResultStatusError {
			t.Fatalf("expected error status, got %q", result.Status)
		}
		if result.Code != "pico_not_found" {
			t.Fatalf("expected pico_not_found code, got %q", result.Code)
		}
	})

	t.Run("write failure", func(t *testing.T) {
		tempDir := t.TempDir()
		app := &App{
			drives: mockDriveScanner{drives: []DriveSearchResult{{Drive: tempDir, Mode: "USB"}}},
			generateBinaryFn: func(string) ([]byte, int, error) {
				return []byte{0x01}, 1, nil
			},
			writeBinaryFn: func(string, []byte) error {
				return errors.New("disk full")
			},
		}

		result := app.UploadToPico(`{"name":"demo"}`)

		if result.Status != ResultStatusError {
			t.Fatalf("expected error status, got %q", result.Status)
		}
		if result.Code != "write_failed" {
			t.Fatalf("expected write_failed code, got %q", result.Code)
		}
		if !strings.Contains(result.Message, "disk full") {
			t.Fatalf("expected disk error in message, got %q", result.Message)
		}
	})
}

func TestLoadProjectReturnsStructuredResults(t *testing.T) {
	t.Run("success", func(t *testing.T) {
		tempDir := t.TempDir()
		projectPath := filepath.Join(tempDir, "loaded.lum")
		if err := writeTestLumArchive(projectPath, `{"name":"Loaded"}`, map[string][]byte{"audio/clip1.wav": []byte("RIFF")}); err != nil {
			t.Fatalf("failed to create test project: %v", err)
		}

		app := &App{
			openFileDialogFn: func(_ context.Context, _ runtime.OpenDialogOptions) (string, error) {
				return projectPath, nil
			},
		}
		result := app.LoadProject()

		if result.Status != ResultStatusOK {
			t.Fatalf("expected ok status, got %q", result.Status)
		}
		if result.Code != "loaded" {
			t.Fatalf("expected loaded code, got %q", result.Code)
		}
		if result.ProjectJson != `{"name":"Loaded"}` {
			t.Fatalf("unexpected project json: %q", result.ProjectJson)
		}
		if got := result.AudioFiles["clip1"]; !strings.HasPrefix(got, "data:audio/wav;base64,") {
			t.Fatalf("expected wav data URL, got %q", got)
		}
	})

	t.Run("cancelled", func(t *testing.T) {
		app := &App{
			openFileDialogFn: func(_ context.Context, _ runtime.OpenDialogOptions) (string, error) {
				return "", nil
			},
		}
		result := app.LoadProject()

		if result.Status != ResultStatusCancelled {
			t.Fatalf("expected cancelled status, got %q", result.Status)
		}
		if result.Code != "cancelled" {
			t.Fatalf("expected cancelled code, got %q", result.Code)
		}
	})
}

func TestLoadProjectReturnsStructuredErrors(t *testing.T) {
	t.Run("file too large", func(t *testing.T) {
		tempDir := t.TempDir()
		projectPath := filepath.Join(tempDir, "too-large.lum")
		if err := os.WriteFile(projectPath, nil, 0644); err != nil {
			t.Fatalf("failed to create placeholder file: %v", err)
		}
		if err := os.Truncate(projectPath, MaxZipFileSize+1); err != nil {
			t.Fatalf("failed to resize placeholder file: %v", err)
		}

		app := &App{
			openFileDialogFn: func(_ context.Context, _ runtime.OpenDialogOptions) (string, error) {
				return projectPath, nil
			},
		}
		result := app.LoadProject()

		if result.Status != ResultStatusError {
			t.Fatalf("expected error status, got %q", result.Status)
		}
		if result.Code != "file_too_large" {
			t.Fatalf("expected file_too_large code, got %q", result.Code)
		}
	})

	t.Run("too many files in archive", func(t *testing.T) {
		tempDir := t.TempDir()
		projectPath := filepath.Join(tempDir, "too-many-files.lum")
		if err := writeZipWithFileCount(projectPath, MaxFilesInZip+1); err != nil {
			t.Fatalf("failed to create crowded archive: %v", err)
		}

		app := &App{
			openFileDialogFn: func(_ context.Context, _ runtime.OpenDialogOptions) (string, error) {
				return projectPath, nil
			},
		}
		result := app.LoadProject()

		if result.Status != ResultStatusError {
			t.Fatalf("expected error status, got %q", result.Status)
		}
		if result.Code != "too_many_files" {
			t.Fatalf("expected too_many_files code, got %q", result.Code)
		}
	})
}

func writeTestLumArchive(path string, projectJSON string, files map[string][]byte) error {
	file, err := os.Create(path)
	if err != nil {
		return err
	}
	defer file.Close()

	writer := zip.NewWriter(file)

	projectFile, err := writer.Create("project.json")
	if err != nil {
		return err
	}
	if _, err := projectFile.Write([]byte(projectJSON)); err != nil {
		return err
	}

	for name, data := range files {
		entry, err := writer.Create(name)
		if err != nil {
			return err
		}
		if _, err := entry.Write(data); err != nil {
			return err
		}
	}

	return writer.Close()
}

func writeZipWithFileCount(path string, count int) error {
	file, err := os.Create(path)
	if err != nil {
		return err
	}
	defer file.Close()

	writer := zip.NewWriter(file)
	for i := 0; i < count; i++ {
		entry, err := writer.Create(fmt.Sprintf("entry_%03d.txt", i))
		if err != nil {
			return err
		}
		if _, err := entry.Write([]byte("x")); err != nil {
			return err
		}
	}

	return writer.Close()
}
