package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestErrorLog(t *testing.T) {
	dir := t.TempDir()
	a := newAppAt(dir)
	if a.ErrorReport() != "" {
		t.Fatal("a fresh log must be empty")
	}
	a.LogError("  \n")
	if a.ErrorReport() != "" {
		t.Fatal("kept an empty entry")
	}
	a.LogError("first\nsecond line")
	a.log.Error("a call failed")
	report := a.ErrorReport()
	for _, want := range []string{"PicoLume Studio " + Version, "first\n    second line", "a call failed"} {
		if !strings.Contains(report, want) {
			t.Fatalf("%q is missing from %q", want, report)
		}
	}
	a.LogError(strings.Repeat("é", entryLimit))
	fi, err := os.Stat(filepath.Join(dir, "Logs", "studio.log"))
	if err != nil || fi.Size() > entryLimit+1000 {
		t.Fatal("one entry is not limited", fi, err)
	}
	if len(a.ErrorReport()) > 2*reportSize+1000 {
		t.Fatal("report is not limited")
	}
	// Without a settings folder there is nowhere to write, and that is no error.
	(&App{}).LogError("x")
	newAppAt("").LogError("x")
}

func TestErrorLogStartsOver(t *testing.T) {
	dir := t.TempDir()
	l := newErrorLog(dir)
	l.write("old")
	p := filepath.Join(dir, "Logs", "studio.log")
	if err := os.WriteFile(p, make([]byte, logLimit+1), 0600); err != nil {
		t.Fatal(err)
	}
	l.write("new")
	b, err := os.ReadFile(p)
	if err != nil || !strings.Contains(string(b), "new") || len(b) > 200 {
		t.Fatal(len(b), err)
	}
	if _, err := os.Stat(filepath.Join(dir, "Logs", "older-studio.log")); err != nil {
		t.Fatal(err)
	}
}

func TestCloseRequest(t *testing.T) {
	a := &App{}
	if a.beforeClose(context.Background()) {
		t.Fatal("a saved show must close at once")
	}
	c := &a.closing
	first, started := c.ask()
	if !started {
		t.Fatal("not started")
	}
	if _, again := c.ask(); again {
		t.Fatal("asked twice")
	}
	a.CloseAsked()
	if c.unanswered(first) {
		t.Fatal("the editor answered")
	}
	// Somebody cancelled and closes again. The first timer has no say in it.
	second, started := c.ask()
	if !started || c.unanswered(first) || !c.unanswered(second) || c.done() {
		t.Fatal("wrong round")
	}
	a.dirty.Store(true)
	c.set(true)
	if a.beforeClose(context.Background()) {
		t.Fatal("an agreed close must not ask again")
	}
}

func TestPublishedVersions(t *testing.T) {
	status, body := 200, `[{"tag_name":"v0.3.0-beta.18"},{"tag_name":"v0.3.0"},{"tag_name":"v9.0.0","draft":true},{"tag_name":"v1.0.0<script>"},{"tag_name":"nightly"}]`
	var agent string
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		agent = r.UserAgent()
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	got, err := publishedVersions(context.Background(), s.URL)
	if err != nil || !reflect.DeepEqual(got, []string{"0.3.0-beta.18", "0.3.0"}) {
		t.Fatal(got, err)
	}
	if agent != "PicoLumeStudio" {
		t.Fatal("the request must not say which version is in use", agent)
	}
	body = "<html>"
	if _, err := publishedVersions(context.Background(), s.URL); err == nil {
		t.Fatal("accepted a page")
	}
	status = 403
	if _, err := publishedVersions(context.Background(), s.URL); err == nil {
		t.Fatal("accepted a refusal")
	}
	s.Close()
	if _, err := publishedVersions(context.Background(), s.URL); err == nil {
		t.Fatal("accepted no answer")
	}
}

// The window shows the frontend's version and the package check compares the other one.
func TestVersionsAgree(t *testing.T) {
	b, err := os.ReadFile("frontend/package.json")
	if err != nil {
		t.Fatal(err)
	}
	var pkg struct{ Version string }
	if json.Unmarshal(b, &pkg) != nil || pkg.Version != Version {
		t.Fatalf("package.json has %q and app.go has %q", pkg.Version, Version)
	}
	if !releaseTag.MatchString("v" + Version) {
		t.Fatal("the update check cannot read this version")
	}
}
