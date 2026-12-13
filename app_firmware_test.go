package main

import (
	"github.com/picolume/studio/internal/device"
	"os"
	"path/filepath"
	"testing"
)

func TestBundle(t *testing.T) {
	if _, err := images.ReadFile("receiver/PicoLume-0.3.0.uf2"); err == nil && (bundle == nil || len(bundle.SHA256) != 64) {
		t.Fatal("invalid embedded image")
	}
	rig := newRig(t, 1)
	a := testApp(t, rig)
	if a.InstallReceiver(a.ScanReceivers().Receivers[0], "wrong") == nil {
		t.Fatal("unreviewed image")
	}
}
func TestIncompatibleFleetDoesNotWrite(t *testing.T) {
	for _, format := range []int{0, 4, 6} {
		rig := newRig(t, 2)
		a := testApp(t, rig)
		setTestIdentity(t, rig.drives[1], 2, format)
		if format == 0 {
			if err := os.Remove(filepath.Join(rig.drives[1], device.InfoFile)); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := a.UploadShow(testShow, a.ScanReceivers().Receivers); err == nil {
			t.Fatal("accepted incompatible receiver")
		}
		for _, r := range a.ScanReceivers().Receivers {
			if r.ShowSize != 0 {
				t.Fatal("partial write")
			}
		}
	}
}
