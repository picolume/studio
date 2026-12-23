package showbin

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"hash/fnv"
)

// LayeredVersion plays custom effects, layers and blends. Receivers from 0.4.0 accept it.
const (
	LayeredVersion   = 7
	LayeredMaxEvents = 2048
	LayeredMaxBytes  = 96 * 1024

	directorySize = 40
	recordAlign   = 8
)

// Sizes of the records that follow the directory, in file order, with the position
// of each count in the directory.
var layeredRecords = []struct {
	name     string
	size, at int
}{
	{"tempos", 32, 8}, {"clips", 64, 10}, {"spans", 24, 12}, {"layers", 32, 14}, {"customs", 64, 16},
	{"darks", 32, 18}, {"height sets", 8, 26}, {"looks", 20, 20}, {"stops", 4, 22}, {"ranges", 4, 24},
	{"heights", 4, 32}, {"keys", 10, 28},
}

// Version is the show file format this show is written in.
func (s *Show) Version() int {
	if len(s.Layered) > 0 {
		return LayeredVersion
	}
	return FormatVersion
}

// writeLayered puts the editor's compiled lighting between the prop table and the
// remote cues, where the remote already looks for them. The receiver checks every
// record. This only makes sure that the file is whole and within its limits.
func writeLayered(s *Show) (*Result, error) {
	body := s.Layered
	le := binary.LittleEndian
	if len(body) < directorySize || len(body) > LayeredMaxBytes || len(body)%recordAlign != 0 || int(le.Uint32(body)) != len(body) {
		return nil, fmt.Errorf("lighting of %d bytes is incomplete or over the receiver limit", len(body))
	}
	if le.Uint16(body[30:]) != 0 || le.Uint32(body[36:]) != 0 {
		return nil, errors.New("lighting uses reserved fields")
	}
	size := directorySize
	counts := map[string]int{}
	for _, r := range layeredRecords {
		n := int(le.Uint16(body[r.at:]))
		if r.name == "heights" {
			n = int(le.Uint32(body[r.at:]))
		}
		if n > LayeredMaxBytes {
			return nil, fmt.Errorf("lighting has too many %s", r.name)
		}
		counts[r.name] = n
		size += n * r.size
	}
	events := counts["spans"] + counts["layers"]
	switch {
	case size > len(body) || len(body)-size >= recordAlign:
		return nil, errors.New("lighting records do not match their directory")
	case counts["tempos"] == 0 || counts["clips"] == 0 || counts["spans"] == 0:
		return nil, errors.New("lighting has nothing to play")
	case events > LayeredMaxEvents:
		return nil, fmt.Errorf("show has %d events; receivers play at most %d", events, LayeredMaxEvents)
	case counts["keys"] > MaxKeys:
		return nil, fmt.Errorf("show has %d keyframes; receivers hold at most %d", counts["keys"], MaxKeys)
	}
	lut, err := buildLUT(s.Profiles)
	if err != nil {
		return nil, err
	}

	buf := new(bytes.Buffer)
	buf.Grow(headerSize + len(lut) + len(body) + cueBlockSize)
	write(buf, uint32(0x5049434F))
	write(buf, uint16(LayeredVersion))
	buf.Write(make([]byte, headerSize-6))
	buf.Write(lut)
	check := fnv.New32a()
	check.Write(buf.Bytes())
	check.Write(body[:4])
	check.Write(body[8:])
	buf.Write(body[:4])
	write(buf, check.Sum32())
	buf.Write(body[8:])
	writeCues(buf, s.Cues)
	return &Result{Bytes: buf.Bytes(), EventCount: events}, nil
}
