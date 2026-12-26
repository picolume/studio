// Package access lets one AI app on this computer read the show open in one Studio window
// and suggest changes to it.
//
// The AI app launches a helper and talks to it over stdin and stdout. The helper
// passes named requests to Studio through a private pipe. Studio listens only
// while somebody has turned access on, and asks before it answers a new connection.
// No request can apply a change. That takes a person in the Studio window.
package access

import (
	"bufio"
	_ "embed"
	"encoding/json"
	"errors"
	"io"
	"regexp"
	"strings"
	"unicode"
)

//go:embed tools.json
var toolsJSON []byte

const (
	maxRequest = 256 << 10 // a full draft of 96 actions with long steps
	maxReply   = 4 << 20
	linkFormat = 1
)

// Failure is a refusal the AI app can act on.
type Failure struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Next    string `json:"next,omitempty"`
}

func (f *Failure) Error() string { return f.Message }

type hello struct {
	Hello   int    `json:"hello"`
	Name    string `json:"name"`
	Version string `json:"version"`
}

// frame is every line after the greeting, in both directions.
type frame struct {
	State  string          `json:"state,omitempty"` // "asking", "allowed", "declined" or "busy"
	ID     uint64          `json:"id,omitempty"`
	Tool   string          `json:"tool,omitempty"`
	Args   json.RawMessage `json:"args,omitempty"`
	Result json.RawMessage `json:"result,omitempty"`
	Error  *Failure        `json:"error,omitempty"`
}

func isTool(name string) bool {
	switch name {
	case "studio_overview", "studio_inspect", "studio_check_show",
		"studio_look", "studio_propose", "studio_draft_status", "studio_preview", "studio_design_effect":
		return true
	}
	return false
}

// label cleans a name another program gave itself before anyone sees it.
func label(s string, most int) string {
	s = strings.Map(func(r rune) rune {
		if !unicode.IsPrint(r) {
			return ' '
		}
		return r
	}, s)
	r := []rune(strings.Join(strings.Fields(s), " "))
	if len(r) > most {
		r = append(r[:most-1], '…')
	}
	return string(r)
}

var errTooLong = errors.New("message is too long")

type lineReader struct {
	r    *bufio.Reader
	most int
}

func newLineReader(r io.Reader, most int) *lineReader {
	return &lineReader{bufio.NewReaderSize(r, 32<<10), most}
}

// next returns one line without its ending, and never holds more than the limit.
func (l *lineReader) next() ([]byte, error) {
	var line []byte
	for {
		part, err := l.r.ReadSlice('\n')
		if len(line)+len(part) > l.most {
			return nil, errTooLong
		}
		line = append(line, part...)
		if err == bufio.ErrBufferFull {
			continue
		}
		if err != nil {
			return nil, err
		}
		return line, nil
	}
}

func writeLine(w io.Writer, v any) error {
	data, err := json.Marshal(v)
	if err != nil {
		return err
	}
	_, err = w.Write(append(data, '\n'))
	return err
}

var suffixPattern = regexp.MustCompile(`^[a-z0-9-]{1,40}$`)

// ValidSuffix reports whether a name can keep a test apart from a running Studio.
func ValidSuffix(s string) bool { return s == "" || suffixPattern.MatchString(s) }
