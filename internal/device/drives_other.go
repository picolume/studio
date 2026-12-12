//go:build !windows

package device

import (
	"os"
	"path/filepath"
	"runtime"
)

type systemDrives struct{}

// Roots lists mounted volumes where removable media normally appear.
func (systemDrives) Roots() []string {
	var patterns []string
	if runtime.GOOS == "darwin" {
		patterns = []string{"/Volumes/*"}
	} else {
		patterns = []string{"/media/*/*", "/run/media/*/*", "/media/*"}
	}
	var out []string
	seen := map[string]bool{}
	for _, pat := range patterns {
		matches, _ := filepath.Glob(pat)
		for _, m := range matches {
			if fi, err := os.Stat(m); err == nil && fi.IsDir() && !seen[m] {
				seen[m] = true
				out = append(out, m)
			}
		}
	}
	return out
}
