package device

import (
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// A receiver says what it plays in PICOLUME.TXT.
//
//	format=5        the version every Studio looks for
//	formats=5,6     every show file version it plays, including format
//	features=L1     named playback features beyond those versions
//
// Receiver 0.3.0 writes only format, which means that version and nothing else.
// Anything repeated, malformed or contradictory leaves the receiver unconfirmed.

const maxDeclared = 8

var featureName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9.-]{0,15}$`)

// Needs is what a show file asks of a receiver.
type Needs struct {
	Format   int
	Features []string
}

type declaration struct {
	seen     map[string]bool
	format   int
	formats  []int
	features []string
	bad      bool
}

func (d *declaration) line(key, value string) {
	if d.seen == nil {
		d.seen = map[string]bool{}
	}
	if d.seen[key] {
		d.bad = true
		return
	}
	d.seen[key] = true
	switch key {
	case "format":
		n, ok := version(value)
		d.format, d.bad = n, d.bad || !ok
	case "formats":
		for _, part := range strings.Split(value, ",") {
			n, ok := version(strings.TrimSpace(part))
			if !ok || slices.Contains(d.formats, n) || len(d.formats) == maxDeclared {
				d.bad = true
				return
			}
			d.formats = append(d.formats, n)
		}
	case "features":
		if value == "" {
			return
		}
		for _, part := range strings.Split(value, ",") {
			part = strings.TrimSpace(part)
			if !featureName.MatchString(part) || slices.Contains(d.features, part) || len(d.features) == maxDeclared {
				d.bad = true
				return
			}
			d.features = append(d.features, part)
		}
	}
}

func version(s string) (int, bool) {
	n, err := strconv.ParseUint(s, 10, 16)
	return int(n), err == nil && n > 0
}

// result keeps nothing from a declaration that contradicts itself.
func (d *declaration) result() (format int, formats []int, features []string) {
	if d.bad || d.format == 0 {
		return 0, nil, nil
	}
	if d.formats == nil {
		d.formats = []int{d.format}
	}
	if !slices.Contains(d.formats, d.format) {
		return 0, nil, nil
	}
	return d.format, d.formats, d.features
}

// Missing says why a receiver cannot be trusted with a show file, or "".
func (r Receiver) Missing(need Needs) string {
	switch {
	case r.IDSource != "device" || r.PropID == nil || r.Board == "":
		return "receiver identity unconfirmed"
	case r.Firmware == "":
		return "firmware version missing"
	case r.Format == 0 || len(r.Formats) == 0:
		return "show format unconfirmed"
	case !slices.Contains(r.Formats, need.Format):
		return fmt.Sprintf("plays %s, needs v%d", versions(r.Formats), need.Format)
	}
	for _, f := range need.Features {
		if !slices.Contains(r.Features, f) {
			return "does not play " + f
		}
	}
	return ""
}

func versions(all []int) string {
	out := make([]string, len(all))
	for i, n := range all {
		out[i] = "v" + strconv.Itoa(n)
	}
	return strings.Join(out, ", ")
}
