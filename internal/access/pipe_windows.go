package access

import (
	"context"
	"errors"
	"net"

	"github.com/Microsoft/go-winio"
	"golang.org/x/sys/windows"
)

func currentUser() (*windows.SID, error) {
	user, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return nil, err
	}
	return user.User.Sid, nil
}

func pipeName(sid *windows.SID, suffix string) string {
	name := `\\.\pipe\PicoLumeStudio-` + sid.String()
	if suffix != "" {
		name += "-" + suffix
	}
	return name
}

// Listen opens a pipe that only this Windows account can use, from this computer.
// It fails while another Studio window has it open.
func Listen(suffix string) (net.Listener, error) {
	sid, err := currentUser()
	if err != nil {
		return nil, err
	}
	l, err := winio.ListenPipe(pipeName(sid, suffix), &winio.PipeConfig{
		SecurityDescriptor: "O:" + sid.String() + "D:P(A;;GA;;;" + sid.String() + ")",
		InputBufferSize:    maxRequest, OutputBufferSize: maxRequest,
	})
	if errors.Is(err, windows.ERROR_ACCESS_DENIED) || errors.Is(err, windows.ERROR_ALREADY_EXISTS) || errors.Is(err, windows.ERROR_PIPE_BUSY) {
		return nil, errors.New("Another Studio window is open to AI apps. Turn it off there first.")
	}
	return l, err
}

// Dial connects to the Studio window that is open to AI apps. Pipe names are public,
// so it checks that this account made the pipe before sending anything.
func Dial(ctx context.Context, suffix string) (net.Conn, error) {
	sid, err := currentUser()
	if err != nil {
		return nil, err
	}
	conn, err := winio.DialPipeContext(ctx, pipeName(sid, suffix))
	if err != nil {
		return nil, err
	}
	owned := false
	if h, ok := conn.(interface{ Fd() uintptr }); ok {
		if sd, err := windows.GetSecurityInfo(windows.Handle(h.Fd()), windows.SE_KERNEL_OBJECT, windows.OWNER_SECURITY_INFORMATION); err == nil {
			owner, _, err := sd.Owner()
			owned = err == nil && owner != nil && owner.Equals(sid)
		}
	}
	if !owned {
		conn.Close()
		return nil, errors.New("the pipe belongs to another account")
	}
	return conn, nil
}
