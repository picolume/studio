package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Only these destinations can receive credentials. A model ID is never part of a URL.
var aiEndpoints = map[string]string{
	"openai":    "https://api.openai.com/v1/responses",
	"anthropic": "https://api.anthropic.com/v1/chat/completions",
	"google":    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
	"meta":      "https://api.meta.ai/v1/chat/completions",
	"ollama":    "http://127.0.0.1:11434/v1/chat/completions",
}
var pictureURL = regexp.MustCompile(`^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$`)
var modelName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$`)
var aiHTTP = &http.Client{
	Timeout:       150 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

type assistantSession struct {
	mu     sync.Mutex
	cancel context.CancelFunc
}

type AIReply struct {
	Text   string `json:"text"`
	Input  int    `json:"input"`
	Output int    `json:"output"`
}

func cloudProvider(provider string) bool {
	return aiEndpoints[provider] != "" && provider != "ollama"
}

func (a *App) AIHasKey(provider string) (bool, error) {
	if !cloudProvider(provider) {
		return false, errors.New("Choose a supported cloud provider.")
	}
	key, err := readAIKey(provider)
	return key != "", err
}

// An empty value explicitly removes the selected provider's credential.
func (a *App) AISetKey(provider, key string) error {
	if !cloudProvider(provider) {
		return errors.New("Choose a supported cloud provider.")
	}
	if key != "" && (len(key) > 2400 || strings.ContainsAny(key, " \r\n\t")) {
		return errors.New("Check the API key for spaces or extra characters.")
	}
	return writeAIKey(provider, key)
}

func (a *App) AICancel() {
	a.assistant.mu.Lock()
	defer a.assistant.mu.Unlock()
	if a.assistant.cancel != nil {
		a.assistant.cancel()
	}
}

// AIRequest asks a model once. A picture is a JPEG data URL, or empty.
func (a *App) AIRequest(provider, model, instructions, input string, test bool, picture string, options AIOptions) (AIReply, error) {
	return a.askAI(provider, model, instructions, input, test, picture, options, nil)
}

// Keep each stream scoped to one designer request, including after cancellation.
func (a *App) AIDesign(provider, model, instructions, input, id string, options AIOptions) (AIReply, error) {
	if !cloudProvider(provider) || !modelName.MatchString(id) {
		return AIReply{}, errors.New("Choose a cloud provider for the designer.")
	}
	return a.askAI(provider, model, instructions, input, false, "", options, func(message string) {
		runtime.EventsEmit(a.ctx, "design:"+id, message)
	})
}

func (a *App) askAI(provider, model, instructions, input string, test bool, picture string, options AIOptions, progress func(string)) (AIReply, error) {
	if aiEndpoints[provider] == "" || !modelName.MatchString(model) {
		return AIReply{}, errors.New("Choose a provider and enter a valid model ID.")
	}
	if test {
		instructions = "Answer with the single word OK."
		input = "Connection test."
		picture = ""
	}
	if len(input) > 192*1024 || len(instructions) > 64000 || strings.TrimSpace(input) == "" {
		return AIReply{}, errors.New("Reduce the request size or use selection context.")
	}
	if picture != "" && (len(picture) > 6<<20 || !pictureURL.MatchString(picture)) {
		return AIReply{}, errors.New("Studio could not send that picture. Turn off Picture and try again.")
	}
	session := &a.assistant
	session.mu.Lock()
	if session.cancel != nil {
		session.mu.Unlock()
		return AIReply{}, errors.New("Another AI request is still running.")
	}
	ctx, cancel := context.WithCancel(a.ctx)
	session.cancel = cancel
	session.mu.Unlock()
	defer func() {
		cancel()
		session.mu.Lock()
		session.cancel = nil
		session.mu.Unlock()
	}()
	var key string
	if cloudProvider(provider) {
		var err error
		key, err = readAIKey(provider)
		if err != nil {
			return AIReply{}, err
		}
		if key == "" {
			return AIReply{}, errors.New("Save an API key for this provider in AI settings.")
		}
	}
	return requestModel(ctx, aiHTTP, provider, model, key, instructions, input, test, picture, options, progress)
}

func requestModel(ctx context.Context, client *http.Client, provider, model, key, instructions, input string, test bool, picture string, options AIOptions, progress func(string)) (AIReply, error) {
	payload := map[string]any{"model": model, "stream": progress != nil}
	limit, err := options.apply(provider, test, payload)
	if err != nil {
		return AIReply{}, err
	}
	if progress != nil && provider != "openai" {
		payload["stream_options"] = map[string]bool{"include_usage": true}
	}
	if provider == "openai" {
		payload["instructions"] = instructions
		payload["input"] = input
		if picture != "" {
			payload["input"] = []any{map[string]any{"role": "user", "content": []any{
				map[string]any{"type": "input_text", "text": input},
				map[string]any{"type": "input_image", "image_url": picture},
			}}}
		}
		payload["store"] = false
	} else {
		var content any = input
		if picture != "" {
			content = []any{
				map[string]any{"type": "text", "text": input},
				map[string]any{"type": "image_url", "image_url": map[string]any{"url": picture}},
			}
		}
		payload["messages"] = []map[string]any{{"role": "system", "content": instructions}, {"role": "user", "content": content}}
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return AIReply{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, aiEndpoints[provider], bytes.NewReader(data))
	if err != nil {
		return AIReply{}, errors.New("Invalid AI endpoint.")
	}
	if cloudProvider(provider) {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return AIReply{}, errors.New("Request canceled.")
		}
		if timeout, ok := err.(interface{ Timeout() bool }); ok && timeout.Timeout() {
			return AIReply{}, readProblem(err)
		}
		if provider == "ollama" {
			return AIReply{}, errors.New("Check that Ollama is running locally on port 11434 and the model is installed.")
		}
		return AIReply{}, errors.New("Could not reach the provider. Check your connection and try again.")
	}
	defer res.Body.Close()
	// Provider errors may echo credentials or project data.
	if res.StatusCode != 200 {
		var envelope struct{ Error json.RawMessage }
		if json.NewDecoder(io.LimitReader(res.Body, 64<<10)).Decode(&envelope) == nil {
			if problem := providerProblem(envelope.Error); problem != nil {
				return AIReply{}, problem
			}
		}
	}
	switch res.StatusCode {
	case 200:
	case 401, 403:
		return AIReply{}, errors.New("Access denied. Check the API key and model permissions.")
	case 404:
		return AIReply{}, errors.New("Model unavailable. Check the model ID or install it in Ollama.")
	case 429:
		return AIReply{}, errors.New("Provider rate limit or quota reached. Check usage and billing.")
	default:
		return AIReply{}, fmt.Errorf("Provider returned HTTP %d. Check model compatibility and request size.", res.StatusCode)
	}
	if progress != nil && strings.HasPrefix(res.Header.Get("Content-Type"), "text/event-stream") {
		return readDesignStream(res.Body, provider, key, limit, progress)
	}
	var body struct {
		Status     string
		Incomplete struct{ Reason string } `json:"incomplete_details"`
		Error      json.RawMessage
		Output     []struct{ Content []struct{ Type, Text string } }
		Choices    []struct {
			Message struct{ Content string }
			Finish  string `json:"finish_reason"`
		}
		Usage struct {
			Input      int `json:"input_tokens"`
			Output     int `json:"output_tokens"`
			Prompt     int `json:"prompt_tokens"`
			Completion int `json:"completion_tokens"`
		}
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 2<<20)).Decode(&body); err != nil {
		if errors.Is(err, io.ErrUnexpectedEOF) || errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
			return AIReply{}, readProblem(err)
		}
		return AIReply{}, errors.New("Invalid response from the provider.")
	}
	if body.Status == "incomplete" {
		return AIReply{}, finishProblem(body.Incomplete.Reason, limit)
	}
	if problem := providerProblem(body.Error); problem != nil {
		return AIReply{}, problem
	}
	if len(body.Choices) > 0 && body.Choices[0].Finish != "" && body.Choices[0].Finish != "stop" {
		return AIReply{}, finishProblem(body.Choices[0].Finish, limit)
	}
	var reply AIReply
	if provider == "openai" {
		for _, item := range body.Output {
			for _, part := range item.Content {
				if part.Type == "output_text" {
					reply.Text += part.Text
				}
			}
		}
		reply.Input, reply.Output = body.Usage.Input, body.Usage.Output
	} else if len(body.Choices) > 0 {
		reply.Text = body.Choices[0].Message.Content
		reply.Input, reply.Output = body.Usage.Prompt, body.Usage.Completion
	}
	return checkedReply(reply, key)
}

func checkedReply(reply AIReply, key string) (AIReply, error) {
	if strings.TrimSpace(reply.Text) == "" {
		return AIReply{}, errors.New("The model returned no text. Check the model or try a shorter request.")
	}
	if key != "" {
		reply.Text = strings.ReplaceAll(reply.Text, key, "[redacted]")
	}
	return reply, nil
}
