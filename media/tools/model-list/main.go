// SPDX-License-Identifier: AGPL-3.0-only
package main

import (
	"archive/zip"
	"embed"
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"
)

type HTTPError struct {
	StatusCode int
	message    string
}

func (e *HTTPError) Error() string { return e.message }

// From Silo-Server/silo-server 51e73a177 internal/ai/llm/client.go.
// endpointURL joins a configured base URL with an OpenAI API path,
// tolerating bases that already include the version segment (e.g.
// DeepInfra's https://api.deepinfra.com/v1/openai) alongside bare hosts
// (https://api.openai.com) and prefixed hosts (https://api.groq.com/openai).
func endpointURL(base, path string) string {
	base = strings.TrimRight(base, "/")
	if HasAPIVersion(base) {
		return base + "/" + path
	}
	return base + "/v1/" + path
}

// apiVersionSegment matches a path segment that names an API version: v1,
// v2, v1beta.
var apiVersionSegment = regexp.MustCompile(`^v[0-9]+(?:(?:alpha|beta)[0-9]*)?$`)

// HasAPIVersion reports whether baseURL's path already names an API version,
// as in https://host/v1 or https://host/v1beta/openai. AI clients add /v1 to
// a base URL that has none. A host or segment that merely starts with v1,
// such as v1-embed.internal or /v1-router, is not a version.
func HasAPIVersion(baseURL string) bool {
	parsed, err := url.Parse(strings.TrimSpace(baseURL))
	if err != nil {
		return false
	}
	for _, segment := range strings.Split(parsed.Path, "/") {
		if apiVersionSegment.MatchString(segment) {
			return true
		}
	}
	return false
}

//go:embed *.go go.mod LICENSE README.md Dockerfile
var source embed.FS

func handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /source", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/zip")
		z := zip.NewWriter(w)
		defer z.Close()
		entries, _ := source.ReadDir(".")
		for _, entry := range entries {
			body, _ := source.ReadFile(entry.Name())
			out, err := z.Create(entry.Name())
			if err != nil {
				return
			}
			if _, err = out.Write(body); err != nil {
				return
			}
		}
	})
	mux.HandleFunc("GET /models", func(w http.ResponseWriter, r *http.Request) {
		base := os.Getenv("SKJOLD_MEDIA_AI_URL")
		if base == "" {
			http.Error(w, "No provider", 503)
			return
		}
		models, err := ListModels(r.Context(), ModelListingOpenAI, base, os.Getenv("SKJOLD_MEDIA_AI_KEY"))
		if err != nil {
			http.Error(w, "Provider unavailable", 502)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(models)
	})
	return mux
}
func main() {
	s := http.Server{Addr: ":7993", Handler: handler(), ReadHeaderTimeout: 5 * time.Second, WriteTimeout: 30 * time.Second}
	if err := s.ListenAndServe(); err != nil {
		panic(err)
	}
}
