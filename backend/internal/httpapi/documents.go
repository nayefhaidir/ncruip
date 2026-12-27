package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

func registerDocuments(m *http.ServeMux,a *API){
	m.HandleFunc("POST /api/ncrh",a.withSession(a.createDocument("ncrh")))
	m.HandleFunc("PUT /api/ncrh/{id}/{page}",a.withSession(a.updateDocumentPage("ncrh")))
	m.HandleFunc("PUT /api/ncrh/{id}/approval",a.withSession(a.documentApproval("ncrh")))
	m.HandleFunc("PUT /api/ncrh/{id}/status",a.withSession(a.documentStatus("ncrh")))
	m.HandleFunc("POST /api/ncrh/{id}/file",a.withSession(a.uploadDocumentFile("ncrh")))
	m.HandleFunc("PUT /api/ncrh-file/{id}",a.withSession(a.updateDocumentFile("ncrh")))
	m.HandleFunc("DELETE /api/ncrh-file/{id}",a.withSession(a.deleteDocumentFile("ncrh")))
	m.HandleFunc("DELETE /api/ncrh/{id}",a.withSession(a.deleteDocument("ncrh")))

	m.HandleFunc("POST /api/dnp",a.withSession(a.createDocument("dnp")))
	m.HandleFunc("PUT /api/dnp/{id}/{page}",a.withSession(a.updateDocumentPage("dnp")))
	m.HandleFunc("PUT /api/dnp/{id}/approval",a.withSession(a.documentApproval("dnp")))
	m.HandleFunc("PUT /api/dnp/{id}/status",a.withSession(a.documentStatus("dnp")))
	m.HandleFunc("POST /api/dnp/{id}/file",a.withSession(a.uploadDocumentFile("dnp")))
	m.HandleFunc("PUT /api/dnp-file/{id}",a.withSession(a.updateDocumentFile("dnp")))
	m.HandleFunc("DELETE /api/dnp-file/{id}",a.withSession(a.deleteDocumentFile("dnp")))
	m.HandleFunc("DELETE /api/dnp/{id}",a.withSession(a.deleteDocument("dnp")))
}

func documentFields(table,project,page string) ([]string,bool){
	if table=="dnp" { switch page {case "wc":return []string{"wcrNo","system","consortium","kks","equip","grup","disiplin","tanggal","noDok","deskripsi","attPhoto","attDrawing","attSpec","attOther","attOtherTxt"},true;case "disp":return []string{"warranty","plan","actionTaken"},false;case "close":return []string{"inspReport","inspDate","inspNote"},false}}
	if project=="hjs" { if page=="ncr" {return []string{"judul","noDok","tanggal","lokasi","temuan","referensi","dampak"},true};if page=="respon"{return []string{"noDok","tanggal","pj","analisa","kontraktor","subkon","mulai","selesai"},false}}
	if page=="ncr"{return []string{"judul","noDok","disiplin","lokasi","tanggal","deskripsi","referensi"},true};if page=="respon"{return []string{"rcCode","rca","correction","corrective","prevReq","prevEncl","riskReq","riskEncl","target","kontraktor"},false};if page=="closeout"{return []string{"komentar","auditDate","verKomentar"},false}
	return nil,false
}

func documentGet(ctx context.Context,a *API,table,proj,id string)(map[string]any,error){
	var raw string;if err:=a.db.QueryRow(ctx,`SELECT json FROM `+table+` WHERE proj=$1 AND id=$2`,proj,id).Scan(&raw);err==pgx.ErrNoRows{return nil,httpErr{404,"Dokumen tidak ditemukan."}}else if err!=nil{return nil,httpErr{500,"Terjadi kesalahan di server."}}
	var m map[string]any;if json.Unmarshal([]byte(raw),&m)!=nil{return nil,httpErr{500,"Data dokumen rusak."}};return m,nil
}

