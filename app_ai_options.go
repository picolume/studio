package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
)

type AIOptions struct {
	Reasoning string `json:"reasoning"`
	MaxTokens int    `json:"maxTokens"`
}

func (o AIOptions) apply(provider string, test bool, payload map[string]any) (int, error) {
	limit := o.MaxTokens
	if limit == 0 {
		limit = 16384
	}
	if provider == "ollama" {
		limit = 6000
	}
	if limit < 1024 || limit > 65536 {
		return 0, errors.New("Choose an output limit from 1,024 to 65,536 tokens.")
	}
	if test {
		limit = 256
	}
	switch provider {
	case "meta":
		payload["max_completion_tokens"] = limit
	case "openai":
		payload["max_output_tokens"] = limit
	default:
		payload["max_tokens"] = limit
	}
	if o.Reasoning != "" {
		switch o.Reasoning {
		case "minimal", "low", "medium", "high", "xhigh":
		case "max":
			if provider == "google" {
				return 0, errors.New("Choose a supported Google reasoning level.")
			}
		case "none":
			if provider != "openai" {
				return 0, errors.New("This provider does not support disabling reasoning.")
			}
		default:
			return 0, errors.New("Unknown reasoning level.")
		}
		switch provider {
		case "openai":
			payload["reasoning"] = map[string]string{"effort": o.Reasoning}
		case "meta", "google":
			payload["reasoning_effort"] = o.Reasoning
		default:
			return 0, errors.New("This provider connection does not support a reasoning level.")
		}
	}
	return limit, nil
}

// Never display provider-supplied text, which can include credentials or user data.
func finishProblem(reason string, limit int) error {
	switch reason {
	case "length", "max_output_tokens", "max_tokens":
		return fmt.Errorf("The model reached the %d-token limit before finishing. Increase the output limit in AI settings or reduce reasoning effort.", limit)
	case "content_filter", "safety":
		return errors.New("The provider stopped the reply with a content filter.")
	case "function_call", "tool_calls":
		return errors.New("The model requested a tool instead of returning a design.")
	default:
		return errors.New("The provider ended generation without reporting a recognized reason.")
	}
}

func readProblem(err error) error {
	var timeout net.Error
	switch {
	case errors.Is(err, context.Canceled):
		return errors.New("Request canceled.")
	case errors.Is(err, context.DeadlineExceeded) || (errors.As(err, &timeout) && timeout.Timeout()):
		return errors.New("The AI request timed out before the provider finished sending the reply.")
	case errors.Is(err, io.ErrUnexpectedEOF):
		return errors.New("The connection closed during the provider's reply.")
	default:
		return errors.New("The connection failed while reading the provider's reply.")
	}
}

func providerProblem(raw json.RawMessage) error {
	var problem struct{ Code, Type, Param string }
	_ = json.Unmarshal(raw, &problem)
	switch problem.Param {
	case "reasoning_effort", "reasoning.effort", "reasoning":
		return errors.New("The model rejected the reasoning setting. Select Provider default in AI settings.")
	case "max_output_tokens", "max_tokens", "max_completion_tokens":
		return errors.New("The model rejected the output token limit. Choose a lower limit in AI settings.")
	}
	for _, code := range []string{problem.Code, problem.Type} {
		switch code {
		case "context_length_exceeded", "context_window_exceeded":
			return errors.New("The input and requested output exceed this model's context window.")
		case "rate_limit_exceeded", "rate_limit_error":
			return errors.New("Provider rate limit reached. Wait before retrying.")
		case "insufficient_quota":
			return errors.New("Provider quota exhausted. Check the account's usage and billing.")
		case "server_error", "internal_error", "overloaded_error":
			return errors.New("The provider reported a server error. Try again later.")
		case "content_filter", "safety":
			return finishProblem(code, 0)
		}
	}
	return nil
}
