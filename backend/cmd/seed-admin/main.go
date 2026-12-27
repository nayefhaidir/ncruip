package main

import (
	"context"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	ctx := context.Background()
	dsn := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	username := strings.ToLower(strings.TrimSpace(os.Getenv("ADMIN_BOOTSTRAP_USERNAME")))
	password := os.Getenv("ADMIN_BOOTSTRAP_PASSWORD")
	if dsn == "" || username == "" || password == "" {
		log.Fatal("DATABASE_URL, ADMIN_BOOTSTRAP_USERNAME, and ADMIN_BOOTSTRAP_PASSWORD are required")
	}
	if len(password) < 12 {
		log.Fatal("ADMIN_BOOTSTRAP_PASSWORD must be at least 12 characters")
	}
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		log.Fatal(err)
	}
	defer pool.Close()

	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		log.Fatal(err)
	}
	key, err := pbkdf2.Key(sha256.New, password, salt, 100000, 32)
	if err != nil {
		log.Fatal(err)
	}
	hash := fmt.Sprintf("pbkdf2$100000$%s$%s", base64.StdEncoding.EncodeToString(salt), base64.StdEncoding.EncodeToString(key))
	now := time.Now().UTC().Format(time.RFC3339Nano)
	_, err = pool.Exec(ctx, `
		INSERT INTO users(username,name,role,password_hash,active,failed_count,locked_until,created_at,updated_at)
		VALUES($1,$2,'admin',$3,true,0,NULL,$4,$4)
		ON CONFLICT(username) DO UPDATE SET
			role='admin', password_hash=EXCLUDED.password_hash, active=true,
			failed_count=0, locked_until=NULL, updated_at=EXCLUDED.updated_at`,
		username, "Administrator", hash, now)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("bootstrap admin ensured username=%s", username)
}
