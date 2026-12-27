package httpapi

import (
	"strings"
	"testing"
)

func TestPasswordHashCompatibility(t *testing.T) {
	hash, err := makePassword("correct horse battery staple")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(hash, "pbkdf2$100000$") {
		t.Fatalf("unexpected password format: %q", hash[:min(20, len(hash))])
	}
	if !verifyPassword("correct horse battery staple", hash) {
		t.Fatal("new password did not verify")
	}
	if verifyPassword("wrong password", hash) {
		t.Fatal("wrong password verified")
	}
}

func TestVerifyPasswordRejectsMalformedParameters(t *testing.T) {
	for _, hash := range []string{"", "pbkdf2$0$YQ==$YQ==", "pbkdf2$1000000$YQ==$YQ==", "pbkdf2$100000$%%%$%%%"} {
		if verifyPassword("anything", hash) {
			t.Fatalf("malformed hash unexpectedly verified: %q", hash)
		}
	}
}

func TestHashToken(t *testing.T) {
	if got := hashToken("abc"); got != "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" {
		t.Fatalf("unexpected SHA-256 token hash: %s", got)
	}
}