func documentSave(ctx context.Context,a *API,table,proj string,item map[string]any,s session,what string)error{
	raw,_:=json.Marshal(item);now:=time.Now().UTC().Format(time.RFC3339Nano);tx,e:=a.db.Begin(ctx);if e!=nil{return httpErr{500,"Terjadi kesalahan di server."}};defer tx.Rollback(ctx)
	if _,e=tx.Exec(ctx,`UPDATE `+table+` SET json=$1,updated_at=$2 WHERE proj=$3 AND id=$4`,string(raw),now,proj,item["id"]);e!=nil{return httpErr{500,"Terjadi kesalahan di server."}}
	if _,e=tx.Exec(ctx,`INSERT INTO `+table+`_log(proj,ncr_id,what,who,at) VALUES($1,$2,$3,$4,$5)`,proj,item["id"],strings.ReplaceAll(what,"NCR","DNP"),sessionName(s),now);e!=nil{return httpErr{500,"Terjadi kesalahan di server."}}
	if tx.Commit(ctx)!=nil{return httpErr{500,"Terjadi kesalahan di server."}};return nil
}

func (a *API) createDocument(table string) func(http.ResponseWriter,*http.Request,session){
	return func(w http.ResponseWriter,r *http.Request,s session){if s.role!="admin"&&s.role!="owner"{writeErr(w,httpErr{403,"Dokumen dibuat oleh Owner/Engineer atau Admin."});return};b,e:=decodeMap(r);if e!=nil{writeErr(w,e);return}
		page:="ncr";if table=="dnp"{page="wc"};fields,_:=documentFields(table,s.project,page);data:=map[string]any{};for _,k:=range fields{data[k]=clean(b[k],8000)}
		if table=="dnp"{if clean(data["deskripsi"],1)==""||clean(data["tanggal"],10)==""{writeErr(w,httpErr{400,"Isi description of defect dan tanggal."});return}}else{required:="temuan";if s.project=="tlk"{required="deskripsi"};if clean(data[required],1)==""{writeErr(w,httpErr{400,"Isi deskripsi ketidaksesuaian."});return}}
		ctx:=r.Context();var seq int;if a.db.QueryRow(ctx,`SELECT COALESCE(MAX(seq),0)+1 FROM `+table+` WHERE proj=$1`,s.project).Scan(&seq)!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};now:=time.Now().UTC().Format(time.RFC3339Nano);id:=shortID(9);item:=map[string]any{"id":id,"seq":seq,"status":"O","statusAt":now,"statusBy":sessionName(s),"createdBy":s.username,"createdAt":now,"updatedAt":now,"updatedBy":sessionName(s),"appr":map[string]any{}}
		for k,v:=range data{item[k]=v};raw,_:=json.Marshal(item);tx,e:=a.db.Begin(ctx);if e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};defer tx.Rollback(ctx)
		if _,e=tx.Exec(ctx,`INSERT INTO `+table+`(proj,id,seq,json,updated_at) VALUES($1,$2,$3,$4,$5)`,s.project,id,seq,string(raw),now);e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return}
		if _,e=tx.Exec(ctx,`INSERT INTO `+table+`_log(proj,ncr_id,what,who,at) VALUES($1,$2,$3,$4,$5)`,s.project,id,"Dokumen dibuat",sessionName(s),now);e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};if tx.Commit(ctx)!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,201,item)
	}
}

func (a *API) updateDocumentPage(table string) func(http.ResponseWriter,*http.Request,session){
	return func(w http.ResponseWriter,r *http.Request,s session){page:=r.PathValue("page");fields,_:=documentFields(table,s.project,page);if fields==nil{writeErr(w,httpErr{404,"Halaman tidak ditemukan."});return};ownerPage:=page=="ncr"||page=="wc"||page=="closeout"||page=="close";allowed:=(ownerPage&&(s.role=="owner"||s.role=="admin"))||(!ownerPage&&(s.role=="epc"||s.role=="admin"));if !allowed{writeErr(w,httpErr{403,"Halaman diisi oleh peran yang berwenang."});return}
		b,e:=decodeMap(r);if e!=nil{writeErr(w,e);return};ctx:=r.Context();item,e:=documentGet(ctx,a,table,s.project,r.PathValue("id"));if e!=nil{writeErr(w,e);return};first:=page=="ncr"||page=="wc";target:=item;if !first{if v,ok:=item[page].(map[string]any);ok{target=v}else{target=map[string]any{};item[page]=target}}
		for _,k:=range fields{target[k]=clean(b[k],8000)};if documentSave(ctx,a,table,s.project,item,s,page+" diperbarui")!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,200,item)
	}
}

