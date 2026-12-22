package main

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"os"
	"time"

	"github.com/picolume/studio/internal/access"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// accessFlag starts the helper an AI app launches, instead of the editor.
const accessFlag = "--ai-helper"

func runAccessHelper(suffix string) error {
	if !access.ValidSuffix(suffix) {
		return errors.New("invalid helper name")
	}
	dial := func(ctx context.Context) (net.Conn, error) { return access.Dial(ctx, suffix) }
	return access.Serve(os.Stdin, os.Stdout, Version, dial, 45*time.Second)
}

// The host is made on first use, so a Studio that never turns this on opens nothing.
func (a *App) accessHost() *access.Host {
	a.accessOnce.Do(func() {
		emit := func(name string, data map[string]any) { runtime.EventsEmit(a.ctx, name, data) }
		a.accessLink = access.NewHost(func() (net.Listener, error) { return access.Listen(a.accessSuffix) }, access.Events{
			Asking: func(connection uint64, name, version string) {
				emit("access:asking", map[string]any{"connection": connection, "name": name, "version": version})
			},
			Call: func(connection, call uint64, tool string, args json.RawMessage) {
				emit("access:call", map[string]any{"connection": connection, "call": call, "tool": tool, "args": string(args)})
			},
			Gone: func(connection uint64) { emit("access:gone", map[string]any{"connection": connection}) },
		})
	})
	return a.accessLink
}

// AccessStart lets AI apps on this computer ask to read the open show.
func (a *App) AccessStart() error { return a.accessHost().Start() }

// AccessStop disconnects any AI app and stops listening.
func (a *App) AccessStop() { a.accessHost().Stop() }

// AccessAllow answers one waiting app.
func (a *App) AccessAllow(connection uint64, yes bool) error {
	return a.accessHost().Allow(connection, yes)
}

// AccessReply answers one read. Failure is empty, or a JSON refusal.
func (a *App) AccessReply(call uint64, result, failure string) error {
	if failure != "" {
		var f access.Failure
		if err := json.Unmarshal([]byte(failure), &f); err != nil {
			return err
		}
		a.accessHost().Answer(call, nil, &f)
		return nil
	}
	if !json.Valid([]byte(result)) {
		return errors.New("invalid answer")
	}
	a.accessHost().Answer(call, json.RawMessage(result), nil)
	return nil
}

// AccessCommand is what an AI app has to launch.
func (a *App) AccessCommand() ([]string, error) {
	exe, err := os.Executable()
	if err != nil {
		return nil, err
	}
	command := []string{exe, accessFlag}
	if a.accessSuffix != "" {
		command = append(command, a.accessSuffix)
	}
	return command, nil
}
