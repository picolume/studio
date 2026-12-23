package main

import (
	"context"
	"sync"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// How long the editor has to show its question before Windows asks instead.
const closeAnswerTime = 3 * time.Second

// closeRequest follows one attempt to close the window with unsaved changes.
type closeRequest struct {
	mu      sync.Mutex
	round   int  // counts attempts, so an old timer cannot speak for a new one
	waiting bool // the editor has not shown its question yet
	agreed  bool // somebody saved or chose to discard
}

// ask starts an attempt. It reports false when one is already waiting for the editor.
func (c *closeRequest) ask() (round int, started bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.waiting {
		return c.round, false
	}
	c.round++
	c.waiting = true
	return c.round, true
}

// unanswered ends an attempt the editor never picked up.
func (c *closeRequest) unanswered(round int) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if !c.waiting || c.round != round {
		return false
	}
	c.waiting = false
	return true
}

func (c *closeRequest) set(agreed bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.waiting = false
	c.agreed = agreed
}

func (c *closeRequest) done() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.agreed
}

// beforeClose keeps the window open while the editor asks what to do with unsaved
// changes. Returning true stops the close.
func (a *App) beforeClose(ctx context.Context) bool {
	if !a.dirty.Load() || a.closing.done() {
		return false
	}
	round, started := a.closing.ask()
	if !started {
		return true
	}
	runtime.EventsEmit(ctx, "app:closing")
	// An editor that stopped responding must not keep the window open for good.
	time.AfterFunc(closeAnswerTime, func() {
		if !a.closing.unanswered(round) {
			return
		}
		a.log.write("The editor did not answer when the window was closed")
		answer, err := runtime.MessageDialog(ctx, runtime.MessageDialogOptions{
			Type: runtime.QuestionDialog, Title: "Unsaved changes",
			Message: "Studio is not responding. Close it and discard unsaved changes?", DefaultButton: "No",
		})
		if err == nil && answer == "Yes" {
			a.CloseNow()
		}
	})
	return true
}

// CloseAsked says that the editor is showing the question.
func (a *App) CloseAsked() { a.closing.set(false) }

// CloseNow closes the window after somebody saved or chose to discard.
func (a *App) CloseNow() {
	a.closing.set(true)
	runtime.Quit(a.ctx)
}
