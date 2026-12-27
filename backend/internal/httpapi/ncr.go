package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

var ncrNoRE = regexp.MustCompile(`(?i)^NCR-[0-9]+[A-Z]?$`)
var ncrOwnerFields = []string{"ncrNo", "discipline", "approvalStatus", "title", "originatorDocNo", "transmittalNo", "crsDocNo", "reviewedBy", "approvedBy", "crsRevision", "attachment", "note"}

type ncrFileMeta struct {
	ID     string `json:"id"`
	Item   int    `json:"item"`
	Step   int    `json:"step"`
	Side   string `json:"side"`
	Name   string `json:"name"`
	Size   int64  `json:"size"`
	By     string `json:"by"`
	ByName string `json:"byName"`
	At     string `json:"at"`
}

func (a *API) registerNCR(m *http.ServeMux) {
	m.HandleFunc("GET /api/ncr", a.withSession(a.listNCR))
	m.HandleFunc("POST /api/ncr", a.withSession(a.createNCR))
	m.HandleFunc("PUT /api/ncr/{id}", a.withSession(a.updateNCR))
	m.HandleFunc("DELETE /api/ncr/{id}", a.withSession(a.deleteNCR))
	m.HandleFunc("POST /api/ncr/{id}/file", a.withSession(a.uploadNCRFile))
	m.HandleFunc("GET /api/ncr-file/{id}", a.withSession(a.getNCRFile))
	m.HandleFunc("DELETE /api/ncr-file/{id}", a.withSession(a.deleteNCRFile))
}

