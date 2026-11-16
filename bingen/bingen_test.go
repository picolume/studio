package bingen

import (
	"bytes"
	"encoding/binary"
	"testing"
)

func TestGenerateAppliesAssignedProfilesAndPatchOverrides(t *testing.T) {
	project := &Project{
		Settings: Settings{
			Profiles: []HardwareProfile{
				{ID: "base", AssignedIds: "1-2", LedCount: 60, LedType: 1, ColorOrder: 2, BrightnessCap: 120},
				{ID: "override", LedCount: 144, LedType: 4, ColorOrder: 5, BrightnessCap: 200},
			},
			Patch: map[string]string{"2": "override"},
		},
	}

	result, err := Generate(project)
	if err != nil {
		t.Fatalf("Generate returned error: %v", err)
	}

	prop1 := readPropConfig(t, result.Bytes, 1)
	if prop1.LedCount != 60 || prop1.LedType != 1 || prop1.ColorOrder != 2 || prop1.BrightnessCap != 120 {
		t.Fatalf("unexpected prop1 config: %+v", prop1)
	}

	prop2 := readPropConfig(t, result.Bytes, 2)
	if prop2.LedCount != 144 || prop2.LedType != 4 || prop2.ColorOrder != 5 || prop2.BrightnessCap != 200 {
		t.Fatalf("unexpected prop2 config after patch override: %+v", prop2)
	}

	prop3 := readPropConfig(t, result.Bytes, 3)
	if prop3.LedCount != 164 || prop3.BrightnessCap != 255 {
		t.Fatalf("expected default config for prop3, got %+v", prop3)
	}
}

func TestGenerateWritesOneEventPerClipAndNoOffEvents(t *testing.T) {
	project := &Project{
		PropGroups: []PropGroup{
			{ID: "g1", IDs: "1-2"},
		},
		Tracks: []Track{
			{
				Type:    "led",
				GroupId: "g1",
				Clips: []Clip{
					{StartTime: 1000, Duration: 1500, Type: "solid", Props: ClipProps{Color: "#FF0000"}},
					{StartTime: 4000, Duration: 500, Type: "solid", Props: ClipProps{Color: "#00FF00"}},
				},
			},
		},
	}

	result, err := Generate(project)
	if err != nil {
		t.Fatalf("Generate returned error: %v", err)
	}

	if result.EventCount != 2 {
		t.Fatalf("expected one event per clip, got %d", result.EventCount)
	}
	for i, e := range readEvents(t, result.Bytes) {
		if e.effect == 0 {
			t.Fatalf("event %d is an OFF event; gaps must not be written", i)
		}
	}
}

// Layering as the receiver sees it: an upper track wins where it has a clip,
// and lower tracks show through its gaps.
func TestGenerateLayersTracksTopFirstWithGapsShowingThrough(t *testing.T) {
	project := &Project{
		PropGroups: []PropGroup{
			{ID: "all", IDs: "1-4"},
			{ID: "one", IDs: "1"},
		},
		Tracks: []Track{
			{Type: "led", GroupId: "all", Clips: []Clip{
				{StartTime: 0, Duration: 3000, Type: "solid", Props: ClipProps{Color: "#FF0000"}},
			}},
			{Type: "led", GroupId: "one", Clips: []Clip{
				{StartTime: 2000, Duration: 6000, Type: "solid", Props: ClipProps{Color: "#0000FF"}},
			}},
		},
	}

	result, err := Generate(project)
	if err != nil {
		t.Fatalf("Generate returned error: %v", err)
	}
	events := readEvents(t, result.Bytes)

	tests := []struct {
		name   string
		prop   int
		timeMs uint32
		want   uint32
		wantOn bool
	}{
		{"upper track wins where both have a clip", 1, 2500, 0xFF0000, true},
		{"lower track shows through a gap in the upper track", 1, 5000, 0x0000FF, true},
		{"prop outside the lower group is off in the gap", 2, 5000, 0, false},
		{"everything is off after the last clip", 1, 9000, 0, false},
	}
	for _, tt := range tests {
		color, on := receiverColorAt(events, tt.prop, tt.timeMs)
		if on != tt.wantOn || color != tt.want {
			t.Errorf("%s: prop %d at %dms = (%06X, on=%v), want (%06X, on=%v)",
				tt.name, tt.prop, tt.timeMs, color, on, tt.want, tt.wantOn)
		}
	}
}

