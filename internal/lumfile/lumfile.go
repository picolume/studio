// Package lumfile reads and writes .lum project archives.
//
// A .lum file is a ZIP archive. Two layouts exist:
//   - Legacy (original Studio, v0.x): project.json plus audio/<bufferId>.<ext>
//   - PicoLume Studio: show.json plus audio/<file>
//
// Reading accepts both and reports which one it found; the editor converts
// legacy projects. Writing always produces the PicoLume Studio layout.
package lumfile

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// Limits protect against oversized or malicious archives (zip bombs).
const (
	MaxArchiveBytes   = 500 << 20
	MaxJSONBytes      = 10 << 20
	MaxAudioFileBytes = 200 << 20
	MaxTotalBytes     = 1 << 30
	MaxEntries        = 100
)

// Kind identifies the archive layout.
type Kind string

const (
	KindLegacy Kind = "legacy"
	KindNext   Kind = "next"
)

// Archive is the decoded content of a .lum file.
type Archive struct {
	Digest [32]byte          `json:"-"`
	Kind   Kind              `json:"kind"`
	JSON   string            `json:"json"`
	Audio  map[string][]byte `json:"-"`
	// AudioNames lists the audio entries found, for the editor to request on demand.
	AudioNames []string `json:"audioNames"`
}

// Read opens and validates a .lum archive.
func Read(p string) (*Archive, error) {
	info, err := os.Stat(p)
	if err != nil {
		return nil, err
	}
	if info.Size() > MaxArchiveBytes {
		return nil, fmt.Errorf("file is %d MB; the limit is %d MB", info.Size()>>20, MaxArchiveBytes>>20)
	}
	data, err := os.ReadFile(p)
	if err != nil {
		return nil, err
	}
	return Decode(data)
}

// ReadRehearsal reads only the editable project and lighting data. Never extract
// paths or open the HTML in a supplied archive. Studio builds its own preview.
func ReadRehearsal(p string) (*Archive, []byte, error) {
	f, err := os.Open(p)
	if err != nil {
		return nil, nil, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return nil, nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > MaxArchiveBytes+(12<<20) {
		return nil, nil, errors.New("choose a rehearsal ZIP up to 512 MB")
	}
	zr, err := zip.NewReader(f, info.Size())
	if err != nil {
		return nil, nil, err
	}
	if len(zr.File) != 3 {
		return nil, nil, errors.New("expected Project.lum, show.bin and Run sheet.html")
	}
	files := map[string]*zip.File{}
	for _, entry := range zr.File {
		if !entry.Mode().IsRegular() {
			return nil, nil, errors.New("invalid rehearsal entry")
		}
		files[entry.Name] = entry
	}
	project, lights, sheet := files["Project.lum"], files["show.bin"], files["Run sheet.html"]
	if project == nil || lights == nil || sheet == nil || sheet.UncompressedSize64 > 10<<20 || lights.UncompressedSize64 == 0 {
		return nil, nil, errors.New("invalid rehearsal ZIP. Check Project.lum, show.bin and Run sheet.html")
	}
	binary, err := readLimited(lights, 32<<10)
	if err != nil {
		return nil, nil, fmt.Errorf("invalid show.bin: %w", err)
	}
	data, err := readLimited(project, MaxArchiveBytes)
	if err != nil {
		return nil, nil, fmt.Errorf("invalid Project.lum: %w", err)
	}
	arc, err := Decode(data)
	if err != nil {
		return nil, nil, err
	}
	if arc.Kind != KindNext {
		return nil, nil, errors.New("an editable Studio project is required")
	}
	return arc, binary, nil
}

// Decode validates and decodes .lum bytes.
func Decode(data []byte) (*Archive, error) {
	if len(data) > MaxArchiveBytes {
		return nil, errors.New("project exceeds 500 MB")
	}
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, fmt.Errorf("not a .lum archive: %w", err)
	}
	if len(zr.File) > MaxEntries {
		return nil, fmt.Errorf("archive has %d entries; the limit is %d", len(zr.File), MaxEntries)
	}

	a := &Archive{Digest: sha256.Sum256(data), Audio: map[string][]byte{}}
	var total int64
	seen := make(map[string]bool)
	var nextJSON, legacyJSON []byte
	for _, f := range zr.File {
		name := path.Clean(strings.ReplaceAll(f.Name, "\\", "/"))
		if strings.HasPrefix(name, "../") || strings.HasPrefix(name, "/") || name == ".." {
			return nil, fmt.Errorf("archive entry %q escapes the archive", f.Name)
		}
		if f.FileInfo().IsDir() {
			continue
		}
		if seen[name] {
			return nil, fmt.Errorf("duplicate project entry %q", name)
		}
		seen[name] = true
		limit := int64(0)
		switch {
		case name == "show.json" || name == "project.json":
			limit = MaxJSONBytes
		case strings.HasPrefix(name, "audio/"):
			limit = MaxAudioFileBytes
		default:
			continue // ignore unknown entries
		}
		b, err := readLimited(f, limit)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", name, err)
		}
		total += int64(len(b))
		if total > MaxTotalBytes {
			return nil, errors.New("archive expands past 1 GB")
		}
		switch name {
		case "show.json":
			nextJSON = b
		case "project.json":
			legacyJSON = b
		default:
			a.Audio[name] = b
			a.AudioNames = append(a.AudioNames, name)
		}
	}

	switch {
	case nextJSON != nil:
		a.Kind, a.JSON = KindNext, string(nextJSON)
	case legacyJSON != nil:
		a.Kind, a.JSON = KindLegacy, string(legacyJSON)
	default:
		return nil, errors.New("archive has no show.json or project.json")
	}
	return a, nil
}

