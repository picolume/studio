package main

import (
	"archive/zip"
	"bytes"
	"io"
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
}