func (a *API) documentApproval(table string) func(http.ResponseWriter,*http.Request,session){
	return func(w http.ResponseWriter,r *http.Request,s session){
		b,e:=decodeMap(r);if e!=nil{writeErr(w,e);return};key:=clean(b["key"],100)
		epcApproval:=strings.Contains(key,"prepared")||strings.Contains(key,"consortium")||strings.Contains(key,"consLead")
		if s.role!="admin"&&((epcApproval&&s.role!="epc")||(!epcApproval&&s.role!="owner")){writeErr(w,httpErr{403,"Approval diberikan oleh peran yang berwenang."});return}
		ctx:=r.Context();item,e:=documentGet(ctx,a,table,s.project,r.PathValue("id"));if e!=nil{writeErr(w,e);return};nama:=clean(b["nama"],120)
		if ok,_:=b["ok"].(bool);ok&&nama==""{writeErr(w,httpErr{400,"Ketik nama penanda tangan sebelum memberi stempel APPROVED."});return}
		appr,_:=item["appr"].(map[string]any);if appr==nil{appr=map[string]any{};item["appr"]=appr}
		appr[key]=map[string]any{"nama":nama,"jabatan":clean(b["jabatan"],120),"ok":b["ok"],"at":time.Now().UTC().Format(time.RFC3339Nano),"by":sessionName(s)}
		if documentSave(ctx,a,table,s.project,item,s,"Approval diperbarui")!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,200,item)
	}
}

func (a *API) documentStatus(table string) func(http.ResponseWriter,*http.Request,session){return func(w http.ResponseWriter,r *http.Request,s session){if s.role!="owner"&&s.role!="admin"{writeErr(w,httpErr{403,"Status dokumen diubah oleh Owner/Engineer atau Admin."});return};b,e:=decodeMap(r);if e!=nil{writeErr(w,e);return};st:=clean(b["status"],1);if st!="O"&&st!="P"&&st!="C"{writeErr(w,httpErr{400,"Status tidak dikenal."});return};ctx:=r.Context();item,e:=documentGet(ctx,a,table,s.project,r.PathValue("id"));if e!=nil{writeErr(w,e);return};now:=time.Now().UTC().Format(time.RFC3339Nano);item["status"]=st;item["statusAt"]=now;item["statusBy"]=sessionName(s);item["statusNote"]=clean(b["alasan"],1000);if documentSave(ctx,a,table,s.project,item,s,"Status dokumen diperbarui")!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,200,item)}}

func documentKindRole(table, kind string) string {
	if kind=="analisa"||kind=="closing"||kind=="plan"||kind=="done"{return "epc"}
	return "owner"
}

func (a *API) uploadDocumentFile(table string) func(http.ResponseWriter,*http.Request,session){return func(w http.ResponseWriter,r *http.Request,s session){kind:=clean(r.URL.Query().Get("kind"),20);required:=documentKindRole(table,kind);if s.role!="admin"&&s.role!=required{writeErr(w,httpErr{403,"Lampiran diunggah oleh peran yang berwenang."});return};b,mime,e:=readRawLimit(r,5<<20);if e!=nil{writeErr(w,e);return};if len(b)==0{writeErr(w,httpErr{400,"File kosong."});return};allowed:=mime=="image/jpeg"||mime=="image/png"||(mime=="application/pdf"&&(kind=="doc"||kind=="closing"||kind=="done"));if !allowed||!validFileSignature(mime,b){writeErr(w,httpErr{415,"Jenis atau isi file tidak valid."});return};ctx:=r.Context();if _,e=documentGet(ctx,a,table,s.project,r.PathValue("id"));e!=nil{writeErr(w,e);return};fid:="f-"+shortID(9);name:=clean(r.URL.Query().Get("name"),150);now:=time.Now().UTC().Format(time.RFC3339Nano)
		if _,e=a.db.Exec(ctx,`INSERT INTO `+table+`_file(proj,id,ncr_id,kind,name,mime,size,caption,sort,w,h,created_by,created_name,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,'',0,$8,$9,$10,$11,$12)`,s.project,fid,r.PathValue("id"),kind,name,mime,len(b),0,0,s.username,s.name,now);e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return}
		for i:=0;i<len(b);i+=1000000{j:=i+1000000;if j>len(b){j=len(b)};if _,e=a.db.Exec(ctx,`INSERT INTO `+table+`_chunk(proj,file_id,idx,data) VALUES($1,$2,$3,$4)`,s.project,fid,i/1000000,b[i:j]);e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return}}
		item,_:=documentGet(ctx,a,table,s.project,r.PathValue("id"));if documentSave(ctx,a,table,s.project,item,s,"Lampiran diunggah: "+name)!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,200,item)}}

