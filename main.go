package main

import (
	"embed"
	"log"
	"os"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

// The built frontend. Run `wails build` (or `npm run build` in frontend/) first.
//
//go:embed all:frontend/dist
var assets embed.FS

const studioWindowClass = "PicoLumeStudio"

func main() {
	if len(os.Args) == 2 && os.Args[1] == "--self-test" {
		if err := checkPackage(); err != nil {
			log.Fatal(err)
		}
		return
	}
	if len(os.Args) >= 2 && os.Args[1] == accessFlag {
		suffix := ""
		if len(os.Args) > 2 {
			suffix = os.Args[2]
		}
		if err := runAccessHelper(suffix); err != nil {
			log.Fatal(err)
		}
		return
	}
	app := NewApp()
	app.log.catchCrashes()
	if len(os.Args) == 2 {
		app.launchFile = os.Args[1]
	}
	if err := wails.Run(studioOptions(app)); err != nil {
		app.log.write("Studio could not start: " + err.Error())
		log.Fatal(err)
	}
}

func studioOptions(app *App) *options.App {
	return &options.App{
		Title:            "PicoLume Studio",
		Width:            windowWidth,
		Height:           windowHeight,
		MinWidth:         windowMinWidth,
		MinHeight:        windowMinHeight,
		AssetServer:      &assetserver.Options{Assets: assets, Middleware: app.audio.Middleware},
		BackgroundColour: &options.RGBA{R: 18, G: 23, B: 32, A: 1},
		Logger:           app.log,
		OnBeforeClose:    app.beforeClose,
		OnStartup:        app.startup,
		OnShutdown:       app.shutdown,
		Bind:             []any{app},
		Windows:          &windows.Options{WindowClassName: studioWindowClass},
	}
}
