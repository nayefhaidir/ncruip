/* ====== NCR FORMAT DOKUMEN PLTGU TAMBAK LOROK ======
   Dimuat setelah ncr-hjs.js dan memakai fungsi bersama di sana (nhKop, nhCell, nhSign, nhGallery, nhV, nhListHtml, nhBusy, dst.).
   Mengikuti formulir asli "Non-Conformance Report (NCR)" Tambak Lorok CCPP Project (logo PLN Indonesia Power dan Tractebel):
   1. Detail of Non-Conformance (by Issuer): Subject, NCR Reference no., Discipline, Location, Raised by, Responsible Manager,
      Date Raised, Description of Non-Conformity (+gambar), Reference(s) (+gambar), Reference Photo(s).
   2. Analysis (by Recipient): Root Cause Code & Category, Root Cause Analysis (+gambar), Correction / Corrective Action,
      Preventive / Risk Analysis Required?, NCR Target Closure Date, Prepared by (kontraktor) / Verified by.
   3. Close-out (Responsible Manager TEI & IP, Comments) dan Verification (Auditor, Audit Date, Comments).
   Fitur CRS Tambak Lorok (Ringkasan CRS, Tambah CRS, Format Spreadsheet CRS) tetap ada di sub-menu NCR. */
const TL_PROJ_NO='Project No. 164.PJ/061/IP/2017';
const TL_KOP=()=>nhKop([NH_LOGO.ip2,'PT PLN Indonesia Power'],[NH_LOGO.te,'Tractebel Engie'],[['TAMBAK LOROK CCPP PROJECT'],[TL_PROJ_NO,1],['Non-Conformance Report (NCR)']],true);
const TL_RC=['A1: Procedures - availability','A2: Procedures - correctness / completeness','B1: Training / qualification','B2: Supervision / communication',
  'C1: Design - specification','C2: Design - engineering / interface','D1: Material / equipment defect','D2: Workmanship / installation','E1: External / environmental condition'];
const tlAppr=(o,k)=>(o&&o.appr&&o.appr[k])||{};
const tlYesNo=(req,encl)=>'<div class="tl-yn"><span><b aria-hidden="true">'+(req==='yes'?'✓':'')+'</b>Yes</span><span><b aria-hidden="true">'+(req==='no'?'✓':'')+'</b>No</span><span>Encl. no. '+esc(encl||'-')+'</span></div>';
function tlApprCount(o,keys){const a=(o&&o.appr)||{};return {ok:keys.filter(k=>a[k]&&a[k].ok).length,n:keys.length}}
const tlRaisedKeys=i=>['raised1','raised2',...['raised3','raised4'].filter(k=>tlAppr(i,k).nama||tlAppr(i,k).ok||(NHD&&NHD.sign==='ncr.'+k))];

/* ----- Baris register ----- */
function nhTlkRow(i){const cl=nhFiles(i,'closing').length,r=i.respon||{},co=i.closeout||{};
  const a1=tlApprCount(i,[...tlRaisedKeys(i),'rmTei','rmIp']),a2=tlApprCount(r,['prepared','verified']),a3=tlApprCount(co,['tei','ip','auditor']);
  const tag=(t,a,title)=>'<span class="'+(a.ok===a.n?'ok':'')+'" title="'+title+'">'+t+' '+a.ok+'/'+a.n+'</span>';
  return '<tr data-nh="'+esc(i.id)+'" tabindex="0" class="click"><td class="nh-no"><b>'+esc(nhLabel(i))+'</b></td>'+
    '<td class="nh-t"><b>'+esc(i.judul||'-')+'</b><span>'+esc(nhLines(i.deskripsi).join(' '))+'</span></td>'+
    '<td>'+esc(i.disiplin||'-')+'</td><td style="white-space:nowrap">'+esc(fmtDate(i.tanggal))+'</td><td>'+nhPill(i.status)+'</td>'+
    '<td><span class="nh-chk'+(nhResp(i)?' ok':'')+'"><i></i>'+(nhResp(i)?'Diisi':'Belum ada')+'</span></td>'+
    '<td><span class="nh-chk'+(cl?' ok':'')+'"><i></i>'+(cl?cl+' dokumen':'Belum ada')+'</span></td>'+
    '<td><div class="nh-ap">'+tag('Issuer',a1,'Approval Detail of Non-Conformance')+tag('Analysis',a2,'Approval Analysis by Recipient')+tag('Close-out',a3,'Approval Close-out & Verification')+'</div></td></tr>'}
