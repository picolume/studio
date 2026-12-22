//go:build !windows

package main

func hideWindowCaption() {}

func workArea() (width, height int) { return 0, 0 }
