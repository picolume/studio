package showbin

import (
	"encoding/binary"
	"encoding/json"
	"hash/fnv"
	"os"
	"slices"
	"testing"
)

func layeredFixture(t *testing.T) *Show {
	data, err := os.ReadFile("testdata/looks_wire.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct{ Show Show }
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	return &fixture.Show
}

func TestLayeredFile(t *testing.T) {
	show := layeredFixture(t)
	res, err := Write(show)
	if err != nil {
		t.Fatal(err)
	}
	const body = headerSize + TotalProps*propConfigSize
	le := binary.LittleEndian
	if show.Version() != 7 || le.Uint16(res.Bytes[4:]) != 7 || le.Uint32(res.Bytes[6:]) != 0 {
		t.Fatal("wrong header")
	}
	end := body + int(le.Uint32(res.Bytes[body:]))
	if len(res.Bytes) != end+cueBlockSize || string(res.Bytes[end:end+4]) != "CUE1" {
		t.Fatal("the remote would not find its cues")
	}
	check := fnv.New32a()
	check.Write(res.Bytes[:body+4])
	check.Write(res.Bytes[body+8 : end])
	if check.Sum32() != le.Uint32(res.Bytes[body+4:]) {
		t.Fatal("wrong checksum")
	}
	// Without anything special the same show is written as before.
	show.Layered = nil
	if show.Version() != FormatVersion {
		t.Fatal("wrong version")
	}
}

func TestLayeredFileMustBeWhole(t *testing.T) {
	good := layeredFixture(t).Layered
	for name, change := range map[string]func([]byte) []byte{
		"short":       func(b []byte) []byte { return b[:30] },
		"cut":         func(b []byte) []byte { return b[:len(b)-8] },
		"uneven":      func(b []byte) []byte { return append(b, 0) },
		"huge":        func(b []byte) []byte { return append(b, make([]byte, LayeredMaxBytes)...) },
		"no clips":    func(b []byte) []byte { b[10], b[11] = 0, 0; return b },
		"extra spans": func(b []byte) []byte { b[12]++; return b },
		"heights":     func(b []byte) []byte { b[35] = 255; return b },
		"reserved":    func(b []byte) []byte { b[30] = 1; return b },
	} {
		if _, err := Write(&Show{Layered: change(slices.Clone(good))}); err == nil {
			t.Error("accepted", name)
		}
	}
}