function nhTlkRoleNote(r){
  return 'Anda masuk sebagai <b>'+esc(ROLE_TXT[r]||'-')+'</b>. '+(r==='epc'?'Anda mengisi Analysis (by Recipient), gambar analisa, dokumen bukti closing, dan approval Prepared by (kontraktor).':
    r==='owner'?'Anda membuat NCR, mengisi Detail of Non-Conformance beserta gambar, Close-out & Verification, memberi approval pihak issuer, dan mengubah status. Analysis dan bukti closing diisi kontraktor.':
    'Admin bisa mengubah semua bagian dan menghapus NCR.')+' Fitur CRS tetap tersedia di sub-menu Ringkasan CRS.'}

/* ----- Isi tab Detail / Analysis / Close-out ----- */
function nhTlkBody(i){const t=NHD.tab,e=NHD.edit;
  const warn=(o,label)=>nhApprN(o&&o.appr)?'<p class="nh-warn">Menyimpan perubahan isi akan melepas stempel APPROVED di bagian '+label+'.</p>':'';
  if(t==='ncr')return e==='ncr'?'<section class="nh-sec"><h3>Edit Detail of Non-Conformance</h3>'+warn(i,'Detail')+nhTlkNcrForm(i)+'</section>':tlNcrPaper(i);
  if(t==='resp')return e==='resp'?'<section class="nh-sec"><h3>Isi Analysis (by Recipient)</h3>'+warn(i.respon,'Analysis')+tlRespForm(i)+'</section>':tlRespPaper(i);
  return e==='co'?'<section class="nh-sec"><h3>Isi Close-out & Verification</h3>'+warn(i.closeout,'Close-out')+tlCoForm(i)+'</section>':tlCoPaper(i)}
const tlSec=t=>'<div class="c full tl-sec"><h4>'+t+'</h4></div>';
function tlNcrPaper(i){
  const signKeys=tlRaisedKeys(i),canExtra=nhCan.ncr()&&signKeys.length<4;
  const raised=signKeys.map((k,ix)=>nhSign(i,'ncr.'+k,'Raised by'+(signKeys.length>1?' ('+(ix+1)+')':''),'',tlAppr(i,k),true)).join('');
  return (nhCan.ncr()?'<div class="nh-bar"><p class="nh-note grow"></p><button class="btn primary" type="button" id="nh-edit-ncr">Edit Detail of Non-Conformance</button></div>':'')+
  '<div class="nh-paper tl">'+TL_KOP()+'<div class="nh-tb tl">'+tlSec('Detail of Non-Conformance <i>(by Issuer)</i>')+
    nhCell('Subject',nhV(esc(i.judul)))+nhCell('NCR Reference no.',nhV(esc(i.noDok)))+
    nhCell('Discipline / Department',nhV(esc(i.disiplin)),1)+nhCell('Location',nhV(esc(i.lokasi)),1)+
    '<div class="c full"><div class="nh-sign tl-sign" style="--n:'+(signKeys.length+2)+'">'+raised+
      nhSign(i,'ncr.rmTei','Responsible Manager','TEI Site Manager',tlAppr(i,'rmTei'),true)+nhSign(i,'ncr.rmIp','Responsible Manager','IP Site Manager',tlAppr(i,'rmIp'),true)+'</div>'+
      (canExtra?'<p class="nh-note" style="padding:6px 10px 10px">Perlu lebih dari '+signKeys.length+' kolom Raised by? <button class="btn sm" type="button" data-sign="ncr.raised'+(signKeys.length+1)+'">+ Tambah kolom Raised by</button></p>':'')+'</div>'+
    nhCell('Date Raised *',nhV(esc(i.tanggal?fmtDate(i.tanggal):'')))+nhCell('',nhV('<span class="muted" style="font-size:13px">* This NCR a reply by Recipient within next 72 hours after receiving with a proposed RCA and tentative CAR.</span>'))+
    nhCell('Description of Non-Conformity',nhV(esc(i.deskripsi||''))+(nhFiles(i,'desc').length||nhCan.kind('desc')?nhGallery(i,'desc',''):''),1)+
    nhCell('Reference(s)',nhV(nhListHtml(i.referensi),'Tidak ada referensi tertulis')+(nhFiles(i,'ref').length||nhCan.kind('ref')?nhGallery(i,'ref',''):''),1)+
    nhCell('Reference Photo(s)',nhGallery(i,'doc','Belum ada reference photo'),1)+'</div></div>'}
