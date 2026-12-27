package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const maxUpload = 2 << 20

var dateRE = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

func registerMutations(m *http.ServeMux, a *API) {
	m.HandleFunc("POST /api/punch", a.withSession(a.createPunch))
	m.HandleFunc("PUT /api/punch/{id}", a.withSession(a.followPunch))
	m.HandleFunc("PUT /api/punch/{id}/status", a.withSession(a.punchOwnerStatus))
	m.HandleFunc("DELETE /api/punch/{id}", a.withSession(a.deletePunch))
	m.HandleFunc("POST /api/punch/{id}/komentar", a.withSession(a.punchComment))
	m.HandleFunc("DELETE /api/punch/{id}/komentar/{kid}", a.withSession(a.deletePunchComment))
	m.HandleFunc("POST /api/punch/{id}/foto", a.withSession(a.addPunchPhoto))
	m.HandleFunc("DELETE /api/punch/{id}/foto/{fid}", a.withSession(a.deletePunchPhoto))

	m.HandleFunc("POST /api/mm-meeting", a.withSession(a.createMeeting))
	m.HandleFunc("PUT /api/mm-meeting/{id}", a.withSession(a.updateMeeting))
	m.HandleFunc("POST /api/mm-meeting/{id}/item", a.withSession(a.createMeetingItem))
	m.HandleFunc("PUT /api/mm/{id}", a.withSession(a.updateMeetingFollow))
	m.HandleFunc("PUT /api/mm/{id}/isi", a.withSession(a.updateMeetingIssue))
	m.HandleFunc("PUT /api/mm/{id}/status", a.withSession(a.updateMeetingStatus))
	m.HandleFunc("DELETE /api/mm/{id}", a.withSession(a.deleteMeetingItem))
	m.HandleFunc("POST /api/mm/{id}/file", a.withSession(a.uploadMeetingFile))
	m.HandleFunc("DELETE /api/mm/{id}/file", a.withSession(a.deleteMeetingFile))

	registerDocuments(m, a)
}

func shortID(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func sessionName(s session) string {
	roles := map[string]string{"admin": "Admin", "owner": "Owner/Engineer", "epc": "EPC Contractor"}
	name := s.name
	if name == "" { name = s.username }
	return name + " · " + roles[s.role]
}

func clean(v any, n int) string {
	s := strings.TrimSpace(strings.ReplaceAll(strings.ReplaceAll(stringValue(v), "\r\n", "\n"), "\r", "\n"))
	if len(s) > n { s = s[:n] }
	return s
}

func todayWIB() string { return time.Now().UTC().Add(7*time.Hour).Format("2006-01-02") }

func punchMap(ctx context.Context, a *API, s session, id string) (map[string]any, error) {
	var raw string
	err := a.db.QueryRow(ctx, `SELECT json FROM punch WHERE proj=$1 AND id=$2`, s.project, id).Scan(&raw)
	if err == pgx.ErrNoRows { return nil, httpErr{404, "Temuan tidak ditemukan."} }
	if err != nil { return nil, httpErr{500, "Terjadi kesalahan di server."} }
	var item map[string]any
	if json.Unmarshal([]byte(raw), &item) != nil { return nil, httpErr{500, "Data temuan rusak."} }
	return item, nil
}

func savePunch(ctx context.Context, a *API, s session, item map[string]any, what string) error {
	raw, _ := json.Marshal(item)
	now := time.Now().UTC().Format(time.RFC3339Nano)
	tx, err := a.db.Begin(ctx)
	if err != nil { return httpErr{500, "Terjadi kesalahan di server."} }
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `UPDATE punch SET json=$1,updated_at=$2 WHERE proj=$3 AND id=$4`, string(raw), now, s.project, item["id"]); err != nil { return httpErr{500, "Terjadi kesalahan di server."} }
	if _, err = tx.Exec(ctx, `INSERT INTO punch_log(proj,punch_id,what,who,at) VALUES($1,$2,$3,$4,$5)`, s.project, item["id"], what, sessionName(s), now); err != nil { return httpErr{500, "Terjadi kesalahan di server."} }
	if err = tx.Commit(ctx); err != nil { return httpErr{500, "Terjadi kesalahan di server."} }
	return nil
}

func needProjectMutation(w http.ResponseWriter, s session) bool {
	if s.project == "" { writeErr(w, httpErr{409, "Pilih project terlebih dahulu."}); return false }
	return true
}

