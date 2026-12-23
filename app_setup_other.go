//go:build !windows

package main

func (a *App) InstalledUpdates() *bool        { return nil }
func (a *App) SetInstalledUpdates(bool) error { return nil }
