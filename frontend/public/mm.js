/* ====== MONTHLY MEETING & WEEKLY MEETING ======
   Satu modul untuk dua dashboard: menu Monthly Meeting (view 'mm') dan Weekly Meeting (view 'wm') memakai halaman yang sama.
   Data tiap jenis disimpan terpisah (MMS) dan dimuat dari /api/mm?jenis=monthly|weekly.
   Dimuat setelah dashboard NCR dan punch.js, jadi bisa memakai $, esc, call, toast, fmtSize, plTime, ROLE, ROLE_TXT, switchView.
   Hak akses (server memeriksa ulang aturan yang sama):
   - Owner/Engineer: membuat rapat baru, mengedit informasi umum rapat, menambah, mengedit, dan menghapus isu, serta mengubah
     status isu (alasan wajib saat status dimundurkan atau saat menutup isu tanpa dokumentasi).
   - EPC Contractor: mengisi status, tindak lanjut penyelesaian, dokumentasi (1 file JPG/PNG/PDF maks 2 MB), dan keterangan.
   - Admin: semuanya. */
const MM_ST={O:'Open',P:'On Progress',C:'Closed'};
let MM=null,MM_STATE='idle',MM_ERR='',MM_MEET='',MMF={q:'',subj:'',st:''},MMD=null;
// Jenis rapat yang sedang tampil; data jenis lain disimpan di MMS sampai menunya dibuka lagi
let MM_JENIS='monthly';const MMS={};
const MM_NAMA=j=>(j||MM_JENIS)==='weekly'?'Weekly Meeting':'Monthly Meeting';
function mmSlot(j){return MMS[j]||(MMS[j]={MM:null,MM_STATE:'idle',MM_ERR:'',MM_MEET:'',MMF:{q:'',subj:'',st:''}})}
function mmUse(j){if(j===MM_JENIS)return;Object.assign(mmSlot(MM_JENIS),{MM,MM_STATE,MM_ERR,MM_MEET,MMF});MM_JENIS=j;
  ({MM,MM_STATE,MM_ERR,MM_MEET,MMF}=mmSlot(j));MMD=null;$('#mm-root').innerHTML='';$('#mm-q').value=MMF.q}
// Data jenis tertentu untuk kartu Beranda, tanpa mengganti halaman yang sedang tampil
function mmData(j){return j===MM_JENIS?{MM,MM_STATE}:{MM:mmSlot(j).MM,MM_STATE:mmSlot(j).MM_STATE}}
const mmCanIsi=()=>['admin','owner'].includes(ROLE());
const mmCanFollow=()=>['admin','epc'].includes(ROLE());
const mmPct=v=>Number(v).toLocaleString('id-ID',{minimumFractionDigits:4,maximumFractionDigits:4})+'%';
const mmFileUrl=i=>'/api/mm-file/'+encodeURIComponent(i.id);
const mmToIso=d=>{const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d||'');return m?m[3]+'-'+m[2]+'-'+m[1]:''};
const mmFromIso=d=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(d||'');return m?m[3]+'/'+m[2]+'/'+m[1]:''};
const mmH3=t=>'<h3 style="font-family:var(--f-display);font-size:15px;margin:0">'+t+'</h3>';

/* ----- Data ----- */
async function mmLoad(j=MM_JENIS){
  const cur=()=>j===MM_JENIS;
  if(cur()){if(MM_STATE==='loading')return;MM_STATE='loading';renderMm()}else{if(mmSlot(j).MM_STATE==='loading')return;mmSlot(j).MM_STATE='loading'}
  let d=null,err='';try{d=await call('GET','/api/mm?jenis='+j)}catch(e){err=e.message}
  const o=cur()?{MM,MM_STATE,MM_ERR,MM_MEET}:mmSlot(j);
  if(d){o.MM=d;o.MM_STATE='ok';if(!d.meetings.some(m=>m.id===o.MM_MEET))o.MM_MEET=(d.meetings[0]||{}).id||''}else{o.MM_STATE='error';o.MM_ERR=err}
  if(cur()){({MM,MM_STATE,MM_ERR,MM_MEET}=o);renderMm()}
}
function mmPut(item){const ix=MM.items.findIndex(x=>x.id===item.id);if(ix>=0)MM.items[ix]=item;else MM.items.push(item)}
const mmMeeting=()=>MM.meetings.find(m=>m.id===MM_MEET);
const mmItems=()=>MM.items.filter(i=>i.meeting===MM_MEET).sort((a,b)=>a.no-b.no);

/* ----- Halaman ----- */
function mmRoleNote(){const r=ROLE();
  return 'Daftar isu hanya memuat isu yang berkaitan dengan pelaksanaan fisik konstruksi. Anda masuk sebagai <b>'+esc(ROLE_TXT[r]||'-')+'</b>. '+(r==='epc'?'Anda bisa mengisi status, tindak lanjut penyelesaian, dokumentasi, dan keterangan. Isu dan informasi rapat diisi oleh Owner/Engineer.':
    r==='owner'?'Anda bisa membuat rapat baru, mengedit informasi rapat, menambah, mengedit, dan menghapus isu, serta mengubah status isu. Tindak lanjut penyelesaian diisi oleh EPC Contractor.':'Admin bisa mengubah semua bagian.')}