func (a *API) createPunch(w http.ResponseWriter, r *http.Request, s session) {
	if !needProjectMutation(w,s) { return }
	if s.role != "admin" && s.role != "owner" { writeErr(w,httpErr{403,"Hanya Owner/Engineer dan Admin yang bisa menambah temuan."}); return }
	body, err := decodeMap(r); if err != nil { writeErr(w,err); return }
	ctx, cancel := context.WithTimeout(r.Context(),8*time.Second); defer cancel()
	var areasRaw string
	if err = a.db.QueryRow(ctx,`SELECT areas FROM projects WHERE id=$1`,s.project).Scan(&areasRaw); err != nil { writeErr(w,httpErr{500,"Terjadi kesalahan di server."}); return }
	var areas []map[string]any
	if json.Unmarshal([]byte(areasRaw),&areas) != nil { writeErr(w,httpErr{500,"Data area rusak."}); return }
	area := clean(body["area"],100); code := ""
	for _, a0 := range areas { if stringValue(a0["key"])==area { code=clean(a0["code"],20); break } }
	if code=="" { writeErr(w,httpErr{400,"Pilih area temuan."}); return }
	tanggal:=clean(body["tanggal"],10); if !dateRE.MatchString(tanggal) || tanggal>todayWIB() { writeErr(w,httpErr{400,"Tanggal temuan tidak valid."}); return }
	kondisi:=clean(body["kondisi"],2000); if len(kondisi)<10 { writeErr(w,httpErr{400,"Tulis kondisi dan perbaikan yang diminta, minimal 10 karakter."}); return }
	var seq int
	if err=a.db.QueryRow(ctx,`SELECT COALESCE(MAX(seq),0)+1 FROM punch WHERE proj=$1 AND area=$2`,s.project,area).Scan(&seq); err != nil { writeErr(w,httpErr{500,"Terjadi kesalahan di server."}); return }
	id:=code+"-"+pad2(seq); now:=time.Now().UTC().Format(time.RFC3339Nano)
	item:=map[string]any{"id":id,"area":area,"seq":seq,"kondisi":kondisi,"tanggal":tanggal,"status":"O","foto":"","fotoId":"","fw":0,"fh":0,"catatanFoto":"","ket":clean(body["ket"],2000),"sheet":"","baris":0,"tl":"","done":"","link":"","docs":[]any{},"kom":[]any{},"baru":true,"createdBy":s.username,"createdAt":now}
	raw,_:=json.Marshal(item)
	tx,e:=a.db.Begin(ctx); if e!=nil { writeErr(w,httpErr{500,"Terjadi kesalahan di server."}); return }; defer tx.Rollback(ctx)
	_,e=tx.Exec(ctx,`INSERT INTO punch(proj,id,area,seq,json,updated_at) VALUES($1,$2,$3,$4,$5,$6)`,s.project,id,area,seq,string(raw),now)
	if e!=nil { writeErr(w,httpErr{409,"Nomor temuan sedang dipakai. Coba simpan lagi."}); return }
	_,e=tx.Exec(ctx,`INSERT INTO punch_log(proj,punch_id,what,who,at) VALUES($1,$2,$3,$4,$5)`,s.project,id,"Temuan baru",sessionName(s),now)
	if e!=nil || tx.Commit(ctx)!=nil { writeErr(w,httpErr{500,"Terjadi kesalahan di server."}); return }
	writeJSON(w,201,item)
}

func pad2(n int) string {
	return fmt.Sprintf("%02d", n)
}

func (a *API) followPunch(w http.ResponseWriter,r *http.Request,s session) {
	if s.role!="admin"&&s.role!="epc" { writeErr(w,httpErr{403,"Tindak lanjut diisi oleh EPC Contractor."}); return }
	body,e:=decodeMap(r); if e!=nil {writeErr(w,e);return}; ctx:=r.Context(); item,e:=punchMap(ctx,a,s,r.PathValue("id")); if e!=nil {writeErr(w,e);return}
	st:=clean(body["status"],1); if st!="O"&&st!="P"&&st!="C" {writeErr(w,httpErr{400,"Status tidak dikenal."});return}; if s.role=="epc"&&st=="O" {writeErr(w,httpErr{400,"Pilih status On Progress atau Close."});return}
	tl:=clean(body["tl"],4000); done:=clean(body["done"],10); link:=clean(body["link"],500)
	if st!="O"&&tl=="" {writeErr(w,httpErr{400,"Isi tindak lanjut sebelum mengubah status."});return}
	docs,_:=item["docs"].([]any); if st=="C"&&done=="" {writeErr(w,httpErr{400,"Isi tanggal selesai sebelum menutup temuan."});return}
	if st=="C"&&len(docs)==0&&link=="" {writeErr(w,httpErr{400,"Tambahkan foto penyelesaian atau link Google Drive sebelum menutup temuan."});return}
	before:=stringValue(item["status"]); item["status"]=st;item["tl"]=tl;item["done"]=done;item["link"]=link;item["followBy"]=s.username;item["followAt"]=time.Now().UTC().Format(time.RFC3339Nano)
	what:="Tindak lanjut diperbarui"; if before!=st {what="Status "+before+" ke "+st}
	if savePunch(ctx,a,s,item,what)!=nil {writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return}; writeJSON(w,200,item)
}

