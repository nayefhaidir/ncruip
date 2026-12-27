/* ====== PUNCHLIST ======
   Dimuat setelah script utama dashboard NCR, jadi bisa memakai $, esc, call, toast, fmtDate, ROLE, ME, ROLE_TXT, switchView.
   Hak akses (server memeriksa ulang aturan yang sama):
   - Owner/Engineer: tambah temuan, foto temuan, komentar, dan mengubah status (misalnya mengembalikan Close ke On Progress bila hasil perbaikan belum sesuai).
   - EPC Contractor: tindak lanjut, foto penyelesaian, link Drive, komentar, status On Progress / Close.
   - Admin: semuanya, termasuk mengembalikan status ke Open. */
// Area punchlist dan kode nomor temuan berbeda per project; dikirim server bersama data punchlist
let PL_AREAS=[],PL_NAME={},PL_CODE={};
function plSetAreas(list){
  PL_AREAS=(list||[]).slice().sort((x,y)=>x.name.localeCompare(y.name,'id'));
  PL_NAME=Object.fromEntries(PL_AREAS.map(a=>[a.key,a.name]));PL_CODE=Object.fromEntries(PL_AREAS.map(a=>[a.key,a.code]));
  const sel=$('#pl-f-area');sel.innerHTML='<option value="">Semua area</option>'+PL_AREAS.map(a=>'<option value="'+esc(a.key)+'">'+esc(a.name)+'</option>').join('');sel.value=PL_NAME[PLF.area]?PLF.area:'';
}
const PL_ST={O:'Open',P:'On Progress',C:'Close'};
let PL=null,PL_LOG=[],PL_STATE='idle',PLF={q:'',area:'',status:''},PLD=null;
const plCan={status:()=>ROLE()==='owner',add:()=>['admin','owner'].includes(ROLE()),follow:()=>['admin','epc'].includes(ROLE()),comment:()=>['admin','owner','epc'].includes(ROLE())};
function plToday(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
const plSrc=i=>i.foto?'/punchlist-foto/'+encodeURIComponent(i.foto):i.fotoId?'/api/punch-foto/'+encodeURIComponent(i.fotoId):'';
const plDocSrc=d=>'/api/punch-foto/'+encodeURIComponent(d.id);
/* Unggahan: JPG, PNG, atau PDF, satu file, maks 2 MB (server memeriksa ulang). Foto lama tetap tampil apa adanya. */
const PL_ACCEPT='.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf',PL_HINT='JPG, PNG, atau PDF. 1 file, maks 2 MB.';
const plIsPdf=f=>/\.pdf$/i.test(f.name)||f.type==='application/pdf';
function plCheck(f){if(!/\.(jpe?g|png|pdf)$/i.test(f.name))return 'File harus JPG, JPEG, PNG, atau PDF.';
  if(f.size>2*1024*1024)return 'File terlalu besar ('+fmtSize(f.size)+'). Maksimal 2 MB.';return ''}
const plTPdf=i=>i.fmime==='application/pdf',plDPdf=d=>d&&d.mime==='application/pdf';
// PDF tampil sebagai kartu yang membuka dokumen di tab baru
const plPdfCard=(src,name,label)=>'<a class="pl-pdf" href="'+src+'" target="_blank" rel="noopener" aria-label="Buka '+esc(label)+' (PDF, tab baru)"><span class="pl-pdf-b">PDF</span><span class="pl-pdf-n">'+esc(name||'Dokumen PDF')+'</span></a>';
// Temuan contoh dibuat oleh data demo, bukan dari dokumen input proyek
const plDemo=i=>i.createdBy==='demo',plDemoTag=i=>plDemo(i)?'<span class="demo-tag">contoh</span>':'';
const plPill=s=>'<span class="pill st-'+s+'">'+PL_ST[s]+'</span>';
function plCounts(xs){const c={O:0,P:0,C:0,total:xs.length};xs.forEach(i=>c[i.status]++);return c}
function plTime(iso){const d=new Date(iso);if(isNaN(d))return '';return fmtDate(iso.slice(0,10))+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')}

/* ----- Data dari server ----- */
async function plRefresh(){
  const d=await call('GET','/api/punch');PL=d.items;PL_LOG=d.log||[];plSetAreas(d.areas);PL_STATE='ok';
}
async function plLoad(){
  if(PL_STATE==='loading')return;PL_STATE='loading';renderPunch();
  try{await plRefresh()}catch(e){PL_STATE='error';PL_ERR=e.message}
  renderPunch();
}
let PL_ERR='';
// Ganti satu temuan di daftar dengan versi terbaru dari server, lalu ambil ulang riwayat aktivitas
function plPut(item){const ix=PL.findIndex(x=>x.id===item.id);if(ix<0)PL.push(item);else PL[ix]=item}
async function plSync(item){plPut(item);try{const d=await call('GET','/api/punch');PL=d.items;PL_LOG=d.log||[]}catch(e){}renderPunch()}

/* Foto diperkecil di browser (sisi terpanjang 1600 px, JPEG) supaya unggah dari lapangan cepat */
function plShrink(file){return new Promise((ok,bad)=>{const u=URL.createObjectURL(file),im=new Image();
  im.onload=()=>{const s=Math.min(1,1600/Math.max(im.naturalWidth,im.naturalHeight)),w=Math.round(im.naturalWidth*s),h=Math.round(im.naturalHeight*s);
    const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(im,0,0,w,h);URL.revokeObjectURL(u);
    c.toBlob(b=>b?ok({blob:b,w,h}):bad(new Error('Foto tidak bisa diproses.')),'image/jpeg',0.82)};
  im.onerror=()=>{URL.revokeObjectURL(u);bad(new Error('File bukan foto yang bisa dibaca.'))};im.src=u})}
async function plUpload(id,kind,file){
  const bad=plCheck(file);if(bad)throw new Error(bad);
  // PDF dikirim apa adanya; foto diperkecil dulu
  const s=plIsPdf(file)?{blob:file,w:0,h:0,type:'application/pdf'}:Object.assign(await plShrink(file),{type:'image/jpeg'});
  const r=await fetch('/api/punch/'+encodeURIComponent(id)+'/foto?kind='+kind+'&w='+s.w+'&h='+s.h+'&name='+encodeURIComponent(file.name),{method:'POST',headers:{'content-type':s.type},body:s.blob});
  const data=await r.json().catch(()=>({}));
  if(r.status===401){location.href='/login';throw new Error('Sesi berakhir. Silakan masuk lagi.')}
  if(!r.ok)throw new Error(data.error||'File gagal diunggah.');return data;
}

/* ----- Halaman Punchlist ----- */
function renderPunch(){
  $('#pl-add').hidden=!plCan.add()||PL_STATE!=='ok';$('#pl-export').hidden=PL_STATE!=='ok';
  if(PL_STATE!=='ok'){
    $('#pl-kpis').innerHTML='';$('#pl-areas').innerHTML='';$('#pl-act').innerHTML='';$('#pl-count').textContent='';$('#pl-act-n').textContent='';
    $('#pl-rows').innerHTML=PL_STATE==='error'?'<tr><td colspan="9" class="empty"><b>Data punchlist gagal dimuat.</b> '+esc(PL_ERR)+' <button class="btn sm" type="button" id="pl-retry">Coba lagi</button></td></tr>':
      '<tr><td colspan="9" class="empty">Memuat temuan punchlist...</td></tr>';
    if($('#pl-retry'))$('#pl-retry').onclick=plLoad;return;
  }
  const c=plCounts(PL);
  $('#pl-kpis').innerHTML=[['Total temuan',c.total],['Open',c.O],['On Progress',c.P],['Close',c.C]].map(([l,v])=>'<div class="kpi"><span class="v">'+v+'</span><span class="l">'+l+'</span></div>').join('');
  const max=Math.max(1,...PL_AREAS.map(a=>PL.filter(i=>i.area===a.key).length));
  $('#pl-areas').innerHTML=PL_AREAS.map(a=>{const ac=plCounts(PL.filter(i=>i.area===a.key)),w=v=>(v/max*100)+'%';
    return '<button class="dbar'+(PLF.area===a.key?' on':'')+'" type="button" data-area="'+a.key+'" aria-pressed="'+(PLF.area===a.key)+'" aria-label="'+esc(a.name)+': '+ac.total+' temuan, '+ac.O+' open, '+ac.P+' on progress, '+ac.C+' close"><span class="nm">'+esc(a.name)+'</span><span class="track">'+
      '<span class="seg st-O" style="width:'+w(ac.O)+'"></span><span class="seg st-P" style="width:'+w(ac.P)+'"></span><span class="seg st-C" style="width:'+w(ac.C)+'"></span></span><span class="n">'+ac.total+'</span></button>'}).join('');
  $('#pl-act-n').textContent=PL_LOG.length?PL_LOG.length+' terakhir':'';
  $('#pl-act').innerHTML=PL_LOG.length?PL_LOG.map(l=>'<button type="button" data-pl="'+esc(l.punch_id)+'"><span class="mono" style="font-weight:600">'+esc(l.punch_id)+'</span><span class="t">'+esc(l.what)+' · '+esc(l.who)+'</span><span class="muted" style="font-size:12px;white-space:nowrap">'+plTime(l.at)+'</span></button>').join(''):
    '<div class="empty">Belum ada aktivitas. Temuan baru, tindak lanjut EPC, dan komentar akan muncul di sini.</div>';
  $('#pl-f-area').value=PLF.area;$('#pl-f-status').value=PLF.status;
  const q=PLF.q.trim().toLowerCase(),order=Object.fromEntries(PL_AREAS.map((a,i)=>[a.key,i]));
  const rows=PL.filter(i=>(!PLF.area||i.area===PLF.area)&&(!PLF.status||i.status===PLF.status)&&
    (!q||[i.id,i.kondisi,i.tl,i.ket,i.kom.map(k=>k.text||'').join(' ')].join(' ').toLowerCase().includes(q)))
    .sort((a,b)=>order[a.area]-order[b.area]||a.seq-b.seq);
  $('#pl-count').textContent=rows.length+' dari '+PL.length+' temuan';
  const empty=PLF.area&&!PL.some(i=>i.area===PLF.area)?'Belum ada temuan di area '+esc(PL_NAME[PLF.area])+'.':'Tidak ada temuan yang cocok dengan filter.';
  $('#pl-rows').innerHTML=rows.length?rows.map(i=>{
    const src=plSrc(i),img=src&&plTPdf(i)?'<span class="pl-nophoto">PDF</span>':src?'<img class="pl-thumb" src="'+src+'" width="'+(i.fw||48)+'" height="'+(i.fh||60)+'" loading="lazy" alt="">':'<span class="pl-nophoto">Tanpa foto</span>';
    const doc=i.docs.length?i.docs.length+' file':i.link?'Link Drive':'<span class="muted">Belum ada</span>';
    return '<tr class="r" data-pl="'+esc(i.id)+'" tabindex="0" aria-label="Buka temuan '+esc(i.id)+'"><td>'+img+'</td><td class="mono" style="font-weight:600;white-space:nowrap">'+esc(i.id)+(plDemo(i)?'<br>'+plDemoTag(i):'')+'</td>'+
      '<td>'+esc(PL_NAME[i.area]||i.area)+'</td><td><div class="pl-kd'+(i.kondisi?'':' empty')+'">'+esc(i.kondisi||'Kondisi belum ditulis di sheet')+'</div></td>'+
      '<td style="white-space:nowrap">'+(i.tanggal?fmtDate(i.tanggal):'<span class="muted">Belum ditulis</span>')+'</td><td>'+plPill(i.status)+'</td>'+
      '<td><div class="pl-tl">'+(i.tl?esc(i.tl.length>90?i.tl.slice(0,90)+'...':i.tl):'<span class="muted">Belum ada</span>')+'</div></td><td style="white-space:nowrap">'+doc+'</td><td>'+(plKomN(i)?plKomN(i):'<span class="muted">0</span>')+'</td></tr>'}).join(''):
    '<tr><td colspan="9" class="empty">'+empty+' <button class="btn sm" type="button" id="pl-clear">Hapus filter</button></td></tr>';
  if($('#pl-clear'))$('#pl-clear').onclick=()=>{PLF={q:'',area:'',status:''};$('#pl-q').value='';renderPunch()};
}

/* ----- Drawer detail & tambah temuan (pola sama dengan drawer NCR) ----- */
function plOpen(id){if(!PL||!PL.find(x=>x.id===id))return;PLD={mode:'view',id};plRender();$('#pl-close').focus()}
function plOpenAdd(){PLD={mode:'add',foto:null,area:PLF.area};plRender();$('#pl-n-area').focus()}
function plClose(focus=true){const last=PLD;PLD=null;$('#pl-root').innerHTML='';
  if(focus&&last)setTimeout(()=>{const r=last.id&&document.querySelector('tr[data-pl="'+last.id+'"]');if(r){r.scrollIntoView({block:'center'});r.focus()}else if(!$('#pl-add').hidden)$('#pl-add').focus()},30)}
function plRoleNote(){const r=ROLE();
  return '<p class="pl-role">Anda masuk sebagai <b>'+esc(ROLE_TXT[r]||'-')+'</b>. '+(r==='epc'?'Anda bisa mengisi tindak lanjut, dokumentasi penyelesaian, komentar, dan mengubah status ke On Progress atau Close.':
    r==='owner'?'Anda bisa menambah dan menghapus temuan, mengunggah foto temuan, memberi komentar, dan mengubah status temuan. Tindak lanjut dan dokumentasi penyelesaian diisi oleh EPC Contractor.':'Admin bisa mengubah semua bagian.')+'</p>'}
function plShell(label,head,body,foot){
  // Saat drawer yang sama digambar ulang (setelah simpan, balas, unggah), jangan ulang animasi dan jangan loncat ke atas
  const old=$('#pl-root .drawer'),again=old&&old.getAttribute('aria-label')===label,top=again?$('#pl-root .dr-body').scrollTop:0;
  $('#pl-root').innerHTML='<div class="scrim" id="pl-scrim"></div><aside class="drawer'+(again?' pl-again':'')+'" role="dialog" aria-modal="true" aria-label="'+esc(label)+'">'+head+'<div class="dr-body">'+body+'</div>'+(foot||'')+'</aside>';
  if(top)$('#pl-root .dr-body').scrollTop=top;
  $('#pl-scrim').onclick=()=>plClose();$('#pl-close').onclick=()=>plClose();
}
function plBusy(btn,on,label){if(!btn)return;btn.disabled=on;if(on){btn.dataset.l=btn.textContent;btn.textContent=label}else if(btn.dataset.l)btn.textContent=btn.dataset.l}
function plRender(){
  if(!PLD)return;
  if(PLD.mode==='add')return plRenderAdd();
  const i=PL.find(x=>x.id===PLD.id);if(!i){plClose(false);return}
  const keep={tl:$('#pl-tl')&&$('#pl-tl').value,st:$('#pl-st')&&$('#pl-st').value,done:$('#pl-done')&&$('#pl-done').value,link:$('#pl-link')&&$('#pl-link').value,c:$('#pl-c')&&$('#pl-c').value,r:$('#pl-r')&&$('#pl-r').value,os:$('#pl-os')&&$('#pl-os').value,why:$('#pl-why')&&$('#pl-why').value};
  const head='<div class="dr-head"><div class="dr-top"><span class="mono" style="font-weight:600;font-size:15px">'+esc(i.id)+'</span><span class="chip">'+esc(PL_NAME[i.area]||i.area)+'</span>'+plPill(i.status)+plDemoTag(i)+
    // Hapus temuan: Owner/Engineer dan Admin, perlu klik dua kali
    (plCan.add()?'<button class="btn sm del" id="pl-del" type="button">Hapus temuan</button>':'')+
    '<span class="grow"></span><button class="btn sm" id="pl-close" type="button">Tutup ✕</button></div>'+
    '<h2 class="dr-title">'+esc(i.kondisi||'Kondisi belum ditulis di sheet')+'</h2>'+
    '<div class="muted" style="font-size:13px">Temuan '+(i.tanggal?fmtDate(i.tanggal):'tanpa tanggal')+' · '+plKomN(i)+' komentar · '+(i.docs.length?i.docs.length+' file penyelesaian':'belum ada dokumentasi penyelesaian')+'</div>'+plRoleNote()+'<div style="height:6px"></div></div>';
  const link=/^https:\/\//.test(i.link)?'<a href="'+esc(i.link)+'" target="_blank" rel="noopener">Buka folder dokumentasi</a>':'–';
  const info=[['Nomor',esc(i.id)],['Area',esc(PL_NAME[i.area]||i.area)],['Tanggal temuan',i.tanggal?fmtDate(i.tanggal):'Belum ditulis'],['Status',PL_ST[i.status]],['Tanggal selesai',i.done?fmtDate(i.done):'–'],['Dokumentasi Drive',link]];
  const src=plSrc(i);
  const canTemuan=plCan.add()&&!i.foto;
  const before=(src?(plTPdf(i)?plPdfCard(src,i.fname,'dokumen temuan '+i.id):'<img class="big" src="'+src+'" width="'+(i.fw||300)+'" height="'+(i.fh||400)+'" alt="Foto kondisi '+esc(i.id)+'">'):
    '<div class="noph">'+esc(i.catatanFoto?i.catatanFoto.charAt(0)+i.catatanFoto.slice(1).toLowerCase()+'.':i.baru?'Foto temuan belum diunggah.':'Foto temuan tidak ada di sheet.')+'</div>')+
    (canTemuan?'<div class="pl-up"><input type="file" id="pl-tf" accept="'+PL_ACCEPT+'" aria-label="'+(i.fotoId?'Ganti':'Unggah')+' file temuan"><label for="pl-tf">'+(i.fotoId?'Ganti file temuan':'Unggah file temuan')+'</label>'+(i.fotoId?'<button class="btn sm" type="button" id="pl-tf-rm">Hapus file temuan</button>':'')+'<span class="muted pl-hint">'+PL_HINT+'</span></div>':'');
  const canDocs=plCan.follow();
  const after=i.docs.length?'<div class="pl-docs">'+i.docs.map((d,k)=>'<figure'+(plDPdf(d)?' class="is-pdf"':'')+'>'+(plDPdf(d)?plPdfCard(plDocSrc(d),d.name,'dokumentasi penyelesaian '+(k+1)):'<img src="'+plDocSrc(d)+'" width="'+(d.w||300)+'" height="'+(d.h||400)+'" loading="lazy" alt="Foto penyelesaian '+(k+1)+' '+esc(i.id)+'">')+(canDocs?'<button class="btn sm rm" type="button" data-doc="'+esc(d.id)+'" aria-label="Hapus file penyelesaian '+(k+1)+'">Hapus</button>':'')+'</figure>').join('')+'</div>':'<div class="noph">Belum ada dokumentasi penyelesaian.</div>';
  let follow;
  if(canDocs){
    const adm=ROLE()==='admin',cur=keep.st||i.status;
    const opt=(v,t,dis)=>'<option value="'+v+'"'+(cur===v?' selected':'')+(dis?' disabled':'')+'>'+t+'</option>';
    follow='<section class="pl-sec" aria-labelledby="pl-fh"><h2 id="pl-fh">Tindak lanjut penyelesaian</h2><div class="ed-grid">'+
      '<label class="f">Status<select class="field" id="pl-st" style="width:100%">'+opt('O','Open'+(adm?'':' (belum ditindaklanjuti)'),!adm)+opt('P','On Progress')+opt('C','Close')+'</select></label>'+
      '<label class="f">Tanggal selesai<input class="field" type="date" id="pl-done" value="'+esc(keep.done!=null?keep.done:i.done)+'" max="'+plToday()+'"></label><div></div>'+
      '<label class="f span3">Tindak lanjut<textarea class="field" id="pl-tl" placeholder="Pekerjaan perbaikan yang dilakukan, misalnya metode dan material">'+esc(keep.tl!=null?keep.tl:i.tl)+'</textarea></label>'+
      '<div class="f span3" style="display:grid;gap:6px;font-size:12px;color:var(--ink-2);font-weight:600"><span id="pl-doc-l">Dokumentasi penyelesaian</span><span style="font-weight:500">'+PL_HINT+' Bisa juga diisi link folder Google Drive.</span>'+
      (i.docs.length?'<span class="muted" style="font-weight:500">Satu file per temuan. Hapus file yang ada untuk menggantinya.</span>':
      '<div class="pl-up"><input type="file" id="pl-file" accept="'+PL_ACCEPT+'" aria-labelledby="pl-doc-l"><label for="pl-file">Unggah dokumentasi penyelesaian</label><span class="muted" id="pl-doc-n" style="font-weight:500"></span></div>')+'</div>'+
      '<label class="f span3">Link folder Google Drive (opsional)<input class="field" type="url" id="pl-link" value="'+esc(keep.link!=null?keep.link:i.link)+'" placeholder="https://drive.google.com/..."></label>'+
      '</div><div style="display:flex;gap:10px;align-items:center;justify-content:flex-end;flex-wrap:wrap"><span class="err" id="pl-err" role="alert" style="margin-right:auto"></span><button class="btn primary" type="button" id="pl-save">Simpan tindak lanjut</button></div></section>';
  }else{
    follow='<section class="pl-sec pl-ro" aria-labelledby="pl-fh"><h2 id="pl-fh">Tindak lanjut EPC</h2>'+(i.tl?'<p>'+esc(i.tl)+'</p>':'<p class="muted">EPC belum mengisi tindak lanjut untuk temuan ini.</p>')+'</section>'+(plCan.status()?plStatusBox(i,keep):'');
  }
  const thread=plThread(i,keep.r);
  const cbox=plCan.comment()?'<div class="pl-cbox"><label class="f" for="pl-c">Tulis komentar<textarea class="field" id="pl-c" placeholder="'+(ROLE()==='epc'?'Contoh: perbaikan dijadwalkan minggu depan':'Contoh: hasil grouting belum rata, mohon dirapihkan')+'">'+esc(keep.c||'')+'</textarea></label><div class="row"><span class="err" id="pl-c-err" role="alert" style="margin-right:auto"></span><button class="btn" type="button" id="pl-c-send">Kirim komentar</button></div></div>':'';
  const body='<dl class="info">'+info.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>'+
    '<div class="pl-photos"><div class="ph"><h3>Kondisi saat temuan</h3>'+before+'<span class="err" id="pl-tf-err" role="alert"></span></div><div class="ph"><h3>Setelah perbaikan</h3>'+after+'</div></div>'+
    (i.ket?'<div class="note"><b>Keterangan:</b> '+esc(i.ket)+'</div>':'')+follow+
    '<section class="pl-sec" aria-labelledby="pl-ch"><h2 id="pl-ch">Komentar ('+plKomN(i)+')</h2><div class="thread" style="padding:0">'+thread+'</div>'+cbox+'</section>';
  plShell('Temuan '+i.id,head,body);
  if(plCan.status()){$('#pl-os').onchange=()=>plStatusHint(i);$('#pl-os-save').onclick=()=>plSaveStatus(i);plStatusHint(i)}
  if(canDocs){
    if($('#pl-file'))$('#pl-file').onchange=async function(){const f=this.files[0];this.value='';if(!f)return;$('#pl-err').textContent='';
      const bad=plCheck(f);if(bad){$('#pl-err').textContent=bad;return}
      $('#pl-doc-n').textContent='Mengunggah '+f.name+'...';
      try{await plSync(await plUpload(i.id,'selesai',f));plRender();toast('Dokumentasi penyelesaian '+i.id+' diunggah.')}
      catch(e){$('#pl-err').textContent=e.message;if($('#pl-doc-n'))$('#pl-doc-n').textContent=''}};
    document.querySelectorAll('#pl-root [data-doc]').forEach(b=>b.onclick=async()=>{
      if(!await confirmDel({title:'Hapus file penyelesaian?',msg:'File dokumentasi penyelesaian <b>'+esc(i.id)+'</b> akan dihapus permanen.',ok:'Hapus file'}))return;
      plBusy(b,true,'Menghapus...');
      try{await plSync(await call('DELETE','/api/punch/'+encodeURIComponent(i.id)+'/foto/'+encodeURIComponent(b.dataset.doc)));plRender();toast('File penyelesaian dihapus.')}catch(e){$('#pl-err').textContent=e.message;plBusy(b,false)}});
    $('#pl-save').onclick=()=>plSaveFollow(i);
  }
  if(canTemuan){
    $('#pl-tf').onchange=async function(){const f=this.files[0];this.value='';if(!f)return;$('#pl-tf-err').textContent=plCheck(f)||'Mengunggah file temuan...';if(plCheck(f))return;
      try{await plSync(await plUpload(i.id,'temuan',f));plRender();toast('File temuan '+i.id+' diunggah.')}catch(e){$('#pl-tf-err').textContent=e.message}};
    if($('#pl-tf-rm'))$('#pl-tf-rm').onclick=async e=>{const btn=e.currentTarget;
      if(!await confirmDel({title:'Hapus file temuan?',msg:'File kondisi saat temuan <b>'+esc(i.id)+'</b> akan dihapus permanen.',ok:'Hapus file'}))return;
      plBusy(btn,true,'Menghapus...');
      try{await plSync(await call('DELETE','/api/punch/'+encodeURIComponent(i.id)+'/foto/'+encodeURIComponent(i.fotoId)));plRender();toast('File temuan dihapus.')}catch(x){$('#pl-tf-err').textContent=x.message}};
  }
  if($('#pl-del'))$('#pl-del').onclick=async function(){
    if(!await confirmDel({title:'Hapus temuan '+i.id+'?',msg:'Temuan <b>'+esc(i.id)+'</b> beserta foto, tindak lanjut, dan komentarnya akan dihapus permanen. Nomor temuan sesudahnya di area ini ikut maju satu. Tindakan ini tidak bisa dibatalkan.',ok:'Hapus temuan'}))return;
    plBusy(this,true,'Menghapus...');
    try{await call('DELETE','/api/punch/'+encodeURIComponent(i.id));PL=PL.filter(x=>x.id!==i.id);plClose(false);
      try{const d=await call('GET','/api/punch');PL=d.items;PL_LOG=d.log||[]}catch(x){}
      renderPunch();toast('Temuan '+i.id+' dihapus.');$('#pl-q').focus()}
    catch(x){toast(x.message);plBusy(this,false);this.textContent='Hapus temuan'}};
  if(plCan.comment()){$('#pl-c-send').onclick=()=>plSendComment(i);
    document.querySelectorAll('#pl-root [data-reply]').forEach(b=>b.onclick=()=>{PLD.reply=b.dataset.reply;plRender();$('#pl-r').focus()});
    document.querySelectorAll('#pl-root [data-kdel]').forEach(b=>b.onclick=()=>plDelComment(i,b.dataset.kdel));
    if($('#pl-r')){$('#pl-r-send').onclick=()=>plSendComment(i,PLD.reply);$('#pl-r-cancel').onclick=()=>{const id=PLD.reply;PLD.reply=null;$('#pl-r').value='';plRender();const b=document.querySelector('#pl-root [data-reply="'+id+'"]');if(b)b.focus()}}}
}
// Komentar lama belum punya id; aturan penomorannya sama dengan server (k1, k2, ...)
const plKom=i=>i.kom.map((k,x)=>Object.assign({},k,{id:k.id||'k'+(x+1),parent:k.parent||''}));
// Jumlah komentar yang masih ada (komentar utama yang dihapus tetap tersimpan sebagai penanda selama punya balasan)
const plKomN=i=>i.kom.filter(k=>!k.deleted).length;
// Komentar bisa dihapus oleh penulisnya sendiri, atau oleh Admin (server memeriksa ulang)
const plCanDelKom=k=>!k.deleted&&(ROLE()==='admin'||(ME&&k.username&&k.username===ME.username));
// Kepala komentar: nama (tebal), label peran berwarna sesuai pihak, lalu tanggal dan jam di kanan
function plMsg(k){
  if(k.deleted)return '<div class="msg pl-msg pl-del"><p class="muted" style="font-style:italic;margin:0">Komentar ini sudah dihapus.</p></div>';
  const jam=k.at&&!isNaN(new Date(k.at))?', '+String(new Date(k.at).getHours()).padStart(2,'0')+':'+String(new Date(k.at).getMinutes()).padStart(2,'0'):'';
  return '<div class="msg pl-msg'+(k.role==='epc'?' epc':'')+'"><div class="pl-who"><b>'+esc(k.name)+'</b><span class="pl-rl rl-'+esc(k.role)+'">'+esc(ROLE_TXT[k.role]||k.role)+'</span>'+
    '<time datetime="'+esc(k.at||k.date)+'">'+fmtDate(k.date)+jam+'</time>'+(plCanDelKom(k)?'<button class="btn sm pl-kdel" type="button" data-kdel="'+esc(k.id)+'" aria-label="Hapus komentar '+esc(k.name)+'">Hapus</button>':'')+'</div><p>'+esc(k.text)+'</p></div>'}
/* Utas satu tingkat: komentar utama, lalu balasan di bawahnya. Siapa pun bisa membalas komentar utama mana pun. */
function plThread(i,draft){
  const ks=plKom(i),tops=ks.filter(k=>!k.parent);
  if(!tops.length)return '<p class="muted" style="margin:0">Belum ada komentar.</p>';
  return tops.map(t=>{const reps=ks.filter(k=>k.parent===t.id),open=PLD&&PLD.reply===t.id;
    return '<div class="pl-kom">'+plMsg(t)+(reps.length?'<div class="pl-reps" aria-label="Balasan untuk '+esc(t.name)+'">'+reps.map(plMsg).join('')+'</div>':'')+
      (plCan.comment()?(open?'<div class="pl-cbox pl-rbox"><label class="f" for="pl-r">Balas komentar '+esc(t.name)+'<textarea class="field" id="pl-r">'+esc(draft||'')+'</textarea></label>'+
        '<div class="row"><span class="err" id="pl-r-err" role="alert" style="margin-right:auto"></span><button class="btn" type="button" id="pl-r-cancel">Batal</button><button class="btn primary" type="button" id="pl-r-send">Kirim balasan</button></div></div>':
        '<div class="pl-rep-act"><button class="btn sm" type="button" data-reply="'+esc(t.id)+'" aria-label="Balas komentar '+esc(t.name)+'">Balas'+(reps.length?' ('+reps.length+' balasan)':'')+'</button></div>'):'')+'</div>'}).join('');
}
/* Ubah status oleh Owner/Engineer. Tindak lanjut, tanggal selesai, dan dokumentasi tetap milik EPC.
   Status yang dimundurkan (Close ke On Progress/Open, On Progress ke Open) wajib diberi alasan; alasan disimpan sebagai komentar
   supaya EPC tahu apa yang perlu diperbaiki. Server memeriksa ulang aturan yang sama. */
const PL_RANK={O:0,P:1,C:2};
function plStatusBox(i,keep){
  const cur=keep.os||i.status,opt=(v,t)=>'<option value="'+v+'"'+(cur===v?' selected':'')+'>'+t+(v===i.status?' (status sekarang)':'')+'</option>';
  return '<section class="pl-sec" aria-labelledby="pl-osh"><h2 id="pl-osh">Ubah status temuan</h2>'+
    '<p class="muted" style="margin:0 0 10px;font-size:13px">Jika hasil perbaikan EPC belum sesuai, kembalikan status ke On Progress dan tulis alasannya. Alasan dikirim sebagai komentar untuk EPC.</p>'+
    '<div class="ed-grid"><label class="f">Status baru<select class="field" id="pl-os" style="width:100%">'+opt('O','Open')+opt('P','On Progress')+opt('C','Close')+'</select></label><div></div><div></div>'+
    '<label class="f span3"><span id="pl-why-l">Alasan</span><textarea class="field" id="pl-why" placeholder="Contoh: hasil pengecatan ulang belum merata di sisi barat, mohon dirapikan">'+esc(keep.why||'')+'</textarea></label></div>'+
    '<div style="display:flex;gap:10px;align-items:center;justify-content:flex-end;flex-wrap:wrap"><span class="err" id="pl-os-err" role="alert" style="margin-right:auto"></span><button class="btn primary" type="button" id="pl-os-save">Simpan status</button></div></section>'}
function plStatusHint(i){const st=$('#pl-os').value,back=PL_RANK[st]<PL_RANK[i.status];
  $('#pl-why-l').textContent=back?'Alasan (wajib, karena status dikembalikan)':'Alasan atau catatan (opsional)';$('#pl-os-save').disabled=st===i.status}
async function plSaveStatus(i){
  const st=$('#pl-os').value,why=$('#pl-why').value.trim(),err=m=>{$('#pl-os-err').textContent=m};
  if(st===i.status)return err('Status temuan sudah '+PL_ST[st]+'.');
  if(PL_RANK[st]<PL_RANK[i.status]&&why.length<5)return err('Tulis alasan status dikembalikan ke '+PL_ST[st]+', minimal 5 karakter.');
  if(st!=='O'&&!i.tl)return err('EPC belum mengisi tindak lanjut, jadi status belum bisa diubah ke '+PL_ST[st]+'.');
  if(st==='C'&&!i.done)return err('EPC belum mengisi tanggal selesai, jadi temuan belum bisa ditutup.');
  if(st==='C'&&!i.docs.length&&!i.link)return err('Belum ada foto penyelesaian atau link Google Drive, jadi temuan belum bisa ditutup.');
  const b=$('#pl-os-save');plBusy(b,true,'Menyimpan...');
  try{const item=await call('PUT','/api/punch/'+encodeURIComponent(i.id)+'/status',{status:st,alasan:why});
    $('#pl-why').value='';$('#pl-os').value=item.status;await plSync(item);plRender();toast('Status '+i.id+' diubah ke '+PL_ST[item.status]+'.');$('#pl-close').focus()}
  catch(e){err(e.message);plBusy(b,false)}
}
async function plSaveFollow(i){
  const st=$('#pl-st').value,done=$('#pl-done').value,tl=$('#pl-tl').value.trim(),link=$('#pl-link').value.trim(),err=m=>{$('#pl-err').textContent=m};
  // Pemeriksaan cepat di browser. Server memeriksa ulang dengan aturan yang sama.
  if(ROLE()==='epc'&&st==='O')return err('Pilih status On Progress atau Close.');
  if(link&&!/^https:\/\/\S+$/.test(link))return err('Link dokumentasi harus diawali https://');
  if(st!=='O'&&!tl)return err('Isi tindak lanjut sebelum mengubah status ke '+PL_ST[st]+'.');
  if(done&&i.tanggal&&done<i.tanggal)return err('Tanggal selesai tidak boleh sebelum tanggal temuan ('+fmtDate(i.tanggal)+').');
  if(done&&done>plToday())return err('Tanggal selesai tidak boleh setelah hari ini.');
  if(st==='C'&&!done)return err('Isi tanggal selesai sebelum menutup temuan.');
  if(st==='C'&&!i.docs.length&&!link)return err('Tambahkan foto penyelesaian atau link Google Drive sebelum menutup temuan.');
  const b=$('#pl-save');plBusy(b,true,'Menyimpan...');
  try{const item=await call('PUT','/api/punch/'+encodeURIComponent(i.id),{status:st,tl,done,link});await plSync(item);
    $('#pl-tl').value=item.tl;plRender();toast('Tindak lanjut '+i.id+' disimpan. Status: '+PL_ST[item.status]+'.');$('#pl-close').focus()}
  catch(e){err(e.message);plBusy(b,false)}
}
async function plDelComment(i,kid){
  const k=plKom(i).find(x=>x.id===kid);if(!k)return;
  const reps=plKom(i).filter(x=>x.parent===kid&&!x.deleted).length;
  if(!await confirmDel({title:'Hapus komentar?',msg:'Komentar <b>'+esc(k.name)+'</b> akan dihapus permanen.'+(reps?' Balasannya ('+reps+') tetap tampil di bawah tanda "Komentar ini sudah dihapus".':''),ok:'Hapus komentar'}))return;
  try{await plSync(await call('DELETE','/api/punch/'+encodeURIComponent(i.id)+'/komentar/'+encodeURIComponent(kid)));plRender();toast('Komentar di '+i.id+' dihapus.')}
  catch(e){toast(e.message)}
}
async function plSendComment(i,parent){
  const box=parent?'#pl-r':'#pl-c',errBox=parent?'#pl-r-err':'#pl-c-err',btn=parent?'#pl-r-send':'#pl-c-send';
  const t=$(box).value.trim();if(!t){$(errBox).textContent=parent?'Tulis balasan dulu.':'Tulis komentar dulu.';return}
  const b=$(btn);plBusy(b,true,'Mengirim...');
  try{await plSync(await call('POST','/api/punch/'+encodeURIComponent(i.id)+'/komentar',parent?{text:t,parent}:{text:t}));
    $(box).value='';if(parent)PLD.reply=null;plRender();toast((parent?'Balasan':'Komentar')+' terkirim di '+i.id+'.');
    const f=parent?document.querySelector('#pl-root [data-reply="'+parent+'"]'):$('#pl-c');if(f)f.focus()}
  catch(e){$(errBox).textContent=e.message;plBusy(b,false)}
}
function plRenderAdd(){
  const area=PLD.area||'';
  const head='<div class="dr-head"><div class="dr-top"><span class="muted" style="font-size:13px">Nomor dibuat otomatis per area saat disimpan</span><span class="grow"></span><button class="btn sm" id="pl-close" type="button">Tutup ✕</button></div>'+
    '<h2 class="dr-title">Tambah temuan punchlist</h2>'+plRoleNote()+'<div style="height:6px"></div></div>';
  const body='<div class="ed-grid">'+
    '<label class="f">Area<select class="field" id="pl-n-area" style="width:100%"><option value="">Pilih area</option>'+PL_AREAS.map(a=>'<option value="'+a.key+'"'+(a.key===area?' selected':'')+'>'+esc(a.name)+'</option>').join('')+'</select></label>'+
    '<label class="f">Tanggal temuan<input class="field" type="date" id="pl-n-date" value="'+plToday()+'" max="'+plToday()+'"></label><div></div>'+
    '<label class="f span3">Kondisi dan perbaikan yang diminta<textarea class="field" id="pl-n-kond" placeholder="Contoh: Dinding retak memanjang, dibobok secukupnya, diisi grouting dan dirapihkan"></textarea></label>'+
    '<div class="f span3" style="display:grid;gap:6px;font-size:12px;color:var(--ink-2);font-weight:600"><span id="pl-n-fl">Foto kondisi saat temuan (boleh menyusul)</span><div class="pl-preview" id="pl-n-prev"></div>'+
    '<div class="pl-up"><input type="file" id="pl-n-file" accept="'+PL_ACCEPT+'" aria-labelledby="pl-n-fl"><label for="pl-n-file" id="pl-n-fbtn">Pilih file</label><span class="muted pl-hint">'+PL_HINT+'</span></div></div>'+
    '<label class="f span3">Keterangan (opsional)<textarea class="field" id="pl-n-ket" style="min-height:56px" placeholder="Contoh: lokasi di sisi hilir, foto menyusul karena air masih tinggi"></textarea></label></div>';
  const foot='<div class="footbar"><span class="err" id="pl-n-err" role="alert" style="margin-right:auto;align-self:center"></span><button class="btn" type="button" id="pl-n-cancel">Batal</button><button class="btn primary" type="button" id="pl-n-save">Simpan temuan</button></div>';
  plShell('Tambah temuan punchlist',head,body,foot);
  $('#pl-n-area').onchange=function(){PLD.area=this.value};
  $('#pl-n-file').onchange=function(){const f=this.files[0];this.value='';if(!f)return;const bad=plCheck(f);$('#pl-n-err').textContent=bad;if(bad)return;
    PLD.foto={file:f,name:f.name,pdf:plIsPdf(f),url:plIsPdf(f)?'':URL.createObjectURL(f)};plDrawPrev()};
  $('#pl-n-prev').onclick=e=>{if(e.target.id==='pl-n-rm'){PLD.foto=null;plDrawPrev();$('#pl-n-file').focus()}};
  $('#pl-n-cancel').onclick=()=>plClose();$('#pl-n-save').onclick=plSaveNew;plDrawPrev();
}
function plDrawPrev(){const p=$('#pl-n-prev');
  p.innerHTML=PLD.foto?(PLD.foto.pdf?'<span class="pl-pdf-b">PDF</span>':'<img src="'+PLD.foto.url+'" alt="Pratinjau foto temuan baru">')+'<div style="display:grid;gap:6px;justify-items:start;font-weight:500"><span>'+esc(PLD.foto.name)+'</span><button class="btn sm" type="button" id="pl-n-rm">Hapus file</button></div>':'';
  $('#pl-n-fbtn').textContent=PLD.foto?'Ganti file':'Pilih file'}
async function plSaveNew(){
  const a=$('#pl-n-area').value,t=$('#pl-n-date').value,kd=$('#pl-n-kond').value.trim(),err=m=>{$('#pl-n-err').textContent=m};
  if(!a)return err('Pilih area temuan.');
  if(!t)return err('Isi tanggal temuan.');
  if(t>plToday())return err('Tanggal temuan tidak boleh setelah hari ini.');
  if(kd.length<10)return err('Tulis kondisi dan perbaikan yang diminta, minimal 10 karakter.');
  const b=$('#pl-n-save');plBusy(b,true,'Menyimpan...');
  let item;
  try{item=await call('POST','/api/punch',{area:a,tanggal:t,kondisi:kd,ket:$('#pl-n-ket').value.trim()})}catch(e){err(e.message);plBusy(b,false);return}
  let note='';
  if(PLD.foto){try{item=await plUpload(item.id,'temuan',PLD.foto.file)}catch(e){note=' Foto belum tersimpan: '+e.message+' Unggah ulang dari detail temuan.'}}
  PLF={q:'',area:a,status:''};$('#pl-q').value='';await plSync(item);PLD={mode:'add',id:item.id};plClose();
  toast('Temuan '+item.id+' ditambahkan ke '+PL_NAME[a]+'.'+note);
}

/* ----- Export Excel: sheet Summary + satu sheet per area, mengikuti format file punchlist asli -----
   Foto temuan dan foto penyelesaian pertama ikut ditempel di sel, diperkecil supaya file tetap ringan. */
const PL_SHEET={'jalan-inspeksi':'Jalan Inspeksi BDG-Surgetank','rumah-adm':'Rumah Operator & Kantor Adm'};
const plSheetName=a=>(PL_SHEET[a.key]||a.name).replace(/[\[\]:*?\/\\]/g,'-').slice(0,31);
function plDmy(d){return d?d.split('-').reverse().join('/'):''}
function plKomText(i){const ks=plKom(i),line=k=>k.deleted?'(komentar dihapus)':'['+plDmy(k.date)+'] '+k.name+' ('+(ROLE_TXT[k.role]||k.role)+'): '+k.text;
  return ks.filter(k=>!k.parent).map(t=>[line(t),...ks.filter(k=>k.parent===t.id).map(r=>'   ↳ '+line(r))].join('\n')).join('\n')}
// Ubah foto (WebP/PNG/JPEG) menjadi JPEG kecil karena Excel tidak bisa menampilkan WebP
function plJpeg(src,max){return new Promise(ok=>{const im=new Image();im.onload=()=>{const s=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight)),w=Math.round(im.naturalWidth*s),h=Math.round(im.naturalHeight*s);
  const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(im,0,0,w,h);ok({b64:c.toDataURL('image/jpeg',0.72).split(',')[1],w,h})};im.onerror=()=>ok(null);im.src=src})}