function tlRespPaper(i){const r=i.respon||{};
  return (nhCan.resp()?'<div class="nh-bar"><p class="nh-note grow">Analysis diisi oleh kontraktor (recipient). Setelah diisi, status NCR otomatis menjadi On Progress.</p><button class="btn primary" type="button" id="nh-edit-resp">'+(nhResp(i)?'Edit Analysis':'Isi Analysis')+'</button></div>':
    (nhResp(i)?'':'<p class="nh-warn">Kontraktor belum mengisi Analysis (by Recipient).</p>'))+
  '<div class="nh-paper tl">'+TL_KOP()+'<div class="nh-tb tl">'+tlSec('Analysis <i>(by Recipient)</i>'+(r.kontraktor?' · '+esc(r.kontraktor):''))+
    nhCell('Root Cause Code and Category',nhV(esc(r.rcCode||'')))+nhCell('Root Cause Analysis',nhV(esc(r.rca||'')))+
    (nhFiles(i,'analisa').length||nhCan.kind('analisa')?nhCell('Gambar analisa penyebab',nhGallery(i,'analisa',''),1):'')+
    nhCell('Correction / Corrective Action','<div class="v"><div class="tl-sub">- action to be taken to eliminate the detected nonconformity</div>'+(r.correction?esc(r.correction):'<span class="muted">Belum diisi</span>')+
      '<div class="tl-sub" style="margin-top:10px">- action to be taken to eliminate the root cause of the nonconformity to prevent recurrence or occurrence</div>'+(r.corrective?esc(r.corrective):'<span class="muted">Belum diisi</span>')+'</div>',1)+
    '<div class="c full"><div class="tl-3"><div><h4>Preventive Action Required?</h4>'+tlYesNo(r.prevReq,r.prevEncl)+'</div><div><h4>Risk Analysis Required?</h4>'+tlYesNo(r.riskReq,r.riskEncl)+'</div><div><h4>NCR Target Closure Date</h4><div class="v">'+esc(r.target?fmtDate(r.target):'-')+'</div></div></div></div>'+
    '<div class="c full"><div class="nh-sign tl-sign" style="--n:2">'+nhSign(i,'respon.prepared','Prepared by',r.kontraktor||'Kontraktor',tlAppr(r,'prepared'),true)+nhSign(i,'respon.verified','Verified by','',tlAppr(r,'verified'),true)+'</div></div></div></div>'}
