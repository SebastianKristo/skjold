package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestModels(t *testing.T) {
	p := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/models" {
			t.Error(r.URL.Path)
		}
		w.Write([]byte(`{"data":[{"id":"whisper"},{"id":"test"}]}`))
	}))
	defer p.Close()
	t.Setenv("SKJOLD_MEDIA_AI_URL", p.URL)
	w := httptest.NewRecorder()
	handler().ServeHTTP(w, httptest.NewRequest("GET", "/models", nil))
	if !strings.Contains(w.Body.String(), "speech") || !strings.Contains(w.Body.String(), "chat") {
		t.Fatal(w.Body.String())
	}
}
