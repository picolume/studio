package access

import (
	"encoding/json"
	"errors"
	"net"
	"sync"
	"time"
)

// Events tell the Studio window what happened. They must not block.
type Events struct {
	// Asking registers a new client with the window before its first request.
	Asking func(connection uint64, name, version string)
	// Call is a read to answer with Reply.
	Call func(connection, call uint64, tool string, args json.RawMessage)
	// Gone is a program that left or was sent away.
	Gone func(connection uint64)
}

// Host is shared by local clients. Each has its own connection and reply channel.
type Host struct {
	events  Events
	listen  func() (net.Listener, error)
	Patient time.Duration // how long to wait for the window to register a client
	Reply   time.Duration // how long the window has to answer a read

	mu       sync.Mutex
	listener net.Listener
	guests   map[uint64]*guest
	next     uint64
}

type guest struct {
	id      uint64
	conn    net.Conn
	writeMu sync.Mutex
	answer  chan bool
	allowed bool
	call    uint64
	reply   chan frame
}

// PerMinute is far more than a conversation needs, and stops a runaway program.
const PerMinute = 120
const maxGuests = 16

func NewHost(listen func() (net.Listener, error), events Events) *Host {
	return &Host{events: events, listen: listen, Patient: 10 * time.Second, Reply: 10 * time.Second}
}

// Start begins listening. The window acknowledges each new client.
func (h *Host) Start() error {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.listener != nil {
		return nil
	}
	l, err := h.listen()
	if err != nil {
		return err
	}
	h.listener = l
	h.guests = make(map[uint64]*guest)
	go h.accept(l)
	return nil
}

// Stop ends any connection and stops listening.
func (h *Host) Stop() {
	h.mu.Lock()
	l, guests := h.listener, h.guests
	h.listener, h.guests = nil, nil
	h.mu.Unlock()
	for _, g := range guests {
		g.conn.Close()
	}
	if l != nil {
		l.Close()
	}
}

func (h *Host) accept(l net.Listener) {
	for {
		conn, err := l.Accept()
		if err != nil {
			h.mu.Lock()
			current := h.listener == l
			h.mu.Unlock()
			if !current || errors.Is(err, net.ErrClosed) {
				return
			}
			time.Sleep(100 * time.Millisecond)
			continue
		}
		go h.serve(l, conn)
	}
}

func (h *Host) serve(l net.Listener, conn net.Conn) {
	defer conn.Close()
	lines := newLineReader(conn, maxRequest)
	_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
	line, err := lines.next()
	var hi hello
	if err != nil || json.Unmarshal(line, &hi) != nil || hi.Hello != linkFormat {
		return
	}
	_ = conn.SetReadDeadline(time.Time{})

	h.mu.Lock()
	if h.listener != l {
		h.mu.Unlock()
		return
	}
	if len(h.guests) >= maxGuests {
		h.mu.Unlock()
		_ = writeLine(conn, frame{State: "busy"})
		return
	}
	h.next++
	g := &guest{id: h.next, conn: conn, answer: make(chan bool, 1), reply: make(chan frame, 1)}
	h.guests[g.id] = g
	h.mu.Unlock()
	defer func() {
		h.mu.Lock()
		delete(h.guests, g.id)
		h.mu.Unlock()
		h.events.Gone(g.id)
	}()

	if g.send(frame{State: "asking"}) != nil {
		return
	}
	name := label(hi.Name, 60)
	if name == "" {
		name = "An unnamed program"
	}
	h.events.Asking(g.id, name, label(hi.Version, 30))

	// Reading also notices a program that leaves during registration.
	calls := make(chan frame)
	left := make(chan struct{})
	done := make(chan struct{})
	defer close(done)
	go func() {
		defer close(left)
		for {
			line, err := lines.next()
			var f frame
			if err != nil || json.Unmarshal(line, &f) != nil {
				return
			}
			select {
			case calls <- f:
			case <-done:
				return
			}
		}
	}()

	timer := time.NewTimer(h.Patient)
	defer timer.Stop()
	allowed := false
	select {
	case allowed = <-g.answer:
	case <-timer.C:
	case <-left:
		return
	case <-calls: // no requests before registration
	}
	h.mu.Lock()
	allowed = allowed && h.guests[g.id] == g
	g.allowed = allowed
	h.mu.Unlock()
	if !allowed {
		_ = g.send(frame{State: "declined"})
		return
	}
	if g.send(frame{State: "allowed"}) != nil {
		return
	}

	started, used := time.Now(), 0
	for {
		var f frame
		select {
		case f = <-calls:
		case <-left:
			return
		}
		if time.Since(started) > time.Minute {
			started, used = time.Now(), 0
		}
		used++
		out := frame{ID: f.ID}
		switch {
		case !isTool(f.Tool):
			out.Error = &Failure{Code: "bad_request", Message: "Studio does not have that tool."}
		case used > PerMinute:
			out.Error = &Failure{Code: "too_many_reads", Message: "That is too many reads at once.", Next: "Wait a minute."}
		default:
			reply, ok := h.ask(g, f, left)
			if !ok {
				return
			}
			out.Result, out.Error = reply.Result, reply.Error
		}
		if g.send(out) != nil {
			return
		}
	}
}

// ask passes one read to the window. A late answer to an earlier read never reaches the program.
func (h *Host) ask(g *guest, f frame, left <-chan struct{}) (frame, bool) {
	h.mu.Lock()
	if h.guests[g.id] != g {
		h.mu.Unlock()
		return frame{}, false
	}
	h.next++
	g.call = h.next
	select {
	case <-g.reply:
	default:
	}
	h.mu.Unlock()
	h.events.Call(g.id, g.call, f.Tool, f.Args)
	timer := time.NewTimer(h.Reply)
	defer timer.Stop()
	select {
	case r := <-g.reply:
		return r, true
	case <-left:
		return frame{}, false
	case <-timer.C:
		h.mu.Lock()
		g.call = 0
		h.mu.Unlock()
		return frame{Error: &Failure{Code: "no_answer", Message: "Studio took too long to answer.", Next: "Try again."}}, true
	}
}

// Allow acknowledges registration in the current Studio window.
func (h *Host) Allow(connection uint64, yes bool) error {
	h.mu.Lock()
	defer h.mu.Unlock()
	g := h.guests[connection]
	if g == nil {
		return errors.New("That program has already left.")
	}
	select {
	case g.answer <- yes:
	default:
	}
	return nil
}

// Answer returns the window's reply to a read. Anything out of date is dropped.
func (h *Host) Answer(call uint64, result json.RawMessage, failure *Failure) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, g := range h.guests {
		if g.allowed && call != 0 && g.call == call {
			g.call = 0
			g.reply <- frame{Result: result, Error: failure}
			return
		}
	}
}

func (g *guest) send(f frame) error {
	g.writeMu.Lock()
	defer g.writeMu.Unlock()
	_ = g.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	return writeLine(g.conn, f)
}
