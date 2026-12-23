package main

import (
	"crypto/sha256"
	"embed"
	"errors"
	"fmt"
	"github.com/picolume/studio/internal/device"
)

//go:embed receiver
var images embed.FS

type FirmwareBundle struct {
	Version string `json:"version"`
	SHA256  string `json:"sha256"`
}

var image, bundle = loadImage()

func loadImage() ([]byte, *FirmwareBundle) {
	const version = "0.4.0"
	b, err := images.ReadFile("receiver/PicoLume-" + version + ".uf2")
	if err != nil || !device.ValidImage(b) {
		return nil, nil
	}
	return b, &FirmwareBundle{Version: version, SHA256: fmt.Sprintf("%x", sha256.Sum256(b))}
}

// InstallReceiver accepts only the image embedded in this Studio build.
func (a *App) InstallReceiver(target device.Receiver, reviewedSHA string) error {
	if !uploadMu.TryLock() {
		return errors.New("another USB operation is in progress")
	}
	defer uploadMu.Unlock()
	if bundle == nil || bundle.SHA256 != reviewedSHA {
		return errors.New("review the bundled firmware again")
	}
	return a.devices.Install(target, image)
}

func (a *App) TestReceiver(target device.Receiver, req device.LightRequest) error {
	if !uploadMu.TryLock() {
		return errors.New("another USB operation is in progress")
	}
	defer uploadMu.Unlock()
	return a.devices.TestLights(target, req)
}
