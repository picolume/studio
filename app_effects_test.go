package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestKeptEffectsSurviveTwoWindows(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "PicoLumeStudio")
	first, second := newAppAt(dir), newAppAt(dir)
	if s, err := first.ReadEffects(); s != "" || err != nil {
		t.Fatal(s, err)
	}
	if ok, err := first.WriteEffects("", `{"n":1}`); !ok || err != nil {
		t.Fatal(ok, err)
	}
	// The second window read before the first one wrote.
	if ok, err := second.WriteEffects("", `{"n":2}`); ok || err != nil {
		t.Fatal(ok, err)
	}
	if s, _ := second.ReadEffects(); s != `{"n":1}` {
		t.Fatal(s)
	}
	if ok, err := second.WriteEffects(`{"n":1}`, `{"n":2}`); !ok || err != nil {
		t.Fatal(ok, err)
	}
	if _, err := first.WriteEffects(`{"n":2}`, `{"n":`); err == nil {
		t.Fatal("wrote damaged effects")
	}
	if s, _ := first.ReadEffects(); s != `{"n":2}` {
		t.Fatal(s)
	}
	left, _ := filepath.Glob(filepath.Join(dir, "*.tmp"))
	if len(left) != 0 {
		t.Fatal(left)
	}
}

func TestKeptEffectsNeedAFolderAndASaneFile(t *testing.T) {
	if _, err := newAppAt("").WriteEffects("", "{}"); err == nil {
		t.Fatal("wrote without a folder")
	}
	a := newAppAt(t.TempDir())
	if err := os.Mkdir(a.effectsPath, 0700); err != nil {
		t.Fatal(err)
	}
	if _, err := a.WriteEffects("", "{}"); err == nil {
		t.Fatal("replaced a folder")
	}
}
