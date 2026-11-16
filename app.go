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
	"sync"
	"sync/atomic"

	"PicoLume/bingen"
	"PicoLume/logger"

	"github.com/wailsapp/wails/v2/pkg/runtime"
	"go.bug.st/serial"
)

// App struct
type App struct {
	ctx                   context.Context
	dirty                 atomic.Bool
	portEnum              PortEnumerator
	portOpener            PortOpener
	drives                DriveScanner
	saveFileDialogFn      func(context.Context, runtime.SaveDialogOptions) (string, error)
	openFileDialogFn      func(context.Context, runtime.OpenDialogOptions) (string, error)
	openDirectoryDialogFn func(context.Context, runtime.OpenDialogOptions) (string, error)
	messageDialogFn       func(context.Context, runtime.MessageDialogOptions) (string, error)
	generateBinaryFn      func(string) ([]byte, int, error)
	writeBinaryFn         func(string, []byte) error
	serialResetFn         func([]string, PortEnumerator, PortOpener, func(string), func(string, string)) SerialResetResult

	// serialMu is held while an upload resets receivers over serial, so the
	// status poll never opens a port at the same moment.
	serialMu  sync.Mutex
	lockProbe portLockProbe
}

// portLockProbe remembers the last "is this serial port held by another
// application?" check, so the status poll does not reopen the port each time.
type portLockProbe struct {
	mu     sync.Mutex
	port   string
	locked bool
}

// NewApp creates a new App application struct
func NewApp() *App {
	return &App{
		portEnum:              realPortEnumerator{},
		portOpener:            realPortOpener{},
		drives:                realDriveScanner{},
		saveFileDialogFn:      runtime.SaveFileDialog,
		openFileDialogFn:      runtime.OpenFileDialog,
		openDirectoryDialogFn: runtime.OpenDirectoryDialog,
		messageDialogFn:       runtime.MessageDialog,
		generateBinaryFn:      generateBinaryBytes,
		writeBinaryFn:         writeBinaryToUSBDrive,
		serialResetFn:         trySerialReset,
	}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
}

// SetDirty lets the frontend report whether there are unsaved changes so
// beforeClose can prompt before quitting.
func (a *App) SetDirty(dirty bool) {
	a.dirty.Store(dirty)
}

// beforeClose is wired to Wails OnBeforeClose. Returning true prevents the
// application from closing.
func (a *App) beforeClose(ctx context.Context) bool {
	if !a.dirty.Load() {
		return false
	}
	choice, err := a.messageDialog(runtime.MessageDialogOptions{
		Type:          runtime.QuestionDialog,
		Title:         "Unsaved Changes",
		Message:       "You have unsaved changes. Quit anyway?",
		Buttons:       []string{"Yes", "No"},
		DefaultButton: "No",
	})
	if err != nil {
		logger.Warn("beforeClose: message dialog failed: %v", err)
		return false
	}
	return choice != "Yes"
}

func (a *App) saveFileDialog(options runtime.SaveDialogOptions) (string, error) {
	if a != nil && a.saveFileDialogFn != nil {
		return a.saveFileDialogFn(a.ctx, options)
	}
	return runtime.SaveFileDialog(a.ctx, options)
}

func (a *App) openFileDialog(options runtime.OpenDialogOptions) (string, error) {
	if a != nil && a.openFileDialogFn != nil {
		return a.openFileDialogFn(a.ctx, options)
	}
	return runtime.OpenFileDialog(a.ctx, options)
}

func (a *App) openDirectoryDialog(options runtime.OpenDialogOptions) (string, error) {
	if a != nil && a.openDirectoryDialogFn != nil {
		return a.openDirectoryDialogFn(a.ctx, options)
	}
	return runtime.OpenDirectoryDialog(a.ctx, options)
}

func (a *App) messageDialog(options runtime.MessageDialogOptions) (string, error) {
	if a != nil && a.messageDialogFn != nil {
		return a.messageDialogFn(a.ctx, options)
	}
	return runtime.MessageDialog(a.ctx, options)
}

