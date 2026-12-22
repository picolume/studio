//go:build !windows

package access

import (
	"context"
	"errors"
	"net"
)

var errWindows = errors.New("Connecting an AI app needs Studio for Windows.")

func Listen(string) (net.Listener, error)            { return nil, errWindows }
func Dial(context.Context, string) (net.Conn, error) { return nil, errWindows }
