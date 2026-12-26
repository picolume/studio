package access

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"strings"
	"testing"
	"time"
)

// studio is a window that answers reads at once.
type studio struct {
	*Host
	asked chan uint64
	gone  chan uint64
	names chan string
	hold  chan struct{} // when set, reads wait for it
}

func newStudio(t *testing.T) (*studio, func(context.Context) (net.Conn, error)) {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	s := &studio{asked: make(chan uint64, 9), gone: make(chan uint64, 9), names: make(chan string, 9)}
	s.Host = NewHost(func() (net.Listener, error) { return l, nil }, Events{
		Asking: func(id uint64, name, _ string) { s.names <- name; s.asked <- id },
		Gone:   func(id uint64) { s.gone <- id },
		Call: func(_, call uint64, tool string, args json.RawMessage) {
			go func() {
				if s.hold != nil {
					<-s.hold
				}
				if strings.Contains(string(args), "stale") {
					s.Answer(call, nil, &Failure{Code: "stale_revision", Message: "The show changed."})
					return
				}
				s.Answer(call, json.RawMessage(`{"tool":"`+tool+`"}`), nil)
			}()
		},
	})
	if err := s.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.Stop)
	return s, func(ctx context.Context) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "tcp", l.Addr().String())
	}
}

// app is an AI app talking to a helper.
type app struct {
	t   *testing.T
	in  *io.PipeWriter
	out *bufio.Scanner
	end chan error
}

func newApp(t *testing.T, dial func(context.Context) (net.Conn, error), wait time.Duration) *app {
	inR, inW := io.Pipe()
	outR, outW := io.Pipe()
	a := &app{t, inW, bufio.NewScanner(outR), make(chan error, 1)}
	a.out.Buffer(nil, maxReply)
	go func() { a.end <- Serve(inR, outW, "test", dial, wait); outW.Close() }()
	t.Cleanup(func() { inW.Close() })
	return a
}
func (a *app) send(line string) {
	if _, err := io.WriteString(a.in, line+"\n"); err != nil {
		a.t.Fatal(err)
	}
}
func (a *app) read() map[string]any {
	a.t.Helper()
	if !a.out.Scan() {
		a.t.Fatal("the helper stopped")
	}
	var m map[string]any
	if err := json.Unmarshal(a.out.Bytes(), &m); err != nil {
		a.t.Fatal(err, a.out.Text())
	}
	return m
}
func (a *app) ask(line string) map[string]any { a.t.Helper(); a.send(line); return a.read() }

const old = `{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"Test\u0007 app","version":"1"}}}`
const overview = `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"studio_overview","arguments":{}}}`

func text(m map[string]any) string { b, _ := json.Marshal(m); return string(b) }
func has(t *testing.T, m map[string]any, want string) {
	t.Helper()
	if !strings.Contains(text(m), want) {
		t.Fatalf("expected %q in %s", want, text(m))
	}
}

func TestOlderAndNewerApps(t *testing.T) {
	s, dial := newStudio(t)
	a := newApp(t, dial, 5*time.Second)
	has(t, a.ask(`{"jsonrpc":"2.0","id":9,"method":"tools/list"}`), "-32602")
	has(t, a.ask(old), `"protocolVersion":"2025-06-18"`)
	a.send(`{"jsonrpc":"2.0","method":"notifications/initialized"}`)
	list := a.ask(`{"jsonrpc":"2.0","id":"x","method":"tools/list"}`)
	if n := len(list["result"].(map[string]any)["tools"].([]any)); n != 8 || strings.Contains(text(list), `"destructiveHint":true`) {
		t.Fatal("unexpected tools", text(list))
	}
	if len(s.asked) != 0 {
		t.Fatal("listing tools must not ask for access")
	}
	a.send(overview)
	id := <-s.asked
	if name := <-s.names; name != "Test app" {
		t.Fatalf("unsafe name %q", name)
	}
	has(t, a.ask(`{"jsonrpc":"2.0","id":2,"method":"ping"}`), `"id":2`) // still answers while a person decides
	if err := s.Allow(id, true); err != nil {
		t.Fatal(err)
	}
	has(t, a.read(), `"structuredContent":{"tool":"studio_overview"}`)
	stale := a.ask(`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"studio_inspect","arguments":{"document":"stale"}}}`)
	has(t, stale, `"isError":true`)
	has(t, stale, "stale_revision")
	has(t, a.ask(`{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"studio_apply"}}`), "Unknown tool")
	has(t, a.ask(`{"jsonrpc":"2.0","id":5,"method":"resources/list"}`), "-32601")
	has(t, a.ask(`not json`), "-32700")
	has(t, a.ask(`[]`), "-32600")
	a.in.Close()
	if err := <-a.end; err != nil {
		t.Fatal(err)
	}
	<-s.gone

	b := newApp(t, dial, 5*time.Second)
	meta := func(v string) string {
		return `"_meta":{"io.modelcontextprotocol/protocolVersion":"` + v + `","io.modelcontextprotocol/clientInfo":{"name":"New app","version":"2"},"io.modelcontextprotocol/clientCapabilities":{}}`
	}
	has(t, b.ask(`{"jsonrpc":"2.0","id":1,"method":"server/discover","params":{`+meta("1900-01-01")+`}}`), "-32022")
	found := b.ask(`{"jsonrpc":"2.0","id":1,"method":"server/discover","params":{` + meta(modern) + `}}`)
	for _, want := range []string{`"supportedVersions":["2026-07-28"`, `"resultType":"complete"`, `"ttlMs"`, `"cacheScope"`} {
		has(t, found, want)
	}
	b.send(`{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"studio_check_show","arguments":{},` + meta(modern) + `}}`)
	if name := <-s.names; name != "New app" {
		t.Fatal(name)
	}
	_ = s.Allow(<-s.asked, true)
	has(t, b.read(), `"resultType":"complete"`)
}

