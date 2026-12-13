// Package showbin writes PicoLume v3, v4 and v5 show.bin files.
//
// Unlike the original Studio's bingen package, showbin does not know about
// tracks, groups or effects as the editor models them. The editor compiles a
// show into a flat, priority-ordered event list and showbin only lays out bytes.
//
// Receiver firmware scans events in file order and plays the FIRST event that
// is active at the current time and targets its prop. Event order is therefore
// layer priority: earlier events win. showbin preserves the order it is given
// and never inserts gap-filling OFF events (a prop with no active event is
// already OFF), so lower layers show through wherever higher layers are empty.
package showbin

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"
)

const (
	// TotalProps is the number of addressable prop IDs (1-based).
	TotalProps = 224
	// MaskWords is the number of uint32 words in an event's prop mask.
	MaskWords = 7
	// Whole-strip shows stay byte-compatible with existing receivers.
	FormatVersion          = 3
	SegmentFormatVersion   = 4
	AnimationFormatVersion = 5
	MaxKeys                = 1024
	// ReceiverMaxEvents mirrors MAX_EVENTS in the receiver firmware. Receivers
	// silently ignore events past this count, so the writer rejects them.
	ReceiverMaxEvents = 512

	headerSize     = 16
	propConfigSize = 8
	eventSize      = 48
	cueBlockSize   = 32

	defaultLedCount   = 164
	defaultBrightness = 255
)

// EffectCodes maps effect IDs to the receiver's effect codes.
var EffectCodes = map[string]uint8{
	"off": 0, "solid": 1, "flash": 2, "strobe": 3, "rainbow": 4, "rainbowHold": 5, "chase": 6,
	"wipe": 9, "scanner": 10, "meteor": 11, "fire": 12, "heartbeat": 13,
	"glitch": 14, "energy": 15, "sparkle": 16, "breathe": 17, "alternate": 18,
}

// Profile is the hardware description shared by a set of props.
type Profile struct {
	Props         []int `json:"props"`
	LedCount      int   `json:"ledCount"`
	LedType       int   `json:"ledType"`
	ColorOrder    int   `json:"colorOrder"`
	BrightnessCap int   `json:"brightnessCap"`
}

type LEDRange struct {
	Offset int `json:"offset"`
	Count  int `json:"count"`
}

type LightKey struct {
	At         int     `json:"at"`
	Brightness int     `json:"brightness"`
	Color      string  `json:"color"`
	Speed      float64 `json:"speed"`
	Width      float64 `json:"width"`
	Curve      string  `json:"curve"`
}

// Event is one compiled lighting instruction.
type Event struct {
	Keys       []LightKey `json:"keys,omitempty"`
	Range      *LEDRange  `json:"range,omitempty"`
	StartMs    uint32     `json:"startMs"`
	DurationMs uint32     `json:"durationMs"`
	Effect     string     `json:"effect"`
	Color      string     `json:"color"`
	Color2     string     `json:"color2"`
	Speed      float64    `json:"speed"`
	Width      float64    `json:"width"`
	Reverse    bool       `json:"reverse"`
	Props      []int      `json:"props"`
}

// Show is the compiler's output and showbin's input.
type Show struct {
	Profiles []Profile `json:"profiles"`
	Events   []Event   `json:"events"`
	// Cues holds remote cue times for buttons A-D in milliseconds; nil means unassigned.
	Cues [4]*uint32 `json:"cues"`
}

// Result is a written show.bin.
type Result struct {
	Bytes      []byte `json:"bytes"`
	EventCount int    `json:"eventCount"`
}

