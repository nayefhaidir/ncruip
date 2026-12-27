package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

func (a *API) registerReadModels(m *http.ServeMux) {
	m.HandleFunc("GET /api/punch", a.withSession(a.listPunch))
	m.HandleFunc("GET /api/punch-foto/{id}", a.withSession(a.getPunchPhoto))
	m.HandleFunc("GET /api/mm", a.withSession(a.listMeetings))
	m.HandleFunc("GET /api/mm-file/{id}", a.withSession(a.getMeetingFile))
	m.HandleFunc("GET /api/ncrh", a.withSession(a.listDocumentNCR))
	m.HandleFunc("GET /api/ncrh-file/{id}", a.withSession(a.getDocumentFile("ncrh")))
	m.HandleFunc("GET /api/dnp", a.withSession(a.listDNP))
	m.HandleFunc("GET /api/dnp-file/{id}", a.withSession(a.getDocumentFile("dnp")))
}

func (a *API) listPunch(w http.ResponseWriter, r *http.Request, s session) {
	if !needProject(w, s) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	var areasJSON string
	if err := a.db.QueryRow(ctx, `SELECT areas FROM projects WHERE id=$1`, s.project).Scan(&areasJSON); err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	var areas any
	if json.Unmarshal([]byte(areasJSON), &areas) != nil {
		areas = []any{}
	}
	rows, err := a.db.Query(ctx, `SELECT json FROM punch WHERE proj=$1 ORDER BY area,seq`, s.project)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	items := []any{}
	for rows.Next() {
		var raw string
		var v any
		if rows.Scan(&raw) != nil || json.Unmarshal([]byte(raw), &v) != nil {
			rows.Close()
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
		items = append(items, v)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	logs, err := a.db.Query(ctx, `SELECT punch_id,what,who,at FROM punch_log WHERE proj=$1 ORDER BY id DESC LIMIT 30`, s.project)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	logItems := []map[string]string{}
	for logs.Next() {
		var id, what, who, at string
		if logs.Scan(&id, &what, &who, &at) != nil {
			logs.Close()
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
		logItems = append(logItems, map[string]string{"punch_id": id, "what": what, "who": who, "at": at})
	}
	logs.Close()
	writeJSON(w, 200, map[string]any{"items": items, "log": logItems, "areas": areas})
}

func (a *API) getPunchPhoto(w http.ResponseWriter, r *http.Request, s session) {
	if !needProject(w, s) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	var typ string
	var data []byte
	if err := a.db.QueryRow(ctx, `SELECT mime,data FROM punch_foto WHERE proj=$1 AND id=$2`, s.project, r.PathValue("id")).Scan(&typ, &data); err != nil {
		http.NotFound(w, r)
		return
	}
	sendBinary(w, r, "dokumen", typ, data, true)
}

func (a *API) listMeetings(w http.ResponseWriter, r *http.Request, s session) {
	if !needProject(w, s) {
		return
	}
	jenis := r.URL.Query().Get("jenis")
	if jenis != "weekly" {
		jenis = "monthly"
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	rows, err := a.db.Query(ctx, `SELECT id,label,COALESCE(hari,''),COALESCE(waktu,''),COALESCE(tempat,''),COALESCE(peserta,''),COALESCE(note,''),COALESCE(src,''),progress,COALESCE(jenis,'monthly') FROM mm_meeting WHERE proj=$1 AND COALESCE(jenis,'monthly')=$2 ORDER BY sort`, s.project, jenis)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	meetings := []map[string]any{}
	ids := []string{}
	for rows.Next() {
		var id, label, hari, waktu, tempat, peserta, note, source, kind string
		var progress *string
		if err := rows.Scan(&id, &label, &hari, &waktu, &tempat, &peserta, &note, &source, &progress, &kind); err != nil {
			rows.Close()
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
		var p any
		if progress != nil {
			_ = json.Unmarshal([]byte(*progress), &p)
		}
		meetings = append(meetings, map[string]any{"id": id, "jenis": kind, "label": label, "hari": hari, "waktu": waktu, "tempat": tempat, "peserta": peserta, "note": note, "src": source, "progress": p})
		ids = append(ids, id)
	}
	rows.Close()
	query := `SELECT i.id,i.meeting_id,i.no,COALESCE(i.subj_code,''),i.subj_name,i.ss,COALESCE(i.issue,''),COALESCE(i.remark,''),COALESCE(i.date_issue,''),COALESCE(i.targets,''),COALESCE(i.orig,''),i.status,i.tl,i.ket,COALESCE(i.updated_name,''),COALESCE(i.updated_at,''),COALESCE(i.status_note,''),COALESCE(i.status_by,''),COALESCE(i.status_at,''),f.name,f.mime,f.size FROM mm_item i LEFT JOIN mm_file f ON f.proj=i.proj AND f.item_id=i.id WHERE i.proj=$1 AND i.fisik=true AND i.meeting_id IN(SELECT id FROM mm_meeting WHERE proj=$1 AND COALESCE(jenis,'monthly')=$2) ORDER BY i.meeting_id,i.no`
	itemsRows, err := a.db.Query(ctx, query, s.project, jenis)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	items := []map[string]any{}
	for itemsRows.Next() {
		var id, meeting, code, subj, ss, issue, remark, date, targets, orig, status, tl, ket, by, at, sn, sb, sa string
		var no int
		var docName, docMime *string
		var docSize *int64
		if err := itemsRows.Scan(&id, &meeting, &no, &code, &subj, &ss, &issue, &remark, &date, &targets, &orig, &status, &tl, &ket, &by, &at, &sn, &sb, &sa, &docName, &docMime, &docSize); err != nil {
			itemsRows.Close()
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
		var doc any
		if docName != nil {
			doc = map[string]any{"name": *docName, "mime": *docMime, "size": *docSize}
		}
		targetsList := []string{}
		if targets != "" {
			targetsList = strings.Split(targets, "|")
		}
		items = append(items, map[string]any{"id": id, "meeting": meeting, "no": no, "subjCode": code, "subj": subj, "ss": ss, "issue": issue, "remark": remark, "date": date, "targets": targetsList, "orig": orig, "status": status, "tl": tl, "ket": ket, "by": by, "at": at, "statusNote": sn, "statusBy": sb, "statusAt": sa, "doc": doc})
	}
	itemsRows.Close()
	writeJSON(w, 200, map[string]any{"meetings": meetings, "items": items})
}

func (a *API) getMeetingFile(w http.ResponseWriter, r *http.Request, s session) {
	if !needProject(w, s) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	var name, typ string
	var data []byte
	if err := a.db.QueryRow(ctx, `SELECT name,mime,data FROM mm_file WHERE proj=$1 AND item_id=$2`, s.project, r.PathValue("id")).Scan(&name, &typ, &data); err != nil {
		http.NotFound(w, r)
		return
	}
	sendBinary(w, r, name, typ, data, false)
}

func (a *API) listDocumentNCR(w http.ResponseWriter, r *http.Request, s session) {
	a.listDocumentSet(w, r, s, "ncrh")
}
func (a *API) listDNP(w http.ResponseWriter, r *http.Request, s session) {
	if s.project != "tlk" {
		http.NotFound(w, r)
		return
	}
	a.listDocumentSet(w, r, s, "dnp")
}
func (a *API) listDocumentSet(w http.ResponseWriter, r *http.Request, s session, table string) {
	if !needProject(w, s) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	rows, err := a.db.Query(ctx, `SELECT json FROM `+table+` WHERE proj=$1 ORDER BY seq`, s.project)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	items := []map[string]any{}
	ids := []string{}
	for rows.Next() {
		var raw string
		var item map[string]any
		if err := rows.Scan(&raw); err != nil || json.Unmarshal([]byte(raw), &item) != nil {
			rows.Close()
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
		item["files"] = []any{}
		ids = append(ids, stringValue(item["id"]))
		items = append(items, item)
	}
	rows.Close()
	fileTable := table + "_file"
	frows, err := a.db.Query(ctx, `SELECT id,ncr_id,kind,name,mime,size,caption,sort,w,h,created_name,created_at FROM `+fileTable+` WHERE proj=$1 ORDER BY kind,sort,created_at`, s.project)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	files := map[string][]map[string]any{}
	for frows.Next() {
		var id, ncrID, kind, name, mime, caption, by, at string
		var size int64
		var sort, width, height int
		if err := frows.Scan(&id, &ncrID, &kind, &name, &mime, &size, &caption, &sort, &width, &height, &by, &at); err != nil {
			frows.Close()
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
		files[ncrID] = append(files[ncrID], map[string]any{"id": id, "kind": kind, "name": name, "mime": mime, "size": size, "caption": caption, "sort": sort, "w": width, "h": height, "by": by, "at": at})
	}
	frows.Close()
	for _, item := range items {
		item["files"] = files[stringValue(item["id"])]
	}
	logTable := table + "_log"
	lrows, err := a.db.Query(ctx, `SELECT ncr_id,what,who,at FROM `+logTable+` WHERE proj=$1 ORDER BY id DESC LIMIT 400`, s.project)
	if err != nil {
		writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
		return
	}
	logs := []map[string]string{}
	for lrows.Next() {
		var id, what, who, at string
		if lrows.Scan(&id, &what, &who, &at) != nil {
			lrows.Close()
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
		logs = append(logs, map[string]string{"ncr_id": id, "what": what, "who": who, "at": at})
	}
	lrows.Close()
	writeJSON(w, 200, map[string]any{"items": items, "log": logs})
}

func (a *API) getDocumentFile(table string) func(http.ResponseWriter, *http.Request, session) {
	return func(w http.ResponseWriter, r *http.Request, s session) {
		if !needProject(w, s) {
			return
		}
		if table == "dnp" && s.project != "tlk" {
			http.NotFound(w, r)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		fid := r.PathValue("id")
		var name, typ string
		var size int64
		var proj, ncrID string
		err := a.db.QueryRow(ctx, `SELECT proj,ncr_id,name,mime,size FROM `+table+`_file WHERE id=$1`, fid).Scan(&proj, &ncrID, &name, &typ, &size)
		if err != nil || proj != s.project {
			http.NotFound(w, r)
			return
		}
		rows, err := a.db.Query(ctx, `SELECT data FROM `+table+`_chunk WHERE proj=$1 AND file_id=$2 ORDER BY idx`, s.project, fid)
		if err != nil {
			writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
			return
		}
		var data []byte
		for rows.Next() {
			var chunk []byte
			if rows.Scan(&chunk) != nil {
				rows.Close()
				writeErr(w, httpErr{500, "Terjadi kesalahan di server."})
				return
			}
			data = append(data, chunk...)
		}
		rows.Close()
		if int64(len(data)) != size {
			writeErr(w, httpErr{500, "File tersimpan tidak lengkap."})
			return
		}
		sendBinary(w, r, name, typ, data, true)
	}
}

func sendBinary(w http.ResponseWriter, r *http.Request, name, typ string, data []byte, sandbox bool) {
	w.Header().Set("Content-Type", typ)
	w.Header().Set("Cache-Control", "private, max-age=60")
	inline := typ == "application/pdf" || strings.HasPrefix(typ, "image/")
	disp := "attachment"
	if inline {
		disp = "inline"
	}
	safe := strings.Map(func(ch rune) rune {
		if ch < 32 || ch > 126 || ch == '"' || ch == '\\' {
			return '_'
		}
		return ch
	}, name)
	w.Header().Set("Content-Disposition", disp+`; filename="`+safe+`"`)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if sandbox && typ != "application/pdf" {
		w.Header().Set("Content-Security-Policy", "sandbox")
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}
