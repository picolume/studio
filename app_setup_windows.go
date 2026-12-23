package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows/registry"
)

// Setup stores its choices with this user's uninstall entry. A portable copy
// running on the same machine must continue to use its own update preference.
const setupKey = `Software\Microsoft\Windows\CurrentVersion\Uninstall\PicoLumeStudio`

func installedStudio(exe, dir string) bool {
	return filepath.IsAbs(dir) && strings.EqualFold(filepath.Clean(exe), filepath.Join(dir, "PicoLumeStudio.exe"))
}

func openSetup(access uint32) (registry.Key, error) {
	exe, err := os.Executable()
	if err != nil {
		return 0, err
	}
	key, err := registry.OpenKey(registry.CURRENT_USER, setupKey, registry.QUERY_VALUE|access)
	if err != nil {
		return 0, err
	}
	dir, _, err := key.GetStringValue("InstallLocation")
	if err != nil || !installedStudio(exe, dir) {
		key.Close()
		if err == nil {
			err = registry.ErrNotExist
		}
		return 0, err
	}
	return key, nil
}

// InstalledUpdates returns nil for portable builds. Fail closed if a saved
// preference cannot be read, before the first automatic network request.
func (a *App) InstalledUpdates() *bool {
	key, err := openSetup(0)
	if errors.Is(err, registry.ErrNotExist) {
		return nil
	}
	enabled := false
	if err == nil {
		defer key.Close()
		value, _, readErr := key.GetIntegerValue("AutoUpdates")
		enabled = readErr == nil && value == 1
	}
	return &enabled
}

func (a *App) SetInstalledUpdates(enabled bool) error {
	key, err := openSetup(registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer key.Close()
	var value uint32
	if enabled {
		value = 1
	}
	return key.SetDWordValue("AutoUpdates", value)
}