func (a *API) punchOwnerStatus(w http.ResponseWriter,r *http.Request,s session) {
	if s.role!="owner"&&s.role!="admin" {writeErr(w,httpErr{403,"Status temuan diubah oleh Owner/Engineer atau Admin."});return}
	body,e:=decodeMap(r);if e!=nil{writeErr(w,e);return}; ctx:=r.Context();item,e:=punchMap(ctx,a,s,r.PathValue("id"));if e!=nil{writeErr(w,e);return}
	st:=clean(body["status"],1); if st!="O"&&st!="P"&&st!="C"{writeErr(w,httpErr{400,"Status tidak dikenal."});return};before:=stringValue(item["status"]);if st==before{writeErr(w,httpErr{400,"Status temuan sudah sama."});return}
	rank:=map[string]int{"O":0,"P":1,"C":2}; alasan:=clean(body["alasan"],2000);if rank[st]<rank[before]&&len(alasan)<5{writeErr(w,httpErr{400,"Tuliskan alasan pengembalian status minimal 5 karakter."});return}
	now:=time.Now().UTC().Format(time.RFC3339Nano);item["status"]=st;item["statusBy"]=s.username;item["statusAt"]=now;if sebelum:=before;sebelum=="C"{item["done"]=""}
	if savePunch(ctx,a,s,item,"Status "+before+" ke "+st+" oleh Owner")!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,200,item)
}

func (a *API) punchComment(w http.ResponseWriter,r *http.Request,s session) {
	body,e:=decodeMap(r);if e!=nil{writeErr(w,e);return};ctx:=r.Context();item,e:=punchMap(ctx,a,s,r.PathValue("id"));if e!=nil{writeErr(w,e);return}
	text:=clean(body["text"],2000);if text==""{writeErr(w,httpErr{400,"Tulis komentar dulu."});return}
	kom, _:=item["kom"].([]any); if kom==nil {kom=[]any{}}; kid:="k"+shortID(6);kom=append(kom,map[string]any{"id":kid,"parent":clean(body["parent"],30),"role":s.role,"name":s.name,"username":s.username,"date":todayWIB(),"at":time.Now().UTC().Format(time.RFC3339Nano),"text":text});item["kom"]=kom
	if savePunch(ctx,a,s,item,"Komentar baru")!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,200,item)
}

func (a *API) deletePunchComment(w http.ResponseWriter,r *http.Request,s session) {
	ctx:=r.Context();item,e:=punchMap(ctx,a,s,r.PathValue("id"));if e!=nil{writeErr(w,e);return};kid:=r.PathValue("kid");kom,_:=item["kom"].([]any)
	out:=[]any{};found:=false
	for _,v:=range kom{k:=v.(map[string]any);if stringValue(k["id"])==kid{found=true;if s.role!="admin"&&stringValue(k["username"])!=s.username{writeErr(w,httpErr{403,"Komentar hanya bisa dihapus oleh penulisnya atau Admin."});return};continue};out=append(out,k)}
	if !found{writeErr(w,httpErr{404,"Komentar tidak ditemukan."});return};item["kom"]=out
	if savePunch(ctx,a,s,item,"Komentar dihapus")!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,200,item)
}

func (a *API) deletePunch(w http.ResponseWriter,r *http.Request,s session) {
	if s.role!="admin"&&s.role!="owner"{writeErr(w,httpErr{403,"Temuan hanya bisa dihapus oleh Owner/Engineer atau Admin."});return};ctx:=r.Context();id:=r.PathValue("id")
	tx,e:=a.db.Begin(ctx);if e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};defer tx.Rollback(ctx)
	if _,e=tx.Exec(ctx,`DELETE FROM punch_foto WHERE proj=$1 AND punch_id=$2`,s.project,id);e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return}
	tag,e:=tx.Exec(ctx,`DELETE FROM punch WHERE proj=$1 AND id=$2`,s.project,id);if e!=nil||tag.RowsAffected()==0{writeErr(w,httpErr{404,"Temuan tidak ditemukan."});return}
	if _,e=tx.Exec(ctx,`INSERT INTO punch_log(proj,punch_id,what,who,at) VALUES($1,$2,$3,$4,$5)`,s.project,id+" (dihapus)","Temuan dihapus",sessionName(s),time.Now().UTC().Format(time.RFC3339Nano));e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return}
	if tx.Commit(ctx)!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,200,map[string]bool{"ok":true})
}

