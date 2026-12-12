//go:build windows

package device

import (
	"os"

	"golang.org/x/sys/windows"
)

type systemDrives struct{}

// Roots lists removable drive letters. Requiring DRIVE_REMOVABLE keeps fixed
// disks from being mistaken for receivers because of a stray show.bin.
func (systemDrives) Roots() []string {
	var out []string
	for _, letter := range "DEFGHIJKLMNOPQRSTUVWXYZ" {
		root := string(letter) + ":/"
		if _, err := os.Stat(root); err != nil {
			continue
		}
		p, err := windows.UTF16PtrFromString(root)
		if err != nil || windows.GetDriveType(p) != windows.DRIVE_REMOVABLE {
			continue
		}
		out = append(out, root)
	}
	return out
}