func (a *App) generateBinary(projectJSON string) ([]byte, int, error) {
	if a != nil && a.generateBinaryFn != nil {
		return a.generateBinaryFn(projectJSON)
	}
	return generateBinaryBytes(projectJSON)
}

func (a *App) writeBinary(targetDrive string, data []byte) error {
	if a != nil && a.writeBinaryFn != nil {
		return a.writeBinaryFn(targetDrive, data)
	}
	return writeBinaryToUSBDrive(targetDrive, data)
}

func (a *App) serialReset(targetDrives []string) SerialResetResult {
	if a != nil && a.serialResetFn != nil {
		return a.serialResetFn(targetDrives, a.portEnum, a.portOpener, a.emitUploadStatus, a.emitUploadManualEject)
	}
	return trySerialReset(targetDrives, a.portEnum, a.portOpener, a.emitUploadStatus, a.emitUploadManualEject)
}

func (a *App) emitUploadStatus(message string) {
	if a == nil || a.ctx == nil || message == "" {
		return
	}
	runtime.EventsEmit(a.ctx, "upload:status", message)
}

type UploadManualEject struct {
	Drive  string `json:"drive"`  // e.g. "E:/"
	Reason string `json:"reason"` // human-readable reason why manual action is needed
}

func (a *App) emitUploadManualEject(drive, reason string) {
	if a == nil || a.ctx == nil {
		return
	}
	runtime.EventsEmit(a.ctx, "upload:manual-eject", UploadManualEject{
		Drive:  drive,
		Reason: reason,
	})
}

// ==========================================================
// BINARY GENERATION (uses shared bingen package)
// ==========================================================

// generateBinaryBytes wraps the shared bingen package for binary generation.
// This ensures consistency between the Go backend, WASM, and any other consumers.
func generateBinaryBytes(projectJSON string) ([]byte, int, error) {
	result, err := bingen.GenerateFromJSON(projectJSON)
	if err != nil {
		return nil, 0, err
	}
	return result.Bytes, result.EventCount, nil
}

// ==========================================================
// EXPOSED FUNCTIONS
// ==========================================================

func (a *App) RequestSavePath() string {
	filename, err := a.saveFileDialog(runtime.SaveDialogOptions{
		DefaultFilename: "myshow.lum",
		Title:           "Save Project",
		Filters: []runtime.FileFilter{
			{DisplayName: "PicoLume Project (*.lum)", Pattern: "*.lum"},
		},
	})

	if err != nil {
		return ""
	}
	return filename
}

func (a *App) SaveProjectToPath(path string, projectJson string, audioFiles map[string]string) OperationResult {
	return a.SaveProjectKeepingAudio(path, projectJson, audioFiles, nil)
}

// SaveProjectKeepingAudio saves like SaveProjectToPath, but the audio named in
// keepAudioIDs is taken from the project file already at path instead of being
// sent again. Audio is by far the largest part of a project and rarely
// changes, so this keeps repeated saves (auto-save) from pushing every audio
// file across the bridge as base64 and recompressing it each time.
//
// If the file at path is missing, unreadable, or lacks one of the kept ids,
// nothing is written and the result code is "audio_missing"; the caller should
// save again with the full audio.
func (a *App) SaveProjectKeepingAudio(path string, projectJson string, audioFiles map[string]string, keepAudioIDs []string) OperationResult {
	// Validate and sanitize path to prevent directory traversal
	safePath, err := validateSavePath(path, []string{".lum"})
	if err != nil {
		return errorResult("invalid_path", "Error: Invalid path - "+err.Error())
	}

	// Build the archive in a temp file and rename it over the target only once
	// it is complete, so a failed or interrupted save (including auto-save)
	// never damages the project already on disk.
	err = writeFileAtomic(safePath, func(w io.Writer) error {
		var kept []*zip.File
		if len(keepAudioIDs) > 0 {
			// Closed when this function returns, which is before the temp
			// file is renamed over safePath (Windows cannot replace an open file).
			existing, err := zip.OpenReader(safePath)
			if err != nil {
				return &saveError{code: "audio_missing", message: "Could not reuse audio from the existing project file", err: err}
			}
			defer existing.Close()

			kept, err = findKeptAudio(existing.File, keepAudioIDs, audioFiles)
			if err != nil {
				return &saveError{code: "audio_missing", message: "Could not reuse audio from the existing project file", err: err}
			}
		}
		return writeProjectArchive(w, projectJson, audioFiles, kept)
	})
	if err != nil {
		logger.Warn("SaveProject: %v", err)
		var saveErr *saveError
		if errors.As(err, &saveErr) {
			return errorResult(saveErr.code, saveErr.message+": "+saveErr.err.Error())
		}
		return errorResult("write_failed", "Error saving file: "+err.Error())
	}

	return okResult("saved", "Saved")
}

