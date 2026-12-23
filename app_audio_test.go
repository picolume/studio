package main

import (
	"path/filepath"
	"testing"

	"github.com/picolume/studio/internal/audiostore"
	"github.com/picolume/studio/internal/lumfile"
)

func TestSaveProjectIncludesMusic(t *testing.T) {
	app := &App{audio: audiostore.New()}
	entry := app.audio.Add("Night Lights.wav", []byte("RIFFdata"))
	app.audio.Add("unused.mp3", []byte("ID3")) // not referenced; must not be saved

	p := filepath.Join(t.TempDir(), "show.lum")
	showJSON := `{"schemaVersion":2,"audio":{"file":"` + entry + `","name":"Night Lights.wav","offsetMs":0}}`
	saved, err := app.SaveProject(p, showJSON, false)
	if err != nil || saved != p {
		t.Fatalf("saved=%q err=%v", saved, err)
	}
	arc, err := lumfile.Read(p)
	if err != nil {
		t.Fatal(err)
	}
	if len(arc.Audio) != 1 || string(arc.Audio[entry]) != "RIFFdata" {
		t.Fatalf("audio in archive = %v", arc.AudioNames)
	}

	// Opening the file again serves the same audio.
	app2 := &App{audio: audiostore.New()}
	app2.audio.Reset(arc.Audio)
	if b, ok := app2.audio.Get(entry); !ok || string(b) != "RIFFdata" {
		t.Fatal("reopened audio not available")
	}
}

func TestSaveProjectWithoutMusicAndWithMissingMusic(t *testing.T) {
	app := &App{audio: audiostore.New()}
	p := filepath.Join(t.TempDir(), "a.lum")
	if _, err := app.SaveProject(p, `{"schemaVersion":2,"audio":null}`, false); err != nil {
		t.Fatalf("no music: %v", err)
	}
	if _, err := app.SaveProject(p, `{"schemaVersion":2,"audio":{"file":"audio/gone.mp3"}}`, false); err == nil {
		t.Fatal("expected an error when the music file is missing")
	}
}
func TestImportedMixKeepsEveryReferencedRecording(t *testing.T) {
	app := &App{audio: audiostore.New()}
	app.audio.Reset(map[string][]byte{"audio/a.bin": {1}, "audio/b.bin": {2}})
	const manifest = `{"schemaVersion":2,"audio":{"file":"audio/a.bin","segments":[{"file":"audio/a.bin"},{"file":"audio/b.bin"}]}}`
	p := filepath.Join(t.TempDir(), "mixed.lum")
	if _, err := app.SaveProject(p, manifest, false); err != nil {
		t.Fatal(err)
	}
	arc, err := lumfile.Read(p)
	if err != nil || len(arc.Audio) != 2 {
		t.Fatal("missing recording", err)
	}
}

func TestBundledScoreRoundTrip(t *testing.T) {
	app := newAppAt(t.TempDir())
	for name, seconds := range map[string]int{"Afterglow": 48, "FieldLights": 32} {
		t.Run(name, func(t *testing.T) {
			p := filepath.Join(t.TempDir(), name+".lum")
			entry := "audio/" + name + ".wav"
			manifest := `{"schemaVersion":2,"audio":{"file":"` + entry + `"}}`
			if _, err := app.SaveProject(p, manifest, false); err != nil {
				t.Fatal(err)
			}
			archive, err := lumfile.Read(p)
			if err != nil {
				t.Fatal(err)
			}
			data := archive.Audio[entry]
			if len(archive.Audio) != 1 || len(data) != 44+24000*seconds*2 || string(data[:4]) != "RIFF" {
				t.Fatal("score is missing or truncated")
			}
			if archive.JSON != manifest {
				t.Fatal("changed show manifest")
			}
		})
	}
}