function tlCoPaper(i){const c=i.closeout||{};
  return (nhCan.ncr()?'<div class="nh-bar"><p class="nh-note grow"></p><button class="btn primary" type="button" id="nh-edit-co">Isi comments & audit date</button></div>':'')+
  '<div class="nh-paper tl">'+TL_KOP()+'<div class="nh-tb tl">'+tlSec('Close-out <i>(by Issuer, NCR completed as described above and its enclosure listed below.)</i>')+
    '<div class="c full"><div class="nh-sign tl-sign" style="--n:2">'+nhSign(i,'closeout.tei','Responsible Manager','Site Manager - TEI',tlAppr(c,'tei'),true)+nhSign(i,'closeout.ip','Responsible Manager','Site Manager - IP',tlAppr(c,'ip'),true)+'</div></div>'+
    nhCell('Comments',nhV(esc(c.komentar||''),'Tidak ada komentar'),1)+
    tlSec('Verification <i>(by Issuer\'s representative. NCR verified and effective, if needed.)</i>')+
    '<div class="c"><div class="nh-sign tl-sign" style="--n:1">'+nhSign(i,'closeout.auditor','Auditor','',tlAppr(c,'auditor'),true)+'</div></div>'+nhCell('Audit Date',nhV(esc(c.auditDate?fmtDate(c.auditDate):'')))+
    nhCell('Comments',nhV(esc(c.verKomentar||''),'Tidak ada komentar'),1)+'</div></div>'}

/* ----- Form ----- */
function nhTlkNcrForm(i){const v=i||{seq:(NH||[]).reduce((m,x)=>Math.max(m,x.seq),0)+1};
  return '<div class="nh-form">'+
  '<label class="f">No. urut NCR<input class="field" id="tl-f-seq" type="number" min="1" max="9999" value="'+esc(v.seq)+'"><span class="hint">Dipakai untuk urutan register</span></label>'+
  '<label class="f">NCR Reference no.<input class="field" id="tl-f-nodok" value="'+esc(v.noDok||('NCR-'+v.seq))+'" placeholder="NCR-327" maxlength="300"></label>'+
  '<label class="f span2">Subject<input class="field" id="tl-f-judul" value="'+esc(v.judul||'')+'" maxlength="300" required></label>'+
  '<label class="f">Discipline / Department<input class="field" id="tl-f-disiplin" value="'+esc(v.disiplin||'')+'" placeholder="mis. Structural / Construction, Quality and Site Management" maxlength="300"></label>'+
  '<label class="f">Date Raised<input class="field" id="tl-f-tgl" type="date" value="'+esc(v.tanggal||'')+'" required></label>'+
  '<label class="f span2">Location<input class="field" id="tl-f-lokasi" value="'+esc(v.lokasi||'Block 3 Tambak Lorok CCPP Project Site, Semarang, Central Java, IN.')+'" maxlength="300"></label>'+
  '<label class="f span2">Description of Non-Conformity <span class="hint">gambar deskripsi diunggah di halaman Detail</span><textarea class="field" id="tl-f-desk" rows="6" maxlength="8000" required>'+esc(v.deskripsi||'')+'</textarea></label>'+
  '<label class="f span2">Reference(s) <span class="hint">satu referensi per baris; gambar referensi diunggah di halaman Detail</span><textarea class="field" id="tl-f-ref" rows="4" maxlength="8000">'+esc(v.referensi||'')+'</textarea></label>'+
  '<p class="nh-note span2">Nama dan jabatan Raised by serta Responsible Manager diisi lewat tombol "Isi approval" di halaman Detail.</p>'+
  '<p class="err span2" id="tl-f-err" role="alert"></p><div class="span2 nh-actions"><button class="btn primary" type="button" id="tl-f-save">'+(i?'Simpan':'Simpan NCR')+'</button><button class="btn" type="button" id="tl-f-cancel">Batal</button></div></div>'}
function nhTlkWireNcrForm(i){
  $('#tl-f-cancel').onclick=()=>{if(i){NHD.edit=null;nhDraw()}else nhClose()};
  $('#tl-f-save').onclick=async e=>{const btn=e.currentTarget,err=$('#tl-f-err');err.textContent='';
    const body={seq:$('#tl-f-seq').value,noDok:$('#tl-f-nodok').value,judul:$('#tl-f-judul').value,disiplin:$('#tl-f-disiplin').value,tanggal:$('#tl-f-tgl').value,lokasi:$('#tl-f-lokasi').value,deskripsi:$('#tl-f-desk').value,referensi:$('#tl-f-ref').value};
    nhBusy(btn,true,'Menyimpan...');
    try{const it=i?await call('PUT','/api/ncrh/'+encodeURIComponent(i.id)+'/ncr',body):await call('POST','/api/ncrh',body);
      await nhLoad(true);NHD={mode:'view',id:it.id,tab:'ncr',edit:null,sign:null};nhDraw();toast(i?'Detail NCR disimpan':'NCR dibuat. Unggah gambar dan isi Raised by di bawah.')}
    catch(x){err.textContent=x.message;nhBusy(btn,false)}}}