// saveError carries the result code and user-facing message for a save failure.
type saveError struct {
	code    string
	message string
	err     error
}

func (e *saveError) Error() string { return e.message + ": " + e.err.Error() }
func (e *saveError) Unwrap() error { return e.err }

// writeFileAtomic writes a file by creating a temp file next to target,
// syncing it, and renaming it into place. If anything fails, target is left
// exactly as it was and the temp file is removed.
func writeFileAtomic(target string, write func(io.Writer) error) (err error) {
	tmp, err := os.CreateTemp(filepath.Dir(target), filepath.Base(target)+".*.tmp")
	if err != nil {
		return &saveError{code: "create_failed", message: "Error creating file", err: err}
	}
	tmpPath := tmp.Name()
	closed := false
	defer func() {
		if err != nil {
			if !closed {
				_ = tmp.Close()
			}
			_ = os.Remove(tmpPath)
		}
	}()

	if err = write(tmp); err != nil {
		return err
	}
	if err = tmp.Sync(); err != nil {
		return err
	}
	closed = true
	if err = tmp.Close(); err != nil {
		return err
	}

	// CreateTemp makes the file owner-only; keep the existing file's
	// permissions, or the usual 0644 for a new file.
	mode := os.FileMode(0644)
	if info, statErr := os.Stat(target); statErr == nil {
		mode = info.Mode().Perm()
	}
	if err = os.Chmod(tmpPath, mode); err != nil {
		return err
	}

	return os.Rename(tmpPath, target)
}

// writeProjectArchive writes the .lum zip (project.json plus audio files) to w.
// Any failure aborts the save: a project saved without one of its audio files
// would silently replace a good file with an incomplete one.
//
// kept holds audio entries from the previous version of the file; they are
// copied across as they are, without being decompressed or recompressed.
func writeProjectArchive(w io.Writer, projectJson string, audioFiles map[string]string, kept []*zip.File) error {
	zipWriter := zip.NewWriter(w)

	f, err := zipWriter.Create("project.json")
	if err != nil {
		return &saveError{code: "zip_entry_failed", message: "Error writing project.json", err: err}
	}
	if _, err = f.Write([]byte(projectJson)); err != nil {
		return &saveError{code: "write_failed", message: "Error writing JSON data", err: err}
	}

	// Sorted so the archive layout and any error are deterministic.
	ids := make([]string, 0, len(audioFiles))
	for id := range audioFiles {
		ids = append(ids, id)
	}
	sort.Strings(ids)

	for _, id := range ids {
		ext, decoded, err := decodeAudioDataURL(audioFiles[id])
		if err != nil {
			return &saveError{
				code:    "audio_failed",
				message: fmt.Sprintf("Not saved: audio file %s could not be written", id),
				err:     err,
			}
		}

		zipPath := fmt.Sprintf("audio/%s.%s", id, ext)
		f, err := zipWriter.Create(zipPath)
		if err != nil {
			return &saveError{code: "zip_entry_failed", message: "Error writing " + zipPath, err: err}
		}
		if _, err := f.Write(decoded); err != nil {
			return &saveError{code: "write_failed", message: "Error writing " + zipPath, err: err}
		}
	}

	for _, entry := range kept {
		if err := zipWriter.Copy(entry); err != nil {
			return &saveError{code: "write_failed", message: "Error copying " + entry.Name, err: err}
		}
	}

	// Close writes the zip's central directory; without it the file is unreadable.
	if err := zipWriter.Close(); err != nil {
		return &saveError{code: "write_failed", message: "Error finishing project file", err: err}
	}
	return nil
}

