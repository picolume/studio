package main

import (
	"os"
	"regexp"
	"slices"
	"testing"
)

// Every feature in the map has exactly one status in the coverage record.
func TestCoverageRecordMatchesTheFeatureMap(t *testing.T) {
	ids := func(file, pattern string) []string {
		data, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		var out []string
		for _, m := range regexp.MustCompile(pattern).FindAllStringSubmatch(string(data), -1) {
			out = append(out, m[1])
		}
		slices.Sort(out)
		return out
	}
	const id = `(?m)^\| ([A-Z]\d\d(?:, [A-Z]\d\d)*) `
	wanted := ids("docs/STUDIO-CAPABILITIES.md", id+`· `)
	got := ids("docs/AI-COVERAGE.md", id+`\| (?:Supported|Partial|Deferred|Person) \| \S`)
	if len(wanted) < 50 || !slices.Equal(wanted, got) {
		t.Fatalf("feature map has %v\ncoverage has %v", wanted, got)
	}
}
