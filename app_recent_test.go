package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/picolume/studio/internal/audiostore"
	"github.com/picolume/studio/internal/lumfile"
)

func historyApp(dir string) *App {
	return &App{audio: audiostore.New(), recentPath: filepath.Join(dir, "recent.json"), recoveryDir: filepath.Join(dir, "Recovery")}
}

func TestRecentHistoryAndOpenTokens(t *testing.T) {
	dir := t.TempDir()
	a := historyApp(dir)
	for i := 0; i < 10; i++ {
		p := filepath.Join(dir, fmt.Sprintf("Show %d.lum", i))
		if _, err := a.SaveProject(p, `{"name":"Show"}`, false); err != nil {
			t.Fatal(err)
		}
	}
	fresh := historyApp(dir)
	recent := fresh.ListRecent()
	if len(recent) != recentLimit || filepath.Base(recent[0].Path) != "Show 9.lum" {
		t.Fatal(recent)
	}
	if _, err := fresh.OpenRecent(filepath.Join(dir, "Show 0.lum")); err == nil {
		t.Fatal("opened forgotten file")
	}
	first, err := fresh.OpenRecent(recent[2].Path)
	if err != nil {
		t.Fatal(err)
	}
	second, err := fresh.OpenRecent(recent[1].Path)
	if err != nil {
		t.Fatal(err)
	}
	if fresh.ListRecent()[0] != recent[0] {
		t.Fatal("unvalidated file remembered")
	}
	if err := fresh.AcceptProject(first.Token); err == nil {
		t.Fatal("stale audio accepted")
	}
	if err := fresh.AcceptProject(second.Token); err != nil {
		t.Fatal(err)
	}
	if got := fresh.ListRecent(); got[0].Path != recent[1].Path || len(got) != recentLimit {
		t.Fatal(got)
	}
	if err := fresh.ClearRecent(); err != nil || len(fresh.ListRecent()) != 0 {
		t.Fatal(err)
	}
	if _, err := os.Stat(second.Path); err != nil {
		t.Fatal("clearing history affected project files")
	}
}

func TestTwoEditorsCannotSilentlyOverwriteChanges(t *testing.T) {
	dir := t.TempDir()
	a, b := historyApp(dir), historyApp(dir)
	p := filepath.Join(dir, "Example.lum")
	if _, err := a.SaveProject(p, `{"name":"First"}`, false); err != nil {
		t.Fatal(err)
	}
	doc, err := b.OpenRecent(p)
	if err != nil {
		t.Fatal(err)
	}
	if err = b.AcceptProject(doc.Token); err != nil {
		t.Fatal(err)
	}
	if _, err = a.SaveProject(p, `{"name":"Other"}`, false); err != nil {
		t.Fatal(err)
	}
	if _, err = b.SaveProject(p, `{"name":"Mine"}`, false); err == nil || !strings.Contains(err.Error(), "changed on disk") {
		t.Fatal(err)
	}
	if file, err := lumfile.Read(p); err != nil || file.JSON != `{"name":"Other"}` {
		t.Fatal(err)
	}
	backups, err := a.ListDrafts()
	if err != nil || len(backups) != 1 || backups[0].Name != "First" {
		t.Fatal(backups, err)
	}
	if _, err = b.SaveProject(filepath.Join(dir, "Mine.lum"), `{"name":"Mine"}`, false); err != nil {
		t.Fatal(err)
	}
}
