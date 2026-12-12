package main

import (
	"archive/zip"
	"errors"
	"fmt"
	"github.com/picolume/studio/internal/device"
	"github.com/picolume/studio/internal/lumfile"
	"github.com/picolume/studio/internal/showbin"
	"github.com/wailsapp/wails/v2/pkg/runtime"
	"io"
	"path/filepath"
	"strings"
)

type Rehearsal struct {
	Name     string       `json:"name"`
	Manifest string       `json:"manifest"`
	Wire     showbin.Show `json:"wire"`
	Sheet    string       `json:"sheet"`
	Hash     string       `json:"hash"`
}

func (a *App) ExportRehearsal(bundle Rehearsal) (string, error) {
	p, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title: "Save rehearsal ZIP", DefaultFilename: filepath.Base(bundle.Name),
		Filters: []runtime.FileFilter{{DisplayName: "Rehearsal ZIP (*.zip)", Pattern: "*.zip"}},
	})
	if err != nil || p == "" {
		return "", err
	}
	if !strings.EqualFold(filepath.Ext(p), ".zip") {
		p += ".zip"
	}
	if err = a.writeRehearsal(p, bundle); err != nil {
		return "", fmt.Errorf("could not save rehearsal ZIP: %w", err)
	}
	return p, nil
}

func (a *App) writeRehearsal(p string, bundle Rehearsal) error {
	bin, err := showbin.Write(&bundle.Wire)
	if err != nil {
		return err
	}
	if bin.EventCount == 0 || device.ShowHash(bin.Bytes) != bundle.Hash {
		return errors.New("lighting file and run sheet do not match")
	}
	audio, err := a.audioFor(bundle.Manifest)
	if err != nil {
		return err
	}
	project, err := lumfile.Encode(bundle.Manifest, audio)
	if err != nil {
		return err
	}
	return lumfile.WriteAtomic(p, func(w io.Writer) error {
		archive := zip.NewWriter(w)
		for _, file := range []struct {
			name   string
			data   []byte
			method uint16
		}{
			{"Project.lum", project, zip.Store},
			{"show.bin", bin.Bytes, zip.Store},
			{"Run sheet.html", []byte(bundle.Sheet), zip.Deflate},
		} {
			entry, err := archive.CreateHeader(&zip.FileHeader{Name: file.name, Method: file.method})
			if err != nil {
				return err
			}
			if _, err = entry.Write(file.data); err != nil {
				return err
			}
		}
		return archive.Close()
	}, nil)
}
