package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Both addresses are fixed. Nothing from a reply is ever opened or run.
const (
	releasesFeed = "https://api.github.com/repos/picolume/studio/releases?per_page=20"
	downloadPage = "https://picolume.com/studio/#windows"
)

var releaseTag = regexp.MustCompile(`^v(\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[a-z]{1,10}\.\d{1,4})?)$`)

// PublishedVersions lists the Studio versions that can be downloaded. The request
// says nothing about this computer, the show or the version in use.
func (a *App) PublishedVersions() ([]string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return publishedVersions(ctx, releasesFeed)
}

func publishedVersions(ctx context.Context, feed string) ([]string, error) {
	offline := errors.New("Could not reach the download site. Check the internet connection.")
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, feed, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "PicoLumeStudio")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, offline
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, errors.New("The download site did not answer. Try again later.")
	}
	var releases []struct {
		Tag   string `json:"tag_name"`
		Draft bool   `json:"draft"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&releases); err != nil {
		return nil, errors.New("The download site gave an answer Studio cannot read.")
	}
	versions := []string{}
	for _, r := range releases {
		if m := releaseTag.FindStringSubmatch(r.Tag); m != nil && !r.Draft {
			versions = append(versions, m[1])
		}
	}
	return versions, nil
}

// OpenDownloads shows the download page in the browser. Studio never installs an update itself.
func (a *App) OpenDownloads() { runtime.BrowserOpenURL(a.ctx, downloadPage) }