func (a *API) listNCR(w http.ResponseWriter, r *http.Request, s session) {
	if !needProject(w, s) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	rows, err := a.db.Query(ctx, `SELECT json FROM ncr WHERE proj=$1 ORDER BY ncr_no`, s.project)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	defer rows.Close()
	items := []map[string]any{}
	ids := []string{}
	for rows.Next() {
		var raw string
		var n map[string]any
		if err := rows.Scan(&raw); err != nil || json.Unmarshal([]byte(raw), &n) != nil {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
		n["files"] = []any{}
		items = append(items, n)
		if id, ok := n["id"].(string); ok {
			ids = append(ids, id)
		}
	}
	if rows.Err() != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	if len(ids) > 0 {
		frows, err := a.db.Query(ctx, `SELECT id,ncr_id,item_idx,step_idx,side,name,size,created_by,created_name,created_at FROM ncr_file WHERE proj=$1 ORDER BY created_at`, s.project)
		if err != nil {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
		defer frows.Close()
		by := map[string][]ncrFileMeta{}
		for frows.Next() {
			var f ncrFileMeta
			var ncrID string
			if err := frows.Scan(&f.ID, &ncrID, &f.Item, &f.Step, &f.Side, &f.Name, &f.Size, &f.By, &f.ByName, &f.At); err != nil {
				writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
				return
			}
			by[ncrID] = append(by[ncrID], f)
		}
		for _, it := range items {
			if id, ok := it["id"].(string); ok {
				if fs := by[id]; fs != nil {
					it["files"] = fs
				}
			}
		}
	}
	writeJSON(w, 200, items)
}

func needProject(w http.ResponseWriter, s session) bool {
	if s.project != "" {
		return true
	}
	writeErr(w, httpErr{409, "Pilih project terlebih dahulu."})
	return false
}
func (a *API) createNCR(w http.ResponseWriter, r *http.Request, s session) {
	if !needProject(w, s) {
		return
	}
	if s.role != "admin" && s.role != "owner" {
		writeErr(w, httpErr{403, "Hanya Admin dan Owner/Engineer yang bisa membuat NCR."})
		return
	}
	if err := a.checkOrigin(r); err != nil {
		writeErr(w, err)
		return
	}
	body, err := decodeMap(r)
	if err != nil {
		writeErr(w, err)
		return
	}
	n, err := cleanNCR(body)
	if err != nil {
		writeErr(w, err)
		return
	}
	if s.role == "owner" {
		for _, it := range getItems(n) {
			for _, step := range getSteps(it) {
				step["epc"] = map[string]any{"text": "", "date": ""}
			}
		}
	}
	raw, _ := json.Marshal(n)
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	_, err = a.db.Exec(ctx, `INSERT INTO ncr(proj,id,ncr_no,json,updated_at) VALUES($1,$2,$3,$4,$5)`, s.project, n["id"], n["ncrNo"], string(raw), time.Now().UTC().Format(time.RFC3339Nano))
	if err != nil {
		if strings.Contains(err.Error(), "unique constraint") || strings.Contains(err.Error(), "duplicate key") {
			writeErr(w, httpErr{409, "No. NCR " + n["ncrNo"].(string) + " sudah ada. Gunakan nomor lain atau buka NCR tersebut untuk diedit."})
		} else {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		}
		return
	}
	writeJSON(w, 201, n)
}

func (a *API) updateNCR(w http.ResponseWriter, r *http.Request, s session) {
	if !needProject(w, s) {
		return
	}
	if s.role != "admin" && s.role != "owner" && s.role != "epc" {
		writeErr(w, httpErr{403, "Akun Anda tidak punya izin mengubah NCR."})
		return
	}
	if err := a.checkOrigin(r); err != nil {
		writeErr(w, err)
		return
	}
	body, err := decodeMap(r)
	if err != nil {
		writeErr(w, err)
		return
	}
	id := r.PathValue("id")
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	var raw string
	if err := a.db.QueryRow(ctx, `SELECT json FROM ncr WHERE proj=$1 AND id=$2`, s.project, id).Scan(&raw); err != nil {
		if err == pgx.ErrNoRows {
			writeErr(w, httpErr{404, "NCR tidak ditemukan."})
		} else {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		}
		return
	}
	var existing map[string]any
	if json.Unmarshal([]byte(raw), &existing) != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	var next map[string]any
	if s.role == "admin" {
		next, err = cleanNCR(body)
	} else {
		next, err = mergeNCR(existing, body, s.role)
	}
	if err != nil {
		writeErr(w, err)
		return
	}
	newID := next["id"].(string)
	rawBytes, _ := json.Marshal(next)
	_, err = a.db.Exec(ctx, `UPDATE ncr SET id=$1,ncr_no=$2,json=$3,updated_at=$4 WHERE proj=$5 AND id=$6`, newID, next["ncrNo"], string(rawBytes), time.Now().UTC().Format(time.RFC3339Nano), s.project, id)
	if err != nil {
		if strings.Contains(err.Error(), "unique constraint") || strings.Contains(err.Error(), "duplicate key") {
			writeErr(w, httpErr{409, "No. NCR sudah dipakai NCR lain."})
		} else {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		}
		return
	}
	if newID != id {
		_, err = a.db.Exec(ctx, `UPDATE ncr_file SET ncr_id=$1 WHERE proj=$2 AND ncr_id=$3`, newID, s.project, id)
		if err != nil {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
	}
	writeJSON(w, 200, next)
}

func (a *API) deleteNCR(w http.ResponseWriter, r *http.Request, s session) {
	if !needProject(w, s) {
		return
	}
	if s.role != "admin" {
		writeErr(w, httpErr{403, "Hanya admin yang bisa menghapus NCR."})
		return
	}
	if err := a.checkOrigin(r); err != nil {
		writeErr(w, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	var raw string
	err := a.db.QueryRow(ctx, `SELECT json FROM ncr WHERE proj=$1 AND id=$2`, s.project, r.PathValue("id")).Scan(&raw)
	if err == pgx.ErrNoRows {
		writeErr(w, httpErr{404, "NCR tidak ditemukan."})
		return
	}
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	tx, err := a.db.Begin(ctx)
	if err == nil {
		_, err = tx.Exec(ctx, `DELETE FROM ncr_file WHERE proj=$1 AND ncr_id=$2`, s.project, r.PathValue("id"))
	}
	if err == nil {
		_, err = tx.Exec(ctx, `DELETE FROM ncr WHERE proj=$1 AND id=$2`, s.project, r.PathValue("id"))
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
	var n any
	_ = json.Unmarshal([]byte(raw), &n)
	writeJSON(w, 200, n)
}

func (a *API) uploadNCRFile(w http.ResponseWriter, r *http.Request, s session) {
	if !needProject(w, s) {
		return
	}
	if err := a.checkOrigin(r); err != nil {
		writeErr(w, err)
		return
	}
	side := r.URL.Query().Get("side")
	if side != "owner" && side != "epc" {
		writeErr(w, httpErr{400, "Sisi lampiran tidak dikenal."})
		return
	}
	if side == "owner" && s.role != "admin" && s.role != "owner" {
		writeErr(w, httpErr{403, "Lampiran komentar Owner diunggah oleh Owner/Engineer atau Admin."})
		return
	}
	if side == "epc" && s.role != "admin" && s.role != "epc" {
		writeErr(w, httpErr{403, "Lampiran balasan EPC diunggah oleh EPC Contractor atau Admin."})
		return
	}
	id := r.PathValue("id")
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	var raw string
	if err := a.db.QueryRow(ctx, `SELECT json FROM ncr WHERE proj=$1 AND id=$2`, s.project, id).Scan(&raw); err != nil {
		writeErr(w, httpErr{404, "NCR tidak ditemukan."})
		return
	}
	var n map[string]any
	_ = json.Unmarshal([]byte(raw), &n)
	item, _ := strconv.Atoi(r.URL.Query().Get("item"))
	step, _ := strconv.Atoi(r.URL.Query().Get("step"))
	its := getItems(n)
	if item < 0 || item >= len(its) || step < 0 || step >= len(getSteps(its[item])) {
		writeErr(w, httpErr{404, "Step tidak ditemukan. Simpan NCR dulu, lalu lampirkan dokumen."})
		return
	}
	name := safeName(r.URL.Query().Get("name"))
	ext := strings.ToLower(strings.TrimPrefix(filepath.Ext(name), "."))
	types := map[string]string{"pdf": "application/pdf", "doc": "application/msword", "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "xls": "application/vnd.ms-excel", "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png"}
	mimeType := types[ext]
	if name == "" || mimeType == "" {
		writeErr(w, httpErr{415, "Jenis file harus PDF, Word, Excel, JPG, JPEG, atau PNG."})
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 2<<20))
	if err != nil {
		writeErr(w, httpErr{413, "File terlalu besar. Maksimal 2 MB per file."})
		return
	}
	if len(data) == 0 {
		writeErr(w, httpErr{400, "File kosong."})
		return
	}
	if !validMagic(ext, data) {
		writeErr(w, httpErr{415, "Isi file tidak sesuai dengan ekstensi ." + ext + "."})
		return
	}
	var count int
	if err := a.db.QueryRow(ctx, `SELECT count(*) FROM ncr_file WHERE proj=$1 AND ncr_id=$2 AND item_idx=$3 AND step_idx=$4 AND side=$5`, s.project, id, item, step, side).Scan(&count); err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	if count >= 1 {
		writeErr(w, httpErr{409, "Step ini sudah punya lampiran. Hapus lampiran yang ada dulu untuk menggantinya."})
		return
	}
	var randID [12]byte
	_, _ = rand.Read(randID[:])
	fid := base64.RawURLEncoding.EncodeToString(randID[:])
	now := time.Now().UTC().Format(time.RFC3339Nano)
	_, err = a.db.Exec(ctx, `INSERT INTO ncr_file(id,ncr_id,item_idx,step_idx,side,name,mime,size,data,created_by,created_name,created_at,proj) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, fid, id, item, step, side, name, mimeType, len(data), data, s.username, s.name, now, s.project)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	fs, err := a.ncrFileList(ctx, s.project, id)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	writeJSON(w, 200, map[string]any{"files": fs})
}

func (a *API) getNCRFile(w http.ResponseWriter, r *http.Request, s session) {
	if !needProject(w, s) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	var name, typ string
	var data []byte
	if err := a.db.QueryRow(ctx, `SELECT name,mime,data FROM ncr_file WHERE proj=$1 AND id=$2`, s.project, r.PathValue("id")).Scan(&name, &typ, &data); err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", typ)
	w.Header().Set("Cache-Control", "private, max-age=86400")
	disp := "attachment"
	if typ == "application/pdf" || strings.HasPrefix(typ, "image/") {
		disp = "inline"
	}
	w.Header().Set("Content-Disposition", disp+`; filename="`+strings.ReplaceAll(name, "\"", "_")+`"; filename*=UTF-8''`+url.QueryEscape(name))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(200)
	_, _ = w.Write(data)
}
func (a *API) deleteNCRFile(w http.ResponseWriter, r *http.Request, s session) {
	if !needProject(w, s) {
		return
	}
	if err := a.checkOrigin(r); err != nil {
		writeErr(w, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	var ncrID, createdBy string
	if err := a.db.QueryRow(ctx, `SELECT ncr_id,created_by FROM ncr_file WHERE proj=$1 AND id=$2`, s.project, r.PathValue("id")).Scan(&ncrID, &createdBy); err != nil {
		writeErr(w, httpErr{404, "Dokumen tidak ditemukan."})
		return
	}
	if s.role != "admin" && createdBy != s.username {
		writeErr(w, httpErr{403, "Dokumen hanya bisa dihapus oleh pengunggahnya atau Admin."})
		return
	}
	_, err := a.db.Exec(ctx, `DELETE FROM ncr_file WHERE proj=$1 AND id=$2`, s.project, r.PathValue("id"))
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	fs, err := a.ncrFileList(ctx, s.project, ncrID)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	writeJSON(w, 200, map[string]any{"files": fs})
}
func (a *API) ncrFileList(ctx context.Context, proj, id string) ([]ncrFileMeta, error) {
	rows, err := a.db.Query(ctx, `SELECT id,item_idx,step_idx,side,name,size,created_by,created_name,created_at FROM ncr_file WHERE proj=$1 AND ncr_id=$2 ORDER BY created_at`, proj, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ncrFileMeta{}
	for rows.Next() {
		var f ncrFileMeta
		if err := rows.Scan(&f.ID, &f.Item, &f.Step, &f.Side, &f.Name, &f.Size, &f.By, &f.ByName, &f.At); err != nil {
			return nil, err
		}
		out = append(out, f)
	}
	return out, rows.Err()
}

func cleanNCR(b map[string]any) (map[string]any, error) {
	n := cloneMap(b)
	no := strings.ToUpper(strings.TrimSpace(stringValue(n["ncrNo"])))
	if no == "" {
		return nil, httpErr{400, "Isi No. NCR terlebih dahulu."}
	}
	if !ncrNoRE.MatchString(no) {
		return nil, httpErr{400, "Format No. NCR harus seperti NCR-352 (dipakai sebagai nama sheet)."}
	}
	if strings.TrimSpace(stringValue(n["discipline"])) == "" {
		return nil, httpErr{400, "Pilih jenis pekerjaan."}
	}
	if strings.TrimSpace(stringValue(n["title"])) == "" {
		return nil, httpErr{400, "Isi Title of Document / Drawing."}
	}
	items, ok := n["items"].([]any)
	if !ok || len(items) == 0 {
		return nil, httpErr{400, "Tambahkan minimal satu item komentar."}
	}
	if len(items) > 200 {
		return nil, httpErr{400, "Jumlah item NCR terlalu banyak."}
	}
	for _, v := range items {
		it, ok := v.(map[string]any)
		if !ok {
			return nil, httpErr{400, "Item NCR tidak valid."}
		}
		if steps, ok := it["steps"].([]any); ok && len(steps) > 50 {
			return nil, httpErr{400, "Step NCR terlalu banyak."}
		}
		delete(it, "_k")
	}
	if att := strings.TrimSpace(stringValue(n["attachment"])); att != "" && !regexp.MustCompile(`(?i)^https?://\S+$`).MatchString(att) {
		return nil, httpErr{400, "Link Lampiran harus berupa alamat yang diawali https://"}
	}
	n["ncrNo"], n["id"] = no, no
	delete(n, "demo")
	delete(n, "files")
	return n, nil
}

func mergeNCR(old, b map[string]any, role string) (map[string]any, error) {
	out := cloneMap(old)
	if role != "owner" && role != "epc" {
		return nil, httpErr{403, "Akun Anda tidak punya izin mengubah NCR."}
	}
	if role == "owner" {
		for _, k := range ncrOwnerFields {
			if v, ok := b[k]; ok {
				if k == "approvalStatus" {
					s := stringValue(v)
					if s != "" && s != "A" && s != "B" && s != "C" && s != "I" {
						continue
					}
				}
				out[k] = cleanString(v, k == "note" || k == "title", k == "note" || k == "title")
			}
		}
	}
	if role == "epc" {
		if v, ok := b["attachment"]; ok {
			out["attachment"] = cleanString(v, false, false)
		}
	}
	oldItems := getItems(out)
	bodyItems, _ := b["items"].([]any)
	for i, it := range oldItems {
		if i >= len(bodyItems) {
			continue
		}
		bi, ok := bodyItems[i].(map[string]any)
		if !ok {
			continue
		}
		if role == "owner" {
			if v, ok := bi["status"].(string); ok && (v == "O" || v == "P" || v == "C") {
				it["status"] = v
			}
			if v, ok := bi["high"].(bool); ok {
				it["high"] = v
			}
			for _, k := range []string{"ref", "subject"} {
				if v, ok := bi[k]; ok {
					it[k] = cleanString(v, k == "subject", false)
				}
			}
		}
		oldSteps := getSteps(it)
		bodySteps, _ := bi["steps"].([]any)
		if role == "owner" && len(bodySteps) > len(oldSteps) {
			for len(oldSteps) < len(bodySteps) && len(oldSteps) < 50 {
				var owner any
				if v, ok := bodySteps[len(oldSteps)].(map[string]any); ok {
					owner = v["owner"]
				}
				oldSteps = append(oldSteps, map[string]any{"owner": cleanSideMap(owner), "epc": map[string]any{"text": "", "date": ""}})
				it["steps"] = oldSteps
			}
		}
		for j, step := range oldSteps {
			if j >= len(bodySteps) {
				continue
			}
			bs, ok := bodySteps[j].(map[string]any)
			if ok {
				step[role] = cleanSideMap(bs[role])
			}
		}
	}
	if role == "owner" {
		if v, ok := b["ncrNo"]; ok {
			no := strings.ToUpper(strings.TrimSpace(stringValue(v)))
			out["ncrNo"], out["id"] = no, no
		}
	}
	return cleanNCR(out)
}

func cleanSideMap(v any) map[string]any {
	m, _ := v.(map[string]any)
	d := ""
	if s, ok := m["date"].(string); ok && regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`).MatchString(s) {
		d = s
	}
	return map[string]any{"text": cleanString(m["text"], false, false), "date": d}
}
func cleanString(v any, long, note bool) string {
	limit := 500
	if long {
		limit = 2000
	}
	s := stringValue(v)
	if len(s) > limit {
		s = s[:limit]
	}
	return strings.TrimSpace(s)
}
func stringValue(v any) string { s, _ := v.(string); return s }
func cloneMap(v map[string]any) map[string]any {
	b, _ := json.Marshal(v)
	var out map[string]any
	_ = json.Unmarshal(b, &out)
	return out
}
func getItems(n map[string]any) []map[string]any {
	raw, _ := n["items"].([]any)
	out := []map[string]any{}
	for _, v := range raw {
		if m, ok := v.(map[string]any); ok {
			out = append(out, m)
		}
	}
	return out
}
func getSteps(it map[string]any) []map[string]any {
	raw, _ := it["steps"].([]any)
	out := []map[string]any{}
	for _, v := range raw {
		if m, ok := v.(map[string]any); ok {
			out = append(out, m)
		}
	}
	return out
}
func decodeMap(r *http.Request) (map[string]any, error) {
	var m map[string]any
	if err := decode(r, &m); err != nil {
		return nil, err
	}
	if m == nil {
		return nil, httpErr{400, "Permintaan tidak valid."}
	}
	return m, nil
}
func safeName(s string) string {
	var b strings.Builder
	for _, r := range s {
		if strings.ContainsRune(`\/:*?"<>|`, r) || r < 32 {
			b.WriteByte('_')
		} else {
			b.WriteRune(r)
		}
	}
	s = strings.TrimSpace(b.String())
	if len(s) > 150 {
		s = s[:150]
	}
	return s
}
func validMagic(ext string, b []byte) bool {
	starts := func(sig ...byte) bool {
		if len(b) < len(sig) {
			return false
		}
		for i, v := range sig {
			if b[i] != v {
				return false
			}
		}
		return true
	}
	switch ext {
	case "pdf":
		return starts(0x25, 0x50, 0x44, 0x46)
	case "png":
		return starts(0x89, 0x50, 0x4e, 0x47)
	case "jpg", "jpeg":
		return starts(0xff, 0xd8, 0xff)
	case "docx", "xlsx":
		return starts(0x50, 0x4b, 0x03, 0x04)
	case "doc", "xls":
		return starts(0xd0, 0xcf, 0x11, 0xe0)
	}
	return false
}
