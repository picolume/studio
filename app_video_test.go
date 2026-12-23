package main

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestVideoAppearsOnlyWhenComplete(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "Show.mp4")
	if err := os.WriteFile(p, []byte("earlier"), 0o600); err != nil {
		t.Fatal(err)
	}
	read := func() string {
		b, err := os.ReadFile(p)
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	alone := func() {
		t.Helper()
		if found, _ := os.ReadDir(dir); len(found) != 1 {
			t.Fatal(found)
		}
	}
	a := &App{}
	for _, err := range []error{a.VideoWrite(0, []byte("x")), a.VideoFinish()} {
		if !errors.Is(err, errNoVideo) {
			t.Fatal(err)
		}
	}
	if err := a.video.start(p); err != nil {
		t.Fatal(err)
	}
	// The index at the front is written last.
	for _, part := range []struct {
		at   int64
		text string
	}{{0, "....."}, {5, "frames"}, {0, "index"}} {
		if err := a.VideoWrite(part.at, []byte(part.text)); err != nil {
			t.Fatal(err)
		}
	}
	if read() != "earlier" {
		t.Fatal("replaced the earlier video too soon")
	}
	if err := a.VideoFinish(); err != nil || read() != "indexframes" {
		t.Fatal(err, read())
	}
	alone()

	// Stopping, starting again and closing Studio all leave the finished video alone.
	for _, end := range []func(){a.VideoCancel, func() { a.shutdown(nil) }, func() { _ = a.video.start(p); a.VideoCancel() }} {
		if err := a.video.start(p); err != nil {
			t.Fatal(err)
		}
		if err := a.VideoWrite(0, []byte("half")); err != nil {
			t.Fatal(err)
		}
		end()
		if read() != "indexframes" {
			t.Fatal(read())
		}
		alone()
	}
	if err := a.video.start(filepath.Join(dir, "missing", "Show.mp4")); err == nil {
		t.Fatal("made a video in a folder that is not there")
	}
}
