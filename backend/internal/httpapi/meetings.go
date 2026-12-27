package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

func meetingCanManage(s session) bool { return s.role=="admin"||s.role=="owner" }
func meetingCanFollow(s session) bool { return s.role=="admin"||s.role=="epc" }

func (a *API) createMeeting(w http.ResponseWriter,r *http.Request,s session) {
	if !meetingCanManage(s){writeErr(w,httpErr{403,"Rapat baru dibuat oleh Owner/Engineer atau Admin."});return};b,e:=decodeMap(r);if e!=nil{writeErr(w,e);return}
	label:=clean(b["label"],120);hari:=clean(b["hari"],120);if label==""||hari==""{writeErr(w,httpErr{400,"Isi nama dan hari rapat."});return};jenis:=clean(b["jenis"],10);if jenis!="weekly"{jenis="monthly"}
	id:="mm-"+shortID(8);if jenis=="weekly"{id="wm-"+shortID(8)};ctx:=r.Context()
	var sort int;a.db.QueryRow(ctx,`SELECT COALESCE(MIN(sort),1)-1 FROM mm_meeting WHERE proj=$1 AND jenis=$2`,s.project,jenis).Scan(&sort)
	_,e=a.db.Exec(ctx,`INSERT INTO mm_meeting(proj,id,jenis,label,hari,waktu,tempat,peserta,note,src,progress,sort) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'','','',0,$9)`,s.project,id,jenis,label,hari,clean(b["waktu"],80),clean(b["tempat"],200),clean(b["peserta"],2000),sort)
	if e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,201,map[string]any{"id":id,"jenis":jenis,"label":label,"hari":hari,"waktu":clean(b["waktu"],80),"tempat":clean(b["tempat"],200),"peserta":clean(b["peserta"],2000),"note":"","src":"","progress":nil})
}

func (a *API) updateMeeting(w http.ResponseWriter,r *http.Request,s session) {
	if !meetingCanManage(s){writeErr(w,httpErr{403,"Informasi rapat diubah oleh Owner/Engineer atau Admin."});return};b,e:=decodeMap(r);if e!=nil{writeErr(w,e);return};label:=clean(b["label"],120);hari:=clean(b["hari"],120);if label==""||hari==""{writeErr(w,httpErr{400,"Isi nama dan hari rapat."});return}
	tag,e:=a.db.Exec(r.Context(),`UPDATE mm_meeting SET label=$1,hari=$2,waktu=$3,tempat=$4,peserta=$5 WHERE proj=$6 AND id=$7`,label,hari,clean(b["waktu"],80),clean(b["tempat"],200),clean(b["peserta"],2000),s.project,r.PathValue("id"));if e!=nil||tag.RowsAffected()==0{writeErr(w,httpErr{404,"Rapat tidak ditemukan."});return}
	writeJSON(w,200,map[string]any{"id":r.PathValue("id"),"label":label,"hari":hari,"waktu":clean(b["waktu"],80),"tempat":clean(b["tempat"],200),"peserta":clean(b["peserta"],2000)})
}

func (a *API) createMeetingItem(w http.ResponseWriter,r *http.Request,s session) {
	if !meetingCanManage(s){writeErr(w,httpErr{403,"Isu baru ditambahkan oleh Owner/Engineer atau Admin."});return};b,e:=decodeMap(r);if e!=nil{writeErr(w,e);return};subj:=clean(b["subj"],120);ss:=clean(b["ss"],200);issue:=clean(b["issue"],4000);if subj==""||ss==""||len(issue)<5{writeErr(w,httpErr{400,"Isi subjek, sub-subjek, dan isu minimal 5 karakter."});return}
	ctx:=r.Context();meeting:=r.PathValue("id");var exists int;if a.db.QueryRow(ctx,`SELECT COUNT(*) FROM mm_meeting WHERE proj=$1 AND id=$2`,s.project,meeting).Scan(&exists)!=nil||exists==0{writeErr(w,httpErr{404,"Rapat tidak ditemukan."});return}
	var no int;if a.db.QueryRow(ctx,`SELECT COALESCE(MAX(no),0)+1 FROM mm_item WHERE proj=$1 AND meeting_id=$2`,s.project,meeting).Scan(&no)!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};id:=meeting+"-"+pad2(no)
	now:=time.Now().UTC().Format(time.RFC3339Nano);_,e=a.db.Exec(ctx,`INSERT INTO mm_item(proj,id,meeting_id,no,subj_code,subj_name,ss,issue,remark,date_issue,status,tl,ket,updated_by,updated_name,updated_at,fisik) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'O','','',$11,$12,$13,true)`,s.project,id,meeting,no,clean(b["subjCode"],12),subj,ss,issue,clean(b["remark"],4000),clean(b["date"],10),s.username,s.name,now)
	if e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,201,a.meetingItem(ctx,s.project,id))
}

