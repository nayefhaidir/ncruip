package httpapi

import (
	"context"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const cookieName = "__Host-sid"
const sessionHours = 12
const maxBody = 1 << 20

var usernameRE = regexp.MustCompile(`^[a-z0-9._-]{3,32}$`)

type API struct {
	db        *pgxpool.Pool
	origins   map[string]bool
	dummyHash string
}
type session struct{ username, name, role, hash, project, projectName string }
type httpErr struct {
	status  int
	message string
}

func (e httpErr) Error() string { return e.message }

func New(db *pgxpool.Pool) http.Handler {
	origins := map[string]bool{"http://localhost:3000": true, "http://127.0.0.1:3000": true}
	for _, origin := range strings.Split(os.Getenv("CORS_ALLOWED_ORIGINS"), ",") {
		if value := strings.TrimSpace(origin); value != "" {
			origins[value] = true
		}
	}
	dummyHash, _ := makePassword("not-a-real-account")
	a := &API{db: db, origins: origins, dummyHash: dummyHash}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/login", a.login)
	mux.HandleFunc("POST /api/logout", a.logout)
	mux.HandleFunc("POST /api/password", a.changePassword)
	mux.HandleFunc("GET /api/me", a.withSession(a.me))
	mux.HandleFunc("POST /api/project", a.withSession(a.chooseProject))
	mux.HandleFunc("GET /api/users", a.withAdmin(a.users))
	mux.HandleFunc("POST /api/users", a.withAdmin(a.createUser))
	mux.HandleFunc("PUT /api/users/{username}", a.withAdmin(a.updateUser))
	mux.HandleFunc("DELETE /api/users/{username}", a.withAdmin(a.deleteUser))
	a.registerNCR(mux)
	a.registerReadModels(mux)
	registerMutations(mux, a)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, 501, map[string]string{"error": "Endpoint migrasi belum tersedia."})
	})
	return securityHeaders(mux)
}

func NewAssets(db *pgxpool.Pool) http.Handler {
	a := &API{db: db}
	return a.withSession(a.punchPhoto)
}

func (a *API) punchPhoto(w http.ResponseWriter, r *http.Request, s session) {
	if s.project != "hjs" {
		http.NotFound(w, r)
		return
	}
	name := filepath.Base(r.URL.Path)
	if name == "." || name == "/" || strings.Contains(name, "..") {
		http.NotFound(w, r)
		return
	}
	root := strings.TrimSpace(os.Getenv("ASSET_DIR"))
	if root == "" {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Foto tidak ditemukan."})
		return
	}
	f, err := os.Open(filepath.Join(root, name))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	if typ := mime.TypeByExtension(filepath.Ext(name)); typ != "" {
		w.Header().Set("Content-Type", typ)
	}
	w.Header().Set("Cache-Control", "private, max-age=604800")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, name, info.ModTime(), f)
}

