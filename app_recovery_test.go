package main

import (
	"fmt"
	"github.com/picolume/studio/internal/audiostore"
	"github.com/picolume/studio/internal/lumfile"
	"os"
	"path/filepath"
	"testing"
)

func TestRestoreAfterRestart(t *testing.T) {
	dir := t.TempDir()
	a := &App{recoveryDir: dir, audio: audiostore.New()}
	a.audio.Reset(map[string][]byte{"audio/a.bin": {1}, "audio/b.bin": {2}})
	const manifest = `{"schemaVersion":2,"name":"Mix","audio":{"file":"audio/a.bin","segments":[{"file":"audio/b.bin"}]}}`
	const id = "draft_1234567890"
	if err := a.SaveDraft(id, manifest); err != nil {
		t.Fatal(err)
	}
	if err := a.SaveDraft(id, `{"audio":{"file":"missing"}}`); err == nil {
		t.Fatal("missing audio")
	}
	other := &App{recoveryDir: dir, audio: audiostore.New()}
	d, err := other.OpenDraft(id)
	if err != nil || d.Path != "" || d.JSON != manifest || len(d.AudioNames) != 2 {
		t.Fatal(d, err)
	}
	if err := other.AcceptProject(d.Token); err != nil {
		t.Fatal(err)
	}
	if data, ok := other.audio.Get("audio/b.bin"); !ok || len(data) != 1 || data[0] != 2 {
		t.Fatal("wrong audio")
	}
	for _, bad := range []string{"../etc", "draft_../bad", "draft_X", "backup_12345678901234567890123456789012"} {
		if err := a.SaveDraft(bad, manifest); err == nil {
			t.Fatalf("accepted %s", bad)
		}
	}
}

func TestPreviousSaveAndDraftRotation(t *testing.T) {
	a := &App{recoveryDir: t.TempDir(), audio: audiostore.New()}
	p := filepath.Join(t.TempDir(), "show.lum")
	if _, err := a.SaveProject(p, `{"name":"First"}`, false); err != nil {
		t.Fatal(err)
	}
	if _, err := a.SaveProject(p, `{"name":"Second"}`, false); err != nil {
		t.Fatal(err)
	}
	items, err := a.ListDrafts()
	if err != nil || len(items) != 1 || items[0].Name != "First" {
		t.Fatal(items, err)
	}
	for i := 0; i < 8; i++ {
		if err := a.SaveDraft(fmt.Sprintf("draft_%010d", i), `{"name":"Work"}`); err != nil {
			t.Fatal(err)
		}
	}
	items, err = a.ListDrafts()
	if err != nil || len(items) != 6 {
		t.Fatal(items, err)
	}
	if d, err := lumfile.Read(p); err != nil || d.JSON != `{"name":"Second"}` {
		t.Fatal(d, err)
	}
	original := filepath.Join(t.TempDir(), "important.lum")
	if err := os.WriteFile(original, []byte("other format"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := a.SaveProject(original, "{}", false); err == nil {
		t.Fatal("silently overwrote another file")
	}
}