// V5 uses v4 records followed by an ordered keyframe table and optional remote cues.
func Write(s *Show) (*Result, error) {
	if s == nil {
		return nil, errors.New("show is nil")
	}
	if len(s.Events) > ReceiverMaxEvents {
		return nil, fmt.Errorf("show has %d events; receivers play at most %d", len(s.Events), ReceiverMaxEvents)
	}

	lut, err := buildLUT(s.Profiles)
	if err != nil {
		return nil, err
	}

	buf := new(bytes.Buffer)
	buf.Grow(headerSize + TotalProps*propConfigSize + len(s.Events)*eventSize + cueBlockSize)

	write(buf, uint32(0x5049434F)) // "PICO"
	segmented := slices.ContainsFunc(s.Events, func(e Event) bool { return e.Range != nil })
	version := uint16(FormatVersion)
	if segmented {
		version = SegmentFormatVersion
	}
	keyTable, err := encodeKeys(s.Events)
	if err != nil {
		return nil, err
	}
	if len(keyTable) > 0 {
		version = AnimationFormatVersion
	}
	write(buf, version)
	write(buf, uint16(len(s.Events)))
	write(buf, uint16(len(keyTable)/10))
	buf.Write(make([]byte, 6))
	buf.Write(lut)

	var first Event
	remaining := 0
	for i, e := range s.Events {
		if err := writeEvent(buf, e); err != nil {
			return nil, fmt.Errorf("event %d: %w", i, err)
		}
		if version == FormatVersion {
			continue
		}
		if e.Range == nil {
			if remaining != 0 {
				return nil, errors.New("incomplete segment group")
			}
			write(buf, uint32(0))
			continue
		}
		ledCount := func(id int) int { return int(binary.LittleEndian.Uint16(lut[(id-1)*propConfigSize:])) }
		leds := ledCount(e.Props[0])
		if remaining == 0 {
			first, remaining = e, leds
		}
		r := e.Range
		if e.Effect == "off" || leds > 4096 || r.Offset != leds-remaining || r.Count < 1 || r.Count > remaining ||
			first.StartMs != e.StartMs || first.DurationMs != e.DurationMs || !slices.Equal(first.Props, e.Props) ||
			slices.ContainsFunc(e.Props, func(id int) bool { return ledCount(id) != leds }) {
			return nil, fmt.Errorf("invalid segment group at event %d", i)
		}
		write(buf, uint16(r.Offset))
		write(buf, uint16(r.Count))
		remaining -= r.Count
	}
	if remaining != 0 {
		return nil, errors.New("incomplete segment group")
	}

	buf.Write(keyTable)
	writeCues(buf, s.Cues)

	return &Result{Bytes: buf.Bytes(), EventCount: len(s.Events)}, nil
}

func encodeKeys(events []Event) ([]byte, error) {
	curves := []string{"Linear", "Smooth", "Ease in", "Ease out", "Hold"}
	var table bytes.Buffer
	for i, event := range events {
		keys := event.Keys
		if len(keys) == 0 {
			continue
		}
		if len(keys) > 16 || keys[0].At != 0 || keys[len(keys)-1].At != 100 || table.Len()/10+len(keys) > MaxKeys {
			return nil, fmt.Errorf("event %d has invalid keyframe timing or exceeds capacity", i)
		}
		last := -1
		for _, k := range keys {
			curve := slices.Index(curves, k.Curve)
			rgb, err := parseColor(k.Color)
			if err != nil || len(k.Color) != 7 || k.Color[0] != '#' || k.At <= last || k.At > 100 || k.Brightness < 0 || k.Brightness > 100 || !(k.Speed >= .05 && k.Speed <= 5 && k.Width >= .05 && k.Width <= 1) || curve < 0 {
				return nil, fmt.Errorf("event %d has an invalid keyframe", i)
			}
			last = k.At
			write(&table, uint16(i))
			table.Write([]byte{byte(k.At), byte(k.Brightness), byte(rgb >> 16), byte(rgb >> 8), byte(rgb), byte(math.Round(k.Speed * 50)), byte(math.Round(k.Width * 100)), byte(curve)})
		}
	}
	return table.Bytes(), nil
}

