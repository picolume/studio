package main

import (
	"errors"
	"unsafe"

	"golang.org/x/sys/windows"
)

// CREDENTIALW, with an opaque UTF-8 blob for CRED_TYPE_GENERIC.
type credential struct {
	flags, kind             uint32
	target, comment         *uint16
	written                 windows.Filetime
	size                    uint32
	blob                    *byte
	persist, attributeCount uint32
	attributes              unsafe.Pointer
	alias, user             *uint16
}

var (
	vault      = windows.NewLazySystemDLL("advapi32.dll")
	credRead   = vault.NewProc("CredReadW")
	credWrite  = vault.NewProc("CredWriteW")
	credDelete = vault.NewProc("CredDeleteW")
	credFree   = vault.NewProc("CredFree")
)

const (
	genericCredential   = 1
	persistOnThisDevice = 2
)

func credentialName(provider string) *uint16 {
	name, _ := windows.UTF16PtrFromString("PicoLumeStudio/AI/" + provider)
	return name
}

func readAIKey(provider string) (string, error) {
	var entry *credential
	ok, _, err := credRead.Call(uintptr(unsafe.Pointer(credentialName(provider))), genericCredential, 0, uintptr(unsafe.Pointer(&entry)))
	if ok == 0 {
		if errors.Is(err, windows.ERROR_NOT_FOUND) {
			return "", nil
		}
		return "", errors.New("Could not read Windows Credential Manager.")
	}
	defer credFree.Call(uintptr(unsafe.Pointer(entry)))
	return string(unsafe.Slice(entry.blob, entry.size)), nil
}

func writeAIKey(provider, key string) error {
	target := credentialName(provider)
	if key == "" {
		ok, _, err := credDelete.Call(uintptr(unsafe.Pointer(target)), genericCredential, 0)
		if ok == 0 && !errors.Is(err, windows.ERROR_NOT_FOUND) {
			return errors.New("Could not remove the saved key.")
		}
		return nil
	}
	user, _ := windows.UTF16PtrFromString(provider)
	data := []byte(key)
	entry := credential{kind: genericCredential, target: target, user: user, persist: persistOnThisDevice, size: uint32(len(data)), blob: &data[0]}
	ok, _, _ := credWrite.Call(uintptr(unsafe.Pointer(&entry)), 0)
	if ok == 0 {
		return errors.New("Could not save the key to Windows Credential Manager.")
	}
	return nil
}