// Rapat contoh (data demo, belum ada notulen asli) memakai id berawalan demo-; semua isunya ikut berlabel contoh
const mmDemo=id=>/^demo-/.test(String(id||'')),MM_DEMO_TAG='<span class="demo-tag">contoh</span>';
function renderMm(){
  $('#mm-new-meet').hidden=!mmCanIsi()||MM_STATE!=='ok';
  $('#mm-edit-meet').hidden=!mmCanIsi()||MM_STATE!=='ok'||!MM||!mmMeeting();
  $('#mm-add').hidden=!mmCanIsi()||MM_STATE!=='ok'||!MM||!mmMeeting();
  $('#mm-role').innerHTML=ROLE()?mmRoleNote():'';
  if(MM_STATE!=='ok'){
    $('#mm-info').innerHTML='';$('#mm-kpis').innerHTML='';$('#mm-subj').innerHTML='';$('#mm-prog').innerHTML='';$('#mm-count').textContent='';
    $('#mm-rows').innerHTML=MM_STATE==='error'?'<tr><td colspan="4" class="empty"><b>Data '+MM_NAMA()+' gagal dimuat.</b> '+esc(MM_ERR)+' <button class="btn sm" type="button" id="mm-retry">Coba lagi</button></td></tr>':
      '<tr><td colspan="4" class="empty">Memuat isu '+MM_NAMA()+'...</td></tr>';
    if($('#mm-retry'))$('#mm-retry').onclick=mmLoad;return;
  }
  const m=mmMeeting();
  if(!m){$('#mm-title').textContent=MM_NAMA();$('#mm-meet').innerHTML='';$('#mm-info').innerHTML='';$('#mm-kpis').innerHTML='';$('#mm-subj').innerHTML='';$('#mm-prog').innerHTML='';
    $('#mm-rows').innerHTML='<tr><td colspan="4" class="empty">Belum ada notulen '+MM_NAMA()+'.'+(mmCanIsi()?' Tekan "+ Rapat baru" untuk membuat yang pertama.':'')+'</td></tr>';return}
  $('#mm-title').innerHTML=esc(m.label)+(mmDemo(m.id)?' '+MM_DEMO_TAG:'');
  $('#mm-meet').innerHTML=MM.meetings.map(x=>'<option value="'+esc(x.id)+'"'+(x.id===MM_MEET?' selected':'')+'>'+esc(x.label.replace(MM_NAMA()+' ',''))+'</option>').join('');
  // Informasi umum tiap rapat sama bentuknya
  $('#mm-info').innerHTML=[['Hari, tanggal',m.hari],['Waktu',m.waktu],['Tempat',m.tempat],['Daftar hadir',m.peserta]].map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+(v?esc(v):'<span class="muted">Belum diisi</span>')+'</dd></div>').join('');
  const p=m.progress;
  // Notulen Weekly Meeting: kesimpulan berupa teks dari notulen (tanpa angka terstruktur untuk grafik)
  if(p&&p.text&&p.real==null){$('#mm-prog').innerHTML='<div class="panel-h"><h2>Kesimpulan Rapat</h2><span class="muted" style="font-size:12px">Dari notulen</span></div><p style="margin:0;white-space:pre-wrap;font-size:13.5px">'+esc(p.text)+'</p>'}
  else $('#mm-prog').innerHTML=p?'<div class="panel-h"><h2>Kesimpulan Rapat</h2><span class="muted" style="font-size:12px">Cut-off '+esc(p.cut)+'</span></div>'+
    '<div class="mm-meter" role="img" aria-label="Realisasi '+mmPct(p.real)+' dari rencana '+mmPct(p.plan)+'"><span class="r" style="width:'+p.real+'%"></span><span class="p" style="left:calc('+p.plan+'% - 1px)"></span></div>'+
    '<div class="mm-meter-l"><span>Realisasi '+mmPct(p.real)+'</span><span>Rencana '+mmPct(p.plan)+'</span></div>'+
    p.groups.map(g=>'<div class="mm-kv-h">'+esc(g.title)+'</div><dl class="mm-kv">'+g.rows.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd class="'+(v<0?'neg':'')+'">'+(g.dec?Number(v).toLocaleString('id-ID',{maximumFractionDigits:g.dec})+'%':mmPct(v))+'</dd>').join('')+'</dl>').join('')+
    '<p class="muted" style="font-size:12px;margin:10px 0 0">'+esc(p.src||'')+'</p>':
    '<div class="panel-h"><h2>Kesimpulan Rapat</h2></div><p class="muted" style="margin:0">Belum ada angka progres untuk rapat ini.</p>';
  const all=mmItems(),c={O:0,P:0,C:0};all.forEach(i=>c[i.status]++);
  const k=(key,v,l)=>'<button class="kpi" type="button" data-mmk="'+key+'" aria-pressed="'+(!!key&&MMF.st===key)+'"><span class="v">'+v+'</span><span class="l">'+(key?'<i class="st-'+key+'"></i>':'')+l+'</span></button>';
  $('#mm-kpis').innerHTML=k('',all.length,'Total isu')+k('O',c.O,'Open')+k('P',c.P,'On Progress')+k('C',c.C,'Closed');
  const subjs=[...new Set(all.map(i=>i.subj))],max=Math.max(1,...subjs.map(s=>all.filter(i=>i.subj===s).length));
  if(MMF.subj&&!subjs.includes(MMF.subj))MMF.subj='';
  $('#mm-subj').innerHTML=subjs.length?subjs.map(s=>{const xs=all.filter(i=>i.subj===s),cc={O:0,P:0,C:0};xs.forEach(i=>cc[i.status]++);const w=v=>(v/max*100)+'%';
    return '<button class="dbar'+(MMF.subj===s?' on':'')+'" type="button" data-mms="'+esc(s)+'" aria-pressed="'+(MMF.subj===s)+'" aria-label="'+esc(s)+': '+xs.length+' isu, '+cc.O+' open, '+cc.P+' on progress, '+cc.C+' closed"><span class="nm">'+esc(s)+'</span>'+
      '<span class="track"><span class="seg st-O" style="width:'+w(cc.O)+'"></span><span class="seg st-P" style="width:'+w(cc.P)+'"></span><span class="seg st-C" style="width:'+w(cc.C)+'"></span></span><span class="n">'+xs.length+'</span></button>'}).join(''):
    '<p class="muted" style="margin:0">Belum ada isu di rapat ini.</p>';
  const q=MMF.q.trim().toLowerCase();
  const rows=all.filter(i=>(!MMF.subj||i.subj===MMF.subj)&&(!MMF.st||i.status===MMF.st)&&(!q||[i.subj,i.ss,i.issue,i.remark,i.tl,i.ket].join(' ').toLowerCase().includes(q)));
  $('#mm-count').textContent=rows.length+' dari '+all.length+' isu';
  $('#mm-f-st').value=MMF.st;
  if(!all.length){$('#mm-rows').innerHTML='<tr><td colspan="4" class="empty">Belum ada isu di rapat ini.'+(mmCanIsi()?' Tekan "+ Tambah isu" untuk mencatat pembahasan rapat.':'')+'</td></tr>';return}
  if(!rows.length){$('#mm-rows').innerHTML='<tr><td colspan="4" class="empty">Tidak ada isu yang cocok dengan filter. <button class="btn sm" type="button" id="mm-clear">Hapus filter</button></td></tr>';
    $('#mm-clear').onclick=()=>{MMF={q:'',subj:'',st:''};$('#mm-q').value='';renderMm()};return}
  $('#mm-rows').innerHTML=subjs.filter(s=>rows.some(i=>i.subj===s)).map(s=>{const xs=rows.filter(i=>i.subj===s),open=xs.filter(i=>i.status!=='C').length;
    return '<tr class="grp"><td colspan="4">'+esc(s)+'<span class="cnt">'+xs.length+' isu · '+open+' belum Closed</span></td></tr>'+xs.map(mmRow).join('')}).join('');
}
function mmRow(i){
  const docTag=i.doc?'<span class="chip">'+(i.doc.mime==='application/pdf'?'PDF':'Foto')+'</span>':'';
  return '<tr class="r" tabindex="0" data-mm="'+esc(i.id)+'" aria-label="Buka isu '+esc(i.ss)+'">'+
    '<td class="ss">'+esc(i.ss)+(mmDemo(i.meeting)?'<br>'+MM_DEMO_TAG:'')+'</td>'+
    '<td><div class="is'+(i.issue?'':' none')+'">'+esc(i.issue||'Isu tidak ditulis di notulen.')+'</div></td>'+
    '<td><span class="pill st-'+i.status+'">'+MM_ST[i.status]+'</span></td>'+
    '<td>'+(i.tl||i.doc?(i.tl?'<div class="tl">'+esc(i.tl)+'</div>':'')+(docTag?'<div class="mm-flags">'+docTag+'</div>':''):'<span class="muted">Belum ada</span>')+'</td></tr>';
}