// audioEntryID returns the audio id for a project archive entry such as
// "audio/audio_123.mp3", or "" if the entry is not an audio file. It uses the
// same rule as LoadProject: the id is the file name up to its first dot.
func audioEntryID(entryName string) string {
	if !strings.HasPrefix(entryName, "audio/") {
		return ""
	}
	base := entryName[strings.LastIndex(entryName, "/")+1:]
	dot := strings.Index(base, ".")
	if dot <= 0 {
		return ""
	}
	return base[:dot]
}

// findKeptAudio returns the archive entries for the audio ids to keep, in id
// order. An id that is also being sent fresh in audioFiles is skipped (the new
// data wins). It is an error if a kept id is not in the archive.
func findKeptAudio(entries []*zip.File, keepAudioIDs []string, audioFiles map[string]string) ([]*zip.File, error) {
	byID := make(map[string]*zip.File)
	for _, entry := range entries {
		if entry.FileInfo().IsDir() {
			continue
		}
		if id := audioEntryID(entry.Name); id != "" {
			if _, seen := byID[id]; !seen {
				byID[id] = entry
			}
		}
	}

	ids := append([]string(nil), keepAudioIDs...)
	sort.Strings(ids)

	var kept []*zip.File
	for i, id := range ids {
		if i > 0 && id == ids[i-1] {
			continue
		}
		if _, sentFresh := audioFiles[id]; sentFresh {
			continue
		}
		entry, found := byID[id]
		if !found {
			return nil, fmt.Errorf("audio %s is not in the existing file", id)
		}
		kept = append(kept, entry)
	}
	return kept, nil
}

// decodeAudioDataURL splits a "data:<mime>;base64,<data>" URL into the file
// extension for its MIME type and the decoded bytes.
func decodeAudioDataURL(dataUrl string) (ext string, data []byte, err error) {
	parts := strings.Split(dataUrl, ",")
	if len(parts) != 2 {
		return "", nil, errors.New("malformed data URL")
	}

	mimeSection := parts[0]
	colonIdx := strings.Index(mimeSection, ":")
	if colonIdx == -1 || colonIdx >= len(mimeSection)-1 {
		return "", nil, errors.New("invalid MIME format")
	}
	mime := mimeSection[colonIdx+1:]
	if semiIdx := strings.Index(mime, ";"); semiIdx != -1 {
		mime = mime[:semiIdx]
	}

	data, err = base64.StdEncoding.DecodeString(parts[1])
	if err != nil {
		return "", nil, fmt.Errorf("could not decode audio data: %w", err)
	}
	return audioExtForMime(mime), data, nil
}

// SaveBinaryData saves pre-generated binary data (base64 encoded) using native file dialog.
// Binary generation is now handled in JavaScript for consistency.
func (a *App) SaveBinaryData(base64Data string) OperationResult {
	data, err := base64.StdEncoding.DecodeString(base64Data)
	if err != nil {
		return errorResult("decode_failed", "Error decoding binary data: "+err.Error())
	}

	filename, err := a.saveFileDialog(runtime.SaveDialogOptions{
		DefaultFilename: "show.bin",
		Title:           "Export Show Binary",
		Filters: []runtime.FileFilter{
			{DisplayName: "Binary Files (*.bin)", Pattern: "*.bin"},
		},
	})

	if err != nil || filename == "" {
		return cancelledResult("cancelled", "Cancelled")
	}

	err = os.WriteFile(filename, data, 0644)
	if err != nil {
		return errorResult("save_failed", "Error saving file: "+err.Error())
	}

	return okResult("saved", "OK")
}

