package main

import (
	"context"
	"errors"
	"fmt"
	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
	"github.com/wailsapp/wails/v2/pkg/runtime"
	"os"
	"path/filepath"
	"time"
)

// PackageProbe is only bound in the isolated --self-test process.
type PackageProbe struct {
	project  string
	finished chan string
}

func (p *PackageProbe) ProjectPath() string { return p.project }
func (p *PackageProbe) Finish(message string) {
	select {
	case p.finished <- message:
	default:
	}
}

func checkPackage() error {
	dir, err := os.MkdirTemp("", "picolume-test-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	app := newAppAt(dir)
	probe := &PackageProbe{filepath.Join(dir, "Test show.lum"), make(chan string, 1)}
	opts := studioOptions(app)
	opts.StartHidden = true
	opts.OnBeforeClose = nil
	opts.Windows = &windows.Options{WebviewUserDataPath: filepath.Join(dir, "WebView")}
	opts.Bind = append(opts.Bind, probe)
	result := make(chan string, 1)
	opts.OnStartup = func(ctx context.Context) {
		app.startup(ctx)
		go func() {
			select {
			case msg := <-probe.finished:
				result <- msg
			case <-time.After(45 * time.Second):
				result <- "Timed out waiting for the embedded editor"
			}
			runtime.Quit(ctx)
		}()
	}
	err = wails.Run(opts)
	if err == nil {
		select {
		case msg := <-result:
			if msg != "" {
				err = errors.New(msg)
			}
		default:
			err = errors.New("the editor closed before completing its checks")
		}
	}
	// The verification script runs a fresh extraction and reads this one result.
	name := fmt.Sprintf("studio-check-%d.txt", os.Getpid())
	file, openErr := os.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if openErr != nil {
		return openErr
	}
	defer file.Close()
	if err != nil {
		fmt.Fprintln(file, err)
		return err
	}
	_, err = fmt.Fprintln(file, "PASS", Version)
	return err
}