const tlSel=(id,val)=>'<select class="field" id="'+id+'"><option value="">-</option><option value="yes"'+(val==='yes'?' selected':'')+'>Yes</option><option value="no"'+(val==='no'?' selected':'')+'>No</option></select>';
function tlRespForm(i){const r=i.respon||{};
  return '<div class="nh-form">'+
  '<label class="f span2">Kontraktor (recipient)<input class="field" id="tl-r-kont" value="'+esc(r.kontraktor||'GE - Hutama Karya - Marubeni Consortium')+'" maxlength="300"></label>'+
  '<label class="f span2">Root Cause Code and Category<input class="field" id="tl-r-rc" list="tl-rc-list" value="'+esc(r.rcCode||'')+'" placeholder="Pilih atau ketik kode, mis. A2: Procedures - correctness / completeness" maxlength="300"><datalist id="tl-rc-list">'+TL_RC.map(x=>'<option value="'+esc(x)+'">').join('')+'</datalist></label>'+
  '<label class="f span2">Root Cause Analysis <span class="hint">gambar analisa diunggah di halaman Analysis</span><textarea class="field" id="tl-r-rca" rows="5" maxlength="8000">'+esc(r.rca||'')+'</textarea></label>'+
  '<label class="f span2">Correction <span class="hint">action to be taken to eliminate the detected nonconformity</span><textarea class="field" id="tl-r-cor" rows="4" maxlength="8000">'+esc(r.correction||'')+'</textarea></label>'+
  '<label class="f span2">Corrective Action <span class="hint">action to eliminate the root cause, to prevent recurrence</span><textarea class="field" id="tl-r-cact" rows="4" maxlength="8000">'+esc(r.corrective||'')+'</textarea></label>'+
  '<label class="f">Preventive Action Required?'+tlSel('tl-r-prev',r.prevReq)+'</label><label class="f">Encl. no. (preventive)<input class="field" id="tl-r-prevE" value="'+esc(r.prevEncl||'')+'" maxlength="300"></label>'+
  '<label class="f">Risk Analysis Required?'+tlSel('tl-r-risk',r.riskReq)+'</label><label class="f">Encl. no. (risk)<input class="field" id="tl-r-riskE" value="'+esc(r.riskEncl||'')+'" maxlength="300"></label>'+
  '<label class="f">NCR Target Closure Date<input class="field" id="tl-r-target" type="date" value="'+esc(r.target||'')+'"></label>'+
  '<p class="err span2" id="tl-r-err" role="alert"></p><div class="span2 nh-actions"><button class="btn primary" type="button" id="tl-r-save">Simpan Analysis</button><button class="btn" type="button" id="tl-r-cancel">Batal</button></div></div>'}
function tlCoForm(i){const c=i.closeout||{};
  return '<div class="nh-form">'+
  '<label class="f span2">Close-out comments<textarea class="field" id="tl-c-kom" rows="4" maxlength="8000">'+esc(c.komentar||'')+'</textarea></label>'+
  '<label class="f">Audit Date<input class="field" id="tl-c-audit" type="date" value="'+esc(c.auditDate||'')+'"></label><div></div>'+
  '<label class="f span2">Verification comments<textarea class="field" id="tl-c-ver" rows="4" maxlength="8000">'+esc(c.verKomentar||'')+'</textarea></label>'+
  '<p class="nh-note span2">Nama, jabatan, dan stempel Responsible Manager serta Auditor diisi lewat tombol "Isi approval" di halaman Close-out.</p>'+
  '<p class="err span2" id="tl-c-err" role="alert"></p><div class="span2 nh-actions"><button class="btn primary" type="button" id="tl-c-save">Simpan</button><button class="btn" type="button" id="tl-c-cancel">Batal</button></div></div>'}
