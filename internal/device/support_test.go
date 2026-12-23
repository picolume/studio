package device

import (
	"reflect"
	"strings"
	"testing"
)

func TestDeclaredSupport(t *testing.T) {
	const who = "source=device\nprop=3\nfirmware=0.4.0\nboard=0123456789ABCDEF\n"
	layered := Needs{Format: 6, Features: []string{"L1"}}
	for _, c := range []struct {
		lines    string
		formats  []int
		features []string
		v5, v6   string // why each is refused
	}{
		{"format=5", []int{5}, nil, "", "needs a firmware update to play this show"},
		{"format=5\nformats=5,6\nfeatures=L1", []int{5, 6}, []string{"L1"}, "", ""},
		{"FORMATS = 5 , 6\nfeatures=\nformat=5", []int{5, 6}, nil, "", "does not play L1"},
		{"format=6\nformats=6\nfeatures=L1,L2", []int{6}, []string{"L1", "L2"}, "needs a firmware update to play this show", ""},
		{"format=5\nfeatures=L1", []int{5}, []string{"L1"}, "", "needs a firmware update to play this show"},
		{"", nil, nil, "show format unconfirmed", "show format unconfirmed"},
		{"formats=5,6", nil, nil, "show format unconfirmed", "show format unconfirmed"},
		{"format=5\nformats=6", nil, nil, "show format unconfirmed", "show format unconfirmed"},
		{"format=0\nformats=0", nil, nil, "show format unconfirmed", "show format unconfirmed"},
		{"format=5\nformats=1,2,3,4,5,6,7,8,9", nil, nil, "show format unconfirmed", "show format unconfirmed"},
		{"format=5\nfeatures=" + strings.Repeat("a", 17), nil, nil, "show format unconfirmed", "show format unconfirmed"},
	} {
		dir := receiverDrive(t, map[string]string{"INDEX.HTM": "<title>PicoLume Receiver</title>", "show.bin": "", InfoFile: who + c.lines + "\n"})
		r, ok := inspectDrive(dir)
		if !ok || !reflect.DeepEqual(r.Formats, c.formats) || !reflect.DeepEqual(r.Features, c.features) {
			t.Errorf("%q: read %v %v", c.lines, r.Formats, r.Features)
		}
		if got := r.Missing(Needs{Format: 5}); got != c.v5 {
			t.Errorf("%q: v5 %q, want %q", c.lines, got, c.v5)
		}
		if got := r.Missing(layered); got != c.v6 {
			t.Errorf("%q: layered %q, want %q", c.lines, got, c.v6)
		}
	}
	// Only firmware can vouch for playback. A tag that Studio wrote cannot.
	dir := receiverDrive(t, map[string]string{"INDEX.HTM": "<title>PicoLume Receiver</title>", "show.bin": "", InfoFile: "prop=3\nsource=studio\nformat=5\nformats=5,6\n"})
	if r, _ := inspectDrive(dir); r.Formats != nil || r.Missing(Needs{Format: 5}) != "receiver identity unconfirmed" {
		t.Error("trusted a tag", r)
	}
}
