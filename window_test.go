package main

import "testing"

func TestWindowFitsTheScreen(t *testing.T) {
	for _, c := range []struct {
		name          string
		width, height int
		want          windowSize
	}{
		{"unknown", 0, 0, windowSize{1440, 900, 1024, 640, false}},
		{"1920 x 1080 at 100%", 1920, 1032, windowSize{1440, 900, 1024, 640, false}},
		{"exact fit", 1440, 900, windowSize{1440, 900, 1024, 640, false}},
		{"1920 x 1080 at 125%", 1536, 816, windowSize{1440, 816, 1024, 640, true}},
		{"1920 x 1080 at 150%", 1280, 672, windowSize{1280, 672, 1024, 640, true}},
		{"1366 x 768 at 125%", 1092, 566, windowSize{1092, 566, 1024, 566, true}},
		{"1080 x 1920 upright", 1080, 1872, windowSize{1080, 900, 1024, 640, true}},
	} {
		if got := fitScreen(c.width, c.height); got != c.want {
			t.Errorf("%s: %+v, want %+v", c.name, got, c.want)
		}
	}
}
