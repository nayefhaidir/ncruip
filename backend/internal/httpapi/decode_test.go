package httpapi

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDecodeLoginJSON(t *testing.T) {
	r := httptest.NewRequest("POST", "/api/login", strings.NewReader(`{"username":"adminplnuip","password":"x","role":"admin"}`))
	var in struct {
		Username string `json:"username"`
		Password string `json:"password"`
		Role string `json:"role"`
	}
	if err := decode(r, &in); err != nil {
		t.Fatalf("decode failed: %v", err)
	}
}
