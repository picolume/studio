// Experimental encoder for the desktop comparison only. Keep showbin.Write at v5.
package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"log"
	"os"
)

type layer struct {
	Kind                           string
	Start, End, Fade, Period, Ramp uint32
	Offset, Count, Heights         uint16
	Reverse                        bool
	Low, High, Trail, Loss, Band   uint8
	Colors                         []uint32
}

type program struct {
	Leds       uint16
	Cap, Props uint8
	Cues       []uint32
	Layers     []layer
}

func (l layer) valid(leds uint16) bool {
	if l.Start >= l.End || l.Fade > l.End-l.Start || l.Low > l.High ||
		l.Count == 0 || int(l.Offset)+int(l.Count) > int(leds) || l.Heights > 4096 || len(l.Colors) > 5 {
		return false
	}
	for _, c := range l.Colors {
		if c > 0xffffff {
			return false
		}
	}
	n := len(l.Colors)
	switch l.Kind {
	case "solid":
		return n == 1
	case "pulse":
		return l.Period > 0 && (l.Ramp == 0 && n == 1 || l.Ramp > 0 && n == 2)
	case "climb":
		return n == 1 && l.Period > 0 && l.Heights > 1 && l.Count > 1
	case "chase":
		return n > 0 && l.Period > 0 && l.Band > 0
	case "protect":
		return n == 0 && l.Fade == 0
	}
	return false
}

func encodeLayers(p program) ([]byte, error) {
	if len(p.Layers) == 0 || len(p.Layers) > 512 || p.Leds == 0 || p.Leds > 4096 || p.Props == 0 || p.Props > 20 || len(p.Cues) != 4 {
		return nil, errors.New("invalid program or layer budget")
	}
	var out bytes.Buffer
	le := binary.LittleEndian
	out.Write([]byte{'O', 'C', 'I', 'P', 6, 0})
	binary.Write(&out, le, []uint16{uint16(len(p.Layers)), p.Leds})
	out.Write([]byte{p.Cap, p.Props, 56, 0, 'L', '1'})
	binary.Write(&out, le, p.Cues)
	kinds := map[string]byte{"solid": 1, "pulse": 2, "climb": 3, "chase": 4, "protect": 5}
	for _, l := range p.Layers {
		if !l.valid(p.Leds) {
			return nil, errors.New("invalid playback layer")
		}
		binary.Write(&out, le, []uint32{l.Start, l.End, l.Fade, l.Period, l.Ramp})
		binary.Write(&out, le, []uint16{l.Offset, l.Count, l.Heights})
		var direction byte
		if l.Reverse {
			direction = 1
		}
		out.Write([]byte{kinds[l.Kind], direction, l.Low, l.High, l.Trail, l.Loss, l.Band, byte(len(l.Colors)), 0, 0})
		var colors [5]uint32
		copy(colors[:], l.Colors)
		binary.Write(&out, le, colors)
	}
	return out.Bytes(), nil
}

func compareLayers() {
	var programs map[string]program
	decoder := json.NewDecoder(os.Stdin)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&programs); err != nil {
		log.Fatal(err)
	}
	results := make(map[string]result)
	for name, p := range programs {
		data, err := encodeLayers(p)
		if err != nil {
			results[name] = result{Error: err.Error()}
		} else {
			results[name] = result{Data: data}
		}
	}
	if err := json.NewEncoder(os.Stdout).Encode(results); err != nil {
		log.Fatal(err)
	}
}