// Where two clips on one track overlap, the later-starting clip wins, as in
// the Studio preview.
func TestGenerateLaterClipWinsOnTheSameTrack(t *testing.T) {
	project := &Project{
		PropGroups: []PropGroup{{ID: "g1", IDs: "1"}},
		Tracks: []Track{
			{Type: "led", GroupId: "g1", Clips: []Clip{
				{StartTime: 0, Duration: 5000, Type: "solid", Props: ClipProps{Color: "#FF0000"}},
				{StartTime: 2000, Duration: 1000, Type: "solid", Props: ClipProps{Color: "#00FF00"}},
			}},
		},
	}

	result, err := Generate(project)
	if err != nil {
		t.Fatalf("Generate returned error: %v", err)
	}
	events := readEvents(t, result.Bytes)

	if color, _ := receiverColorAt(events, 1, 2500); color != 0x00FF00 {
		t.Errorf("expected the later clip during the overlap, got %06X", color)
	}
	if color, _ := receiverColorAt(events, 1, 4000); color != 0xFF0000 {
		t.Errorf("expected the earlier clip after the overlap, got %06X", color)
	}
}

func TestGenerateRejectsShowsOverTheReceiverEventLimit(t *testing.T) {
	makeProject := func(clipCount int) *Project {
		clips := make([]Clip, clipCount)
		for i := range clips {
			clips[i] = Clip{StartTime: float64(i * 100), Duration: 100, Type: "solid"}
		}
		return &Project{
			PropGroups: []PropGroup{{ID: "g1", IDs: "1"}},
			Tracks:     []Track{{Type: "led", GroupId: "g1", Clips: clips}},
		}
	}

	result, err := Generate(makeProject(MaxEvents))
	if err != nil {
		t.Fatalf("expected %d events to be accepted, got error: %v", MaxEvents, err)
	}
	if result.EventCount != MaxEvents {
		t.Fatalf("expected %d events, got %d", MaxEvents, result.EventCount)
	}

	if _, err := Generate(makeProject(MaxEvents + 1)); err == nil {
		t.Fatalf("expected %d events to be rejected", MaxEvents+1)
	}
}

func TestGenerateSendsMeteorTailLengthAsWidth(t *testing.T) {
	project := &Project{
		PropGroups: []PropGroup{{ID: "g1", IDs: "1"}},
		Tracks: []Track{
			{Type: "led", GroupId: "g1", Clips: []Clip{
				{StartTime: 0, Duration: 1000, Type: "meteor", Props: ClipProps{TailLen: 0.6}},
				// tailLen means nothing to other effects and must not leak into width.
				{StartTime: 1000, Duration: 1000, Type: "chase", Props: ClipProps{Width: 0.2, TailLen: 0.6}},
			}},
		},
	}

	result, err := Generate(project)
	if err != nil {
		t.Fatalf("Generate returned error: %v", err)
	}

	events := readEvents(t, result.Bytes)
	if len(events) != 2 {
		t.Fatalf("expected 2 events, got %d", len(events))
	}
	for _, e := range events {
		switch e.effect {
		case 11: // meteor
			if e.width != 153 { // 0.6 * 255
				t.Errorf("expected meteor width byte 153 from tailLen 0.6, got %d", e.width)
			}
		case 6: // chase
			if e.width != 51 { // 0.2 * 255
				t.Errorf("expected chase width byte 51 from width 0.2, got %d", e.width)
			}
		default:
			t.Errorf("unexpected effect code %d", e.effect)
		}
	}
}

func TestGenerateAppendsCueBlockForEnabledCues(t *testing.T) {
	a := 1200
	c := 3400
	project := &Project{
		Settings: Settings{
			ShowDuration: 5000,
		},
		PropGroups: []PropGroup{
			{ID: "g1", IDs: "1"},
		},
		Tracks: []Track{
			{
				Type:    "led",
				GroupId: "g1",
				Clips: []Clip{
					{StartTime: 0, Duration: 1000, Type: "solid", Props: ClipProps{Color: "#112233"}},
				},
			},
		},
		Cues: []Cue{
			{ID: "A", TimeMs: &a, Enabled: true},
			{ID: "B", TimeMs: nil, Enabled: false},
			{ID: "C", TimeMs: &c, Enabled: true},
			{ID: "D", TimeMs: nil, Enabled: false},
		},
	}

	result, err := Generate(project)
	if err != nil {
		t.Fatalf("Generate returned error: %v", err)
	}

	idx := bytes.Index(result.Bytes, []byte("CUE1"))
	if idx == -1 {
		t.Fatal("expected cue block magic in generated bytes")
	}

	version := binary.LittleEndian.Uint16(result.Bytes[idx+4 : idx+6])
	count := binary.LittleEndian.Uint16(result.Bytes[idx+6 : idx+8])
	cueA := binary.LittleEndian.Uint32(result.Bytes[idx+8 : idx+12])
	cueB := binary.LittleEndian.Uint32(result.Bytes[idx+12 : idx+16])
	cueC := binary.LittleEndian.Uint32(result.Bytes[idx+16 : idx+20])
	cueD := binary.LittleEndian.Uint32(result.Bytes[idx+20 : idx+24])

	if version != 1 {
		t.Fatalf("expected cue block version 1, got %d", version)
	}
	if count != 4 {
		t.Fatalf("expected cue block count 4, got %d", count)
	}
	if cueA != uint32(a) || cueC != uint32(c) {
		t.Fatalf("unexpected enabled cue times: A=%d C=%d", cueA, cueC)
	}
	if cueB != 0xFFFFFFFF || cueD != 0xFFFFFFFF {
		t.Fatalf("expected disabled cues to use sentinel value, got B=%d D=%d", cueB, cueD)
	}
}

