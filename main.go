package main

import (
	"embed"
	"log"
	"os"
	"runtime"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

// The built frontend. Run `wails build` (or `npm run build` in frontend/) first.
//
//go:embed all:frontend/dist
var assets embed.FS

func main() {
	if len(os.Args) == 2 && os.Args[1] == "--self-test" {
		if err := checkPackage(); err != nil {
			log.Fatal(err)
		}
		return
	}
	app := NewApp()
	if len(os.Args) == 2 {
		app.launchFile = os.Args[1]
	}
	if err := wails.Run(studioOptions(app)); err != nil {
		log.Fatal(err)
	}
}

func studioOptions(app *App) *options.App {
	title := "PicoLume Studio"
	if runtime.GOOS == "windows" {
		title = ""
	}
	return &options.App{
		Title:            title,
		Width:            1440,
		Height:           900,
		MinWidth:         1024,
		MinHeight:        640,
		AssetServer:      &assetserver.Options{Assets: assets, Middleware: app.audio.Middleware},
		BackgroundColour: &options.RGBA{R: 18, G: 23, B: 32, A: 1},
		OnBeforeClose:    app.beforeClose,
		OnStartup:        app.startup,
		Bind:             []any{app},
		Windows:          &windows.Options{DisableWindowIcon: true},
	}
}