func TestShowsTheTitleAnAppGivesForPeople(t *testing.T) {
	for _, c := range []struct{ info, want string }{
		{`{"name":"codex-mcp-client","title":"Codex","version":"1"}`, "Codex"},
		{`{"name":"plain-client","version":"1"}`, "plain-client"},
		{`{"name":"plain-client","title":" \u0007 ","version":"1"}`, "plain-client"},
		{`{"name":"x","title":"Two\nlines","version":"1"}`, "Two lines"},
		{`{"version":"1"}`, "An unnamed program"},
	} {
		s, dial := newStudio(t)
		a := newApp(t, dial, 5*time.Second)
		a.ask(`{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":` + c.info + `}}`)
		a.send(overview)
		if got := <-s.names; got != c.want {
			t.Errorf("%s: showed %q, want %q", c.info, got, c.want)
		}
		_ = s.Allow(<-s.asked, false)
		a.read()
	}
	s, dial := newStudio(t)
	a := newApp(t, dial, 5*time.Second)
	a.send(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"studio_overview","arguments":{},"_meta":{"io.modelcontextprotocol/protocolVersion":"` + modern + `","io.modelcontextprotocol/clientInfo":{"name":"new-client","title":"New app","version":"2"}}}}`)
	if got := <-s.names; got != "New app" {
		t.Errorf("newer protocol showed %q", got)
	}
	_ = s.Allow(<-s.asked, false)
	a.read()
}

func TestNothingIsReadBeforeRegistration(t *testing.T) {
	s, dial := newStudio(t)
	a := newApp(t, dial, 50*time.Millisecond)
	a.ask(old)
	has(t, a.ask(overview), "connecting")
	id := <-s.asked
	s.Answer(1, json.RawMessage(`{"leak":1}`), nil) // no read is open
	if err := s.Allow(id+5, true); err == nil {
		t.Fatal("allowed a program that is not there")
	}
	_ = s.Allow(id, false)
	<-s.gone
	has(t, a.ask(overview), `"declined"`)
	time.Sleep(50 * time.Millisecond)
	has(t, a.ask(overview), "connecting")
	_ = s.Allow(<-s.asked, true)

	// A second app can use the listener without displacing the first one.
	b := newApp(t, dial, time.Second)
	b.ask(old)
	b.send(overview)
	_ = s.Allow(<-s.asked, true)
	has(t, b.read(), `"tool":"studio_overview"`)
	has(t, a.ask(overview), `"tool":"studio_overview"`)
	s.Stop()
	<-s.gone
	<-s.gone
	time.Sleep(50 * time.Millisecond) // let the helper notice
	has(t, a.ask(overview), "access_off")

	s, dial = newStudio(t)
	conn, _ := dial(context.Background())
	_ = writeLine(conn, frame{ID: 1, Tool: "studio_overview"})
	if data, _ := io.ReadAll(conn); len(data) != 0 {
		t.Fatalf("answered a stranger: %s", data)
	}
	conn, _ = dial(context.Background())
	_ = writeLine(conn, hello{linkFormat, "Early", ""})
	_ = writeLine(conn, frame{ID: 1, Tool: "studio_overview"})
	if data, _ := io.ReadAll(conn); !strings.Contains(string(data), "declined") || strings.Contains(string(data), "result") {
		t.Fatalf("answered before permission: %s", data)
	}
}

func TestConcurrentClientsGetTheirOwnReplies(t *testing.T) {
	s, dial := newStudio(t)
	s.hold = make(chan struct{})
	a, b := newApp(t, dial, 5*time.Second), newApp(t, dial, 5*time.Second)
	a.ask(old)
	b.ask(old)
	a.send(overview)
	_ = s.Allow(<-s.asked, true)
	b.send(strings.Replace(overview, "studio_overview", "studio_check_show", 1))
	_ = s.Allow(<-s.asked, true)
	close(s.hold)
	has(t, b.read(), `"tool":"studio_check_show"`)
	has(t, a.read(), `"tool":"studio_overview"`)
	b.in.Close()
	<-s.gone
	has(t, a.ask(overview), `"tool":"studio_overview"`)
}

func TestStoppingEndsAReadInProgress(t *testing.T) {
	s, dial := newStudio(t)
	s.hold = make(chan struct{})
	a := newApp(t, dial, 5*time.Second)
	a.ask(old)
	a.send(overview)
	_ = s.Allow(<-s.asked, true)
	time.Sleep(50 * time.Millisecond)
	s.Stop()
	has(t, a.read(), "access_ended")
	close(s.hold) // a late answer has nowhere to go
	has(t, a.ask(overview), "access_off")
}

func TestLateAnswersAndCancelledReads(t *testing.T) {
	s, dial := newStudio(t)
	s.Reply = 60 * time.Millisecond
	s.hold = make(chan struct{})
	a := newApp(t, dial, 5*time.Second)
	a.ask(old)
	a.send(overview)
	_ = s.Allow(<-s.asked, true)
	has(t, a.read(), "no_answer")
	a.send(strings.Replace(overview, `"id":1`, `"id":7`, 1))
	a.send(`{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":7}}`)
	has(t, a.ask(`{"jsonrpc":"2.0","id":8,"method":"ping"}`), `"id":8`)
	time.Sleep(100 * time.Millisecond)
	close(s.hold)
	time.Sleep(20 * time.Millisecond)
	// The next thing out is this answer, not the cancelled or the late one.
	got := a.ask(strings.Replace(overview, `"id":1`, `"id":10`, 1))
	has(t, got, `"id":10`)
	has(t, got, `"tool":"studio_overview"`)
}