func TestHelperFunctions(t *testing.T) {
	ids := parseIDRange("1, 3-4, bad, 0, 500")
	if len(ids) != 3 || ids[0] != 1 || ids[1] != 3 || ids[2] != 4 {
		t.Fatalf("unexpected parsed ids: %v", ids)
	}

	// Reversed ranges are normalized to min..max, matching the UI/preview.
	reversed := parseIDRange("9-7")
	if len(reversed) != 3 || reversed[0] != 7 || reversed[1] != 8 || reversed[2] != 9 {
		t.Fatalf("expected reversed range to normalize to 7,8,9, got: %v", reversed)
	}

	mask := calculateMask("1,33,64")
	if mask[0] != 1 {
		t.Fatalf("expected bit 0 in first mask word, got %032b", mask[0])
	}
	if mask[1] != (uint32(1) | (uint32(1) << 31)) {
		t.Fatalf("unexpected second mask word: %032b", mask[1])
	}
	if isMaskEmpty(mask) {
		t.Fatal("expected populated mask to be non-empty")
	}
	if !isMaskEmpty([MaskArraySize]uint32{}) {
		t.Fatal("expected zero-value mask to be empty")
	}

	if parseColor("#FFAA00") != 0xFFAA00 {
		t.Fatalf("expected parseColor to decode #FFAA00")
	}
	if parseColor("not-a-color") != 0 {
		t.Fatalf("expected invalid colors to decode to 0")
	}
	if getEffectCode("sparkle") != 16 {
		t.Fatalf("expected sparkle effect code 16")
	}
	if getEffectCode("unknown") != 1 {
		t.Fatalf("expected unknown effect code to fall back to solid")
	}
}

func TestGenerateFromJSONRejectsInvalidJSON(t *testing.T) {
	if _, err := GenerateFromJSON(`{"settings":`); err == nil {
		t.Fatal("expected invalid JSON to return an error")
	}
}

// testEvent is one 48-byte show.bin event, decoded.
type testEvent struct {
	start, duration uint32
	effect          uint8
	speed, width    uint8
	flags           uint8
	color, color2   uint32
	mask            [MaskArraySize]uint32
}

func readEvents(t *testing.T, data []byte) []testEvent {
	t.Helper()

	const headerSize = 16
	const eventSize = 48
	offset := headerSize + TotalProps*8
	count := int(binary.LittleEndian.Uint16(data[6:8]))
	if len(data) < offset+count*eventSize {
		t.Fatalf("generated binary too short for %d events", count)
	}

	events := make([]testEvent, count)
	for i := range events {
		b := data[offset+i*eventSize:]
		e := testEvent{
			start:    binary.LittleEndian.Uint32(b[0:4]),
			duration: binary.LittleEndian.Uint32(b[4:8]),
			effect:   b[8],
			speed:    b[9],
			width:    b[10],
			flags:    b[11],
			color:    binary.LittleEndian.Uint32(b[12:16]),
			color2:   binary.LittleEndian.Uint32(b[16:20]),
		}
		for m := range e.mask {
			e.mask[m] = binary.LittleEndian.Uint32(b[20+m*4 : 24+m*4])
		}
		events[i] = e
	}
	return events
}

// receiverColorAt picks the event a receiver would play, the way checkSchedule
// in the firmware does: the first event in file order that is active and
// targets the prop. on is false when nothing matches or the match is OFF.
func receiverColorAt(events []testEvent, propID int, timeMs uint32) (color uint32, on bool) {
	idx := propID - 1
	for _, e := range events {
		if timeMs < e.start || timeMs >= e.start+e.duration {
			continue
		}
		if e.mask[idx/32]&(1<<(idx%32)) == 0 {
			continue
		}
		if e.effect == 0 {
			return 0, false
		}
		return e.color, true
	}
	return 0, false
}

func readPropConfig(t *testing.T, data []byte, propID int) PropConfig {
	t.Helper()

	const headerSize = 16
	const configSize = 8

	offset := headerSize + (propID-1)*configSize
	if len(data) < offset+configSize {
		t.Fatalf("generated binary too short for prop %d config", propID)
	}

	return PropConfig{
		LedCount:      binary.LittleEndian.Uint16(data[offset : offset+2]),
		LedType:       data[offset+2],
		ColorOrder:    data[offset+3],
		BrightnessCap: data[offset+4],
		Reserved:      [3]uint8{data[offset+5], data[offset+6], data[offset+7]},
	}
}