func (a *API) updateDocumentFile(table string) func(http.ResponseWriter,*http.Request,session){return func(w http.ResponseWriter,r *http.Request,s session){var kind string;if a.db.QueryRow(r.Context(),`SELECT kind FROM `+table+`_file WHERE proj=$1 AND id=$2`,s.project,r.PathValue("id")).Scan(&kind)!=nil{writeErr(w,httpErr{404,"Lampiran tidak ditemukan."});return};required:=documentKindRole(table,kind);if s.role!="admin"&&s.role!=required{writeErr(w,httpErr{403,"Lampiran diubah oleh peran yang berwenang."});return};b,e:=decodeMap(r);if e!=nil{writeErr(w,e);return};tag,e:=a.db.Exec(r.Context(),`UPDATE `+table+`_file SET caption=$1 WHERE proj=$2 AND id=$3`,clean(b["caption"],200),s.project,r.PathValue("id"));if e!=nil||tag.RowsAffected()==0{writeErr(w,httpErr{404,"Lampiran tidak ditemukan."});return};writeJSON(w,200,map[string]bool{"ok":true})}}
func (a *API) deleteDocumentFile(table string) func(http.ResponseWriter,*http.Request,session){return func(w http.ResponseWriter,r *http.Request,s session){var kind string;if a.db.QueryRow(r.Context(),`SELECT kind FROM `+table+`_file WHERE proj=$1 AND id=$2`,s.project,r.PathValue("id")).Scan(&kind)!=nil{writeErr(w,httpErr{404,"Lampiran tidak ditemukan."});return};required:=documentKindRole(table,kind);if s.role!="admin"&&s.role!=required{writeErr(w,httpErr{403,"Lampiran dihapus oleh peran yang berwenang."});return};ctx:=r.Context();tx,e:=a.db.Begin(ctx);if e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};defer tx.Rollback(ctx);tx.Exec(ctx,`DELETE FROM `+table+`_chunk WHERE proj=$1 AND file_id=$2`,s.project,r.PathValue("id"));tag,e:=tx.Exec(ctx,`DELETE FROM `+table+`_file WHERE proj=$1 AND id=$2`,s.project,r.PathValue("id"));if e!=nil||tag.RowsAffected()==0{writeErr(w,httpErr{404,"Lampiran tidak ditemukan."});return};if tx.Commit(ctx)!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,200,map[string]bool{"ok":true})}}
func (a *API) deleteDocument(table string) func(http.ResponseWriter,*http.Request,session){return func(w http.ResponseWriter,r *http.Request,s session){if s.role!="admin"{writeErr(w,httpErr{403,"Hanya Admin yang bisa menghapus dokumen."});return};ctx:=r.Context();tx,e:=a.db.Begin(ctx);if e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};defer tx.Rollback(ctx);tx.Exec(ctx,`DELETE FROM `+table+`_chunk WHERE proj=$1 AND file_id IN (SELECT id FROM `+table+`_file WHERE proj=$1 AND ncr_id=$2)`,s.project,r.PathValue("id"));tx.Exec(ctx,`DELETE FROM `+table+`_file WHERE proj=$1 AND ncr_id=$2`,s.project,r.PathValue("id"));tag,e:=tx.Exec(ctx,`DELETE FROM `+table+` WHERE proj=$1 AND id=$2`,s.project,r.PathValue("id"));if e!=nil||tag.RowsAffected()==0{writeErr(w,httpErr{404,"Dokumen tidak ditemukan."});return};if tx.Commit(ctx)!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,200,map[string]bool{"ok":true})}}