func readLimited(f *zip.File, limit int64) ([]byte, error) {
	if f.UncompressedSize64 > uint64(limit) {
		return nil, fmt.Errorf("entry is larger than %d MB", limit>>20)
	}
	rc, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	// Header sizes can lie; enforce the limit on the actual stream too.
	b, err := io.ReadAll(io.LimitReader(rc, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(b)) > limit {
		return nil, fmt.Errorf("entry is larger than %d MB", limit>>20)
	}
	return b, nil
}

// Write saves a PicoLume Studio archive atomically (temp file, then rename).
func Write(p string, showJSON string, audio map[string][]byte) error {
	data, err := Encode(showJSON, audio)
	if err != nil {
		return err
	}
	return WriteBytes(p, data)
}

// Encode creates a new project archive in memory.
func Encode(showJSON string, audio map[string][]byte) ([]byte, error) {
	if len(audio)+1 > MaxEntries {
		return nil, errors.New("too many audio files for one project")
	}
	if len(showJSON) > MaxJSONBytes {
		return nil, errors.New("show is larger than 10 MB")
	}
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	w, err := zw.Create("show.json")
	if err != nil {
		return nil, err
	}
	if _, err := io.WriteString(w, showJSON); err != nil {
		return nil, err
	}
	for name, b := range audio {
		if len(b) > MaxAudioFileBytes || buf.Len()+len(b) > MaxArchiveBytes {
			return nil, errors.New("project or music exceeds the archive size limit")
		}
		clean := path.Clean(strings.ReplaceAll(name, "\\", "/"))
		if !strings.HasPrefix(clean, "audio/") || clean != name || strings.Contains(clean, "..") {
			return nil, fmt.Errorf("audio entry %q must be under audio/", name)
		}
		// Audio is already compressed; store it.
		w, err := zw.CreateHeader(&zip.FileHeader{Name: clean, Method: zip.Store})
		if err != nil {
			return nil, err
		}
		if _, err := w.Write(b); err != nil {
			return nil, err
		}
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	if buf.Len() > MaxArchiveBytes {
		return nil, errors.New("project exceeds 500 MB")
	}
	return buf.Bytes(), nil
}

// WriteBytes commits an archive or backup only once its contents have been flushed.
func WriteBytes(p string, data []byte) error {
	return Commit(p, data, nil)
}

// Commit rechecks the destination after the new archive is ready to rename.
func Commit(p string, data []byte, beforeReplace func() error) error {
	return WriteAtomic(p, func(w io.Writer) error { _, err := w.Write(data); return err }, beforeReplace)
}

// WriteAtomic streams large exports to disk and removes incomplete temporary files.
func WriteAtomic(p string, write func(io.Writer) error, beforeReplace func() error) error {
	dir := filepath.Dir(p)
	tmp, err := os.CreateTemp(dir, ".lum-*.tmp")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	if err := write(tmp); err != nil {
		tmp.Close()
		os.Remove(tmpName)
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		os.Remove(tmpName)
		return err
	}
	if err := tmp.Close(); err != nil {
		os.Remove(tmpName)
		return err
	}
	if beforeReplace != nil {
		if err := beforeReplace(); err != nil {
			os.Remove(tmpName)
			return err
		}
	}
	if err := os.Rename(tmpName, p); err != nil {
		os.Remove(tmpName)
		return err
	}
	return nil
}

// Manifest reads only the editable show metadata when listing recovery files.
func Manifest(p string) ([]byte, error) {
	zr, err := zip.OpenReader(p)
	if err != nil {
		return nil, err
	}
	defer zr.Close()
	for _, f := range zr.File {
		if f.Name == "show.json" {
			return readLimited(f, MaxJSONBytes)
		}
	}
	return nil, errors.New("choose a new file name to preserve this older project")
}