func (a *API) login(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, httpErr{405, "Metode tidak didukung."})
		return
	}
	if err := a.checkOrigin(r); err != nil {
		writeErr(w, err)
		return
	}
	var in struct {
		Username string `json:"username"`
		Password string `json:"password"`
		Role     string `json:"role"`
	}
	if err := decode(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	in.Username = strings.ToLower(strings.TrimSpace(in.Username))
	if in.Username == "" || in.Password == "" {
		writeErr(w, httpErr{400, "Isi username dan password."})
		return
	}
	if in.Role != "admin" && in.Role != "owner" && in.Role != "epc" {
		writeErr(w, httpErr{400, "Pilih masuk sebagai Owner/Engineer, EPC Contractor, atau Admin."})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	var role, hash string
	var active bool
	var fails int
	var locked *string
	err := a.db.QueryRow(ctx, `SELECT role,password_hash,active,failed_count,locked_until FROM users WHERE username=$1`, in.Username).Scan(&role, &hash, &active, &fails, &locked)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	now := time.Now().UTC()
	if locked != nil && *locked > now.Format(time.RFC3339Nano) {
		writeErr(w, httpErr{429, "Akun dikunci sementara karena terlalu banyak percobaan gagal. Coba lagi dalam 15 menit."})
		return
	}
	verificationHash := a.dummyHash
	if err == nil {
		verificationHash = hash
	}
	passwordMatches := verifyPassword(in.Password, verificationHash)
	verified := err == nil && passwordMatches
	if !verified || role != in.Role {
		if err == nil {
			fails++
			var lock any
			if fails >= 5 {
				fails = 0
				lock = now.Add(15 * time.Minute).Format(time.RFC3339Nano)
			}
			_, _ = a.db.Exec(ctx, `UPDATE users SET failed_count=$1,locked_until=$2 WHERE username=$3`, fails, lock, in.Username)
		}
		writeErr(w, httpErr{401, "Username, password, atau peran yang dipilih tidak sesuai."})
		return
	}
	if !active {
		writeErr(w, httpErr{403, "Akun ini dinonaktifkan. Hubungi admin."})
		return
	}
	projects, err := a.userProjects(ctx, in.Username, role)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	var tokenBytes [32]byte
	if _, err := rand.Read(tokenBytes[:]); err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	token := base64.RawURLEncoding.EncodeToString(tokenBytes[:])
	th := hashToken(token)
	var project any
	if len(projects) == 1 {
		project = projects[0].ID
	}
	tx, err := a.db.Begin(ctx)
	if err == nil {
		_, err = tx.Exec(ctx, `UPDATE users SET failed_count=0,locked_until=NULL WHERE username=$1`, in.Username)
	}
	if err == nil {
		_, err = tx.Exec(ctx, `DELETE FROM sessions WHERE expires_at <= $1`, now.Format(time.RFC3339Nano))
	}
	if err == nil {
		_, err = tx.Exec(ctx, `INSERT INTO sessions(token_hash,username,expires_at,created_at,proj) VALUES($1,$2,$3,$4,$5)`, th, in.Username, now.Add(sessionHours*time.Hour).Format(time.RFC3339Nano), now.Format(time.RFC3339Nano), project)
	}
	if err == nil {
		err = tx.Commit(ctx)
	} else if tx != nil {
		_ = tx.Rollback(ctx)
	}
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: token, Path: "/", HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode})
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (a *API) logout(w http.ResponseWriter, r *http.Request) {
	if err := a.checkOrigin(r); err != nil {
		writeErr(w, err)
		return
	}
	if err := a.checkOrigin(r); err != nil {
		writeErr(w, err)
		return
	}
	if c, err := r.Cookie(cookieName); err == nil {
		ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()
		_, _ = a.db.Exec(ctx, `DELETE FROM sessions WHERE token_hash=$1`, hashToken(c.Value))
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: "", Path: "/", HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode, MaxAge: 0})
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (a *API) withSession(next func(http.ResponseWriter, *http.Request, session)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		s, err := a.getSession(r)
		if err != nil {
			writeErr(w, httpErr{401, "Sesi berakhir. Silakan masuk lagi."})
			return
		}
		next(w, r, s)
	}
}
func (a *API) withAdmin(next func(http.ResponseWriter, *http.Request, session)) http.HandlerFunc {
	return a.withSession(func(w http.ResponseWriter, r *http.Request, s session) {
		if s.role != "admin" {
			writeErr(w, httpErr{403, "Hanya admin yang bisa mengelola pengguna."})
			return
		}
		next(w, r, s)
	})
}