/* ----- Drawer ----- */
function mmShell(label,head,body,foot){
  const old=$('#mm-root .drawer'),again=old&&old.getAttribute('aria-label')===label,top=again?$('#mm-root .dr-body').scrollTop:0;
  $('#mm-root').innerHTML='<div class="scrim" id="mm-scrim"></div><aside class="drawer" role="dialog" aria-modal="true" aria-label="'+esc(label)+'"'+(again?' style="animation:none"':'')+'>'+head+'<div class="dr-body">'+body+'</div>'+(foot||'')+'</aside>';
  if(top)$('#mm-root .dr-body').scrollTop=top;
  $('#mm-scrim').onclick=()=>mmClose();$('#mm-close').onclick=()=>mmClose();
}
function mmHead(top,title){return '<div class="dr-head" style="padding-bottom:14px"><div class="dr-top">'+top+'<span class="grow"></span><button class="btn sm" type="button" id="mm-close">Tutup ✕</button></div><h2 class="dr-title">'+title+'</h2></div>'}
function mmOpen(id){const i=MM&&MM.items.find(x=>x.id===id);if(!i)return;MMD={mode:'view',id,edit:false,del:false,delItem:false};mmDraw();$('#mm-close').focus()}
function mmClose(focus=true){const last=MMD;MMD=null;$('#mm-root').innerHTML='';
  if(focus&&last)setTimeout(()=>{const r=last.id&&document.querySelector('tr[data-mm="'+last.id+'"]');if(r){r.scrollIntoView({block:'center'});r.focus()}
    else{const b=last.mode==='add'?$('#mm-add'):last.mode==='meet'?(last.id?$('#mm-edit-meet'):$('#mm-new-meet')):null;if(b&&!b.hidden)b.focus()}},30)}