function nhTlkWire(i){
  if($('#nh-edit-ncr'))$('#nh-edit-ncr').onclick=()=>{NHD.edit='ncr';nhDraw();$('#tl-f-judul').focus()};
  if($('#nh-edit-resp'))$('#nh-edit-resp').onclick=()=>{NHD.edit='resp';nhDraw();$('#tl-r-rc').focus()};
  if($('#nh-edit-co'))$('#nh-edit-co').onclick=()=>{NHD.edit='co';nhDraw();$('#tl-c-kom').focus()};
  if(NHD.edit==='ncr')nhTlkWireNcrForm(i);
  const put=async(btn,errBox,page,body,msg)=>{nhBusy(btn,true,'Menyimpan...');
    try{await call('PUT','/api/ncrh/'+encodeURIComponent(i.id)+'/'+page,body);NHD.edit=null;await nhLoad(true);toast(msg)}catch(x){$(errBox).textContent=x.message;nhBusy(btn,false)}};
  if($('#tl-r-save')){$('#tl-r-cancel').onclick=()=>{NHD.edit=null;nhDraw()};
    $('#tl-r-save').onclick=e=>put(e.currentTarget,'#tl-r-err','respon',{kontraktor:$('#tl-r-kont').value,rcCode:$('#tl-r-rc').value,rca:$('#tl-r-rca').value,correction:$('#tl-r-cor').value,corrective:$('#tl-r-cact').value,
      prevReq:$('#tl-r-prev').value,prevEncl:$('#tl-r-prevE').value,riskReq:$('#tl-r-risk').value,riskEncl:$('#tl-r-riskE').value,target:$('#tl-r-target').value},'Analysis disimpan')}
  if($('#tl-c-save')){$('#tl-c-cancel').onclick=()=>{NHD.edit=null;nhDraw()};
    $('#tl-c-save').onclick=e=>put(e.currentTarget,'#tl-c-err','closeout',{komentar:$('#tl-c-kom').value,auditDate:$('#tl-c-audit').value,verKomentar:$('#tl-c-ver').value},'Close-out & verification disimpan')}
}