func (a *API) getSession(r *http.Request) (session, error) {
	c, err := r.Cookie(cookieName)
	if err != nil || c.Value == "" {
		return session{}, fmt.Errorf("no session")
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	var s session
	var expires string
	var active bool
	var granted bool
	err = a.db.QueryRow(ctx, `SELECT u.username,u.name,u.role,s.token_hash,s.expires_at,u.active,COALESCE(p.name,''),COALESCE(s.proj,''), (u.role='admin' OR EXISTS(SELECT 1 FROM user_projects up WHERE up.username=u.username AND up.proj=s.proj)) FROM sessions s JOIN users u ON u.username=s.username LEFT JOIN projects p ON p.id=s.proj WHERE s.token_hash=$1`, hashToken(c.Value)).Scan(&s.username, &s.name, &s.role, &s.hash, &expires, &active, &s.projectName, &s.project, &granted)
	if err != nil || !active || expires <= time.Now().UTC().Format(time.RFC3339Nano) {
		return session{}, fmt.Errorf("invalid session")
	}
	if !granted {
		s.project = ""
		s.projectName = ""
	}
	return s, nil
}

type project struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

func (a *API) userProjects(ctx context.Context, username, role string) ([]project, error) {
	query := `SELECT id,name FROM projects ORDER BY sort`
	args := []any{}
	if role != "admin" {
		query = `SELECT p.id,p.name FROM projects p JOIN user_projects up ON up.proj=p.id WHERE up.username=$1 ORDER BY p.sort`
		args = append(args, username)
	}
	rows, err := a.db.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []project{}
	for rows.Next() {
		var p project
		if err := rows.Scan(&p.ID, &p.Name); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}
func (a *API) me(w http.ResponseWriter, r *http.Request, s session) {
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	projects, err := a.userProjects(ctx, s.username, s.role)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	var current any
	if s.project != "" {
		current = map[string]string{"id": s.project, "name": s.projectName}
	}
	writeJSON(w, 200, map[string]any{"username": s.username, "name": s.name, "role": s.role, "project": current, "projects": projects})
}
func (a *API) chooseProject(w http.ResponseWriter, r *http.Request, s session) {
	if err := a.checkOrigin(r); err != nil {
		writeErr(w, err)
		return
	}
	var in struct {
		ID string `json:"id"`
	}
	if err := decode(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	ps, err := a.userProjects(ctx, s.username, s.role)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	for _, p := range ps {
		if p.ID == in.ID {
			if _, err := a.db.Exec(ctx, `UPDATE sessions SET proj=$1 WHERE token_hash=$2`, p.ID, s.hash); err != nil {
				writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
				return
			}
			writeJSON(w, 200, p)
			return
		}
	}
	writeErr(w, httpErr{403, "Project tidak ditemukan atau akun Anda tidak punya akses ke project ini."})
}

func (a *API) changePassword(w http.ResponseWriter, r *http.Request) {
	if err := a.checkOrigin(r); err != nil {
		writeErr(w, err)
		return
	}
	var in struct {
		Username string `json:"username"`
		Old      string `json:"oldPassword"`
		New      string `json:"newPassword"`
		New2     string `json:"newPassword2"`
	}
	if err := decode(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	in.Username = strings.ToLower(strings.TrimSpace(in.Username))
	if in.Username == "" || in.Old == "" {
		writeErr(w, httpErr{400, "Isi username dan password lama."})
		return
	}
	if err := validPassword(in.New); err != nil {
		writeErr(w, httpErr{400, err.Error()})
		return
	}
	if in.New != in.New2 {
		writeErr(w, httpErr{400, "Password baru dan ulangi password baru tidak sama."})
		return
	}
	if in.New == in.Old {
		writeErr(w, httpErr{400, "Password baru harus berbeda dari password lama."})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	var old string
	var active bool
	var fails int
	var locked *string
	err := a.db.QueryRow(ctx, `SELECT password_hash,active,failed_count,locked_until FROM users WHERE username=$1`, in.Username).Scan(&old, &active, &fails, &locked)
	now := time.Now().UTC()
	if locked != nil && *locked > now.Format(time.RFC3339Nano) {
		writeErr(w, httpErr{429, "Akun dikunci sementara karena terlalu banyak percobaan gagal. Coba lagi dalam 15 menit."})
		return
	}
	verificationHash := a.dummyHash
	if err == nil {
		verificationHash = old
	}
	passwordMatches := verifyPassword(in.Old, verificationHash)
	if err != nil || !passwordMatches {
		if err == nil {
			fails++
			var lock any
			if fails >= 5 {
				fails = 0
				lock = now.Add(15 * time.Minute).Format(time.RFC3339Nano)
			}
			_, _ = a.db.Exec(ctx, `UPDATE users SET failed_count=$1,locked_until=$2 WHERE username=$3`, fails, lock, in.Username)
		}
		writeErr(w, httpErr{401, "Username atau password lama tidak sesuai."})
		return
	}
	if !active {
		writeErr(w, httpErr{403, "Akun ini dinonaktifkan. Hubungi admin."})
		return
	}
	newHash, err := makePassword(in.New)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	tx, err := a.db.Begin(ctx)
	if err == nil {
		_, err = tx.Exec(ctx, `UPDATE users SET password_hash=$1,failed_count=0,locked_until=NULL,updated_at=$2 WHERE username=$3`, newHash, now.Format(time.RFC3339Nano), in.Username)
	}
	if err == nil {
		_, err = tx.Exec(ctx, `DELETE FROM sessions WHERE username=$1`, in.Username)
	}
	if err == nil {
		err = tx.Commit(ctx)
	} else if tx != nil {
		_ = tx.Rollback(ctx)
	}
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: "", Path: "/", HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode, MaxAge: 0})
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (a *API) users(w http.ResponseWriter, r *http.Request, s session) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	rows, err := a.db.Query(ctx, `SELECT u.username,u.name,u.role,u.active,u.created_at,COALESCE(array_agg(up.proj ORDER BY p.sort) FILTER(WHERE up.proj IS NOT NULL),'{}') FROM users u LEFT JOIN user_projects up ON up.username=u.username LEFT JOIN projects p ON p.id=up.proj GROUP BY u.username ORDER BY u.username`)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var username, name, role, created string
		var active bool
		var projects []string
		if err := rows.Scan(&username, &name, &role, &active, &created, &projects); err != nil {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
		out = append(out, map[string]any{"username": username, "name": name, "role": role, "active": active, "created_at": created, "projects": projects})
	}
	if rows.Err() != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	writeJSON(w, 200, out)
}

func (a *API) createUser(w http.ResponseWriter, r *http.Request, _ session) {
	if err := a.checkOrigin(r); err != nil {
		writeErr(w, err)
		return
	}
	var in userInput
	if err := decode(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	in.Username = strings.ToLower(strings.TrimSpace(in.Username))
	in.Name = strings.TrimSpace(in.Name)
	if !usernameRE.MatchString(in.Username) {
		writeErr(w, httpErr{400, "Username harus 3 sampai 32 karakter: huruf kecil, angka, titik, garis bawah, atau tanda minus."})
		return
	}
	if in.Name == "" {
		writeErr(w, httpErr{400, "Isi nama lengkap."})
		return
	}
	if !validRole(in.Role) {
		writeErr(w, httpErr{400, "Pilih peran: Admin, Owner/Engineer, atau EPC Contractor."})
		return
	}
	if err := validPassword(in.Password); err != nil {
		writeErr(w, httpErr{400, err.Error()})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	if err := a.checkProjects(ctx, in.Role, in.Projects); err != nil {
		writeErr(w, err)
		return
	}
	pw, err := makePassword(in.Password)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	tx, err := a.db.Begin(ctx)
	if err == nil {
		_, err = tx.Exec(ctx, `INSERT INTO users(username,name,role,password_hash,active,failed_count,created_at,updated_at) VALUES($1,$2,$3,$4,true,0,$5,$5)`, in.Username, in.Name, in.Role, pw, now)
	}
	if err == nil {
		for _, p := range unique(in.Projects) {
			if in.Role == "admin" {
				break
			}
			if _, err = tx.Exec(ctx, `INSERT INTO user_projects(username,proj) VALUES($1,$2)`, in.Username, p); err != nil {
				break
			}
		}
	}
	if err == nil {
		err = tx.Commit(ctx)
	} else if tx != nil {
		_ = tx.Rollback(ctx)
	}
	if err != nil {
		if strings.Contains(err.Error(), "duplicate key") {
			writeErr(w, httpErr{409, "Username " + in.Username + " sudah dipakai."})
		} else {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		}
		return
	}
	projects := unique(in.Projects)
	if in.Role == "admin" {
		projects = []string{}
	}
	writeJSON(w, 201, map[string]any{"username": in.Username, "name": in.Name, "role": in.Role, "active": true, "created_at": now, "projects": projects})
}

type userInput struct {
	Username string   `json:"username"`
	Name     string   `json:"name"`
	Role     string   `json:"role"`
	Password string   `json:"password"`
	Active   *bool    `json:"active"`
	Projects []string `json:"projects"`
}

func (a *API) updateUser(w http.ResponseWriter, r *http.Request, s session) {
	if err := a.checkOrigin(r); err != nil {
		writeErr(w, err)
		return
	}
	username := r.PathValue("username")
	var in userInput
	if err := decode(r, &in); err != nil {
		writeErr(w, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	var name, role, created string
	var active bool
	if err := a.db.QueryRow(ctx, `SELECT name,role,active,created_at FROM users WHERE username=$1`, username).Scan(&name, &role, &active, &created); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, httpErr{404, "Pengguna tidak ditemukan."})
		} else {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		}
		return
	}
	oldRole, oldActive := role, active
	if in.Name != "" {
		name = strings.TrimSpace(in.Name)
		if name == "" {
			writeErr(w, httpErr{400, "Isi nama lengkap."})
			return
		}
	}
	if in.Role != "" {
		if !validRole(in.Role) {
			writeErr(w, httpErr{400, "Peran tidak dikenal."})
			return
		}
		if username == s.username && in.Role != "admin" {
			writeErr(w, httpErr{400, "Anda tidak bisa menurunkan peran akun sendiri."})
			return
		}
		role = in.Role
	}
	if err := validPassword(in.Password); in.Password != "" && err != nil {
		writeErr(w, httpErr{400, err.Error()})
		return
	}
	if in.Projects != nil {
		if err := a.checkProjects(ctx, role, in.Projects); err != nil {
			writeErr(w, err)
			return
		}
	}
	tx, err := a.db.Begin(ctx)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	defer tx.Rollback(ctx)
	if role != in.Role || in.Name != "" || in.Active != nil || in.Password != "" {
		if in.Active != nil {
			if username == s.username && !*in.Active {
				writeErr(w, httpErr{400, "Anda tidak bisa menonaktifkan akun sendiri."})
				return
			}
			active = *in.Active
		}
		var passwordArg any
		if in.Password != "" {
			passwordArg, err = makePassword(in.Password)
			if err != nil {
				writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
				return
			}
		}
		var admins int
		if err = tx.QueryRow(ctx, `SELECT count(*) FROM users WHERE role='admin' AND active=true`).Scan(&admins); err != nil {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
		if oldRole == "admin" && oldActive && (role != "admin" || !active) && admins <= 1 {
			writeErr(w, httpErr{400, "Harus ada minimal satu admin aktif."})
			return
		}
		_, err = tx.Exec(ctx, `UPDATE users SET name=$1,role=$2,active=$3,password_hash=COALESCE($4,password_hash),failed_count=CASE WHEN $4 IS NULL THEN failed_count ELSE 0 END,locked_until=CASE WHEN $4 IS NULL THEN locked_until ELSE NULL END,updated_at=$5 WHERE username=$6`, name, role, active, passwordArg, time.Now().UTC().Format(time.RFC3339Nano), username)
		if err != nil {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
		if (in.Password != "" || in.Active != nil && !*in.Active) && username != s.username {
			_, _ = tx.Exec(ctx, `DELETE FROM sessions WHERE username=$1 AND token_hash<>$2`, username, s.hash)
		}
	}
	if in.Projects != nil {
		if _, err = tx.Exec(ctx, `DELETE FROM user_projects WHERE username=$1`, username); err == nil && role != "admin" {
			for _, p := range unique(in.Projects) {
				if _, err = tx.Exec(ctx, `INSERT INTO user_projects(username,proj) VALUES($1,$2)`, username, p); err != nil {
					break
				}
			}
		}
		if err != nil {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
	}
	if err = tx.Commit(ctx); err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	ps, err := a.userProjectIDs(ctx, username)
	if err != nil {
		ps = []string{}
	}
	writeJSON(w, 200, map[string]any{"username": username, "name": name, "role": role, "active": active, "created_at": created, "projects": ps})
}
func (a *API) deleteUser(w http.ResponseWriter, r *http.Request, s session) {
	if err := a.checkOrigin(r); err != nil {
		writeErr(w, err)
		return
	}
	username := r.PathValue("username")
	if username == s.username {
		writeErr(w, httpErr{400, "Anda tidak bisa menghapus akun sendiri."})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	var role string
	var active bool
	if err := a.db.QueryRow(ctx, `SELECT role,active FROM users WHERE username=$1`, username).Scan(&role, &active); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, httpErr{404, "Pengguna tidak ditemukan."})
		} else {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		}
		return
	}
	if role == "admin" && active {
		var count int
		_ = a.db.QueryRow(ctx, `SELECT count(*) FROM users WHERE role='admin' AND active=true`).Scan(&count)
		if count <= 1 {
			writeErr(w, httpErr{400, "Harus ada minimal satu admin aktif."})
			return
		}
	}
	tx, err := a.db.Begin(ctx)
	if err == nil {
		_, err = tx.Exec(ctx, `DELETE FROM sessions WHERE username=$1`, username)
	}
	if err == nil {
		_, err = tx.Exec(ctx, `DELETE FROM user_projects WHERE username=$1`, username)
	}
	if err == nil {
		_, err = tx.Exec(ctx, `DELETE FROM users WHERE username=$1`, username)
	}
	if err == nil {
		err = tx.Commit(ctx)
	} else if tx != nil {
		_ = tx.Rollback(ctx)
	}
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	writeJSON(w, 200, map[string]any{"username": username, "role": role, "active": active})
}

func (a *API) checkProjects(ctx context.Context, role string, ids []string) error {
	if role == "admin" {
		return nil
	}
	for _, id := range unique(ids) {
		var exists bool
		if err := a.db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM projects WHERE id=$1)`, id).Scan(&exists); err != nil {
			return httpErr{500, "Terjadi kesalahan di server."}
		}
		if !exists {
			return httpErr{400, "Project tidak ditemukan."}
		}
	}
	return nil
}
func (a *API) userProjectIDs(ctx context.Context, username string) ([]string, error) {
	rows, err := a.db.Query(ctx, `SELECT up.proj FROM user_projects up JOIN projects p ON p.id=up.proj WHERE up.username=$1 ORDER BY p.sort`, username)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var p string
		if err := rows.Scan(&p); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}
func unique(a []string) []string {
	seen := map[string]bool{}
	out := []string{}
	for _, s := range a {
		if s != "" && !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	return out
}
func validRole(s string) bool { return s == "admin" || s == "owner" || s == "epc" }
func validPassword(s string) error {
	if len(s) < 8 {
		return fmt.Errorf("Password minimal 8 karakter.")
	}
	if len(s) > 200 {
		return fmt.Errorf("Password terlalu panjang.")
	}
	return nil
}
func makePassword(password string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key, err := pbkdf2.Key(sha256.New, password, salt, 100000, 32)
	if err != nil {
		return "", err
	}
	return "pbkdf2$100000$" + base64.StdEncoding.EncodeToString(salt) + "$" + base64.StdEncoding.EncodeToString(key), nil
}
func verifyPassword(password, stored string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 4 || parts[0] != "pbkdf2" {
		return false
	}
	var iter int
	if _, err := fmt.Sscanf(parts[1], "%d", &iter); err != nil || iter < 1 || iter > 1_000_000 {
		return false
	}
	salt, err := base64.StdEncoding.DecodeString(parts[2])
	if err != nil || len(salt) < 8 || len(salt) > 64 {
		return false
	}
	want, err := base64.StdEncoding.DecodeString(parts[3])
	if err != nil || len(want) != 32 {
		return false
	}
	got, err := pbkdf2.Key(sha256.New, password, salt, iter, 32)
	return err == nil && subtle.ConstantTimeCompare(got, want) == 1
}
func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
func decode(r *http.Request, dst any) error {
	defer r.Body.Close()
	limited := &io.LimitedReader{R: r.Body, N: maxBody + 1}
	dec := json.NewDecoder(limited)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return httpErr{400, "Permintaan tidak valid."}
	}
	if err := dec.Decode(new(any)); err != io.EOF {
		return httpErr{400, "Permintaan tidak valid."}
	}
	_, _ = io.Copy(io.Discard, limited)
	if limited.N == 0 {
		return httpErr{413, "Ukuran permintaan terlalu besar."}
	}
	return nil
}
func (a *API) checkOrigin(r *http.Request) error {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return nil
	}
	if !a.origins[origin] && origin != "http://"+r.Host && origin != "https://"+r.Host {
		return httpErr{403, "Permintaan ditolak."}
	}
	return nil
}
func writeErr(w http.ResponseWriter, err error) {
	var e httpErr
	if errors.As(err, &e) {
		writeJSON(w, e.status, map[string]string{"error": e.message})
		return
	}
	writeJSON(w, 500, map[string]string{"error": "Terjadi kesalahan di server."})
}
func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		w.Header().Set("X-Frame-Options", "DENY")
		next.ServeHTTP(w, r)
	})
}
