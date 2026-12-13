package main

import (
	"log"
	"os"
	"unsafe"

	"golang.org/x/sys/windows"
)

func hideWindowCaption() {
	pid := uint32(os.Getpid())
	var window windows.HWND
	_ = windows.EnumWindows(windows.NewCallback(func(candidate windows.HWND, _ uintptr) uintptr {
		var owner uint32
		_, _ = windows.GetWindowThreadProcessId(candidate, &owner)
		if owner == pid {
			var class [64]uint16
			if _, err := windows.GetClassName(candidate, &class[0], int32(len(class))); err == nil &&
				windows.UTF16ToString(class[:]) == studioWindowClass {
				window = candidate
				return 0
			}
		}
		return 1
	}), nil)
	if window == 0 {
		log.Print("Could not find the Studio window to hide its caption")
		return
	}

	const (
		wtaNonClient       = 1
		wtncaNoDrawCaption = 0x1
		wtncaNoDrawIcon    = 0x2
	)
	flags := uint32(wtncaNoDrawCaption | wtncaNoDrawIcon)
	theme := struct {
		flags uint32
		mask  uint32
	}{flags: flags, mask: flags}

	// Hide the painted caption and icon while Windows retains the window title.
	setTheme := windows.NewLazySystemDLL("uxtheme.dll").NewProc("SetWindowThemeAttribute")
	status, _, _ := setTheme.Call(uintptr(window), wtaNonClient, uintptr(unsafe.Pointer(&theme)), unsafe.Sizeof(theme))
	if int32(status) < 0 {
		log.Printf("Could not hide the Studio window caption (HRESULT 0x%08x)", uint32(status))
	}
}
