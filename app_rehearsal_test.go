package main

import (
	"archive/zip"
	"bytes"
	"io"
	"os"
	"path/filepath"
	"testing"

	"github.com/picolume/studio/internal/device"
	"github.com/picolume/studio/internal/lumfile"
	"github.com/picolume/studio/internal/showbin"
)

func TestRehearsalBundle(t *testing.T) {
	a := historyApp(t.TempDir())
	a.audio.Reset(map[string][]byte{"audio/a.wav": {1, 2, 3}})
	raw, err := showbin.Write(&testShow)
	if err != nil {
		t.Fatal(err)
	}
	bundle := Rehearsal{Name: "Pack.zip", Wire: testShow, Hash: device.ShowHash(raw.Bytes), Manifest: `{"name":"Field","audio":{"file":"audio/a.wav"}}`, Sheet: "<h1>Field</h1>"}
	p := filepath.Join(t.TempDir(), "Pack.zip")
	if err := a.writeRehearsal(p, bundle); err != nil {
		t.Fatal(err)
	}
	mismatch := bundle
	mismatch.Hash = "wrong"
	if err := a.writeRehearsal(p, mismatch); err == nil {
		t.Fatal("accepted mismatched lighting file")
	}
	archive, err := zip.OpenReader(p)
	if err != nil {
		t.Fatal(err)
	}
	defer archive.Close()
	files := map[string][]byte{}
	for _, f := range archive.File {
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		files[f.Name], err = io.ReadAll(r)
		r.Close()
		if err != nil {
			t.Fatal(err)
		}
	}
	if len(files) != 3 || string(files["Run sheet.html"]) != bundle.Sheet || !bytes.Equal(files["show.bin"], raw.Bytes) {
		t.Fatal("pack contents differ")
	}
	doc, err := lumfile.Decode(files["Project.lum"])
	if err != nil || doc.JSON != bundle.Manifest || !bytes.Equal(doc.Audio["audio/a.wav"], []byte{1, 2, 3}) {
		t.Fatal("project or music missing", err)
	}
	if len(a.ListRecent()) > 0 {
		t.Fatal("export changed file history")
	}
	a.launchFile = p
	opened, err := a.OpenStartupProject()
	if err != nil || opened.Path != "" || !bytes.Equal(opened.Lighting, raw.Bytes) || opened.JSON != bundle.Manifest {
		t.Fatal("invalid rehearsal copy", err)
	}
	if err := a.AcceptProject(opened.Token); err != nil || len(a.ListRecent()) != 0 || a.current.path != "" {
		t.Fatal("a pack must not become a save destination", err)
	}
	if second, err := a.OpenStartupProject(); err != nil || second != nil {
		t.Fatal("launch argument reused")
	}
}

func TestLaunchProjectAndRejectInvalidPacks(t *testing.T) {
	dir := t.TempDir()
	a := historyApp(dir)
	p := filepath.Join(dir, "Show with spaces.LUM")
	if err := lumfile.Write(p, `{"name":"My Show"}`, nil); err != nil {
		t.Fatal(err)
	}
	a.launchFile = p
	r, err := a.OpenStartupProject()
	if err != nil || r.Path != p || len(r.Lighting) != 0 {
		t.Fatal(r, err)
	}
	if err := a.AcceptProject(r.Token); err != nil {
		t.Fatal(err)
	}
	a.launchFile = filepath.Join(dir, "show.bin")
	if _, err := a.OpenStartupProject(); err == nil {
		t.Fatal("accepted unrelated file type")
	}
	project, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name   string
		names  []string
		lights int
	}{
		{"incomplete", []string{"Project.lum", "show.bin"}, 2},
		{"ambiguous", []string{"Project.lum", "Project.lum", "show.bin"}, 2},
		{"path", []string{"Project.lum", "show.bin", "../Run sheet.html"}, 2},
		{"empty", []string{"Project.lum", "show.bin", "Run sheet.html"}, 0},
		{"oversize", []string{"Project.lum", "show.bin", "Run sheet.html"}, 65536},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var buf bytes.Buffer
			writer := zip.NewWriter(&buf)
			for _, name := range tc.names {
				w, err := writer.Create(name)
				if err != nil {
					t.Fatal(err)
				}
				data := project
				if name == "show.bin" {
					data = make([]byte, tc.lights)
				}
				if _, err = w.Write(data); err != nil {
					t.Fatal(err)
				}
			}
			if err := writer.Close(); err != nil {
				t.Fatal(err)
			}
			pack := filepath.Join(dir, "broken.ZIP")
			if err := os.WriteFile(pack, buf.Bytes(), 0600); err != nil {
				t.Fatal(err)
			}
			if _, err := a.openShow(pack); err == nil || a.current.path != p || a.pending != nil || len(a.ListRecent()) != 1 {
				t.Fatal("invalid pack accepted or changed editor state", err)
			}
		})
	}
}
