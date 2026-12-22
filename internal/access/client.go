package access

import (
	"context"
	"encoding/json"
	"net"
	"sync"
	"time"
)

var (
	errOff = &Failure{Code: "access_off", Message: "Studio is closed or is not open to AI apps.",
		Next: "Ask the user to open their show in PicoLume Studio and choose Project, Connect an AI app, Turn on."}
	errAsking = &Failure{Code: "waiting_for_permission", Message: "Studio is asking the user whether to allow this app.",
		Next: "Ask the user to choose Allow in PicoLume Studio, then try again."}
	errDeclined = &Failure{Code: "declined", Message: "The user did not allow this app to read the show.",
		Next: "Do not ask again unless the user wants to."}
	errBusy = &Failure{Code: "busy", Message: "Studio is already connected to another AI app.",
		Next: "Ask the user to disconnect it in Studio first."}
	errEnded = &Failure{Code: "access_ended", Message: "Studio ended the connection. The show may have been closed or replaced.",
		Next: "Ask the user to turn access on again in PicoLume Studio."}
)

// link is the helper's connection to a Studio window. It connects on the first read.
type link struct {
	dial func(context.Context) (net.Conn, error)
	wait time.Duration

	mu   sync.Mutex
	open *session
}

type session struct {
	conn    net.Conn
	decided chan struct{} // closed once state is known
	state   string
	told    bool          // the app knows it was refused. Guarded by link.mu
	gone    chan struct{} // closed when the connection ends
	mu      sync.Mutex
	next    uint64
	waiting map[uint64]chan frame
}

func (l *link) close() {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.open != nil {
		l.open.conn.Close()
	}
}

func (l *link) connect(ctx context.Context, name, version string) (*session, *Failure) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if s := l.open; s != nil {
		select {
		case <-s.gone:
			// Say once that it ended instead of quietly asking for access again.
			l.open = nil
			if s.state == "allowed" {
				return nil, errEnded
			}
			if s.state == "declined" && !s.told {
				return nil, errDeclined
			}
		default:
			return s, nil
		}
	}
	dialing, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	conn, err := l.dial(dialing)
	if err != nil {
		return nil, errOff
	}
	_ = conn.SetWriteDeadline(time.Now().Add(2 * time.Second))
	if writeLine(conn, hello{linkFormat, name, version}) != nil {
		conn.Close()
		return nil, errOff
	}
	_ = conn.SetWriteDeadline(time.Time{})
	s := &session{conn: conn, decided: make(chan struct{}), gone: make(chan struct{}), waiting: map[uint64]chan frame{}}
	l.open = s
	go s.read()
	return s, nil
}

func (s *session) read() {
	lines := newLineReader(s.conn, maxReply)
	known := false
	defer func() {
		s.conn.Close()
		if !known {
			close(s.decided)
		}
		close(s.gone)
	}()
	for {
		line, err := lines.next()
		var f frame
		if err != nil || json.Unmarshal(line, &f) != nil {
			return
		}
		if f.State != "" {
			if !known && f.State != "asking" {
				s.state, known = f.State, true
				close(s.decided)
			}
			continue
		}
		s.mu.Lock()
		ch := s.waiting[f.ID]
		delete(s.waiting, f.ID)
		s.mu.Unlock()
		if ch != nil {
			ch <- f
		}
	}
}

func (l *link) call(ctx context.Context, name, version, tool string, args json.RawMessage) (json.RawMessage, *Failure) {
	s, failure := l.connect(ctx, name, version)
	if failure != nil {
		return nil, failure
	}
	timer := time.NewTimer(l.wait)
	defer timer.Stop()
	select {
	case <-s.decided:
	case <-timer.C:
		return nil, errAsking
	case <-ctx.Done():
		return nil, errAsking
	}
	switch s.state {
	case "allowed":
	case "busy":
		return nil, errBusy
	case "declined":
		l.mu.Lock()
		s.told = true
		l.mu.Unlock()
		return nil, errDeclined
	default:
		return nil, errEnded
	}
	ch := make(chan frame, 1)
	s.mu.Lock()
	s.next++
	id := s.next
	s.waiting[id] = ch
	_ = s.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	err := writeLine(s.conn, frame{ID: id, Tool: tool, Args: args})
	s.mu.Unlock()
	if err != nil {
		s.conn.Close()
		return nil, l.ended(s)
	}
	select {
	case f := <-ch:
		if f.Error != nil {
			return nil, f.Error
		}
		return f.Result, nil
	case <-s.gone:
		// The reply can arrive just before the connection closes.
		select {
		case f := <-ch:
			if f.Error == nil {
				return f.Result, nil
			}
			return nil, f.Error
		default:
			return nil, l.ended(s)
		}
	case <-ctx.Done():
		s.mu.Lock()
		delete(s.waiting, id)
		s.mu.Unlock()
		return nil, errEnded
	}
}

// ended reports the end of a connection once, so the next read may ask again.
func (l *link) ended(s *session) *Failure {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.open == s {
		l.open = nil
	}
	return errEnded
}
