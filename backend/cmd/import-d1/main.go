package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "modernc.org/sqlite"
)

var tables = []string{"users", "projects", "user_projects", "sessions", "ncr", "ncr_file", "punch", "punch_foto", "punch_log", "mm_meeting", "mm_item", "mm_file", "ncrh", "ncrh_file", "ncrh_chunk", "ncrh_log", "dnp", "dnp_file", "dnp_chunk", "dnp_log"}

func main() {
	ctx := context.Background()
	source := strings.TrimSpace(os.Getenv("SQLITE_SOURCE"))
	dsn := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if source == "" || dsn == "" {
		log.Fatal("set SQLITE_SOURCE and DATABASE_URL; source is opened read-only and destination tables must be empty")
	}
	absolute, err := filepath.Abs(source)
	if err != nil {
		log.Fatal(err)
	}
	uri := "file:" + absolute + "?mode=ro"
	src, err := sql.Open("sqlite", uri)
	if err != nil {
		log.Fatal(err)
	}
	defer src.Close()
	if err := src.PingContext(ctx); err != nil {
		log.Fatal(err)
	}
	if _, err := src.ExecContext(ctx, "PRAGMA query_only=ON"); err != nil {
		log.Fatal(err)
	}

	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		log.Fatal(err)
	}
	defer pool.Close()
	if err := pool.Ping(ctx); err != nil {
		log.Fatal(err)
	}

	if strings.EqualFold(strings.TrimSpace(os.Getenv("SKIP_IF_NONEMPTY")), "1") {
		var users int64
		if err := pool.QueryRow(ctx, `SELECT count(*) FROM users`).Scan(&users); err != nil {
			log.Fatal(err)
		}
		if users > 0 {
			log.Printf("database already contains users; migration import skipped")
			return
		}
	}

	for _, table := range tables {
		var count int64
		query := `SELECT count(*) FROM "` + table + `"`
		if err := pool.QueryRow(ctx, query).Scan(&count); err != nil {
			log.Fatal(err)
		}
		if count != 0 {
			log.Fatalf("destination table %s is not empty; refusing to append or overwrite", table)
		}
	}

	sqlTx, err := src.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		log.Fatal(err)
	}
	defer sqlTx.Rollback()
	pgTx, err := pool.Begin(ctx)
	if err != nil {
		log.Fatal(err)
	}
	defer pgTx.Rollback(ctx)
	started := time.Now()
	var total int64
	for _, table := range tables {
		count, err := copyTable(ctx, sqlTx, pgTx, table)
		if err != nil {
			log.Fatalf("import %s: %v", table, err)
		}
		total += count
		log.Printf("imported table=%s rows=%d", table, count)
	}
	for _, t := range []string{"punch_log", "ncrh_log", "dnp_log"} {
		if _, err := pgTx.Exec(ctx, `SELECT setval(pg_get_serial_sequence('"`+t+`"','id'), COALESCE(MAX(id),1), MAX(id) IS NOT NULL) FROM "`+t+`"`); err != nil {
			log.Fatalf("reset %s identity: %v", t, err)
		}
	}
	if err := pgTx.Commit(ctx); err != nil {
		log.Fatal(err)
	}
	log.Printf("migration import committed rows=%d elapsed=%s", total, time.Since(started).Round(time.Second))
}

func copyTable(ctx context.Context, src *sql.Tx, dst pgx.Tx, table string) (int64, error) {
	info, err := src.QueryContext(ctx, `PRAGMA table_info("`+table+`")`)
	if err != nil {
		return 0, err
	}
	var cols []string
	for info.Next() {
		var cid, notnull, pk int
		var name, typ string
		var defaultValue any
		if err := info.Scan(&cid, &name, &typ, &notnull, &defaultValue, &pk); err != nil {
			info.Close()
			return 0, err
		}
		cols = append(cols, name)
	}
	if err := info.Err(); err != nil {
		info.Close()
		return 0, err
	}
	info.Close()
	if len(cols) == 0 {
		return 0, fmt.Errorf("source table does not exist")
	}

	quoted := make([]string, len(cols))
	pl := make([]string, len(cols))
	for i, c := range cols {
		quoted[i] = `"` + c + `"`
		pl[i] = fmt.Sprintf("$%d", i+1)
	}
	rows, err := src.QueryContext(ctx, `SELECT `+strings.Join(quoted, ",")+` FROM "`+table+`"`)
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	insert := `INSERT INTO "` + table + `" (` + strings.Join(quoted, ",") + ") VALUES (" + strings.Join(pl, ",") + ")"
	var count int64
	for rows.Next() {
		values := make([]any, len(cols))
		refs := make([]any, len(cols))
		for i := range values {
			refs[i] = &values[i]
		}
		if err := rows.Scan(refs...); err != nil {
			return count, err
		}
		for i, col := range cols {
			if (col == "active" || col == "fisik") && values[i] != nil {
				if n, ok := values[i].(int64); ok {
					values[i] = n != 0
				}
			}
		}
		if _, err := dst.Exec(ctx, insert, values...); err != nil {
			return count, err
		}
		count++
	}
	return count, rows.Err()
}
