package main

import (
	"fmt"
	"os"
	"testing"
	"time"
)

func TestCredentialRoundTrip(t *testing.T) {
	if os.Getenv("PICOLUME_TEST_VAULT") != "1" {
		t.Skip("Set PICOLUME_TEST_VAULT=1 to check a disposable Windows credential")
	}
	target := fmt.Sprintf("test-%d-%d", os.Getpid(), time.Now().UnixNano())
	if err := writeAIKey(target, "dummy-key"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := writeAIKey(target, ""); err != nil {
			t.Error(err)
		}
	})
	if value, err := readAIKey(target); err != nil || value != "dummy-key" {
		t.Fatalf("credential round trip failed: %v", err)
	}
	if err := writeAIKey(target, ""); err != nil {
		t.Fatal(err)
	}
	if value, err := readAIKey(target); err != nil || value != "" {
		t.Fatalf("credential removal failed: %v", err)
	}
}
