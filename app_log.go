package main

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	goruntime "runtime"
	"runtime/debug"
	"strings"
	"sync"
	"time"
)

const (
	logLimit   = 1 << 20  // The log starts over at this size and keeps one older copy.
	entryLimit = 16 << 10 // One entry can never fill the log.
	reportSize = 64 << 10 // Enough recent entries to paste into a report.
)

// errorLog keeps what went wrong in a file on this computer. Nothing is sent anywhere.
// The file is open only while writing, so another Studio window can write to it too.
type errorLog struct {
	mu  sync.Mutex
	dir string
}

func newErrorLog(config string) *errorLog {
	if config == "" {
		return &errorLog{}
	}
	return &errorLog{dir: filepath.Join(config, "Logs")}
}

func (l *errorLog) path(name string) string { return filepath.Join(l.dir, name) }

// open appends to a log file, first moving it aside once it is full.
func (l *errorLog) open(name string) (*os.File, error) {
	if err := os.MkdirAll(l.dir, 0700); err != nil {
		return nil, err
	}
	p := l.path(name)
	if fi, err := os.Stat(p); err == nil && fi.Size() > logLimit {
		_ = os.Rename(p, l.path("older-"+name))
	}
	return os.OpenFile(p, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
}

// write never fails loudly. A full disk must not turn one problem into two.
func (l *errorLog) write(message string) {
	if l == nil || l.dir == "" {
		return
	}
	message = strings.TrimSpace(strings.ToValidUTF8(message, "?"))
	if message == "" {
		return
	}
	if len(message) > entryLimit {
		message = strings.ToValidUTF8(message[:entryLimit], "") + "…"
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	f, err := l.open("studio.log")
	if err != nil {
		return
	}
	defer f.Close()
	fmt.Fprintf(f, "%s  %s  %s\n", time.Now().Format("2006-01-02 15:04:05"), Version, strings.ReplaceAll(message, "\n", "\n    "))
}

// catchCrashes has Go write its own report when the whole program stops.
func (l *errorLog) catchCrashes() {
	if l.dir == "" {
		return
	}
	f, err := l.open("crash.log")
	if err != nil {
		return
	}
	defer f.Close() // SetCrashOutput keeps its own handle.
	_ = debug.SetCrashOutput(f, debug.CrashOptions{})
}

func tail(path string, size int64) string {
	f, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer f.Close()
	if fi, err := f.Stat(); err == nil && fi.Size() > size {
		if _, err := f.Seek(-size, io.SeekEnd); err != nil {
			return ""
		}
	}
	b, err := io.ReadAll(io.LimitReader(f, size))
	if err != nil {
		return ""
	}
	return strings.TrimSpace(strings.ToValidUTF8(string(b), ""))
}

// The rest is the logger Wails uses. It reports panics in calls from the editor as errors.
func (l *errorLog) Print(string)         {}
func (l *errorLog) Trace(string)         {}
func (l *errorLog) Debug(string)         {}
func (l *errorLog) Info(string)          {}
func (l *errorLog) Warning(string)       {}
func (l *errorLog) Error(message string) { l.write(message) }
func (l *errorLog) Fatal(message string) { l.write(message); os.Exit(1) }

// LogError keeps a problem the editor ran into.
func (a *App) LogError(message string) { a.log.write(message) }

// ErrorReport is the recent part of the log, for a person to read or copy. Empty when nothing went wrong.
func (a *App) ErrorReport() string {
	if a.log == nil || a.log.dir == "" {
		return ""
	}
	a.log.mu.Lock()
	defer a.log.mu.Unlock()
	parts := []string{}
	for _, name := range []string{"studio.log", "crash.log"} {
		if text := tail(a.log.path(name), reportSize); text != "" {
			parts = append(parts, text)
		}
	}
	if len(parts) == 0 {
		return ""
	}
	return fmt.Sprintf("PicoLume Studio %s on %s/%s\n\n%s", Version, goruntime.GOOS, goruntime.GOARCH, strings.Join(parts, "\n\n"))
}