function mmDraw(){if(!MMD)return;if(MMD.mode==='add')return mmDrawAdd();if(MMD.mode==='meet')return mmDrawMeet();return mmDrawView()}

// Kolom isu: dipakai untuk tambah isu dan edit isu
function mmIsiFields(v){
  const subjs=[...new Set(MM.items.map(i=>i.subj))];
  return '<datalist id="mm-subj-list">'+subjs.map(s=>'<option value="'+esc(s)+'">').join('')+'</datalist>'+
    '<div class="ed-grid">'+
    '<label class="f span3" for="mm-i-subj">Subjek<input class="field" id="mm-i-subj" list="mm-subj-list" value="'+esc(v.subj)+'" placeholder="Contoh: Rencana penyelesaian pekerjaan M/E"></label>'+
    '<label class="f span2" for="mm-i-ss">Sub-subjek<input class="field" id="mm-i-ss" value="'+esc(v.ss)+'" placeholder="Contoh: Battery System, kWh Meter, LTAC Switchgear"></label>'+
    '<label class="f" for="mm-i-date">Tanggal isu<input class="field" type="date" id="mm-i-date" value="'+esc(mmToIso(v.date))+'"></label>'+
    '<label class="f span3" for="mm-i-issue">Isu / pembahasan rapat<textarea class="field" id="mm-i-issue" style="min-height:96px">'+esc(v.issue)+'</textarea></label>'+
    '<label class="f span3" for="mm-i-remark">Remark / result (opsional)<textarea class="field" id="mm-i-remark">'+esc(v.remark)+'</textarea></label></div>';
}
function mmIsiRead(){
  // Judul subjek ditampilkan tanpa nomor (1, 2, A, B), jadi nomor subjek tidak diisi lagi
  const v={subj:$('#mm-i-subj').value.trim(),subjCode:'',ss:$('#mm-i-ss').value.trim(),issue:$('#mm-i-issue').value.trim(),remark:$('#mm-i-remark').value.trim(),date:mmFromIso($('#mm-i-date').value)};
  const bad=!v.subj?'Isi subjek isu.':!v.ss?'Isi sub-subjek isu.':v.issue.length<5?'Tulis isu atau pembahasan rapat, minimal 5 karakter.':'';
  return {v,bad};
}
function mmDrawAdd(){
  const m=mmMeeting();
  mmShell('Tambah isu',mmHead('<span class="chip">'+esc(m.label)+'</span>','Tambah isu atau pembahasan rapat'),
    '<section class="ed-item">'+mmIsiFields({subj:MMF.subj||'',subjCode:'',ss:'',issue:'',remark:'',date:''})+'<p class="muted" style="margin:0;font-size:12.5px">Isu baru berstatus Open. Tindak lanjut penyelesaian diisi oleh EPC Contractor.</p></section>',
    '<div class="footbar"><span class="err" id="mm-err" role="alert" style="margin-right:auto;align-self:center"></span><button class="btn" type="button" id="mm-cancel">Batal</button><button class="btn primary" type="button" id="mm-save">Simpan isu</button></div>');
  $('#mm-cancel').onclick=()=>mmClose();
  $('#mm-save').onclick=async function(){const {v,bad}=mmIsiRead();if(bad){$('#mm-err').textContent=bad;return}
    this.disabled=true;this.textContent='Menyimpan...';
    try{const d=await call('POST','/api/mm-meeting/'+encodeURIComponent(MM_MEET)+'/item',v);mmPut(d);MMF={q:'',subj:'',st:''};$('#mm-q').value='';renderMm();MMD={mode:'view',id:d.id};mmClose();toast('Isu No. '+d.no+' ditambahkan ke '+m.label+'.')}
    catch(x){$('#mm-err').textContent=x.message;this.disabled=false;this.textContent='Simpan isu'}};
}
function mmDrawMeet(){
  const m=MMD.id?MM.meetings.find(x=>x.id===MMD.id):{label:'',hari:'',waktu:'',tempat:'',peserta:''};
  mmShell(MMD.id?'Edit informasi rapat':'Rapat baru',mmHead('<span class="muted" style="font-size:13px">'+(MMD.id?'Informasi umum rapat':'Rapat baru tampil paling atas di pilihan rapat')+'</span>',MMD.id?'Edit informasi rapat':MM_NAMA()+' baru'),
    '<section class="ed-item"><div class="ed-grid">'+
    '<label class="f span3" for="mm-m-label">Nama rapat<input class="field" id="mm-m-label" value="'+esc(m.label)+'" placeholder="Contoh: '+(MM_JENIS==='weekly'?'Weekly Meeting 3 September 2025':'Monthly Meeting November 2026')+'"></label>'+
    '<label class="f span2" for="mm-m-hari">Hari, tanggal<input class="field" id="mm-m-hari" value="'+esc(m.hari)+'" placeholder="Contoh: Kamis, 26 November 2026"></label>'+
    '<label class="f" for="mm-m-waktu">Waktu<input class="field" id="mm-m-waktu" value="'+esc(m.waktu)+'" placeholder="Contoh: 09.30 s.d selesai"></label>'+
    '<label class="f span3" for="mm-m-tempat">Tempat<input class="field" id="mm-m-tempat" value="'+esc(m.tempat)+'" placeholder="Contoh: Ruang Rapat Opal Lt. 5 atau Microsoft Teams"></label>'+
    '<label class="f span3" for="mm-m-peserta">Daftar hadir<textarea class="field" id="mm-m-peserta" placeholder="Contoh: PLN IP, HK & APN, atau nama peserta per baris">'+esc(m.peserta)+'</textarea></label>'+
    '</div></section>',
    '<div class="footbar"><span class="err" id="mm-err" role="alert" style="margin-right:auto;align-self:center"></span><button class="btn" type="button" id="mm-cancel">Batal</button><button class="btn primary" type="button" id="mm-save">'+(MMD.id?'Simpan informasi rapat':'Buat rapat')+'</button></div>');
  $('#mm-cancel').onclick=()=>mmClose();
  $('#mm-save').onclick=async function(){
    const v={label:$('#mm-m-label').value.trim(),hari:$('#mm-m-hari').value.trim(),waktu:$('#mm-m-waktu').value.trim(),tempat:$('#mm-m-tempat').value.trim(),peserta:$('#mm-m-peserta').value.trim()};
    if(!v.label){$('#mm-err').textContent='Isi nama rapat, misalnya '+(MM_JENIS==='weekly'?'Weekly Meeting 3 September 2025.':'Monthly Meeting November 2026.');return}
    if(!v.hari){$('#mm-err').textContent='Isi hari dan tanggal rapat.';return}
    this.disabled=true;this.textContent='Menyimpan...';
    try{const d=MMD.id?await call('PUT','/api/mm-meeting/'+encodeURIComponent(MMD.id),v):await call('POST','/api/mm-meeting',{...v,jenis:MM_JENIS});
      const ix=MM.meetings.findIndex(x=>x.id===d.id);if(ix>=0)MM.meetings[ix]=d;else MM.meetings.unshift(d);
      const isNew=!MMD.id;MM_MEET=d.id;MMF={q:'',subj:'',st:''};$('#mm-q').value='';renderMm();mmClose();toast(isNew?d.label+' dibuat. Tambahkan isu rapat lewat "+ Tambah isu".':'Informasi '+d.label+' disimpan.')}
    catch(x){$('#mm-err').textContent=x.message;this.disabled=false;this.textContent=MMD.id?'Simpan informasi rapat':'Buat rapat'}};
}
function mmDrawView(){
  const i=MM.items.find(x=>x.id===MMD.id);if(!i)return mmClose(false);
  const keep={st:$('#mm-st')&&$('#mm-st').value,tl:$('#mm-tl')&&$('#mm-tl').value,ket:$('#mm-ket')&&$('#mm-ket').value};
  const m=mmMeeting(),cur=keep.st||i.status,follow=mmCanFollow(),isi=mmCanIsi();
  const top='<span class="mono" style="font-weight:600">No. '+i.no+'</span><span class="chip">'+esc(i.subj)+'</span><span class="pill st-'+i.status+'">'+MM_ST[i.status]+'</span>'+(mmDemo(i.meeting)?MM_DEMO_TAG:'')+
    (mmCanIsi()?'<button class="btn sm del" type="button" id="mm-del-item">Hapus isu</button>':'');
  let pembahasan;
  if(MMD.edit){
    pembahasan='<section class="ed-item"><div class="ed-item-h">'+mmH3('Edit isu')+'</div>'+mmIsiFields(i)+
      '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;align-items:center"><span class="err" id="mm-isi-err" role="alert" style="margin-right:auto"></span><button class="btn" type="button" id="mm-isi-cancel">Batal</button><button class="btn primary" type="button" id="mm-isi-save">Simpan isu</button></div></section>';
  }else{
    pembahasan='<section class="item"><div class="item-h">'+mmH3('Pembahasan di rapat')+'<span class="grow"></span>'+(isi?'<button class="btn sm" type="button" id="mm-isi-edit">Edit isu</button>':'')+'</div><div class="thread">'+
      '<div class="msg"><div class="who">Isu</div><p>'+esc(i.issue||'Isu tidak ditulis di notulen.')+'</p></div>'+
      '<div class="msg epc"><div class="who">Remark / result</div><p>'+esc(i.remark||'Tidak ada remark.')+'</p></div></div></section>';
  }
  let tindak;
  if(follow){
    tindak='<section class="item"><div class="item-h">'+mmH3('Tindak lanjut penyelesaian')+(i.by?'<span class="muted" style="font-size:12.5px">Terakhir diubah '+esc(i.by)+(i.at?', '+plTime(i.at):'')+'</span>':'')+'</div><div class="mm-ed">'+
      '<label class="f" for="mm-st">Status<select class="field" id="mm-st" style="width:100%">'+['O','P','C'].map(s=>'<option value="'+s+'"'+(cur===s?' selected':'')+'>'+MM_ST[s]+'</option>').join('')+'</select></label>'+
      '<label class="f" for="mm-tl">Tindak lanjut penyelesaian<span class="hint">Pekerjaan atau dokumen yang sudah diselesaikan untuk menutup isu ini.</span><textarea class="field" id="mm-tl" placeholder="Contoh: Surat jadwal penyelesaian sudah dikirim HK tanggal 3 November 2026">'+esc(keep.tl!=null?keep.tl:i.tl)+'</textarea></label>'+
      '<div class="f"><span id="mm-dl">Dokumentasi penyelesaian</span><span class="hint">Foto JPG/PNG atau PDF. 1 file, maks 2 MB. File langsung diunggah saat dipilih.</span>'+mmDocHtml(i,true)+'<span class="err" id="mm-doc-err" role="alert"></span></div>'+
      '<label class="f" for="mm-ket">Keterangan<span class="hint">Opsional. Misalnya nomor surat atau catatan untuk rapat berikutnya.</span><textarea class="field" id="mm-ket" style="min-height:56px">'+esc(keep.ket!=null?keep.ket:i.ket)+'</textarea></label>'+
      '</div></section>';
  }else{
    tindak='<section class="item"><div class="item-h">'+mmH3('Tindak lanjut penyelesaian')+'<span class="muted" style="font-size:12.5px">Diisi oleh EPC Contractor</span></div><div class="thread">'+
      '<div class="msg epc"><div class="who">Tindak lanjut</div><p>'+(i.tl?esc(i.tl):'<span class="muted">Belum diisi.</span>')+'</p></div>'+
      (i.doc?mmDocHtml(i,false):'')+(i.ket?'<div class="msg epc"><div class="who">Keterangan</div><p>'+esc(i.ket)+'</p></div>':'')+'</div></section>';
  }
  // Owner/Engineer (termasuk konsultan): ubah status isu langsung
  const owner=ROLE()==='owner';
  const ubah=owner?'<section class="item"><div class="item-h">'+mmH3('Ubah status isu')+'<span class="muted" style="font-size:12.5px">Owner/Engineer</span></div><div class="mm-ed">'+
    '<label class="f" for="mm-os">Status<select class="field" id="mm-os" style="width:100%">'+['O','P','C'].map(s=>'<option value="'+s+'"'+(i.status===s?' selected':'')+'>'+MM_ST[s]+'</option>').join('')+'</select></label>'+
    '<label class="f" for="mm-why">Alasan <span class="hint" id="mm-why-h"></span><textarea class="field" id="mm-why" style="min-height:56px" placeholder="Contoh: Hasil perbaikan belum sesuai, mohon dilengkapi"></textarea></label>'+
    '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;align-items:center"><span class="err" id="mm-os-err" role="alert" style="margin-right:auto"></span><button class="btn primary" type="button" id="mm-os-save">Simpan status</button></div></div></section>':'';
  const catatan=i.statusNote?'<div class="msg"><div class="who">Catatan perubahan status'+(i.statusBy?' · '+esc(i.statusBy):'')+(i.statusAt?', '+plTime(i.statusAt):'')+'</div><p>'+esc(i.statusNote)+'</p></div>':'';
  if(catatan)tindak=tindak.replace('<div class="thread">','<div class="thread">'+catatan).replace('<div class="mm-ed">','<div class="thread" style="padding-bottom:0">'+catatan+'</div><div class="mm-ed">');
  mmShell('Isu '+i.id,mmHead(top,esc(i.ss)),
    '<dl class="info"><div><dt>Tanggal isu</dt><dd>'+esc(i.date||'Tidak tertulis')+'</dd></div><div><dt>Status di notulen</dt><dd>'+esc(i.orig||'Tidak tertulis')+'</dd></div><div><dt>Rapat</dt><dd>'+esc(m?m.label.replace(MM_NAMA()+' ',''):'')+'</dd></div></dl>'+pembahasan+ubah+tindak,
    follow?'<div class="footbar"><span class="err" id="mm-err" role="alert" style="margin-right:auto;align-self:center"></span><button class="btn" type="button" id="mm-cancel">Batal</button><button class="btn primary" type="button" id="mm-save">Simpan tindak lanjut</button></div>':'');
  if(follow){$('#mm-cancel').onclick=()=>mmClose();$('#mm-save').onclick=()=>mmSave(i)}
  if(owner){const R={O:0,P:1,C:2},need=()=>{const v=$('#mm-os').value;return R[v]<R[i.status]||(v==='C'&&!i.doc)};
    const hint=()=>{const v=$('#mm-os').value;$('#mm-why-h').textContent=v===i.status?'(pilih status lain)':need()?(v==='C'?'(wajib: isu belum punya dokumentasi, minimal 5 karakter)':'(wajib saat status dimundurkan, minimal 5 karakter)'):'(opsional)';$('#mm-os-save').disabled=v===i.status};
    $('#mm-os').onchange=hint;hint();
    $('#mm-os-save').onclick=async function(){const v=$('#mm-os').value,why=$('#mm-why').value.trim();
      if(need()&&why.length<5){$('#mm-os-err').textContent='Tuliskan alasan minimal 5 karakter.';$('#mm-why').focus();return}
      this.disabled=true;this.textContent='Menyimpan...';
      try{const d=await call('PUT','/api/mm/'+encodeURIComponent(i.id)+'/status',{status:v,alasan:why});mmPut(d);renderMm();mmDraw();toast('Status isu No. '+d.no+' diubah ke '+MM_ST[d.status]+'.')}
      catch(x){$('#mm-os-err').textContent=x.message;this.disabled=false;this.textContent='Simpan status'}}}
  if($('#mm-isi-edit'))$('#mm-isi-edit').onclick=()=>{MMD.edit=true;mmDraw();$('#mm-i-subj').focus()};
  if($('#mm-isi-cancel'))$('#mm-isi-cancel').onclick=()=>{MMD.edit=false;mmDraw();$('#mm-isi-edit').focus()};
  if($('#mm-isi-save'))$('#mm-isi-save').onclick=async function(){const {v,bad}=mmIsiRead();if(bad){$('#mm-isi-err').textContent=bad;return}
    this.disabled=true;this.textContent='Menyimpan...';
    try{const d=await call('PUT','/api/mm/'+encodeURIComponent(i.id)+'/isi',v);mmPut(d);MMD.edit=false;renderMm();mmDraw();toast('Isu No. '+d.no+' diperbarui.')}
    catch(x){$('#mm-isi-err').textContent=x.message;this.disabled=false;this.textContent='Simpan isu'}};
  if($('#mm-del-item'))$('#mm-del-item').onclick=async function(){
    if(!await confirmDel({title:'Hapus isu No. '+i.no+'?',msg:'Isu <b>'+esc(i.ss)+'</b> beserta tindak lanjut dan dokumentasinya akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.',ok:'Hapus isu'}))return;
    this.disabled=true;this.textContent='Menghapus...';
    try{await call('DELETE','/api/mm/'+encodeURIComponent(i.id));MM.items=MM.items.filter(x=>x.id!==i.id);mmClose(false);renderMm();toast('Isu No. '+i.no+' dihapus.')}
    catch(x){toast(x.message);this.disabled=false;this.textContent='Hapus isu'}};
  if($('#mm-file'))$('#mm-file').onchange=async function(){const f=this.files[0];this.value='';if(!f)return;const e=$('#mm-doc-err');
    const bad=!/\.(jpe?g|png|pdf)$/i.test(f.name)?'File harus JPG, JPEG, PNG, atau PDF.':f.size>2*1024*1024?'File terlalu besar ('+fmtSize(f.size)+'). Maksimal 2 MB.':'';
    if(bad){e.textContent=bad;return}
    e.textContent='';$('#mm-up-n').textContent='Mengunggah '+f.name+'...';
    const type=/\.pdf$/i.test(f.name)?'application/pdf':/\.png$/i.test(f.name)?'image/png':'image/jpeg';
    try{const r=await fetch('/api/mm/'+encodeURIComponent(i.id)+'/file?name='+encodeURIComponent(f.name),{method:'POST',headers:{'content-type':type},body:f});
      const d=await r.json().catch(()=>({}));if(r.status===401){location.href='/login';return}if(!r.ok)throw new Error(d.error||'File gagal diunggah.');
      mmPut(d);renderMm();mmDraw();toast('Dokumentasi isu No. '+i.no+' diunggah.')}
    catch(x){e.textContent=x.message;if($('#mm-up-n'))$('#mm-up-n').textContent=''}};
  if($('#mm-doc-rm'))$('#mm-doc-rm').onclick=async function(){
    if(!await confirmDel({title:'Hapus dokumentasi?',msg:'File <b>'+esc(i.doc.name)+'</b> pada isu No. '+i.no+' akan dihapus permanen.',ok:'Hapus file'}))return;
    this.disabled=true;this.textContent='Menghapus...';
    try{const d=await call('DELETE','/api/mm/'+encodeURIComponent(i.id)+'/file');mmPut(d);renderMm();mmDraw();toast('Dokumentasi isu No. '+i.no+' dihapus.')}
    catch(x){$('#mm-doc-err').textContent=x.message;this.disabled=false;this.textContent='Hapus file'}};
}
function mmDocHtml(i,editable){
  if(!i.doc)return '<div class="mm-up"><input type="file" id="mm-file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" aria-labelledby="mm-dl"><label for="mm-file">Pilih file</label><span class="muted" id="mm-up-n" style="font-size:13px;font-weight:400">Belum ada dokumentasi.</span></div>';
  const pdf=i.doc.mime==='application/pdf',u=mmFileUrl(i);
  return '<div class="mm-doc">'+(pdf?'<span class="pdf" aria-hidden="true">PDF</span>':'<img src="'+u+'" width="96" height="72" alt="Dokumentasi penyelesaian isu No. '+i.no+'">')+
    '<span class="grow"><a href="'+u+'" target="_blank" rel="noopener">'+esc(i.doc.name)+'</a><span class="muted" style="font-size:12px;font-weight:400">'+(pdf?'PDF':'Foto')+' · '+fmtSize(i.doc.size)+' · buka di tab baru</span></span>'+
    (editable?'<button class="btn sm" type="button" id="mm-doc-rm">Hapus file</button>':'')+'</div>';
}
async function mmSave(i){
  const st=$('#mm-st').value,tl=$('#mm-tl').value.trim(),ket=$('#mm-ket').value.trim(),err=m=>{$('#mm-err').textContent=m};
  // Pemeriksaan cepat di browser. Server memeriksa ulang dengan aturan yang sama.
  if(st!=='O'&&!tl)return err('Isi tindak lanjut penyelesaian sebelum mengubah status ke '+MM_ST[st]+'.');
  if(st==='C'&&!i.doc)return err('Lampirkan dokumentasi penyelesaian (foto atau PDF) sebelum menutup isu.');
  const b=$('#mm-save');b.disabled=true;b.textContent='Menyimpan...';
  try{const d=await call('PUT','/api/mm/'+encodeURIComponent(i.id),{status:st,tl,ket});mmPut(d);renderMm();mmClose();toast('Tindak lanjut isu No. '+i.no+' disimpan. Status: '+MM_ST[d.status]+'.')}
  catch(x){err(x.message);b.disabled=false;b.textContent='Simpan tindak lanjut'}
}

