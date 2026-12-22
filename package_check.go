package main

import (
	"archive/zip"
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"time"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// PackageProbe is only bound in the isolated --self-test process.
type PackageProbe struct {
	app      *App
	project  string
	finished chan string
	helper   *exec.Cmd
	ask      io.WriteCloser
	answers  *bufio.Reader
}

// AskHelper launches the helper the way an AI app does and exchanges one line with it.
func (p *PackageProbe) AskHelper(line string) (string, error) {
	if p.helper == nil {
		command, err := p.app.AccessCommand()
		if err != nil {
			return "", err
		}
		cmd := exec.Command(command[0], command[1:]...)
		in, err := cmd.StdinPipe()
		if err != nil {
			return "", err
		}
		out, err := cmd.StdoutPipe()
		if err != nil {
			return "", err
		}
		if err := cmd.Start(); err != nil {
			return "", err
		}
		p.helper, p.ask, p.answers = cmd, in, bufio.NewReader(out)
	}
	if _, err := io.WriteString(p.ask, line+"\n"); err != nil {
		return "", err
	}
	return p.answers.ReadString('\n')
}

// closeHelper ends its input, as a closing AI app does, and expects it to leave by itself.
func (p *PackageProbe) closeHelper() error {
	if p.helper == nil {
		return nil
	}
	p.ask.Close()
	left := make(chan error, 1)
	go func() { left <- p.helper.Wait() }()
	select {
	case err := <-left:
		return err
	case <-time.After(5 * time.Second):
		_ = p.helper.Process.Kill()
		return errors.New("the AI helper did not close")
	}
}

func (p *PackageProbe) ProjectPath() string { return p.project }
func (p *PackageProbe) CheckRehearsal(bundle Rehearsal) error {
	path := p.project + ".zip"
	if err := p.app.writeRehearsal(path, bundle); err != nil {
		return err
	}
	archive, err := zip.OpenReader(path)
	if err != nil {
		return err
	}
	defer archive.Close()
	if len(archive.File) != 3 {
		return errors.New("incomplete rehearsal ZIP")
	}
	for _, name := range []string{"Project.lum", "show.bin", "Run sheet.html"} {
		f, err := archive.Open(name)
		if err != nil {
			return err
		}
		f.Close()
	}
	p.app.filesMu.Lock()
	p.app.launchFile = path
	p.app.filesMu.Unlock()
	return nil
}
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
	app.accessSuffix = fmt.Sprintf("check-%d", os.Getpid())
	probe := &PackageProbe{app: app, project: filepath.Join(dir, "Test show.lum"), finished: make(chan string, 1)}
	opts := studioOptions(app)
	opts.StartHidden = true
	opts.OnBeforeClose = nil
	opts.Windows.WebviewUserDataPath = filepath.Join(dir, "WebView")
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
	if closeErr := probe.closeHelper(); err == nil {
		err = closeErr
	}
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
