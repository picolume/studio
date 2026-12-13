//go:build !windows

package main

import "errors"

var errVault = errors.New("Saving AI keys requires Windows Credential Manager.")

func readAIKey(string) (string, error) { return "", errVault }
func writeAIKey(string, string) error  { return errVault }
