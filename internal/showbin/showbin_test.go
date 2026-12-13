package showbin

import (
	"encoding/binary"
	"strings"
	"testing"
)

func u32(b []byte, off int) uint32 { return binary.LittleEndian.Uint32(b[off:]) }
func u16(b []byte, off int) uint16 { return binary.LittleEndian.Uint16(b[off:]) }

const eventsOffset = headerSize + TotalProps*propConfigSize // 0x710

func TestRejectBrokenSegmentGroup(t *testing.T) {
	first := Event{DurationMs: 1000, Effect: "solid", Props: []int{1}, Range: &LEDRange{Count: 30}}
	second := first
	second.Range = &LEDRange{Offset: 30, Count: 134}
	if _, err := Write(&Show{Events: []Event{first, second}}); err != nil {
		t.Fatal(err)
	}
	for _, change := range []func(*Event){
		func(e *Event) { e.Range = nil },
		func(e *Event) { e.StartMs = 1 },
		func(e *Event) { e.Props = []int{2} },
		func(e *Event) { e.Range = &LEDRange{Offset: 31, Count: 133} },
		func(e *Event) { e.Range = &LEDRange{Offset: 30, Count: 135} },
		func(e *Event) { e.Range = &LEDRange{Offset: 30, Count: 133} },
	} {
		broken := second
		change(&broken)
		if _, err := Write(&Show{Events: []Event{first, broken}}); err == nil {
			t.Errorf("accepted invalid segment %+v", broken)
		}
	}
}

func TestHeaderAndLayout(t *testing.T) {
	cue := uint32(12345)
	res, err := Write(&Show{
		Profiles: []Profile{{Props: []int{1, 2}, LedCount: 48, LedType: 1, ColorOrder: 2, BrightnessCap: 200}},
		Events: []Event{
			{StartMs: 1000, DurationMs: 500, Effect: "chase", Color: "#FF8000", Color2: "#000010", Speed: 2, Width: 0.5, Reverse: true, Props: []int{1, 33, 224}},
		},
		Cues: [4]*uint32{&cue, nil, nil, nil},
	})
	if err != nil {
		t.Fatal(err)
	}
	b := res.Bytes
	if want := eventsOffset + eventSize + cueBlockSize; len(b) != want {
		t.Fatalf("size = %d, want %d", len(b), want)
	}
	if u32(b, 0) != 0x5049434F || u16(b, 4) != 3 || u16(b, 6) != 1 {
		t.Fatalf("bad header % x", b[:8])
	}
	if eventsOffset != 0x710 {
		t.Fatalf("events offset = %#x, want 0x710", eventsOffset)
	}

	// LUT: prop 1 uses the profile, prop 3 falls back to defaults.
	p1 := headerSize
	if u16(b, p1) != 48 || b[p1+2] != 1 || b[p1+3] != 2 || b[p1+4] != 200 {
		t.Fatalf("prop 1 LUT = % x", b[p1:p1+8])
	}
	p3 := headerSize + 2*propConfigSize
	if u16(b, p3) != defaultLedCount || b[p3+4] != defaultBrightness {
		t.Fatalf("prop 3 LUT = % x", b[p3:p3+8])
	}

	e := eventsOffset
	if u32(b, e) != 1000 || u32(b, e+4) != 500 {
		t.Fatal("bad event timing")
	}
	if b[e+8] != EffectCodes["chase"] || b[e+9] != 100 || b[e+10] != 127 || b[e+11] != 1 {
		t.Fatalf("bad effect bytes % x", b[e+8:e+12])
	}
	if u32(b, e+12) != 0xFF8000 || u32(b, e+16) != 0x000010 {
		t.Fatal("bad colors")
	}
	if u32(b, e+20) != 1 || u32(b, e+24) != 1 || u32(b, e+20+6*4) != 1<<31 {
		t.Fatalf("bad mask % x", b[e+20:e+48])
	}

	c := e + eventSize
	if string(b[c:c+4]) != "CUE1" || u32(b, c+8) != 12345 || u32(b, c+12) != 0xFFFFFFFF {
		t.Fatalf("bad cue block % x", b[c:])
	}
}

func TestNoCueBlockWhenNoCues(t *testing.T) {
	res, err := Write(&Show{Events: []Event{{DurationMs: 1, Effect: "solid", Props: []int{1}}}})
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Bytes) != eventsOffset+eventSize {
		t.Fatalf("size = %d", len(res.Bytes))
	}
}

func TestPreservesPriorityOrder(t *testing.T) {
	res, err := Write(&Show{Events: []Event{
		{StartMs: 5000, DurationMs: 10, Effect: "flash", Props: []int{1}},
		{StartMs: 0, DurationMs: 9000, Effect: "solid", Props: []int{1}},
	}})
	if err != nil {
		t.Fatal(err)
	}
	if u32(res.Bytes, eventsOffset) != 5000 || u32(res.Bytes, eventsOffset+eventSize) != 0 {
		t.Fatal("events were reordered; order is layer priority and must be preserved")
	}
}

func TestRejectsInvalidInput(t *testing.T) {
	ok := Event{DurationMs: 1, Effect: "solid", Props: []int{1}}
	cases := map[string]Show{
		"unknown effect": {Events: []Event{{DurationMs: 1, Effect: "fieldWipe", Props: []int{1}}}},
		"zero duration":  {Events: []Event{{Effect: "solid", Props: []int{1}}}},
		"no props":       {Events: []Event{{DurationMs: 1, Effect: "solid"}}},
		"prop range":     {Events: []Event{{DurationMs: 1, Effect: "solid", Props: []int{225}}}},
		"bad color":      {Events: []Event{{DurationMs: 1, Effect: "solid", Color: "red", Props: []int{1}}}},
		"profile prop":   {Profiles: []Profile{{Props: []int{0}}}, Events: []Event{ok}},
	}
	for name, s := range cases {
		if _, err := Write(&s); err == nil {
			t.Errorf("%s: expected error", name)
		}
	}
}

func TestRejectsMoreEventsThanReceiversPlay(t *testing.T) {
	evs := make([]Event, ReceiverMaxEvents+1)
	for i := range evs {
		evs[i] = Event{DurationMs: 1, Effect: "solid", Props: []int{1}}
	}
	_, err := Write(&Show{Events: evs})
	if err == nil || !strings.Contains(err.Error(), "512") {
		t.Fatalf("err = %v", err)
	}
	if _, err := Write(&Show{Events: evs[:ReceiverMaxEvents]}); err != nil {
		t.Fatalf("512 events should be allowed: %v", err)
	}
}
