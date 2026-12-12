// Package audiostore holds the audio files of the open show and serves them
// to the editor over HTTP, so large files never pass through the JSON bridge.
//
// Files are keyed by their archive entry name ("audio/mix.wav"). Entries are
// never removed while a show is open, so undoing a "replace music" still finds
// the previous file. Opening another show calls Reset.
package audiostore

import (
	"bytes"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

// URLPrefix is where the editor fetches audio: URLPrefix + url.PathEscape(entry).
const URLPrefix = "/__audio/"

// MaxFileBytes matches the .lum archive limit for one audio file.
const MaxFileBytes = 200 << 20

var mimeByExt = map[string]string{
	".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".oga": "audio/ogg",
	".m4a": "audio/mp4", ".aac": "audio/aac", ".flac": "audio/flac", ".webm": "audio/webm",
}

// Supported reports whether a file extension is an audio format Studio accepts.
func Supported(name string) bool {
	_, ok := mimeByExt[strings.ToLower(filepath.Ext(name))]
	return ok
}

// Store is safe for concurrent use.
type Store struct {
	mu      sync.RWMutex
	files   map[string][]byte
	created time.Time
}

// New returns an empty store.
func New() *Store { return &Store{files: map[string][]byte{}, created: time.Now()} }

// Reset replaces the store's content, e.g. when a show is opened.
func (s *Store) Reset(files map[string][]byte) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.files = map[string][]byte{}
	for k, v := range files {
		s.files[k] = v
	}
	s.created = time.Now()
}

// Get returns an entry's bytes.
func (s *Store) Get(entry string) ([]byte, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	b, ok := s.files[entry]
	return b, ok
}

var unsafeChars = regexp.MustCompile(`[^A-Za-z0-9._-]+`)

// AddFile reads an audio file from disk and returns its new entry name.
func (s *Store) AddFile(p string) (string, error) {
	if !Supported(p) {
		return "", fmt.Errorf("%s is not a supported audio format (mp3, wav, ogg, m4a, aac, flac)", filepath.Base(p))
	}
	info, err := os.Stat(p)
	if err != nil {
		return "", err
	}
	if info.Size() > MaxFileBytes {
		return "", fmt.Errorf("%s is %d MB; the limit is %d MB", filepath.Base(p), info.Size()>>20, MaxFileBytes>>20)
	}
	b, err := os.ReadFile(p)
	if err != nil {
		return "", err
	}
	return s.Add(filepath.Base(p), b), nil
}

// Add stores bytes under a unique entry derived from the file name.
func (s *Store) Add(fileName string, b []byte) string {
	ext := strings.ToLower(filepath.Ext(fileName))
	stem := strings.Trim(unsafeChars.ReplaceAllString(strings.TrimSuffix(fileName, filepath.Ext(fileName)), "-"), "-.")
	if stem == "" {
		stem = "music"
	}
	if len(stem) > 60 {
		stem = stem[:60]
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	entry := "audio/" + stem + ext
	for i := 2; ; i++ {
		existing, taken := s.files[entry]
		if !taken || bytes.Equal(existing, b) {
			break
		}
		entry = fmt.Sprintf("audio/%s-%d%s", stem, i, ext)
	}
	s.files[entry] = b
	return entry
}

// Subset returns the named entries, for saving. Missing names are an error.
func (s *Store) Subset(entries ...string) (map[string][]byte, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := map[string][]byte{}
	for _, e := range entries {
		if e == "" {
			continue
		}
		b, ok := s.files[e]
		if !ok {
			return nil, fmt.Errorf("the music file %q is missing; add it again before saving", path.Base(e))
		}
		out[e] = b
	}
	return out, nil
}

// Middleware serves URLPrefix requests and passes everything else on.
func (s *Store) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, URLPrefix) {
			next.ServeHTTP(w, r)
			return
		}
		s.serve(w, r)
	})
}

var errBadEntry = errors.New("bad audio entry")

func (s *Store) serve(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	entry, err := url.PathUnescape(strings.TrimPrefix(r.URL.EscapedPath(), URLPrefix))
	if err != nil || !strings.HasPrefix(entry, "audio/") || strings.Contains(entry, "..") {
		http.Error(w, errBadEntry.Error(), http.StatusBadRequest)
		return
	}
	b, ok := s.Get(entry)
	if !ok {
		http.NotFound(w, r)
		return
	}
	if mt, ok := mimeByExt[strings.ToLower(path.Ext(entry))]; ok {
		w.Header().Set("Content-Type", mt)
	}
	w.Header().Set("Cache-Control", "no-store")
	s.mu.RLock()
	created := s.created
	s.mu.RUnlock()
	// ServeContent handles Range requests, which media elements rely on.
	http.ServeContent(w, r, path.Base(entry), created, bytes.NewReader(b))
}
