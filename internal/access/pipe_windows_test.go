package access

import (
	"context"
	"fmt"
	"io"
	"os"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

func TestPipeBelongsToThisAccount(t *testing.T) {
	suffix := fmt.Sprintf("test-%d", os.Getpid())
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if _, err := Dial(ctx, suffix); err == nil {
		t.Fatal("connected to nothing")
	}
	l, err := Listen(suffix)
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	if _, err := Listen(suffix); err == nil {
		t.Fatal("two windows share one pipe")
	}
	go func() {
		c, err := l.Accept()
		if err == nil {
			_, _ = io.WriteString(c, "hi\n")
			c.Close()
		}
	}()
	c, err := Dial(ctx, suffix)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	if line, err := newLineReader(c, 10).next(); err != nil || string(line) != "hi\n" {
		t.Fatal(string(line), err)
	}
	// One entry, for this account and nobody else.
	sd, err := windows.GetSecurityInfo(windows.Handle(c.(interface{ Fd() uintptr }).Fd()), windows.SE_KERNEL_OBJECT, windows.DACL_SECURITY_INFORMATION)
	if err != nil {
		t.Fatal(err)
	}
	sid, _ := currentUser()
	dacl, _, err := sd.DACL()
	if err != nil || dacl.AceCount != 1 {
		t.Fatal(sd.String(), err)
	}
	var ace *windows.ACCESS_ALLOWED_ACE
	if err := windows.GetAce(dacl, 0, &ace); err != nil || !(*windows.SID)(ptr(&ace.SidStart)).Equals(sid) {
		t.Fatal("another account can use the pipe", sd.String())
	}
}

func ptr(p *uint32) unsafe.Pointer { return unsafe.Pointer(p) }