/* ----- Event ----- */
$('#mm-meet').onchange=e=>{MM_MEET=e.target.value;MMF={q:'',subj:'',st:''};$('#mm-q').value='';renderMm()};
$('#mm-q').addEventListener('input',e=>{MMF.q=e.target.value;renderMm()});
$('#mm-f-st').onchange=e=>{MMF.st=e.target.value;renderMm()};
$('#mm-new-meet').onclick=()=>{MMD={mode:'meet',id:null};mmDraw();$('#mm-m-label').focus()};
$('#mm-edit-meet').onclick=()=>{MMD={mode:'meet',id:MM_MEET};mmDraw();$('#mm-m-label').focus()};
$('#mm-add').onclick=()=>{MMD={mode:'add'};mmDraw();$('#mm-i-subj').focus()};
$('#mm-kpis').addEventListener('click',e=>{const b=e.target.closest('[data-mmk]');if(!b)return;const k=b.dataset.mmk;MMF.st=MMF.st===k?'':k;renderMm()});
$('#mm-subj').addEventListener('click',e=>{const b=e.target.closest('[data-mms]');if(!b)return;MMF.subj=MMF.subj===b.dataset.mms?'':b.dataset.mms;renderMm()});
$('#mm-rows').addEventListener('click',e=>{const t=e.target.closest('tr[data-mm]');if(t)mmOpen(t.dataset.mm)});
$('#mm-rows').addEventListener('keydown',e=>{const t=e.target.closest('tr[data-mm]');if(t&&(e.key==='Enter'||e.key===' ')){e.preventDefault();mmOpen(t.dataset.mm)}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&MMD)mmClose()});

/* Data rapat dimuat saat menu dibuka pertama kali. Menu Weekly Meeting ('wm') memakai halaman Monthly Meeting. */
const mmBaseSwitch=switchView;
switchView=function(v){const wm=v==='wm';if(v==='mm'||wm)mmUse(wm?'weekly':'monthly');mmBaseSwitch(wm?'mm':v);
  if(v==='mm'||wm){if(MM_STATE==='idle')mmLoad();else renderMm()}};
