package showbin

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"testing"
)

// TestTypeScriptContract writes the show the TypeScript compiler produced for
// the sample show (see frontend/scripts/write-contract-fixture.ts) and checks
// that both sides agree on the result. Regenerate with `npm run fixture`.
func TestTypeScriptContract(t *testing.T) {
	for _, name := range []string{"sample", "field", "check", "staff", "designer", "looks"} {
		t.Run(name, func(t *testing.T) { compareWire(t, name) })
	}
}

func TestRejectInvalidAnimation(t *testing.T) {
	first := LightKey{Color: "#123456", Brightness: 100, Speed: 1, Width: 0.5, Curve: "Linear"}
	last := first
	last.At = 100
	badCurve := first
	badCurve.Curve = "Unknown"
	for _, keys := range [][]LightKey{{first}, {first, first, last}, {badCurve, last}, {last, first}} {
		if _, err := encodeKeys([]Event{{Keys: keys}}); err == nil {
			t.Fatalf("accepted invalid keys %+v", keys)
		}
	}
	events := make([]Event, MaxKeys/2+1)
	for i := range events {
		events[i].Keys = []LightKey{first, last}
	}
	if _, err := encodeKeys(events); err == nil {
		t.Fatal("accepted too many keys")
	}
}

func compareWire(t *testing.T, name string) {
	data, err := os.ReadFile("testdata/" + name + "_wire.json")
	if err != nil {
		t.Fatalf("missing fixture; run `npm run fixture` in frontend/: %v", err)
	}
	var fx struct {
		BrowserSHA256      string `json:"browserSHA256"`
		ExpectedEventCount int    `json:"expectedEventCount"`
		ExpectedByteSize   int    `json:"expectedByteSize"`
		Show               Show   `json:"show"`
	}
	if err := json.Unmarshal(data, &fx); err != nil {
		t.Fatal(err)
	}
	res, err := Write(&fx.Show)
	if err != nil {
		t.Fatal(err)
	}
	if res.EventCount != fx.ExpectedEventCount {
		t.Errorf("event count = %d, TypeScript expected %d", res.EventCount, fx.ExpectedEventCount)
	}
	if len(res.Bytes) != fx.ExpectedByteSize {
		t.Errorf("size = %d bytes, TypeScript expected %d", len(res.Bytes), fx.ExpectedByteSize)
	}
	if hash := fmt.Sprintf("%x", sha256.Sum256(res.Bytes)); hash != fx.BrowserSHA256 {
		t.Fatalf("desktop show.bin SHA-256 %s, browser %s", hash, fx.BrowserSHA256)
	}
	if fx.Show.Cues[3] == nil || fx.Show.Cues[0] == nil {
		t.Errorf("cues did not decode as expected: %v", fx.Show.Cues)
	}
}
