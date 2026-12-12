package lumfile

import (
	"archive/zip"
	"bytes"
	"path/filepath"
	"strings"
	"testing"
)

func makeZip(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, body := range files {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		w.Write([]byte(body))
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestDecodeLegacy(t *testing.T) {
	a, err := Decode(makeZip(t, map[string]string{"project.json": `{"name":"Old"}`, "audio/a.mp3": "x", "notes.txt": "ignored"}))
	if err != nil {
		t.Fatal(err)
	}
	if a.Kind != KindLegacy || a.JSON != `{"name":"Old"}` || len(a.AudioNames) != 1 {
		t.Fatalf("%+v", a)
	}
}

func TestDecodePrefersShowJSON(t *testing.T) {
	a, err := Decode(makeZip(t, map[string]string{"project.json": "{}", "show.json": `{"schemaVersion":2}`}))
	if err != nil {
		t.Fatal(err)
	}
	if a.Kind != KindNext {
		t.Fatalf("kind = %s", a.Kind)
	}
}

func TestDecodeRejects(t *testing.T) {
	if _, err := Decode([]byte("not a zip")); err == nil {
		t.Error("expected error for non-zip")
	}
	if _, err := Decode(makeZip(t, map[string]string{"audio/a.mp3": "x"})); err == nil {
		t.Error("expected error when no project JSON")
	}
	if _, err := Decode(makeZip(t, map[string]string{"../evil": "x", "show.json": "{}"})); err == nil {
		t.Error("expected error for path traversal")
	}
	big := strings.Repeat("a", MaxJSONBytes+1)
	if _, err := Decode(makeZip(t, map[string]string{"show.json": big})); err == nil {
		t.Error("expected error for oversized JSON")
	}
}

func TestWriteRoundTrip(t *testing.T) {
	p := filepath.Join(t.TempDir(), "s.lum")
	if err := Write(p, `{"schemaVersion":2}`, map[string][]byte{"audio/m.wav": []byte("RIFF")}); err != nil {
		t.Fatal(err)
	}
	a, err := Read(p)
	if err != nil {
		t.Fatal(err)
	}
	if a.Kind != KindNext || string(a.Audio["audio/m.wav"]) != "RIFF" {
		t.Fatalf("%+v", a)
	}
	if err := Write(p, "{}", map[string][]byte{"../x": nil}); err == nil {
		t.Error("expected error for audio outside audio/")
	}
}