/* ----- Export PDF: tiga halaman formulir, lalu lampiran PDF reference photo dan bukti closing ----- */
async function nhTlkPdf(P,i){
  const {S,newPage,kopFlat,headRow,valRow,two,gallery,signs,appendPdf,linesText,F,FB,LH,PAD,M,CW,half,FULL,logo}=P;
  const r=i.respon||{},c=i.closeout||{},lbl=nhLabel(i),w=CW-PAD*2,hw=half-PAD*2;
  const K=()=>kopFlat(logo.ip2,logo.te,[['TAMBAK LOROK CCPP PROJECT',0,12],[TL_PROJ_NO,1,8.5],['Non-Conformance Report',0,10.5],['(NCR)',1,8]]);
  const sec=t=>headRow([{...FULL[0],title:t}]);
  const full=(t,lines,minH)=>{sec(t);valRow([{...FULL[0],lines}],minH)};
  const sg=(role,a,jab)=>({role,jab:jab||true,a:a||{}});
  // Halaman 1: Detail of Non-Conformance (by Issuer)
  S.cont='';newPage();S.cont=lbl+' (lanjutan)';K();
  sec('Detail of Non-Conformance (by Issuer)');
  two('Subject',linesText(i.judul,hw),'NCR Reference no.',linesText(i.noDok,hw),LH*2+PAD*2);
  full('Discipline / Department',linesText(i.disiplin,w),LH+PAD*2);
  full('Location',linesText(i.lokasi,w),LH+PAD*2);
  const rk=tlRaisedKeys(i);
  signs([...rk.map(k=>sg('Raised by',tlAppr(i,k))),sg('Responsible Manager',tlAppr(i,'rmTei'),'TEI Site Manager'),sg('Responsible Manager',tlAppr(i,'rmIp'),'IP Site Manager')],124);
  two('Date Raised *',linesText(i.tanggal?fmtDate(i.tanggal):'',hw),'',linesText('* This NCR a reply by Recipient within next 72 hours after receiving with a proposed RCA and tentative CAR.',hw),LH*2+PAD*2);
  full('Description of Non-Conformity',linesText(i.deskripsi,w),LH*4);
  if(nhFiles(i,'desc').length)await gallery(nhFiles(i,'desc'),'');
  full('Reference(s)',linesText(i.referensi,w,{list:true}),LH*3);
  if(nhFiles(i,'ref').length)await gallery(nhFiles(i,'ref'),'');
  // Halaman 2: Reference Photo(s) dan Analysis (by Recipient)
  S.cont='';newPage();S.cont=lbl+' (lanjutan)';K();
  sec('Reference Photo(s)');await gallery(nhFiles(i,'doc'),'Tidak ada reference photo.');
  sec('Analysis (by Recipient)'+(r.kontraktor?' - '+r.kontraktor:''));
  two('Root Cause Code and Category',linesText(r.rcCode,hw),'Root Cause Analysis',linesText(r.rca,hw),LH*4);
  if(nhFiles(i,'analisa').length)await gallery(nhFiles(i,'analisa'),'');
  const it=t=>({t,x:0,f:FB});
  full('Correction / Corrective Action',[it('- action to be taken to eliminate the detected nonconformity'),...linesText(r.correction,w),{t:'',x:0,f:F},
    it('- action to be taken to eliminate the root cause of the nonconformity to prevent recurrence or occurrence'),...linesText(r.corrective,w)],LH*6);
  const c3=CW/3,cols=[0,1,2].map(k=>({x:M+c3*k,w:c3}));
  const yn=(req,encl)=>[{t:'Yes',x:16,f:req==='yes'?FB:F,chk:req==='yes'},{t:'No',x:16,f:req==='no'?FB:F,chk:req==='no'},{t:'Encl. no. '+(encl||''),x:0,f:F}];
  P.ensure(17+LH*3+PAD*2+4); // judul dan isi baris tiga kolom tidak boleh terpisah halaman
  headRow([{...cols[0],title:'Preventive Action Required?'},{...cols[1],title:'Risk Analysis Required?'},{...cols[2],title:'NCR Target Closure Date'}]);
  valRow([{...cols[0],lines:yn(r.prevReq,r.prevEncl)},{...cols[1],lines:yn(r.riskReq,r.riskEncl)},{...cols[2],lines:linesText(r.target?fmtDate(r.target):'dd.mmm.yyyy',c3-PAD*2)}],LH*3+PAD*2);
  signs([sg('Prepared by',tlAppr(r,'prepared'),r.kontraktor||'Kontraktor'),sg('Verified by',tlAppr(r,'verified'))],124);
  // Halaman 3: Close-out dan Verification
  S.cont='';newPage();S.cont=lbl+' (lanjutan)';K();
  sec('Close-out (by Issuer, NCR completed as described above and its enclosure listed below.)');
  signs([sg('Responsible Manager',tlAppr(c,'tei'),'Site Manager - TEI'),sg('Responsible Manager',tlAppr(c,'ip'),'Site Manager - IP')],124);
  full('Comments',linesText(c.komentar,w),LH*4);
  sec("Verification (by Issuer's representative. NCR verified and effective, if needed.)");
  signs([sg('Auditor',tlAppr(c,'auditor')),{role:'Audit Date',co:c.auditDate?fmtDate(c.auditDate):'dd.mm.yyyy',a:{}}],100);
  full('Comments',linesText(c.verKomentar,w),LH*4);
  for(const f of nhFiles(i,'doc').filter(nhIsPdf))await appendPdf(f,'Reference photo');
  for(const f of nhFiles(i,'closing'))await appendPdf(f,'Bukti closing');
}