// UploadToPico: Writes file and resets via Native Serial
func (a *App) UploadToPico(projectJson string) OperationResult {
	// 1. Generate binary
	a.emitUploadStatus("Generating show.bin...")
	data, count, err := a.generateBinary(projectJson)
	if err != nil {
		return errorResult("generate_failed", "Error generating binary: "+err.Error())
	}

	// 2. Find every receiver in USB upload mode
	a.emitUploadStatus("Looking for PicoLume USB drives...")
	var targetDrives []string
	for _, result := range a.drives.FindPicoUSBDrives() {
		if result.Mode == "USB" {
			targetDrives = append(targetDrives, result.Drive)
		}
	}

	if len(targetDrives) == 0 {
		a.emitUploadStatus("Select the PicoLume USB drive...")
		dir, derr := a.openDirectoryDialog(runtime.OpenDialogOptions{
			Title: "Select PicoLume USB Drive (USB MODE)",
		})
		if derr != nil || dir == "" {
			return errorResult("pico_not_found", "No Pico found. (Hold CONFIG btn while plugging in?)")
		}
		targetDrives = append(targetDrives, dir)
	}

	// 3. Write the show to every drive and read each one back
	var failures []string
	for i, drive := range targetDrives {
		if len(targetDrives) == 1 {
			a.emitUploadStatus(fmt.Sprintf("Uploading show.bin to %s...", drive))
		} else {
			a.emitUploadStatus(fmt.Sprintf("Uploading show.bin to %s (%d of %d)...", drive, i+1, len(targetDrives)))
		}
		if err := a.writeBinary(drive, data); err != nil {
			logger.Warn("UploadToPico: write to %s failed: %v", drive, err)
			failures = append(failures, err.Error())
		}
	}

	// If any receiver did not get the show, do not reload any of them. The
	// drives stay mounted, so the upload can simply be run again.
	if len(failures) > 0 {
		message := strings.Join(failures, "; ")
		if len(targetDrives) > 1 {
			message = fmt.Sprintf("Upload failed on %d of %d receivers: %s. No receivers were reloaded; fix the problem and upload again.",
				len(failures), len(targetDrives), message)
		}
		return errorResult("write_failed", message)
	}

	// 4. Ask every receiver to reload
	a.serialMu.Lock()
	result := a.serialReset(targetDrives)
	a.serialMu.Unlock()

	receivers := "1 receiver"
	if len(targetDrives) > 1 {
		receivers = fmt.Sprintf("%d receivers", len(targetDrives))
	}
	if result.Success {
		reloading := "It is reloading."
		if len(targetDrives) > 1 {
			reloading = "They are reloading."
		}
		return okResult("uploaded", fmt.Sprintf("Success! Uploaded %d events to %s. %s", count, receivers, reloading))
	}

	// 5. Handle reset failure
	driveList := strings.Join(targetDrives, ", ")
	if result.LockedPort != "" {
		a.emitUploadManualEject(driveList, fmt.Sprintf("PORT_LOCKED:%s", result.LockedPort))
	} else {
		a.emitUploadManualEject(driveList, "RESET_FAILED")
	}
	a.emitUploadStatus("Auto-reset failed; please safely eject the drives before unplugging.")
	return warningResult("manual_eject_required", fmt.Sprintf("Success! Uploaded %d events to %s (%s). Manual eject required.", count, receivers, driveList))
}

