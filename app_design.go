package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"io"
	"regexp"
	"strings"
)

// Only the first, user-facing message may appear before validation. Never
// forward a raw event, reasoning field or partial effect settings to the UI.
var messageStart = regexp.MustCompile("(?s)^\\s*(?:\x60\x60\x60(?:json)?\\s*)?\\{\\s*\"message\"\\s*:\\s*\"")

func designMessage(text, key string) string {
	start := messageStart.FindStringIndex(text)
	if start == nil {
		return ""
	}
	value := text[start[1]-1:]
	var message string
	// A delta can end in the middle of an escape. Wait for the next one.
	if json.NewDecoder(strings.NewReader(value)).Decode(&message) != nil &&
		json.Unmarshal([]byte(value+"\""), &message) != nil {
		return ""
	}
	if key != "" {
		message = strings.ReplaceAll(message, key, "[redacted]")
	}
	return message
}

type designEvent struct {
	Type     string
	Delta    string
	Error    json.RawMessage
	Response struct {
		Status     string
		Error      json.RawMessage
		Incomplete struct{ Reason string } `json:"incomplete_details"`
		Usage      struct {
			Input  int `json:"input_tokens"`
			Output int `json:"output_tokens"`
		}
	}
	Choices []struct {
		Delta  struct{ Content string }
		Finish string `json:"finish_reason"`
	}
	Usage *struct {
		Prompt     int `json:"prompt_tokens"`
		Completion int `json:"completion_tokens"`
	}
}

// Responses ends with response.completed. Chat Completions sends usage
// separately after the last choice, followed by [DONE].
func readDesignStream(body io.Reader, provider, key string, limit int, progress func(string)) (AIReply, error) {
	var reply AIReply
	var text strings.Builder
	// Stream framing can be much larger than the generated text.
	reader := &io.LimitedReader{R: body, N: 32 << 20}
	scanner := bufio.NewScanner(reader)
	scanner.Buffer(nil, 32<<20)
	invalid := errors.New("The provider sent a malformed streaming event.")
	stopped := false
	last := ""
	for scanner.Scan() {
		line, ok := strings.CutPrefix(scanner.Text(), "data:")
		if !ok {
			continue
		}
		data := strings.TrimSpace(line)
		if data == "[DONE]" && provider != "openai" {
			reply.Text = text.String()
			return checkedReply(reply, key)
		}
		var event designEvent
		if json.Unmarshal([]byte(data), &event) != nil {
			return AIReply{}, invalid
		}
		if (event.Error != nil && string(event.Error) != "null") || event.Type == "error" {
			if problem := providerProblem(event.Error); problem != nil {
				return AIReply{}, problem
			}
			if problem := providerProblem(json.RawMessage(data)); problem != nil {
				return AIReply{}, problem
			}
			return AIReply{}, errors.New("The provider sent an error during streaming without a recognized error code.")
		}
		var delta string
		if provider == "openai" {
			switch event.Type {
			case "response.output_text.delta":
				delta = event.Delta
			case "response.completed":
				if event.Response.Status != "completed" {
					return AIReply{}, finishProblem(event.Response.Incomplete.Reason, limit)
				}
				usage := event.Response.Usage
				return checkedReply(AIReply{text.String(), usage.Input, usage.Output}, key)
			case "response.incomplete":
				return AIReply{}, finishProblem(event.Response.Incomplete.Reason, limit)
			case "response.failed":
				if problem := providerProblem(event.Response.Error); problem != nil {
					return AIReply{}, problem
				}
				return AIReply{}, errors.New("The provider reported that generation failed without a recognized error code.")
			}
		} else {
			if event.Usage != nil {
				reply.Input, reply.Output = event.Usage.Prompt, event.Usage.Completion
			}
			if len(event.Choices) > 0 {
				choice := event.Choices[0]
				if choice.Finish != "" && choice.Finish != "stop" {
					return AIReply{}, finishProblem(choice.Finish, limit)
				}
				stopped = stopped || choice.Finish == "stop"
				delta = choice.Delta.Content
			}
		}
		if delta == "" {
			continue
		}
		if text.Len() == 0 {
			progress("")
		}
		text.WriteString(delta)
		if text.Len() <= 8192 {
			if message := designMessage(text.String(), key); message != "" && message != last {
				progress(message)
				last = message
			}
		}
	}
	if reader.N == 0 {
		return AIReply{}, errors.New("The provider stream exceeded Studio’s 32 MiB response limit.")
	}
	if err := scanner.Err(); err != nil {
		return AIReply{}, readProblem(err)
	}
	if stopped {
		reply.Text = text.String()
		return checkedReply(reply, key)
	}
	return AIReply{}, errors.New("The provider stream ended without a completion signal. No finish reason was received.")
}