async function plExport(btn){
  if(!PL)return;
  const label=btn.textContent;btn.disabled=true;
  try{
    // PDF tidak bisa ditempel sebagai gambar; di sel ditulis nama file-nya
    const jobs=[];PL.forEach(i=>{const s=plSrc(i);if(s&&!plTPdf(i))jobs.push(s);if(i.docs[0]&&!plDPdf(i.docs[0]))jobs.push(plDocSrc(i.docs[0]))});
    const pics={};let done=0;
    for(let k=0;k<jobs.length;k+=6){await Promise.all(jobs.slice(k,k+6).map(async s=>{pics[s]=await plJpeg(s,360);done++}));btn.textContent='Menyiapkan foto '+done+'/'+jobs.length+'...'}
    btn.textContent='Menyusun file...';
    const now=new Date(),stamp=plToday(),pname=(ME&&ME.project?ME.project.name:'Project'),name='Punchlist_'+pname.replace(/[^A-Za-z0-9]+/g,'_')+'_'+stamp+'.xlsx';
    const border={top:{style:'thin',color:{argb:'FFBFBFBF'}},left:{style:'thin',color:{argb:'FFBFBFBF'}},bottom:{style:'thin',color:{argb:'FFBFBFBF'}},right:{style:'thin',color:{argb:'FFBFBFBF'}}};
    const th=c=>{c.font={bold:true,color:{argb:'FF115E6E'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE8F6FA'}};c.border=border;c.alignment={vertical:'middle',horizontal:'center',wrapText:true}};
    const td=c=>{c.border=border;c.alignment={vertical:'top',wrapText:true}};
    const ST_FILL={O:'FFF0E630',P:'FFE8F6FA',C:'FF115E6E'};
    const head=(ws,logo,sub,cols)=>{ws.addImage(logo,{tl:{col:0.1,row:0.15},ext:{width:150,height:35}});
      ws.mergeCells(1,3,1,cols);ws.getCell(1,3).value='PUNCH LIST - '+pname.toUpperCase()+(ME&&ME.project&&ME.project.id==='hjs'?' 3 X 3,3 MW':'');ws.getCell(1,3).font={bold:true,size:14,color:{argb:'FF115E6E'}};
      ws.mergeCells(2,3,2,cols);ws.getCell(2,3).value=sub;ws.getCell(2,3).font={bold:true,size:12};
      ws.mergeCells(3,3,3,cols);ws.getCell(3,3).value='Diekspor '+plDmy(stamp)+' '+String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0')+' oleh '+(ME&&(ME.name||ME.username)||'-');
      ws.getCell(3,3).font={italic:true,color:{argb:'FF4E7780'}};ws.getRow(1).height=24;ws.getRow(2).height=20};
    await saveXlsx(name,(wb,logo)=>{
      // Sheet Summary
      const sm=wb.addWorksheet('Summary',{views:[{state:'frozen',ySplit:5}]});
      sm.columns=[{width:6},{width:36},{width:10},{width:14},{width:10},{width:14},{width:10},{width:12}];
      head(sm,logo,'Subject : Summary per area',8);
      const hr=sm.getRow(5);hr.values=['No','Area','Kode','Total temuan','Open','On Progress','Close','% Close'];hr.eachCell(th);hr.height=30;
      let tot={t:0,O:0,P:0,C:0};
      PL_AREAS.forEach((a,x)=>{const c=plCounts(PL.filter(i=>i.area===a.key));tot.t+=c.total;tot.O+=c.O;tot.P+=c.P;tot.C+=c.C;
        const code=PL_CODE[a.key];
        const r=sm.addRow([x+1,a.name,code,c.total,c.O,c.P,c.C,c.total?c.C/c.total:0]);r.eachCell({includeEmpty:true},td);r.getCell(8).numFmt='0%'});
      const tr=sm.addRow(['','JUMLAH','',tot.t,tot.O,tot.P,tot.C,tot.t?tot.C/tot.t:0]);tr.eachCell({includeEmpty:true},c=>{td(c);c.font={bold:true}});tr.getCell(8).numFmt='0%';
      // Satu sheet per area
      PL_AREAS.forEach(a=>{
        const items=PL.filter(i=>i.area===a.key).sort((x,y)=>x.seq-y.seq);
        const ws=wb.addWorksheet(plSheetName(a),{views:[{state:'frozen',ySplit:5}]});
        ws.columns=[{width:5},{width:10},{width:44},{width:13},{width:13},{width:22},{width:40},{width:13},{width:22},{width:30},{width:48},{width:30}];
        head(ws,logo,'Subject : '+a.name.toUpperCase(),12);
        const h=ws.getRow(5);h.values=['No','Nomor','Kondisi temuan','Tanggal temuan','Status','Foto temuan','Tindak lanjut EPC','Tanggal selesai','Foto penyelesaian','Link Drive','Komentar dan balasan','Keterangan'];h.eachCell(th);h.height=30;
        if(!items.length){ws.mergeCells(6,1,6,12);ws.getCell(6,1).value='Belum ada temuan di area ini.';ws.getCell(6,1).font={italic:true,color:{argb:'FF4E7780'}};return}
        items.forEach((i,x)=>{
          const r=ws.addRow([x+1,i.id,i.kondisi||'(kondisi belum ditulis di sheet)',i.tanggal?new Date(i.tanggal+'T00:00:00Z'):'',PL_ST[i.status],plTPdf(i)?'PDF: '+(i.fname||'dokumen'):'',i.tl,i.done?new Date(i.done+'T00:00:00Z'):'',plDPdf(i.docs[0])?'PDF: '+(i.docs[0].name||'dokumen'):'',i.link||'',plKomText(i),[i.ket,i.catatanFoto].filter(Boolean).join('\n')]);
          r.eachCell({includeEmpty:true},td);r.getCell(4).numFmt='dd/mm/yyyy';r.getCell(8).numFmt='dd/mm/yyyy';
          const sc=r.getCell(5);sc.fill={type:'pattern',pattern:'solid',fgColor:{argb:ST_FILL[i.status]}};sc.font={bold:true,color:{argb:i.status==='C'?'FFFFFFFF':'FF0C3D47'}};sc.alignment={vertical:'top',horizontal:'center'};
          // Link Drive bisa diklik langsung dari Excel
          if(i.link){const lc=r.getCell(10);lc.value={text:i.link,hyperlink:i.link};lc.font={color:{argb:'FF115E6E'},underline:true}}
          const put=(src,col)=>{const p=src&&pics[src];if(!p)return false;const s=Math.min(150/p.w,110/p.h);
            ws.addImage(wb.addImage({base64:p.b64,extension:'jpeg'}),{tl:{col:col-1+0.08,row:r.number-1+0.08},ext:{width:Math.round(p.w*s),height:Math.round(p.h*s)}});return true};
          const a1=!plTPdf(i)&&put(plSrc(i),6),a2=i.docs[0]&&!plDPdf(i.docs[0])&&put(plDocSrc(i.docs[0]),9);
          const lines=Math.max(1,(plKomText(i).match(/\n/g)||[]).length+1,Math.ceil((i.kondisi||'').length/45),Math.ceil((i.tl||'').length/40));
          r.height=Math.max(a1||a2?90:20,Math.min(400,lines*15));
        });
      });
    });
    toast(name+' diekspor: '+PL.length+' temuan, '+PL_AREAS.length+' sheet area.');
  }catch(e){toast(e.message)}
  finally{btn.disabled=false;btn.textContent=label}
}

/* ----- Event ----- */
$('#pl-export').onclick=e=>plExport(e.currentTarget);
$('#pl-q').addEventListener('input',e=>{PLF.q=e.target.value;renderPunch()});
$('#pl-f-area').onchange=e=>{PLF.area=e.target.value;renderPunch()};
$('#pl-f-status').onchange=e=>{PLF.status=e.target.value;renderPunch()};
$('#pl-areas').addEventListener('click',e=>{const b=e.target.closest('[data-area]');if(!b)return;PLF.area=PLF.area===b.dataset.area?'':b.dataset.area;renderPunch()});
$('#pl-add').onclick=plOpenAdd;
document.addEventListener('click',e=>{const t=e.target.closest('[data-pl]');if(t&&!e.target.closest('#pl-root'))plOpen(t.dataset.pl)});
document.addEventListener('keydown',e=>{
  if(e.key==='Enter'){const t=e.target.closest('tr[data-pl]');if(t)plOpen(t.dataset.pl)}
  if(e.key==='Escape'&&PLD)plClose();
});

/* ----- Sub-menu NCR hanya tampil di dashboard NCR. Data punchlist dimuat saat dashboard dibuka pertama kali. ----- */
const NCR_VIEWS=['dash','new','sheet'];
const baseSwitchView=switchView;
switchView=function(v){baseSwitchView(v);const inNcr=NCR_VIEWS.includes(v);
  $('#ncr-sub').hidden=!inNcr;$('#tab-dash').setAttribute('aria-selected',v==='dash');
  if(v==='punch'){if(PL_STATE==='idle')plLoad();else renderPunch()}};