type PicoConnectionStatus struct {
	Connected        bool     `json:"connected"`
	Mode             string   `json:"mode"`             // "USB", "BOOTLOADER", "SERIAL", "USB+SERIAL", "NONE"
	USBDrive         string   `json:"usbDrive"`         // e.g. "E:/"
	UploadDrives     []string `json:"uploadDrives"`     // every drive an upload would write to
	SerialPort       string   `json:"serialPort"`       // e.g. "COM5"
	SerialPortLocked bool     `json:"serialPortLocked"` // true if port is held by another application
}

// GetPicoConnectionStatus provides lightweight device presence info for the status bar.
func (a *App) GetPicoConnectionStatus() PicoConnectionStatus {
	status := PicoConnectionStatus{
		Connected:    false,
		Mode:         "NONE",
		USBDrive:     "",
		UploadDrives: []string{},
		SerialPort:   "",
	}

	// USB drive scan.
	if drives := a.drives.FindPicoUSBDrives(); len(drives) > 0 {
		first := drives[0]
		status.USBDrive = first.Drive
		status.Mode = first.Mode
		status.Connected = true
		for _, drive := range drives {
			if drive.Mode == "USB" {
				status.UploadDrives = append(status.UploadDrives, drive.Drive)
			}
		}
	}

	// Serial port scan (for reset + normal run mode).
	if ports, err := a.portEnum.GetDetailedPortsList(); err == nil {
		for _, port := range ports {
			if !isPicoLikeUSBSerialPort(port) {
				continue
			}
			status.SerialPort = port.Name
			status.Connected = true
			if status.Mode == "NONE" {
				status.Mode = "SERIAL"
			} else if status.Mode == "USB" {
				status.Mode = "USB+SERIAL"
			}
			break
		}
	}

	status.SerialPortLocked = a.serialPortLocked(status.SerialPort)
	return status
}

// serialPortLocked reports whether another application holds the serial port.
//
// The only way to find out is to open the port, and the status bar asks every
// second or two. Opening a free port that often gets in the way of other
// serial tools and of Studio's own reset after an upload, so the answer is
// remembered instead:
//   - a port is opened once when it first appears;
//   - a port found locked is tried again on later calls, which is harmless
//     while it stays locked and notices when the other application lets go;
//   - a port found free is not opened again until it is unplugged and returns.
//
// A port that another application grabs later is therefore not flagged here;
// the upload itself still detects and reports that.
func (a *App) serialPortLocked(portName string) bool {
	probe := &a.lockProbe
	probe.mu.Lock()
	defer probe.mu.Unlock()

	if portName == "" {
		probe.port, probe.locked = "", false
		return false
	}
	if probe.port == portName && !probe.locked {
		return false
	}

	// An upload is resetting receivers over serial right now: stay off the
	// ports and report what was last known.
	if !a.serialMu.TryLock() {
		return probe.port == portName && probe.locked
	}
	defer a.serialMu.Unlock()

	locked := false
	s, err := a.portOpener.Open(portName, &serial.Mode{BaudRate: 115200})
	if err != nil {
		locked = isPortLockedError(err)
	} else {
		_ = s.Close()
	}

	probe.port, probe.locked = portName, locked
	return locked
}

