package main

import "testing"

func TestInstalledStudio(t *testing.T) {
	dir := `C:\Users\Band\AppData\Local\Programs\PicoLume Studio`
	if !installedStudio(dir+`\PicoLumeStudio.exe`, dir) ||
		!installedStudio(dir+`\picolumestudio.exe`, dir+`\`) ||
		installedStudio(dir+`\Portable\PicoLumeStudio.exe`, dir) ||
		installedStudio(`D:\PicoLumeStudio.exe`, dir) ||
		installedStudio("PicoLumeStudio.exe", "") {
		t.Fatal("only the executable in the registered install directory should read setup preferences")
	}
}
