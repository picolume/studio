package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

type aiTransport func(*http.Request) (*http.Response, error)

func (fn aiTransport) RoundTrip(r *http.Request) (*http.Response, error) { return fn(r) }

func TestAIConnectionProbeAndCancel(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	app := &App{ctx: ctx}
	client := aiHTTP
	defer func() { aiHTTP = client }()
	aiHTTP = &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
		data, err := io.ReadAll(r.Body)
		if err != nil || strings.Contains(string(data), "private") || !strings.Contains(string(data), "Connection test.") {
			t.Fatal("connection test must omit project data")
		}
		if _, err := app.AIRequest("ollama", "sample", "", "", true, "", AIOptions{}); err == nil {
			t.Fatal("parallel request permitted")
		}
		app.AICancel()
		return nil, r.Context().Err()
	})}
	_, err := app.AIRequest("ollama", "sample", "private rules", "private show", true, "data:image/jpeg;base64,AAAA", AIOptions{})
	if err == nil || err.Error() != "Request canceled." || app.assistant.cancel != nil {
		t.Fatal("cancellation did not release the assistant")
	}
}

func TestAIProtocols(t *testing.T) {
	for provider, endpoint := range aiEndpoints {
		t.Run(provider, func(t *testing.T) {
			client := &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
				var data map[string]any
				if err := json.NewDecoder(r.Body).Decode(&data); err != nil {
					t.Fatal(err)
				}
				if r.URL.String() != endpoint || r.Method != "POST" || data["model"] != "sample" {
					t.Fatal("incorrect destination")
				}
				auth := r.Header.Get("Authorization")
				if (provider == "ollama" && auth != "") || (provider != "ollama" && auth != "Bearer secret") {
					t.Fatal("wrong provider authorization")
				}
				reply := `{"choices":[{"message":{"content":"ok"}}],"usage":{"prompt_tokens":3,"completion_tokens":1}}`
				if provider == "openai" {
					if data["input"] != "ask" || data["store"] != false {
						t.Fatal("missing Responses options")
					}
					reply = `{"output":[{"content":[{"type":"output_text","text":"ok"}]}],"usage":{"input_tokens":3,"output_tokens":1}}`
				} else if data["messages"] == nil {
					t.Fatal("missing messages")
				} else if provider == "meta" && data["max_completion_tokens"] != float64(16384) {
					t.Fatal("missing Meta completion limit")
				}
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(reply))}, nil
			})}
			reply, err := requestModel(context.Background(), client, provider, "sample", "secret", "rules", "ask", false, "", AIOptions{}, nil)
			if err != nil || reply != (AIReply{"ok", 3, 1}) {
				t.Fatalf("%+v %v", reply, err)
			}
		})
	}
}

func TestAIRejectsUnsafeTargetsAndHidesProviderErrors(t *testing.T) {
	app := &App{}
	if _, err := app.AIRequest("https://example.org", "m", "rules", "test", false, "", AIOptions{}); err == nil {
		t.Fatal("accepted external URL")
	}
	if _, err := app.AIRequest("meta", "bad\nmodel", "rules", "test", false, "", AIOptions{}); err == nil {
		t.Fatal("accepted invalid model")
	}
	client := &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 401, Body: io.NopCloser(strings.NewReader("echo secret"))}, nil
	})}
	_, err := requestModel(context.Background(), client, "meta", "sample", "secret", "rules", "test", false, "", AIOptions{}, nil)
	if err == nil || strings.Contains(err.Error(), "secret") {
		t.Fatal("provider failure not sanitized")
	}
}

func TestAISendsPictures(t *testing.T) {
	const picture = "data:image/jpeg;base64,/9j/4AAQ"
	for provider := range aiEndpoints {
		client := &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
			body, _ := io.ReadAll(r.Body)
			want := `"content":[{"text":"ask","type":"text"},{"image_url":{"url":"` + picture + `"},"type":"image_url"}]`
			reply := `{"choices":[{"message":{"content":"ok"}}]}`
			if provider == "openai" {
				want = `"content":[{"text":"ask","type":"input_text"},{"image_url":"` + picture + `","type":"input_image"}]`
				reply = `{"output":[{"content":[{"type":"output_text","text":"ok"}]}]}`
			}
			if !strings.Contains(string(body), want) {
				t.Fatal(provider, string(body))
			}
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(reply))}, nil
		})}
		if _, err := requestModel(context.Background(), client, provider, "sample", "secret", "rules", "ask", false, picture, AIOptions{}, nil); err != nil {
			t.Fatal(err)
		}
	}
	for _, bad := range []string{"https://example.org/a.jpg", "data:image/svg+xml;base64,AAAA", picture + `"`} {
		if _, err := (&App{}).AIRequest("ollama", "m", "rules", "ask", false, bad, AIOptions{}); err == nil {
			t.Fatal("accepted", bad)
		}
	}
}
