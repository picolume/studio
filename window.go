package main

import (
	"context"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// The window's size on a screen with room for it.
const (
	windowWidth, windowHeight       = 1440, 900
	windowMinWidth, windowMinHeight = 1024, 640
)

type windowSize struct {
	width, height, minWidth, minHeight int
	maximize                           bool
}

// fitScreen keeps every edge of the window on the screen. Where the usual size
// does not fit, Studio starts maximized. An unknown screen (0, 0) changes nothing.
func fitScreen(width, height int) windowSize {
	if width <= 0 || height <= 0 {
		width, height = windowWidth, windowHeight
	}
	return windowSize{
		width: min(windowWidth, width), height: min(windowHeight, height),
		minWidth: min(windowMinWidth, width), minHeight: min(windowMinHeight, height),
		maximize: width < windowWidth || height < windowHeight,
	}
}

func fitWindow(ctx context.Context) {
	size := fitScreen(workArea())
	if !size.maximize {
		return
	}
	runtime.WindowSetMinSize(ctx, size.minWidth, size.minHeight)
	runtime.WindowSetSize(ctx, size.width, size.height)
	runtime.WindowCenter(ctx)
	runtime.WindowMaximise(ctx)
}