func (a *API) meetingItem(ctx context.Context,proj,id string) map[string]any {
	row:=a.db.QueryRow(ctx,`SELECT id,meeting_id,no,COALESCE(subj_code,''),subj_name,ss,COALESCE(issue,''),COALESCE(remark,''),COALESCE(date_issue,''),COALESCE(orig,''),status,tl,ket,COALESCE(updated_name,''),COALESCE(updated_at,''),COALESCE(status_note,''),COALESCE(status_by,''),COALESCE(status_at,'') FROM mm_item WHERE proj=$1 AND id=$2`,proj,id)
	var out map[string]any=map[string]any{};var mid,code,subj,ss,issue,remark,date,orig,status,tl,ket,by,at,sn,sb,sa string;var no int
	if row.Scan(&id,&mid,&no,&code,&subj,&ss,&issue,&remark,&date,&orig,&status,&tl,&ket,&by,&at,&sn,&sb,&sa)!=nil{return out}
	out["id"]=id;out["meeting"]=mid;out["no"]=no;out["subjCode"]=code;out["subj"]=subj;out["ss"]=ss;out["issue"]=issue;out["remark"]=remark;out["date"]=date;out["orig"]=orig;out["status"]=status;out["tl"]=tl;out["ket"]=ket;out["by"]=by;out["at"]=at;out["statusNote"]=sn;out["statusBy"]=sb;out["statusAt"]=sa
	return out
}

func (a *API) updateMeetingIssue(w http.ResponseWriter,r *http.Request,s session){
	if !meetingCanManage(s){writeErr(w,httpErr{403,"Isu diubah oleh Owner/Engineer atau Admin."});return};b,e:=decodeMap(r);if e!=nil{writeErr(w,e);return};subj:=clean(b["subj"],120);ss:=clean(b["ss"],200);issue:=clean(b["issue"],4000);if subj==""||ss==""||len(issue)<5{writeErr(w,httpErr{400,"Isi subjek, sub-subjek, dan isu minimal 5 karakter."});return}
	tag,e:=a.db.Exec(r.Context(),`UPDATE mm_item SET subj_code=$1,subj_name=$2,ss=$3,issue=$4,remark=$5,date_issue=$6,updated_by=$7,updated_name=$8,updated_at=$9 WHERE proj=$10 AND id=$11`,clean(b["subjCode"],12),subj,ss,issue,clean(b["remark"],4000),clean(b["date"],10),s.username,s.name,time.Now().UTC().Format(time.RFC3339Nano),s.project,r.PathValue("id"));if e!=nil||tag.RowsAffected()==0{writeErr(w,httpErr{404,"Isu tidak ditemukan."});return};writeJSON(w,200,a.meetingItem(r.Context(),s.project,r.PathValue("id")))
}

func (a *API) updateMeetingFollow(w http.ResponseWriter,r *http.Request,s session){
	if !meetingCanFollow(s){writeErr(w,httpErr{403,"Tindak lanjut diisi oleh EPC Contractor atau Admin."});return};b,e:=decodeMap(r);if e!=nil{writeErr(w,e);return};st:=clean(b["status"],1);tl:=clean(b["tl"],4000);ket:=clean(b["ket"],4000);if st!="O"&&st!="P"&&st!="C"{writeErr(w,httpErr{400,"Status tidak dikenal."});return};if st!="O"&&tl==""{writeErr(w,httpErr{400,"Isi tindak lanjut."});return}
	tag,e:=a.db.Exec(r.Context(),`UPDATE mm_item SET status=$1,tl=$2,ket=$3,updated_by=$4,updated_name=$5,updated_at=$6 WHERE proj=$7 AND id=$8`,st,tl,ket,s.username,s.name,time.Now().UTC().Format(time.RFC3339Nano),s.project,r.PathValue("id"));if e!=nil||tag.RowsAffected()==0{writeErr(w,httpErr{404,"Isu tidak ditemukan."});return};writeJSON(w,200,a.meetingItem(r.Context(),s.project,r.PathValue("id")))
}

