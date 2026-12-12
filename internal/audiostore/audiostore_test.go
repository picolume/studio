package audiostore

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestAddNamesEntriesUniquely(t *testing.T) {
	s := New()
	a := s.Add("Night Lights (mix v3).wav", []byte("one"))
	if a != "audio/Night-Lights-mix-v3.wav" {
		t.Fatalf("entry = %q", a)
	}
	if b := s.Add("Night Lights (mix v3).wav", []byte("one")); b != a {
		t.Errorf("same bytes should reuse the entry, got %q", b)
	}
	if c := s.Add("Night Lights (mix v3).wav", []byte("two")); c != "audio/Night-Lights-mix-v3-2.wav" {
		t.Errorf("different bytes got %q", c)
	}
	if d := s.Add("???.mp3", []byte("x")); d != "audio/music.mp3" {
		t.Errorf("unsafe name got %q", d)
	}
}

func TestAddFile(t *testing.T) {
	dir := t.TempDir()
	good := filepath.Join(dir, "song.mp3")
	os.WriteFile(good, []byte("ID3"), 0o644)
	bad := filepath.Join(dir, "notes.txt")
	os.WriteFile(bad, []byte("x"), 0o644)
	s := New()
	if e, err := s.AddFile(good); err != nil || e != "audio/song.mp3" {
		t.Fatalf("e=%q err=%v", e, err)
	}
	if _, err := s.AddFile(bad); err == nil {
		t.Error("expected unsupported format error")
	}
}

func TestSubsetAndReset(t *testing.T) {
	s := New()
	e := s.Add("a.wav", []byte("A"))
	got, err := s.Subset(e, "")
	if err != nil || string(got[e]) != "A" || len(got) != 1 {
		t.Fatalf("got=%v err=%v", got, err)
	}
	if _, err := s.Subset("audio/missing.wav"); err == nil {
		t.Error("expected missing error")
	}
	s.Reset(map[string][]byte{"audio/b.mp3": []byte("B")})
	if _, ok := s.Get(e); ok {
		t.Error("reset should drop old entries")
	}
}

func TestMiddleware(t *testing.T) {
	s := New()
	e := s.Add("my song.mp3", []byte("0123456789"))
	next := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(299) })
	h := s.Middleware(next)

	get := func(p string, hdr map[string]string) *http.Response {
		req := httptest.NewRequest(http.MethodGet, p, nil)
		for k, v := range hdr {
			req.Header.Set(k, v)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Result()
	}

	r := get(URLPrefix+"audio/my-song.mp3", nil)
	body, _ := io.ReadAll(r.Body)
	if r.StatusCode != 200 || string(body) != "0123456789" || r.Header.Get("Content-Type") != "audio/mpeg" {
		t.Fatalf("status=%d body=%q type=%q (entry %s)", r.StatusCode, body, r.Header.Get("Content-Type"), e)
	}
	r = get(URLPrefix+"audio/my-song.mp3", map[string]string{"Range": "bytes=2-4"})
	body, _ = io.ReadAll(r.Body)
	if r.StatusCode != http.StatusPartialContent || string(body) != "234" {
		t.Errorf("range: status=%d body=%q", r.StatusCode, body)
	}
	if get(URLPrefix+"audio/nope.mp3", nil).StatusCode != 404 {
		t.Error("expected 404")
	}
	if get(URLPrefix+"audio/..%2F..%2Fsecret", nil).StatusCode != 400 {
		t.Error("expected 400 for traversal")
	}
	if get("/index.html", nil).StatusCode != 299 {
		t.Error("non-audio requests must pass through")
	}
}
