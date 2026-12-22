// Feed the same wire projects to the desktop writer without creating exports.
package main

import (
	"encoding/json"
	"log"
	"os"

	"github.com/picolume/studio/internal/showbin"
)

type result struct {
	Data  []byte `json:"data,omitempty"`
	Error string `json:"error,omitempty"`
}

func main() {
	if len(os.Args) == 2 && os.Args[1] == "--layers" {
		compareLayers()
		return
	}
	var shows map[string]showbin.Show
	if err := json.NewDecoder(os.Stdin).Decode(&shows); err != nil {
		log.Fatal(err)
	}
	results := make(map[string]result)
	for name, show := range shows {
		file, err := showbin.Write(&show)
		if err != nil {
			results[name] = result{Error: err.Error()}
		} else {
			results[name] = result{Data: file.Bytes}
		}
	}
	if err := json.NewEncoder(os.Stdout).Encode(results); err != nil {
		log.Fatal(err)
	}
}