func buildLUT(profiles []Profile) ([]byte, error) {
	type cfg struct {
		leds                      uint16
		ledType, order, maxBright uint8
	}
	table := make([]cfg, TotalProps+1)
	for i := 1; i <= TotalProps; i++ {
		table[i] = cfg{leds: defaultLedCount, maxBright: defaultBrightness}
	}
	for pi, p := range profiles {
		if p.LedCount < 0 || p.LedCount > 0xFFFF {
			return nil, fmt.Errorf("profile %d: LED count %d out of range", pi, p.LedCount)
		}
		for _, id := range p.Props {
			if id < 1 || id > TotalProps {
				return nil, fmt.Errorf("profile %d: prop %d out of range 1-%d", pi, id, TotalProps)
			}
			table[id] = cfg{
				leds:      uint16(p.LedCount),
				ledType:   clampByte(float64(p.LedType)),
				order:     clampByte(float64(p.ColorOrder)),
				maxBright: clampByte(float64(p.BrightnessCap)),
			}
		}
	}
	out := new(bytes.Buffer)
	for i := 1; i <= TotalProps; i++ {
		c := table[i]
		write(out, c.leds)
		out.Write([]byte{c.ledType, c.order, c.maxBright, 0, 0, 0})
	}
	return out.Bytes(), nil
}

func writeEvent(buf *bytes.Buffer, e Event) error {
	code, ok := EffectCodes[e.Effect]
	if !ok {
		return fmt.Errorf("unknown effect %q", e.Effect)
	}
	if e.DurationMs == 0 {
		return errors.New("duration must be greater than 0")
	}
	if len(e.Props) == 0 {
		return errors.New("event targets no props")
	}
	var mask [MaskWords]uint32
	for _, id := range e.Props {
		if id < 1 || id > TotalProps {
			return fmt.Errorf("prop %d out of range 1-%d", id, TotalProps)
		}
		mask[(id-1)/32] |= 1 << uint((id-1)%32)
	}
	c1, err := parseColor(e.Color)
	if err != nil {
		return err
	}
	c2, err := parseColor(e.Color2)
	if err != nil {
		return err
	}
	speed := e.Speed
	if speed <= 0 {
		speed = 1
	}
	var flags uint8
	if e.Reverse {
		flags |= 0x01
	}

	write(buf, e.StartMs)
	write(buf, e.DurationMs)
	buf.Write([]byte{code, clampByte(speed * 50), clampByte(e.Width * 255), flags})
	write(buf, c1)
	write(buf, c2)
	for _, m := range mask {
		write(buf, m)
	}
	return nil
}

func writeCues(buf *bytes.Buffer, cues [4]*uint32) {
	any := false
	for _, c := range cues {
		if c != nil {
			any = true
		}
	}
	if !any {
		return
	}
	buf.Write([]byte("CUE1"))
	write(buf, uint16(1))
	write(buf, uint16(4))
	for _, c := range cues {
		if c == nil {
			write(buf, uint32(0xFFFFFFFF))
		} else {
			write(buf, *c)
		}
	}
	buf.Write(make([]byte, 8))
}

func parseColor(hex string) (uint32, error) {
	h := strings.TrimPrefix(strings.TrimSpace(hex), "#")
	if h == "" {
		return 0, nil
	}
	if len(h) != 6 {
		return 0, fmt.Errorf("color %q is not #RRGGBB", hex)
	}
	v, err := strconv.ParseUint(h, 16, 32)
	if err != nil {
		return 0, fmt.Errorf("color %q is not #RRGGBB", hex)
	}
	return uint32(v), nil
}

// clampByte converts a float to a byte. Go's float-to-uint8 conversion is
// implementation-defined out of range, so clamp explicitly.
func clampByte(v float64) uint8 {
	if v <= 0 {
		return 0
	}
	if v >= 255 {
		return 255
	}
	return uint8(v)
}

func write(buf *bytes.Buffer, v any) {
	// bytes.Buffer writes never fail; binary.Write only errors on unsupported types.
	if err := binary.Write(buf, binary.LittleEndian, v); err != nil {
		panic(err)
	}
}
