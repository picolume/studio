package main

import (
	"encoding/binary"
	"testing"
)

func TestLayerRecord(t *testing.T) {
	p := program{
		Leds: 164, Cap: 200, Props: 18, Cues: []uint32{0, 198000, 310000, 474000},
		Layers: []layer{{Kind: "solid", Start: 320000, End: 320300, Offset: 82, Count: 7, High: 255, Colors: []uint32{0xff8200}}},
	}
	b, err := encodeLayers(p)
	if err != nil {
		t.Fatal(err)
	}
	le := binary.LittleEndian
	if len(b) != 88 || string(b[14:16]) != "L1" || le.Uint32(b[24:]) != 310000 ||
		le.Uint16(b[52:]) != 82 || le.Uint16(b[54:]) != 7 || le.Uint32(b[68:]) != 0xff8200 {
		t.Fatalf("unexpected record %x", b)
	}
	for _, edit := range []func(*layer){
		func(l *layer) { l.Kind = "unknown" },
		func(l *layer) { l.Count = 83 },
		func(l *layer) { l.Offset = 65535 },
		func(l *layer) { l.End = l.Start },
		func(l *layer) { l.Fade = 301 },
		func(l *layer) { l.Colors = []uint32{0x1000000} },
		func(l *layer) { l.Kind = "protect" },
		func(l *layer) { l.Kind = "pulse" },
		func(l *layer) { l.Kind, l.Period = "chase", 35 },
		func(l *layer) { l.Kind, l.Period, l.Heights = "climb", 1155, 1 },
	} {
		bad := p.Layers[0]
		edit(&bad)
		copyProgram := p
		copyProgram.Layers = []layer{bad}
		if data, err := encodeLayers(copyProgram); err == nil || data != nil {
			t.Fatalf("encoded invalid layer %+v", bad)
		}
	}
}
