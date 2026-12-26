package main

import (
	"context"
	"io"
	"strings"
	"testing"
)

func TestGenerationOptions(t *testing.T) {
	for _, p := range []string{"meta", "openai", "google", "anthropic", "ollama"} {
		options := AIOptions{MaxTokens: 32768}
		if p != "anthropic" && p != "ollama" {
			options.Reasoning = "medium"
		}
		payload := map[string]any{}
		limit, err := options.apply(p, false, payload)
		field := "max_tokens"
		switch p {
		case "meta":
			field = "max_completion_tokens"
		case "openai":
			field = "max_output_tokens"
		}
		expected := 32768
		if p == "ollama" {
			expected = 6000
		}
		if err != nil || limit != expected || payload[field] != expected {
			t.Fatal(p, payload, err)
		}
		switch p {
		case "openai":
			if effort, ok := payload["reasoning"].(map[string]string); !ok || effort["effort"] != "medium" {
				t.Fatal(payload)
			}
		case "google", "meta":
			if payload["reasoning_effort"] != "medium" {
				t.Fatal(payload)
			}
		default:
			if len(payload) != 1 {
				t.Fatal(payload)
			}
		}
		if n, err := options.apply(p, true, payload); err != nil || n != 256 {
			t.Fatal("probe must be limited")
		}
	}
	for _, options := range []AIOptions{{Reasoning: "bogus"}, {MaxTokens: -1}, {MaxTokens: 65537}, {Reasoning: "none"}} {
		if _, err := options.apply("meta", false, map[string]any{}); err == nil {
			t.Fatal("accepted", options)
		}
	}
}

type failedRead struct{ err error }

func (r failedRead) Read([]byte) (int, error) { return 0, r.err }

func TestDesignerReportsCause(t *testing.T) {
	for _, tc := range []struct{ provider, body, reason string }{
		{"meta", `{"choices":[{"finish_reason":"length"}]}`, "32768-token limit"},
		{"meta", `{"choices":[{"finish_reason":"content_filter"}]}`, "content filter"},
		{"meta", `{"choices":[{"finish_reason":"tool_calls"}]}`, "tool"},
		{"meta", `{"error":{"code":"rate_limit_exceeded","message":"private"}}`, "rate limit"},
		{"meta", `{"choices":[{"delta":{"content":"private"}}]}`, "without a completion signal"},
		{"meta", `{"error":{"param":"reasoning_effort","message":"private"}}`, "reasoning setting"},
		{"openai", `{"type":"response.incomplete","response":{"incomplete_details":{"reason":"max_output_tokens"}}}`, "32768-token limit"},
		{"openai", `{"type":"response.failed","response":{"error":{"code":"server_error"}}}`, "server error"},
	} {
		_, err := readDesignStream(strings.NewReader("data: "+tc.body), tc.provider, "key", 32768, func(string) {})
		if err == nil || !strings.Contains(err.Error(), tc.reason) || strings.Contains(err.Error(), "private") {
			t.Fatalf("%s: %v", tc.body, err)
		}
	}
	for err, reason := range map[error]string{context.DeadlineExceeded: "timed out", context.Canceled: "canceled", io.ErrUnexpectedEOF: "connection closed"} {
		_, got := readDesignStream(failedRead{err}, "meta", "", 16384, func(string) {})
		if got == nil || !strings.Contains(got.Error(), reason) {
			t.Fatalf("%v: %v", err, got)
		}
	}
}