func TestTooManyReads(t *testing.T) {
	s, dial := newStudio(t)
	a := newApp(t, dial, 5*time.Second)
	a.ask(old)
	a.send(overview)
	_ = s.Allow(<-s.asked, true)
	a.read()
	for i := 1; i < PerMinute; i++ {
		a.ask(overview)
	}
	has(t, a.ask(overview), "too_many_reads")
	if _, err := newLineReader(strings.NewReader(strings.Repeat("x", 200)), 100).next(); err != errTooLong {
		t.Fatal("no limit on a line", err)
	}
}

// A full draft is far longer than a read, and must reach Studio whole.
func TestLongDraftsAndNoWayToApply(t *testing.T) {
	s, dial := newStudio(t)
	a := newApp(t, dial, 5*time.Second)
	a.ask(old)
	call := func(tool, args string) string {
		return `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"` + tool + `","arguments":` + args + `}}`
	}
	a.send(call("studio_propose", `{"explanation":"`+strings.Repeat("x", 200<<10)+`"}`))
	_ = s.Allow(<-s.asked, true)
	has(t, a.read(), `"tool":"studio_propose"`)
	has(t, a.ask(call("studio_draft_status", `{}`)), `"tool":"studio_draft_status"`)
	has(t, a.ask(call("studio_preview", `{}`)), `"tool":"studio_preview"`)
	has(t, a.ask(call("studio_design_effect", `{"name":"Comet"}`)), `"tool":"studio_design_effect"`)
	for _, tool := range []string{"studio_apply", "studio_save", "studio_export", "studio_upload"} {
		has(t, a.ask(call(tool, `{}`)), "Unknown tool")
	}
}

// An app shows its model the picture, and nobody pays to read one as text.
func TestPictures(t *testing.T) {
	rest, picture := takePicture(json.RawMessage(`{"note":"n","image":{"mimeType":"image/jpeg","data":"AAAA"}}`))
	if string(rest) != `{"note":"n"}` || fmt.Sprint(picture) != `map[data:AAAA mimeType:image/jpeg type:image]` {
		t.Fatal(string(rest), picture)
	}
	if rest, picture = takePicture(json.RawMessage(`{"note":"n"}`)); picture != nil || string(rest) != `{"note":"n"}` {
		t.Fatal(string(rest), picture)
	}
}

func TestLabels(t *testing.T) {
	if got := label("  a\u202e\n\tb  ", 60); got != "a b" {
		t.Fatalf("%q", got)
	}
	if got := label(strings.Repeat("é", 90), 60); len([]rune(got)) != 60 {
		t.Fatal(got)
	}
	var tools []struct{ Name string }
	if err := json.Unmarshal(toolsJSON, &tools); err != nil {
		t.Fatal(err)
	}
	for _, tool := range tools {
		if !isTool(tool.Name) {
			t.Fatal(tool.Name)
		}
	}
	if ValidSuffix(`..\other`) || !ValidSuffix("test-1") {
		t.Fatal("suffix")
	}
}
