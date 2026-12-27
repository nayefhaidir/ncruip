package httpapi

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func validNCR() map[string]any {
	return map[string]any{
		"ncrNo": "NCR-352", "discipline": "Civil", "title": "Document", "attachment": "",
		"items": []any{map[string]any{"status": "O", "high": false, "ref": "R1", "subject": "Issue", "steps": []any{map[string]any{
			"owner": map[string]any{"text": "owner old", "date": "2026-01-01"},
			"epc":   map[string]any{"text": "epc old", "date": "2026-01-02"},
		}}}},
	}
}

func TestCleanNCR(t *testing.T) {
	n, err := cleanNCR(validNCR())
	if err != nil {
		t.Fatal(err)
	}
	if n["id"] != "NCR-352" || n["ncrNo"] != "NCR-352" {
		t.Fatalf("NCR identity was not normalized: %#v", n)
	}
	for _, bad := range []map[string]any{{}, {"ncrNo": "352"}, {"ncrNo": "NCR-1", "discipline": "Civil", "title": "x", "items": []any{}}} {
		if _, err := cleanNCR(bad); err == nil {
			t.Fatalf("invalid NCR unexpectedly passed: %#v", bad)
		}
	}
}

func TestNCRRoleMergeKeepsOtherSide(t *testing.T) {
	old := validNCR()
	body := validNCR()
	item := body["items"].([]any)[0].(map[string]any)
	step := item["steps"].([]any)[0].(map[string]any)
	step["owner"] = map[string]any{"text": "owner updated", "date": "2026-02-01"}
	step["epc"] = map[string]any{"text": "unauthorized overwrite", "date": "2026-02-02"}
	owner, err := mergeNCR(old, body, "owner")
	if err != nil {
		t.Fatal(err)
	}
	mergedItem := owner["items"].([]any)[0].(map[string]any)
	mergedStep := mergedItem["steps"].([]any)[0].(map[string]any)
	if mergedStep["owner"].(map[string]any)["text"] != "owner updated" {
		t.Fatal("owner update was not saved")
	}
	if mergedStep["epc"].(map[string]any)["text"] != "epc old" {
		t.Fatal("owner request changed EPC fields")
	}

	epc, err := mergeNCR(old, body, "epc")
	if err != nil {
		t.Fatal(err)
	}
	mergedStep = epc["items"].([]any)[0].(map[string]any)["steps"].([]any)[0].(map[string]any)
	if mergedStep["owner"].(map[string]any)["text"] != "owner old" {
		t.Fatal("EPC request changed owner fields")
	}
	if mergedStep["epc"].(map[string]any)["text"] != "unauthorized overwrite" {
		t.Fatal("EPC update was not saved")
	}
}

func TestNCRFileMagicAndOrigin(t *testing.T) {
	if !validMagic("pdf", []byte("%PDF-1.7")) || validMagic("png", []byte("%PDF-1.7")) {
		t.Fatal("file signature validation failed")
	}
	a := &API{origins: map[string]bool{"https://dashboard.example": true}}
	for origin, want := range map[string]bool{"https://dashboard.example": true, "https://evil.example": false, "": true} {
		r := httptest.NewRequest("POST", "http://api:8080/api/login", strings.NewReader("{}"))
		r.Header.Set("Origin", origin)
		if got := a.checkOrigin(r) == nil; got != want {
			t.Fatalf("origin %q accepted=%t, want %t", origin, got, want)
		}
	}
}