func (a *API) updateMeetingStatus(w http.ResponseWriter,r *http.Request,s session){
	if s.role!="owner"&&s.role!="admin"{writeErr(w,httpErr{403,"Status isu diubah oleh Owner/Engineer atau Admin."});return};b,e:=decodeMap(r);if e!=nil{writeErr(w,e);return};st:=clean(b["status"],1);if st!="O"&&st!="P"&&st!="C"{writeErr(w,httpErr{400,"Status tidak dikenal."});return};now:=time.Now().UTC().Format(time.RFC3339Nano)
	tag,e:=a.db.Exec(r.Context(),`UPDATE mm_item SET status=$1,status_note=$2,status_by=$3,status_at=$4 WHERE proj=$5 AND id=$6`,st,clean(b["alasan"],1000),s.username,now,s.project,r.PathValue("id"));if e!=nil||tag.RowsAffected()==0{writeErr(w,httpErr{404,"Isu tidak ditemukan."});return};writeJSON(w,200,a.meetingItem(r.Context(),s.project,r.PathValue("id")))
}

func (a *API) deleteMeetingItem(w http.ResponseWriter,r *http.Request,s session){if !meetingCanManage(s){writeErr(w,httpErr{403,"Isu dihapus oleh Owner/Engineer atau Admin."});return};tx,e:=a.db.Begin(r.Context());if e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};defer tx.Rollback(r.Context());tx.Exec(r.Context(),`DELETE FROM mm_file WHERE proj=$1 AND item_id=$2`,s.project,r.PathValue("id"));tag,e:=tx.Exec(r.Context(),`DELETE FROM mm_item WHERE proj=$1 AND id=$2`,s.project,r.PathValue("id"));if e!=nil||tag.RowsAffected()==0{writeErr(w,httpErr{404,"Isu tidak ditemukan."});return};if tx.Commit(r.Context())!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};writeJSON(w,200,map[string]bool{"ok":true})}

func (a *API) uploadMeetingFile(w http.ResponseWriter,r *http.Request,s session){
	if !meetingCanFollow(s){writeErr(w,httpErr{403,"Dokumentasi diunggah oleh EPC Contractor atau Admin."});return};b,mime,e:=readRaw(r);if e!=nil{writeErr(w,e);return};if len(b)==0{writeErr(w,httpErr{400,"File kosong."});return};if (mime!="image/jpeg"&&mime!="image/png"&&mime!="application/pdf")||!validFileSignature(mime,b){writeErr(w,httpErr{415,"Jenis atau isi file tidak valid."});return};name:=clean(r.URL.Query().Get("name"),150);if name==""{name="lampiran"}
	tag,e:=a.db.Exec(r.Context(),`INSERT INTO mm_file(proj,item_id,name,mime,size,data,created_by,created_name,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(proj,item_id) DO UPDATE SET name=EXCLUDED.name,mime=EXCLUDED.mime,size=EXCLUDED.size,data=EXCLUDED.data,created_by=EXCLUDED.created_by,created_name=EXCLUDED.created_name,created_at=EXCLUDED.created_at`,s.project,r.PathValue("id"),name,mime,len(b),b,s.username,s.name,time.Now().UTC().Format(time.RFC3339Nano));if e!=nil{writeErr(w,httpErr{500,"Terjadi kesalahan di server."});return};_ = tag;writeJSON(w,200,a.meetingItem(r.Context(),s.project,r.PathValue("id")))
}

func (a *API) deleteMeetingFile(w http.ResponseWriter,r *http.Request,s session){if !meetingCanFollow(s){writeErr(w,httpErr{403,"Dokumentasi dihapus oleh EPC Contractor atau Admin."});return};tag,e:=a.db.Exec(r.Context(),`DELETE FROM mm_file WHERE proj=$1 AND item_id=$2`,s.project,r.PathValue("id"));if e!=nil||tag.RowsAffected()==0{writeErr(w,httpErr{404,"Dokumentasi tidak ditemukan."});return};writeJSON(w,200,a.meetingItem(r.Context(),s.project,r.PathValue("id")))}

func (a *API) meetingItemJSON(v []byte) map[string]any {var m map[string]any;json.Unmarshal(v,&m);return m}
func meetingKind(v string) string{return strings.ToLower(v)}
