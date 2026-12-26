package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestDesignerStreaming(t *testing.T) {
	for _, provider := range []string{"meta", "google", "anthropic", "openai"} {
		t.Run(provider, func(t *testing.T) {
			client := &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
				var data struct {
					Stream  bool
					Options struct {
						Usage bool `json:"include_usage"`
					} `json:"stream_options"`
				}
				if err := json.NewDecoder(r.Body).Decode(&data); err != nil || !data.Stream || (provider != "openai" && !data.Options.Usage) {
					t.Fatal("request missing stream or usage")
				}
				var stream strings.Builder
				stream.WriteString(": heartbeat\n\ndata: {\"choices\":[{\"delta\":{\"reasoning_content\":\"private\"}}]}\n\n")
				for _, delta := range []string{`{"message":"A `, `blue spark"`, `,"design":{}}`} {
					var ev any = map[string]any{"choices": []any{map[string]any{"delta": map[string]string{"content": delta}}}}
					if provider == "openai" {
						ev = map[string]any{"type": "response.output_text.delta", "delta": delta}
					}
					encoded, _ := json.Marshal(ev)
					stream.WriteString("data: " + string(encoded) + "\n\n")
				}
				if provider == "openai" {
					stream.WriteString(`data: {"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":8,"output_tokens":4}}}` + "\n\n")
				} else {
					stream.WriteString(`data: {"choices":[{"delta":{},"finish_reason":"stop"}]}` + "\n\n" +
						`data: {"choices":[],"usage":{"prompt_tokens":8,"completion_tokens":4}}` + "\n\ndata: [DONE]\n\n")
				}
				return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"text/event-stream; charset=utf-8"}}, Body: io.NopCloser(strings.NewReader(stream.String()))}, nil
			})}
			var updates []string
			reply, err := requestModel(context.Background(), client, provider, "sample", "secret", "rules", "ask", false, "", AIOptions{}, func(message string) { updates = append(updates, message) })
			if err != nil || reply != (AIReply{`{"message":"A blue spark","design":{}}`, 8, 4}) || strings.Join(updates, "|") != "|A |A blue spark" {
				t.Fatalf("reply %+v updates %q error %v", reply, updates, err)
			}
		})
	}
}

func TestDesignerStreamFailures(t *testing.T) {
	for _, body := range []string{
		`data: {"error":{"message":"private"}}`,
		`data: {"choices":[{"delta":{"content":"partial"}}]}`,
		`data: {"choices":[{"delta":{"content":"partial"},"finish_reason":"length"}]}` + "\n\ndata: [DONE]",
		`data: {"type":"response.failed"}`,
	} {
		for _, provider := range []string{"meta", "openai"} {
			if _, err := readDesignStream(strings.NewReader(body), provider, "secret", 16384, func(string) {}); err == nil || strings.Contains(err.Error(), "private") {
				t.Fatal("accepted an incomplete stream or displayed a raw provider error")
			}
		}
	}
	if designMessage(`{"message":"A \"secret\" spark","design":{`, "secret") != `A "[redacted]" spark` ||
		designMessage(`{"design":{"message":"private"}}`, "") != "" {
		t.Fatal("unexpected content exposed")
	}
}
