package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// videoFile is the video being made. The editor encodes it and sends it here in pieces,
// so its size is not limited by memory. It takes the chosen name only when it is complete.
type videoFile struct {
	mu   sync.Mutex
	tmp  *os.File
	path string
}

func (v *videoFile) start(p string) error {
	v.mu.Lock()
	defer v.mu.Unlock()
	v.drop()
	tmp, err := os.CreateTemp(filepath.Dir(p), ".lum-*.tmp")
	if err != nil {
		return err
	}
	v.tmp, v.path = tmp, p
	return nil
}

var errNoVideo = errors.New("no video is being made")

func (v *videoFile) write(position int64, data []byte) error {
	v.mu.Lock()
	defer v.mu.Unlock()
	if v.tmp == nil {
		return errNoVideo
	}
	_, err := v.tmp.WriteAt(data, position)
	return err
}

func (v *videoFile) finish() error {
	v.mu.Lock()
	defer v.mu.Unlock()
	if v.tmp == nil {
		return errNoVideo
	}
	name := v.tmp.Name()
	err := v.tmp.Sync()
	if closed := v.tmp.Close(); err == nil {
		err = closed
	}
	v.tmp = nil
	if err == nil {
		err = os.Rename(name, v.path)
	}
	if err != nil {
		os.Remove(name)
	}
	return err
}

func (v *videoFile) cancel() {
	v.mu.Lock()
	defer v.mu.Unlock()
	v.drop()
}

// drop removes an unfinished video. The caller holds the lock.
func (v *videoFile) drop() {
	if v.tmp == nil {
		return
	}
	v.tmp.Close()
	os.Remove(v.tmp.Name())
	v.tmp = nil
}

// VideoStart asks where to save a video. Returns "" when cancelled.
func (a *App) VideoStart(name string) (string, error) {
	p, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title: "Save video", DefaultFilename: filepath.Base(name),
		Filters: []runtime.FileFilter{{DisplayName: "Video (*.mp4)", Pattern: "*.mp4"}},
	})
	if err != nil || p == "" {
		return "", err
	}
	if !strings.EqualFold(filepath.Ext(p), ".mp4") {
		p += ".mp4"
	}
	if err := a.video.start(p); err != nil {
		return "", fmt.Errorf("could not save %s: %w", filepath.Base(p), err)
	}
	return p, nil
}

// VideoWrite stores one piece of the video at its place in the file.
func (a *App) VideoWrite(position int64, data []byte) error {
	if err := a.video.write(position, data); err != nil {
		return fmt.Errorf("could not save the video: %w", err)
	}
	return nil
}

// VideoFinish puts the complete video in place of any earlier one.
func (a *App) VideoFinish() error {
	if err := a.video.finish(); err != nil {
		return fmt.Errorf("could not save the video: %w", err)
	}
	return nil
}

// VideoCancel removes an unfinished video.
func (a *App) VideoCancel() { a.video.cancel() }

func (a *App) shutdown(context.Context) { a.video.cancel() }