func readRaw(r *http.Request) ([]byte,string,error) {
	return readRawLimit(r,maxUpload)
}

func readRawLimit(r *http.Request, limit int64) ([]byte,string,error) {
	b,e:=io.ReadAll(io.LimitReader(r.Body,limit+1));if e!=nil{return nil,"",e};if int64(len(b))>limit{return nil,"",httpErr{413,"File terlalu besar."}}
	return b, strings.Split(r.Header.Get("Content-Type"),";")[0],nil
}

func validFileSignature(mime string, b []byte) bool {
	if mime=="application/pdf" { return len(b)>=5&&string(b[:5])=="%PDF-" }
	if mime=="image/png" { return len(b)>=8&&b[0]==0x89&&string(b[1:4])=="PNG"&&b[4]==13&&b[5]==10&&b[6]==26&&b[7]==10 }
	if mime=="image/jpeg" { return len(b)>=3&&b[0]==0xff&&b[1]==0xd8&&b[2]==0xff }
	return false
}

func (a *API) addPunchPhoto(w http.ResponseWriter,r *http.Request,s session) {
	kind:=r.URL.Query().Get("kind");if kind!="temuan"&&kind!="selesai"{writeErr(w,httpErr{400,"Jenis foto tidak dikenal."});return}
	if kind=="temuan"&&(s.role!="admin"&&s.role!="owner"){writeErr(w,httpErr{403,"Foto temuan diunggah oleh Owner/Engineer atau Admin."});return}
	if kind=="selesai"&&(s.role!="admin"&&s.role!="epc"){writeErr(w,httpErr{403,"Foto penyelesaian diunggah oleh EPC Contractor atau Admin."});return}
	ctx:=r.Context();item,e:=punchMap(ctx,a,s,r.PathValue("id"));if e!=nil{writeErr(w,e);return};b,mime,e:=readRaw(r);if e!=nil{writeErr(w,e);return};if len(b)==0{writeErr(w,httpErr{400,"File kosong."});return}
	if (mime!="image/jpeg"&&mime!="image/png"&&mime!="application/pdf")||!validFileSignature(mime,b){writeErr(w,httpErr{415,"Jenis atau isi file tidak valid."});return}
	fid:="p-"+shortID(9); now:=time.Now().UTC().Format(time.RFC3339Nano)
	if _,e=a.db.Exec(ctx,`INSERT INTO punch_foto(proj,id,punch_id,kind,mime,data,size,created_by,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,s.project,fid,r.PathValue("id"),kind,mime,b,len(b),s.username,now);e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return}
	if kind=="temuan"{item["fotoId"]=fid}else{docs,_:=item["docs"].([]any);docs=append(docs,map[string]any{"id":fid,"w":0,"h":0,"by":s.username,"at":now,"mime":mime,"name":filepath.Base(r.URL.Query().Get("name"))});item["docs"]=docs}
	if savePunch(ctx,a,s,item,"Foto diunggah")!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,200,item)
}

func (a *API) deletePunchPhoto(w http.ResponseWriter,r *http.Request,s session) {
	ctx:=r.Context();item,e:=punchMap(ctx,a,s,r.PathValue("id"));if e!=nil{writeErr(w,e);return};fid:=r.PathValue("fid")
	if stringValue(item["fotoId"])==fid {if s.role!="admin"&&s.role!="owner"{writeErr(w,httpErr{403,"Foto temuan hanya bisa dihapus Owner/Engineer atau Admin."});return};item["fotoId"]=""}else{docs,_:=item["docs"].([]any);out:=[]any{};found:=false;for _,d:=range docs{m:=d.(map[string]any);if stringValue(m["id"])==fid{found=true}else{out=append(out,m)}};if !found{writeErr(w,httpErr{404,"Foto tidak ditemukan."});return};if s.role!="admin"&&s.role!="epc"{writeErr(w,httpErr{403,"Foto penyelesaian hanya bisa dihapus EPC Contractor atau Admin."});return};item["docs"]=out}
	if _,e=a.db.Exec(ctx,`DELETE FROM punch_foto WHERE proj=$1 AND id=$2 AND punch_id=$3`,s.project,fid,r.PathValue("id"));e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return}
	if savePunch(ctx,a,s,item,"Foto dihapus")!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,200,item)
}