func (a *App) LoadProject() LoadResponse {
	filename, err := a.openFileDialog(runtime.OpenDialogOptions{
		Title: "Open Project",
		Filters: []runtime.FileFilter{
			{DisplayName: "PicoLume Project (*.lum)", Pattern: "*.lum"},
		},
	})

	if err != nil || filename == "" {
		return newLoadResponse(ResultStatusCancelled, "cancelled", "Load cancelled")
	}

	// Security: Check zip file size before opening
	fileInfo, err := os.Stat(filename)
	if err != nil {
		return newLoadResponse(ResultStatusError, "stat_failed", "Failed to stat file: "+err.Error())
	}
	if fileInfo.Size() > MaxZipFileSize {
		return newLoadResponse(ResultStatusError, "file_too_large", fmt.Sprintf("Project file too large (max %dMB)", MaxZipFileSize/(1024*1024)))
	}

	r, err := zip.OpenReader(filename)
	if err != nil {
		return newLoadResponse(ResultStatusError, "zip_open_failed", "Failed to open zip: "+err.Error())
	}
	defer r.Close()

	// Security: Check file count to prevent zip bombs
	if len(r.File) > MaxFilesInZip {
		return newLoadResponse(ResultStatusError, "too_many_files", fmt.Sprintf("Too many files in archive (max %d)", MaxFilesInZip))
	}

	response := LoadResponse{
		Status:     ResultStatusOK,
		Code:       "loaded",
		Message:    "Loaded",
		AudioFiles: make(map[string]string),
		FilePath:   filename,
	}

	var totalExtracted uint64 = 0

	for _, f := range r.File {
		// Security: Skip directories
		if f.FileInfo().IsDir() {
			continue
		}

		// Security: Check uncompressed size before reading
		uncompressedSize := f.UncompressedSize64
		isProjectJson := f.Name == "project.json"
		isAudioFile := strings.HasPrefix(f.Name, "audio/")

		// Apply appropriate size limits based on file type
		if isProjectJson && uncompressedSize > MaxProjectJsonSize {
			return newLoadResponse(ResultStatusError, "project_too_large", fmt.Sprintf("project.json too large (max %dMB)", MaxProjectJsonSize/(1024*1024)))
		}
		if isAudioFile && uncompressedSize > MaxAudioFileSize {
			return newLoadResponse(ResultStatusError, "audio_too_large", fmt.Sprintf("Audio file too large (max %dMB)", MaxAudioFileSize/(1024*1024)))
		}

		// Security: Check total extracted size
		if totalExtracted+uncompressedSize > MaxTotalExtractedSize {
			return newLoadResponse(ResultStatusError, "extract_limit_exceeded", fmt.Sprintf("Total extracted size exceeds limit (max %dMB)", MaxTotalExtractedSize/(1024*1024)))
		}

		// Only process known file types
		if !isProjectJson && !isAudioFile {
			continue
		}

		rc, err := f.Open()
		if err != nil {
			logger.Warn("LoadProject: Failed to open zip entry %s: %v", f.Name, err)
			continue
		}

		// Security: Use LimitReader to enforce size limit during read
		var maxSize int64
		if isProjectJson {
			maxSize = MaxProjectJsonSize
		} else {
			maxSize = MaxAudioFileSize
		}
		limitedReader := io.LimitReader(rc, maxSize+1) // +1 to detect overflow

		content, err := io.ReadAll(limitedReader)
		rc.Close()

		if err != nil {
			logger.Warn("LoadProject: Failed to read zip entry %s: %v", f.Name, err)
			continue
		}

		// Security: Verify we didn't exceed the limit
		if int64(len(content)) > maxSize {
			return newLoadResponse(ResultStatusError, "extract_limit_exceeded", "File exceeded size limit during extraction")
		}

		totalExtracted += uint64(len(content))

		if isProjectJson {
			response.ProjectJson = string(content)
			logger.Info("LoadProject: Loaded project.json (%d bytes)", len(content))
		} else if isAudioFile {
			nameParts := strings.Split(f.Name, "/")
			fileName := nameParts[len(nameParts)-1]
			fileParts := strings.Split(fileName, ".")
			if len(fileParts) < 2 {
				logger.Warn("LoadProject: Skipping malformed audio filename: %s", f.Name)
				continue
			}
			id := fileParts[0]
			ext := fileParts[len(fileParts)-1]

			mime := mimeForAudioExt(ext)

			b64 := base64.StdEncoding.EncodeToString(content)
			response.AudioFiles[id] = fmt.Sprintf("data:%s;base64,%s", mime, b64)
			logger.Debug("LoadProject: Loaded audio file %s (%d bytes)", id, len(content))
		}
	}

	logger.Info("LoadProject: Successfully loaded project with %d audio files from %s", len(response.AudioFiles), filename)
	return response
}
