/* ====== NCR FORMAT PLTM HARJOSARI ======
   Dimuat setelah index.html, punch.js, dan mm.js; memakai $, esc, call, toast, fmtDate, fmtSize, ROLE, ME, ROLE_TXT, switchView.
   Saat project PLTM Harjosari dibuka, menu NCR menampilkan modul ini (format dokumen asli), bukan format CRS Tambak Lorok.
   Bagian dokumen:
   1. Halaman NCR (Konsultan Supervisi): diisi Owner/Engineer atau Admin.
   2. Response NCR (kontraktor): diisi EPC Contractor atau Admin.
   3. Bukti closing (PDF, maks 5 dokumen @5 MB): diunggah EPC Contractor atau Admin.
   Export PDF dibuat di browser dengan pdf-lib (public/vendor). Kop halaman NCR: logo PT Indra Karya dan PT PLN Indonesia Power;
   kop Response NCR: logo PT PLN Indonesia Power dan PT Hutama Karya (kontraktor). */
const NH_ST={O:'Open',P:'On Progress',C:'Closed'};
const NH_KIND={
  ref:{label:'Gambar referensi',max:10,size:2,types:['jpg','png'],roles:['admin','owner']},
  doc:{label:'Dokumentasi temuan',max:10,size:2,types:['jpg','png','pdf'],roles:['admin','owner']},
  analisa:{label:'Gambar analisa penyebab',max:10,size:2,types:['jpg','png'],roles:['admin','epc']},
  closing:{label:'Dokumen bukti closing',max:5,size:5,types:['pdf'],roles:['admin','epc']}};
// Jenis lampiran format Tambak Lorok (server memeriksa ulang di src/ncrh.js)
const NH_KIND_TLK={
  desc:{label:'Gambar description of non-conformity',max:10,size:2,types:['jpg','png'],roles:['admin','owner']},
  ref:{label:'Gambar referensi',max:10,size:2,types:['jpg','png'],roles:['admin','owner']},
  doc:{label:'Reference photo (dokumentasi temuan)',max:10,size:2,types:['jpg','png','pdf'],roles:['admin','owner']},
  analisa:{label:'Gambar analisa penyebab',max:10,size:2,types:['jpg','png'],roles:['admin','epc']},
  closing:NH_KIND.closing};
const NH_PROJ='PROYEK PLTM HARJOSARI 3x3,3 MW';
const NH_CO={konsultan:'PT. Indra Karya',owner:'PT. PLN Indonesia Power'};
const NH_LOGO={ik:'/ncrh/logo-indra-karya.webp',ip:'/ncrh/logo-pln-ip.png',hk:'/ncrh/logo-hutama-karya.png',ip2:'/ncrh/logo-pln-ip-tlk.png',te:'/ncrh/logo-tractebel.png'};
const NH_MIME={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',pdf:'application/pdf'};
let NH=null,NH_LOG=[],NH_STATE='idle',NHF={q:'',st:''},NHD=null;
// Project yang memakai NCR format dokumen: hjs (PLTM Harjosari) dan tlk (PLTGU Tambak Lorok, berdampingan dengan CRS)
const nhProj=()=>ME&&ME.project&&['hjs','tlk'].includes(ME.project.id)?ME.project.id:'';
const nhIsHjs=()=>nhProj()==='hjs';
const nhTlk=()=>nhProj()==='tlk';
const nhK=()=>nhTlk()?NH_KIND_TLK:NH_KIND;
const nhCan={ncr:()=>['admin','owner'].includes(ROLE()),resp:()=>['admin','epc'].includes(ROLE()),status:()=>['admin','owner'].includes(ROLE()),del:()=>ROLE()==='admin',
  kind:k=>!!nhK()[k]&&nhK()[k].roles.includes(ROLE()),appr:key=>(['respon.kontraktor','respon.prepared'].includes(key)?['admin','epc']:['admin','owner']).includes(ROLE())};
const nhNo=i=>String(i.seq).padStart(3,'0');
const nhLabel=i=>nhTlk()?(i.noDok||'NCR-'+i.seq):'NCR-HSR No.'+nhNo(i);
const nhFiles=(i,k)=>(i.files||[]).filter(f=>f.kind===k);
const nhSrc=f=>'/api/ncrh-file/'+encodeURIComponent(f.id);
const nhIsPdf=f=>f.mime==='application/pdf';
const nhPill=s=>'<span class="pill st-'+s+'">'+NH_ST[s]+'</span>';
const nhResp=i=>!!(i.respon&&(nhTlk()?(i.respon.rca||i.respon.correction||i.respon.corrective):(i.respon.analisa||i.respon.noDok)));
const nhApprN=o=>Object.values(o||{}).filter(a=>a&&a.ok).length;
const nhLines=t=>String(t||'').split('\n').map(s=>s.trim()).filter(Boolean);
const nhNum=s=>s.replace(/^\d+\s*[.)]\s*/,'');
// Poin: baris yang diketik dengan nomor ("1. ...") dipakai apa adanya dan baris tanpa nomor menjadi kalimat pengantar.
// Bila tidak ada baris bernomor, beberapa baris diberi nomor otomatis; satu baris tampil sebagai paragraf.
const NH_NUM_RE=/^(\d+)\s*[.)]\s*(.*)$/;
function nhItems(t){const l=nhLines(t);if(l.some(x=>NH_NUM_RE.test(x)))return l.map(x=>{const m=x.match(NH_NUM_RE);return m?{num:m[1]+'.',t:m[2]}:{num:'',t:x}});
  return l.length>1?l.map((x,i)=>({num:(i+1)+'.',t:x})):l.map(x=>({num:'',t:x}))}
function nhListHtml(t){const it=nhItems(t);if(!it.length)return '';
  return it.map(x=>x.num?'<div class="nh-li"><span>'+esc(x.num)+'</span><span>'+esc(x.t)+'</span></div>':'<div class="nh-lp">'+esc(x.t)+'</div>').join('')}
const nhV=(html,empty='Belum diisi')=>html?'<div class="v">'+html+'</div>':'<div class="v empty">'+empty+'</div>';
const nhPdfCard=(f,label)=>'<a class="pl-pdf" href="'+nhSrc(f)+'" target="_blank" rel="noopener" aria-label="Buka '+esc(label||f.name)+' (PDF, tab baru)"><span class="pl-pdf-b">PDF</span><span class="pl-pdf-n">'+esc(f.name)+' · '+fmtSize(f.size)+'</span></a>';

/* ----- Data ----- */
async function nhLoad(quiet){if(!quiet)NH_STATE='loading';
  try{const d=await call('GET','/api/ncrh');NH=d.items;NH_LOG=d.log||[];NH_STATE='ok'}catch(e){if(!NH)NH_STATE='error';toast(e.message)}
  nhRenderList();if(NHD&&NHD.mode==='view')nhDraw();if(typeof renderHome==='function'&&!$('#view-home').hidden)renderHome()}
const nhGet=id=>(NH||[]).find(x=>x.id===id);

/* ----- Daftar NCR ----- */
function nhRenderList(){
  const items=NH||[],c={O:0,P:0,C:0};items.forEach(i=>c[i.status]=(c[i.status]||0)+1);
  $('#nh-kpis').innerHTML=[['Total NCR',items.length],['Open',c.O],['On Progress',c.P],['Closed',c.C]].map(([l,v])=>'<div class="kpi"><span class="v">'+v+'</span><span class="l">'+l+'</span></div>').join('');
  $('#nh-add').hidden=!nhCan.ncr();$('#nh-export-all').hidden=!items.length;
  $('#nh-role').innerHTML=nhRoleNote();
  if(NH_STATE==='loading'&&!NH){$('#nh-rows').innerHTML='<tr><td colspan="8" class="empty">Memuat NCR...</td></tr>';return}
  if(NH_STATE==='error'&&!NH){$('#nh-rows').innerHTML='<tr><td colspan="8" class="empty">NCR gagal dimuat. Muat ulang halaman.</td></tr>';return}
  const q=NHF.q.trim().toLowerCase();
  const rows=items.filter(i=>(!NHF.st||i.status===NHF.st)&&(!q||[nhLabel(i),i.noDok,i.judul,i.lokasi,i.temuan,i.referensi,i.dampak,i.deskripsi,i.disiplin,i.respon&&(i.respon.analisa||i.respon.rca)].join(' ').toLowerCase().includes(q)));
  $('#nh-count').textContent=rows.length===items.length?items.length+' NCR':rows.length+' dari '+items.length+' NCR';
  $('#nh-title').textContent=nhTlk()?'Register NCR PLTGU Tambak Lorok':'Register NCR PLTM Harjosari';
  $('#nh-head').innerHTML=(nhTlk()?['No. NCR','Subject','Discipline','Date raised','Status','Analysis kontraktor','Bukti closing','Approval']:['No. NCR','Temuan ketidaksesuaian','Lokasi','Tanggal','Status','Response kontraktor','Bukti closing','Approval']).map(t=>'<th>'+t+'</th>').join('');
  if(nhTlk()){$('#nh-rows').innerHTML=rows.length?rows.map(nhTlkRow).join(''):'<tr><td colspan="8" class="empty">'+(items.length?'Tidak ada NCR yang cocok dengan filter.':'Belum ada NCR.')+'</td></tr>';return}
  $('#nh-rows').innerHTML=rows.length?rows.map(i=>{const cl=nhFiles(i,'closing').length,r=i.respon||{};
    return '<tr data-nh="'+esc(i.id)+'" tabindex="0" class="click"><td class="nh-no"><b>'+esc(nhLabel(i))+'</b><br><span class="muted">'+esc(i.noDok||'-')+'</span></td>'+
      '<td class="nh-t"><b>'+esc(i.judul||nhNum(nhLines(i.temuan)[0]||''))+'</b><span>'+esc(nhLines(i.temuan).map(nhNum).join(' · '))+'</span></td>'+
      '<td>'+esc(i.lokasi||'-')+'</td><td style="white-space:nowrap">'+esc(fmtDate(i.tanggal))+'</td><td>'+nhPill(i.status)+'</td>'+
      '<td><span class="nh-chk'+(nhResp(i)?' ok':'')+'"><i></i>'+(nhResp(i)?'Diajukan'+(r.tanggal?' '+esc(fmtDate(r.tanggal)):''):'Belum ada')+'</span></td>'+
      '<td><span class="nh-chk'+(cl?' ok':'')+'"><i></i>'+(cl?cl+' dokumen':'Belum ada')+'</span></td>'+
      '<td><div class="nh-ap"><span class="'+(nhApprN(i.appr)===2?'ok':'')+'" title="Approval halaman NCR">NCR '+nhApprN(i.appr)+'/2</span><span class="'+(nhApprN(r.appr)===3?'ok':'')+'" title="Approval Response NCR">Respon '+nhApprN(r.appr)+'/3</span></div></td></tr>'}).join('')
    :'<tr><td colspan="8" class="empty">'+(items.length?'Tidak ada NCR yang cocok dengan filter.':'Belum ada NCR.')+'</td></tr>';
}
function nhRoleNote(){const r=ROLE();
  if(nhTlk())return nhTlkRoleNote(r);
  return 'Anda masuk sebagai <b>'+esc(ROLE_TXT[r]||'-')+'</b>. '+(r==='epc'?'Anda mengisi Response NCR, gambar analisa penyebab, dokumen bukti closing, dan approval kontraktor.':
    r==='owner'?'Anda membuat NCR, mengisi halaman NCR beserta gambar referensi dan dokumentasi temuan, memberi approval Konsultan Supervisi dan Pemilik Proyek, dan mengubah status. Response NCR dan bukti closing diisi kontraktor.':
    'Admin bisa mengubah semua bagian dan menghapus NCR.')}

/* ----- Drawer detail ----- */
function nhOpen(id,tab='ncr'){if(!nhGet(id))return;NHD={mode:'view',id,tab,edit:null,sign:null};nhDraw();const b=$('#nh-close');if(b)b.focus()}
function nhOpenAdd(){NHD={mode:'add'};nhDraw();$('#nh-f-temuan')&&$('#nh-f-lokasi').focus()}
function nhClose(){const last=NHD;NHD=null;$('#nh-root').innerHTML='';
  if(last&&last.id)setTimeout(()=>{const r=document.querySelector('tr[data-nh="'+last.id+'"]');if(r)r.focus()},30)}
function nhShell(label,head,body){
  const old=$('#nh-root .drawer'),again=old&&old.getAttribute('aria-label')===label,top=again?$('#nh-root .dr-body').scrollTop:0;
  $('#nh-root').innerHTML='<div class="scrim" id="nh-scrim"></div><aside class="drawer'+(again?' pl-again':'')+'" role="dialog" aria-modal="true" aria-label="'+esc(label)+'">'+head+'<div class="dr-body">'+body+'</div></aside>';
  if(top)$('#nh-root .dr-body').scrollTop=top;
  $('#nh-scrim').onclick=nhClose;$('#nh-close').onclick=nhClose;
}
function nhDraw(){
  if(!NHD)return;
  const tlk=nhTlk();
  if(NHD.mode==='add'){
    nhShell('Tambah NCR','<div class="dr-head"><div class="dr-top"><div class="grow"><h2 class="dr-title">Tambah NCR</h2></div><button class="btn" id="nh-close" type="button">Tutup</button></div><p class="nh-note" style="padding-bottom:12px">'+(tlk?'Isi Detail of Non-Conformance. Gambar deskripsi, gambar referensi, dan reference photo diunggah setelah NCR disimpan.':'Isi halaman NCR. Gambar referensi dan dokumentasi temuan diunggah setelah NCR disimpan.')+'</p></div>',
      '<section class="nh-sec">'+(tlk?nhTlkNcrForm(null):nhNcrForm(null))+'</section>');
    if(tlk)nhTlkWireNcrForm(null);else nhWireNcrForm(null);return}
  const i=nhGet(NHD.id);if(!i){nhClose();return}
  const tabs=tlk?[['ncr','Detail (Issuer)'],['resp','Analysis (Recipient)'],['co','Close-out & Verification'],['closing','Bukti Closing & Status'],['log','Riwayat']]:[['ncr','Halaman NCR'],['resp','Response NCR'],['closing','Bukti Closing & Status'],['log','Riwayat']];
  // Tambak Lorok: NCR yang juga punya catatan CRS (komentar Owner & balasan EPC per step) bisa langsung dibuka
  const crs=tlk&&typeof DB!=='undefined'?DB.find(n=>String(n.ncrNo||'').toUpperCase()===String(i.noDok||'').toUpperCase()):null;
  const head='<div class="dr-head"><div class="dr-top"><div class="grow"><div class="eyebrow">'+esc(nhLabel(i))+(tlk?' · '+esc(i.disiplin||''):' · '+esc(i.noDok||''))+'</div><h2 class="dr-title">'+esc(i.judul||nhNum(nhLines(i.temuan)[0]||''))+'</h2></div>'+nhPill(i.status)+
    '<div class="dr-actions">'+(crs?'<button class="btn" id="nh-crs" type="button">Buka CRS</button>':'')+'<button class="btn volt" id="nh-exp1" type="button">Export PDF</button>'+(nhCan.del()?'<button class="btn" id="nh-del" type="button">Hapus</button>':'')+'<button class="btn" id="nh-close" type="button">Tutup</button></div></div>'+
    '<div class="dr-tabs" role="tablist">'+tabs.map(([k,l])=>'<button class="dr-tab" role="tab" type="button" data-nhtab="'+k+'" aria-selected="'+(NHD.tab===k)+'">'+l+'</button>').join('')+'</div></div>';
  let body='';
  if(tlk&&['ncr','resp','co'].includes(NHD.tab))body=nhTlkBody(i);
  else if(NHD.tab==='ncr')body=NHD.edit==='ncr'?'<section class="nh-sec"><h3>Edit halaman NCR</h3>'+(nhApprN(i.appr)?'<p class="nh-warn">Menyimpan perubahan isi akan melepas stempel APPROVED di halaman NCR.</p>':'')+nhNcrForm(i)+'</section>':nhNcrPaper(i);
  else if(NHD.tab==='resp')body=NHD.edit==='resp'?'<section class="nh-sec"><h3>Isi Response NCR</h3>'+(nhApprN(i.respon&&i.respon.appr)?'<p class="nh-warn">Menyimpan perubahan isi akan melepas stempel APPROVED di Response NCR.</p>':'')+nhRespForm(i)+'</section>':nhRespPaper(i);
  else if(NHD.tab==='closing')body=nhClosingTab(i);
  else body=nhLogTab(i);
  nhShell(nhLabel(i),head,body);
  document.querySelectorAll('#nh-root [data-nhtab]').forEach(b=>b.onclick=()=>{NHD.tab=b.dataset.nhtab;NHD.edit=null;NHD.sign=null;nhDraw();$('#nh-root .dr-body').scrollTop=0});
  $('#nh-exp1').onclick=e=>nhExport([i],e.currentTarget);
  if($('#nh-del'))$('#nh-del').onclick=()=>nhDelete(i);
  if(crs)$('#nh-crs').onclick=()=>{nhClose();switchView('dash');openDrawer(crs.id)};
  if(tlk)nhTlkWire(i);
  else{if(NHD.edit==='ncr')nhWireNcrForm(i);if(NHD.edit==='resp')nhWireRespForm(i)}
  nhWireCommon(i);
  nhFitKop();
}

/* ----- Kop dan bagian dokumen ----- */
// Rasio lebar:tinggi tiap logo (file di public/ncrh)
const NH_ASPECT={ik:1601/2000,ip:1814/387,hk:1750/1045,ip2:883/192,te:548/126};
// Logo memanjang: tinggi logo sebagai bagian dari tinggi kop [kop 3 baris, kop 2 baris]
const NH_WIDE={ip:[.5,.63],ip2:[.55,.55],te:[.55,.55]};
// Skala dasar kedua logo per halaman (dari ukuran penuh di bawah): halaman NCR 79% (sebelumnya tampil 93%, dikurangi 15%),
// Response NCR 90% (sebelumnya 100%, dikurangi 10%)
const NH_LOGO_SKALA={3:.79,2:.9};
// Penyesuaian per logo di atas skala halaman: logo PT Indra Karya 15% lebih besar (tidak melebihi tinggi kop)
const NH_LOGO_EKSTRA={ik:1.15,ip2:1.3,te:1.3};
// Kolom logo kiri dan kanan dibuat sama lebar supaya tulisan kop tepat di tengah. Bila kolom tengah jadi terlalu sempit
// untuk tulisannya, kedua logo di kop itu diperkecil dengan persentase yang sama. Tinggi logo: PLN 50% kop (halaman NCR)
// atau 63% (Response NCR), logo lain penuh setinggi kop. Di layar HP logo tersusun di atas judul, jadi aturan ini tidak dipakai.
function nhFitKop(){document.querySelectorAll('#nh-root .nh-kop').forEach(k=>{
  const lg=[...k.querySelectorAll('.lg')],imgs=lg.map(d=>d.querySelector('img'));
  if(matchMedia('(max-width:760px)').matches){k.style.gridTemplateColumns='';lg.forEach(d=>d.style.width='');imgs.forEach(i=>{i.style.top=i.style.bottom=i.style.height=''});return}
  const H=k.clientHeight,pad=6,r2=k.classList.contains('r2'),base=NH_LOGO_SKALA[r2?2:3];
  const spec=lg.map(d=>{const key=(d.className.match(/lg-(\w+)/)||[])[1];return {a:NH_ASPECT[key]||1,h:Math.min(H-pad*2,(NH_WIDE[key]?H*NH_WIDE[key][r2?1:0]:H-pad*2)*base*(NH_LOGO_EKSTRA[key]||1))}});
  const need=Math.max(...[...k.querySelectorAll('.mid div')].map(d=>{const r=document.createRange();r.selectNodeContents(d);return r.getBoundingClientRect().width}))+24;
  const total=k.clientWidth-3;
  let side=Math.max(...spec.map(s=>s.a*s.h))+pad*2,f=1;
  if(total-2*side<need){f=Math.max(.3,((total-need)/2-pad*2)/(side-pad*2));side=(side-pad*2)*f+pad*2}
  k.style.gridTemplateColumns=side+'px minmax(0,1fr) '+side+'px';k.dataset.skala=Math.round(f*base*100);
  lg.forEach((d,ix)=>{d.style.width=side+'px';const ih=spec[ix].h*f;Object.assign(imgs[ix].style,{top:(H-ih)/2+'px',bottom:'auto',height:ih+'px'})});
})}
window.addEventListener('resize',()=>{if(NHD)nhFitKop()});
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{if(NHD)nhFitKop()});
const nhLg=l=>'<div class="lg lg-'+(Object.keys(NH_LOGO).find(k=>NH_LOGO[k]===l[0])||'x')+'"><img src="'+l[0]+'" alt="Logo '+esc(l[1])+'"></div>';
const nhKop=(left,right,rows,flat)=>'<div class="nh-kop r'+rows.length+(flat?' flat':'')+'">'+nhLg(left)+'<div class="mid" style="--r:'+rows.length+'">'+rows.map(r=>'<div'+(r[1]?' class="sm"':'')+'>'+esc(r[0])+'</div>').join('')+'</div>'+nhLg(right)+'</div>';
const nhCell=(title,inner,full)=>'<div class="c'+(full?' full':'')+'"><h4>'+esc(title)+'</h4>'+inner+'</div>';
function nhTlHtml(tl){tl=tl||{};const b=v=>'<b aria-hidden="true">'+(v?'✓':'')+'</b>';
  return '<div class="nh-tl">'+[['perbaikan','Perbaikan'],['penggantian','Penggantian'],['bongkar','Bongkar']].map(([k,l])=>'<span>'+b(tl[k])+(tl[k]?'<strong>'+l+'</strong>':l)+'<span class="sr-only">'+(tl[k]?' (dipilih)':'')+'</span></span>').join('')+
    '<span>'+b(tl.other)+'Other...'+(tl.other&&tl.other!=='Other...'?' '+esc(tl.other):'')+'</span></div>'}
function nhGallery(i,kind,emptyTxt){const fs=nhFiles(i,kind),can=nhCan.kind(kind);
  const items=fs.map((f,ix)=>{const cap=f.caption||(kind==='closing'?'':'Gb '+(ix+1)+'.');
    const media=nhIsPdf(f)?nhPdfCard(f,cap||f.name):'<img src="'+nhSrc(f)+'" alt="'+esc(cap||f.name)+'" loading="lazy" data-zoom="'+nhSrc(f)+'">';
    return '<figure>'+media+(can?'<div class="cap"><input class="field" data-cap="'+esc(f.id)+'" value="'+esc(f.caption)+'" placeholder="Keterangan, mis. Gb '+(ix+1)+'. Beton keropos" aria-label="Keterangan '+esc(f.name)+'"><button class="btn" type="button" data-capsave="'+esc(f.id)+'">Simpan</button></div><button class="rm" type="button" data-rm="'+esc(f.id)+'" aria-label="Hapus '+esc(f.name)+'">Hapus</button>':'<figcaption>'+esc(cap)+'</figcaption>')+'</figure>'}).join('');
  return (fs.length?'<div class="nh-gal">'+items+'</div>':(can?'':'<div class="nh-none">'+emptyTxt+'</div>'))+nhUploader(i,kind)}
function nhUploader(i,kind){const k=nhK()[kind];if(!nhCan.kind(kind))return '';const n=nhFiles(i,kind).length,rest=k.max-n;
  const types=k.types.map(t=>t.toUpperCase()).join(', ');
  if(rest<=0)return '<p class="nh-note" style="padding:0 12px 12px">Sudah '+k.max+' file (batas maksimal). Hapus salah satu untuk menambah.</p>';
  return '<div class="pl-up" style="padding:0 12px 12px"><input type="file" id="nh-up-'+kind+'" data-up="'+kind+'" multiple accept="'+k.types.map(t=>'.'+t).join(',')+(k.types.includes('jpg')?',.jpeg':'')+'"><label for="nh-up-'+kind+'">+ Unggah '+esc(k.label.toLowerCase())+'</label><span class="muted pl-hint">'+types+', maks '+k.size+' MB per file. Bisa pilih beberapa sekaligus, sisa '+rest+' dari '+k.max+'.</span></div>'}
// Kolom tanda tangan. jab = true: jabatan diisi sendiri oleh pengguna dan tampil di bawah nama (format Tambak Lorok);
// teks co menjadi jabatan bawaan bila belum diisi.
function nhSign(i,key,role,co,a,jab){a=a||{};const can=nhCan.appr(key),open=NHD.sign===key;
  return '<div><span class="r">'+esc(role)+'</span>'+(jab?'':'<span class="co">'+esc(co)+'</span>')+'<div class="slot">'+(a.ok?'<span class="nh-stamp" role="img" aria-label="Stempel approved '+esc(fmtDate(a.at))+'"><b>APPROVED</b><small>'+esc(fmtDate(a.at))+'</small></span>':'')+'</div>'+
    '<span class="nm'+(a.nama?'':' empty')+'">'+esc(a.nama||'Nama belum diisi')+'</span>'+(jab?'<span class="jb">'+esc(a.jabatan||co||'')+'</span>':'')+
    (can?(open?'<form data-signform="'+key+'"><input class="field" name="nama" value="'+esc(a.nama||'')+'" placeholder="Ketik nama penanda tangan" aria-label="Nama penanda tangan '+esc(co||role)+'" maxlength="120">'+
      (jab?'<input class="field" name="jabatan" value="'+esc(a.jabatan||co||'')+'" placeholder="Jabatan" aria-label="Jabatan penanda tangan" maxlength="120">':'')+'<label class="ck"><input type="checkbox" name="ok"'+(a.ok?' checked':'')+'> Beri stempel APPROVED</label><div class="nh-actions"><button class="btn primary" type="submit">Simpan</button><button class="btn" type="button" data-signcancel>Batal</button></div></form>'
      :'<button class="btn sm" type="button" data-sign="'+key+'" style="margin-top:6px">'+(a.nama||a.ok?'Ubah approval':'Isi approval')+'</button>'):'')+'</div>'}

function nhNcrPaper(i){
  const refImgs=nhFiles(i,'ref').length||nhCan.kind('ref');
  return (nhCan.ncr()?'<div class="nh-bar"><p class="nh-note grow"></p><button class="btn primary" type="button" id="nh-edit-ncr">Edit halaman NCR</button></div>':'')+
  '<div class="nh-paper">'+nhKop([NH_LOGO.ik,'PT Indra Karya'],[NH_LOGO.ip,'PT PLN Indonesia Power'],[['NON CONFORMANCE REPORT (NCR)'],[NH_PROJ],['No. Dokumen : '+(i.noDok||'-'),1]])+
  '<div class="nh-tb">'+nhCell('Tanggal :',nhV(esc(fmtDate(i.tanggal))))+nhCell('Lokasi :',nhV(esc(i.lokasi)))+
    nhCell('Temuan Ketidaksesuaian :',nhV(nhListHtml(i.temuan)))+nhCell('Referensi :',nhV(nhListHtml(i.referensi),'Tidak ada referensi tertulis'))+
    (refImgs?nhCell('Gambar Referensi :',nhGallery(i,'ref','Tidak ada gambar referensi'),1):'')+
    nhCell('Dokumentasi Temuan :',nhGallery(i,'doc','Belum ada dokumentasi temuan'),1)+
    nhCell('Dampak Ketidaksesuaian :',nhV(nhListHtml(i.dampak)))+nhCell('Tindaklanjut :',nhTlHtml(i.tl))+'</div>'+
  '<div class="nh-sign" style="--n:2">'+nhSign(i,'ncr.konsultan','Konsultan Supervisi',NH_CO.konsultan,i.appr&&i.appr.konsultan)+nhSign(i,'ncr.owner','Pemilik Proyek',NH_CO.owner,i.appr&&i.appr.owner)+'</div></div>'}
function nhRespPaper(i){const r=i.respon||{};
  return (nhCan.resp()?'<div class="nh-bar"><p class="nh-note grow">Response NCR diisi oleh kontraktor. Setelah diisi, status NCR otomatis menjadi On Progress.</p><button class="btn primary" type="button" id="nh-edit-resp">'+(nhResp(i)?'Edit Response NCR':'Isi Response NCR')+'</button></div>':
    (nhResp(i)?'':'<p class="nh-warn">Kontraktor belum mengisi Response NCR.</p>'))+
  '<div class="nh-paper">'+nhKop([NH_LOGO.ip,'PT PLN Indonesia Power'],[NH_LOGO.hk,'PT Hutama Karya'],[['RESPONSE NCR'],[NH_PROJ]])+
  '<div class="nh-tb">'+nhCell('Nomor Referensi Dokumen NCR :',nhV(esc(i.noDok)))+nhCell('Nomor Dokumen :',nhV(esc(r.noDok)))+
    nhCell('Tanggal Dokumen :',nhV(esc(r.tanggal?fmtDate(r.tanggal):'')))+nhCell('Penanggung Jawab :',nhV(esc(r.pj)))+
    nhCell('Analisa Penyebab :',nhV(esc(r.analisa||''))+(nhFiles(i,'analisa').length||nhCan.kind('analisa')?nhGallery(i,'analisa',''):''),1)+
    nhCell('Tindak Lanjut Ketidaksesuaian :',nhTlHtml(r.tl))+
    nhCell('Rencana Tindak Lanjut :','<div class="nh-rencana"><span>Nama Sub Kontraktor : <b>'+esc(r.subkon||'-')+'</b></span><span>Tanggal Mulai : <b>'+esc(r.mulai?fmtDate(r.mulai):'-')+'</b></span><span>Tanggal Selesai : <b>'+esc(r.selesai?fmtDate(r.selesai):'-')+'</b></span></div>')+'</div>'+
  '<div class="nh-sign" style="--n:3">'+nhSign(i,'respon.kontraktor','Diajukan Oleh',r.kontraktor||'Kontraktor',r.appr&&r.appr.kontraktor)+nhSign(i,'respon.konsultan','Disetujui Oleh',NH_CO.konsultan,r.appr&&r.appr.konsultan)+nhSign(i,'respon.owner','Diketahui',NH_CO.owner,r.appr&&r.appr.owner)+'</div></div>'}
function nhClosingTab(i){const fs=nhFiles(i,'closing'),can=nhCan.kind('closing');
  return '<section class="nh-sec"><h3>Dokumen bukti closing dari kontraktor</h3>'+(can?'<p class="nh-note">Dokumen ini ikut digabung saat export PDF.</p>':'')+
    (fs.length?'<div class="nh-closing">'+fs.map(f=>'<div class="row">'+nhPdfCard(f)+(can?'<button class="btn" type="button" data-rm="'+esc(f.id)+'">Hapus</button>':'')+'</div>').join('')+'</div>':'<p class="nh-warn">Belum ada dokumen bukti closing.</p>')+
    nhUploader(i,'closing').replace('padding:0 12px 12px','padding:0')+'</section>'+
  '<section class="nh-sec"><h3>Status NCR</h3><p class="nh-note">Status sekarang '+nhPill(i.status)+(i.statusBy?' · diubah '+esc(i.statusBy)+(i.statusAt?' pada '+esc(fmtDate(i.statusAt.slice(0,10))):''):'')+(i.statusNote?'<br>Catatan: '+esc(i.statusNote):'')+'</p>'+
    (nhCan.status()?'<div class="nh-form"><label class="f">Ubah status<select class="field" id="nh-st">'+Object.entries(NH_ST).map(([k,l])=>'<option value="'+k+'"'+(k===i.status?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
      '<label class="f span2">Alasan <span class="hint" id="nh-why-l">(wajib saat status dimundurkan, misalnya Closed ke On Progress)</span><textarea class="field" id="nh-why" maxlength="1000"></textarea></label>'+
      '<div class="span2 nh-actions"><button class="btn primary" type="button" id="nh-st-save">Simpan status</button></div></div><p class="nh-note">Closed hanya bisa dipilih bila sudah ada dokumen bukti closing.</p>'
      :'<p class="nh-note">Status otomatis menjadi On Progress setelah Anda mengisi '+(nhTlk()?'Analysis':'Response NCR')+' atau mengunggah bukti closing. Status Closed ditetapkan oleh owner.</p>')+'</section>'}
function nhLogTab(i){const l=NH_LOG.filter(x=>x.ncr_id===i.id);
  return '<section class="nh-sec"><h3>Riwayat aktivitas</h3>'+(l.length?'<div class="nh-log">'+l.map(x=>'<div>'+esc(x.what)+'<small>'+esc(x.who)+' · '+esc(new Date(x.at).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'}))+'</small></div>').join('')+'</div>':'<p class="nh-note">Belum ada riwayat.</p>')+'</section>'}

/* ----- Form ----- */
const nhTlForm=(p,tl)=>{tl=tl||{};return '<div class="tlbox">'+[['perbaikan','Perbaikan'],['penggantian','Penggantian'],['bongkar','Bongkar']].map(([k,l])=>'<label><input type="checkbox" id="'+p+'-'+k+'"'+(tl[k]?' checked':'')+'> '+l+'</label>').join('')+
  '<label style="flex:1;min-width:200px">Other<input class="field" id="'+p+'-other" value="'+esc(tl.other||'')+'" placeholder="Tindak lanjut lain (opsional)" style="flex:1"></label></div>'};
const nhTlRead=p=>({perbaikan:$('#'+p+'-perbaikan').checked,penggantian:$('#'+p+'-penggantian').checked,bongkar:$('#'+p+'-bongkar').checked,other:$('#'+p+'-other').value});
function nhNcrForm(i){const v=i||{seq:(NH||[]).reduce((m,x)=>Math.max(m,x.seq),0)+1,tl:{}};
  return '<div class="nh-form">'+
  '<label class="f">No. urut NCR<input class="field" id="nh-f-seq" type="number" min="1" max="9999" value="'+esc(v.seq)+'"><span class="hint">Tampil sebagai NCR-HSR No.'+nhNo(v)+'</span></label>'+
  '<label class="f">No. Dokumen<input class="field" id="nh-f-nodok" value="'+esc(v.noDok||'')+'" placeholder="NCR.011/SPV-PLTMH.IKA-3/XI/2022" maxlength="300"></label>'+
  '<label class="f span2">Judul singkat<input class="field" id="nh-f-judul" value="'+esc(v.judul||'')+'" placeholder="mis. Pengecoran Beton Pada Dinding Tailrace Sisi Kiri" maxlength="300"></label>'+
  '<label class="f">Tanggal<input class="field" id="nh-f-tgl" type="date" value="'+esc(v.tanggal||'')+'" required></label>'+
  '<label class="f">Lokasi<input class="field" id="nh-f-lokasi" value="'+esc(v.lokasi||'')+'" placeholder="mis. Powerhouse - Tailrace" maxlength="300" required></label>'+
  '<label class="f span2">Temuan ketidaksesuaian <span class="hint">satu poin per baris, nomor dibuat otomatis</span><textarea class="field" id="nh-f-temuan" rows="5" maxlength="8000" required>'+esc(v.temuan||'')+'</textarea></label>'+
  '<label class="f span2">Referensi <span class="hint">ketik di sini; gambar referensi diunggah di halaman NCR</span><textarea class="field" id="nh-f-ref" rows="4" maxlength="8000">'+esc(v.referensi||'')+'</textarea></label>'+
  '<label class="f span2">Dampak ketidaksesuaian<textarea class="field" id="nh-f-dampak" rows="4" maxlength="8000">'+esc(v.dampak||'')+'</textarea></label>'+
  '<div class="f span2"><span style="font-size:13px;font-weight:600;color:var(--ink-2)">Tindaklanjut yang diminta</span>'+nhTlForm('nh-f-tl',v.tl)+'</div>'+
  '<p class="err span2" id="nh-f-err" role="alert"></p><div class="span2 nh-actions"><button class="btn primary" type="button" id="nh-f-save">'+(i?'Simpan halaman NCR':'Simpan NCR')+'</button><button class="btn" type="button" id="nh-f-cancel">Batal</button></div></div>'}
function nhWireNcrForm(i){
  $('#nh-f-cancel').onclick=()=>{if(i){NHD.edit=null;nhDraw()}else nhClose()};
  $('#nh-f-save').onclick=async e=>{const btn=e.currentTarget,err=$('#nh-f-err');err.textContent='';
    const body={seq:$('#nh-f-seq').value,noDok:$('#nh-f-nodok').value,judul:$('#nh-f-judul').value,tanggal:$('#nh-f-tgl').value,lokasi:$('#nh-f-lokasi').value,
      temuan:$('#nh-f-temuan').value,referensi:$('#nh-f-ref').value,dampak:$('#nh-f-dampak').value,tl:nhTlRead('nh-f-tl')};
    nhBusy(btn,true,'Menyimpan...');
    try{const it=i?await call('PUT','/api/ncrh/'+encodeURIComponent(i.id)+'/ncr',body):await call('POST','/api/ncrh',body);
      await nhLoad(true);NHD={mode:'view',id:it.id,tab:'ncr',edit:null,sign:null};nhDraw();toast(i?'Halaman NCR disimpan':'NCR dibuat. Unggah gambar referensi dan dokumentasi temuan di bawah.')}
    catch(x){err.textContent=x.message;nhBusy(btn,false)}};
}
function nhRespForm(i){const r=i.respon||{};
  return '<div class="nh-form">'+
  '<label class="f">Nomor Dokumen response<input class="field" id="nh-r-nodok" value="'+esc(r.noDok||'')+'" placeholder="001/NCR/HK-PLTM-HJR/XI/2022" maxlength="300"></label>'+
  '<label class="f">Tanggal Dokumen<input class="field" id="nh-r-tgl" type="date" value="'+esc(r.tanggal||'')+'"></label>'+
  '<label class="f">Penanggung Jawab<input class="field" id="nh-r-pj" value="'+esc(r.pj||'')+'" maxlength="300"></label>'+
  '<label class="f">Nama kontraktor<input class="field" id="nh-r-kont" value="'+esc(r.kontraktor||'PT. Hutama Karya')+'" maxlength="300"></label>'+
  '<label class="f span2">Analisa penyebab <span class="hint">ketik di sini; gambar analisa diunggah di halaman Response NCR</span><textarea class="field" id="nh-r-analisa" rows="6" maxlength="8000">'+esc(r.analisa||'')+'</textarea></label>'+
  '<div class="f span2"><span style="font-size:13px;font-weight:600;color:var(--ink-2)">Tindak lanjut ketidaksesuaian</span>'+nhTlForm('nh-r-tl',r.tl)+'</div>'+
  '<label class="f span2">Nama Sub Kontraktor<input class="field" id="nh-r-sub" value="'+esc(r.subkon||'')+'" maxlength="300"></label>'+
  '<label class="f">Tanggal Mulai<input class="field" id="nh-r-mulai" type="date" value="'+esc(r.mulai||'')+'"></label>'+
  '<label class="f">Tanggal Selesai<input class="field" id="nh-r-selesai" type="date" value="'+esc(r.selesai||'')+'"></label>'+
  '<p class="err span2" id="nh-r-err" role="alert"></p><div class="span2 nh-actions"><button class="btn primary" type="button" id="nh-r-save">Simpan Response NCR</button><button class="btn" type="button" id="nh-r-cancel">Batal</button></div></div>'}
function nhWireRespForm(i){
  $('#nh-r-cancel').onclick=()=>{NHD.edit=null;nhDraw()};
  $('#nh-r-save').onclick=async e=>{const btn=e.currentTarget,err=$('#nh-r-err');err.textContent='';
    const body={noDok:$('#nh-r-nodok').value,tanggal:$('#nh-r-tgl').value,pj:$('#nh-r-pj').value,kontraktor:$('#nh-r-kont').value,analisa:$('#nh-r-analisa').value,
      tl:nhTlRead('nh-r-tl'),subkon:$('#nh-r-sub').value,mulai:$('#nh-r-mulai').value,selesai:$('#nh-r-selesai').value};
    nhBusy(btn,true,'Menyimpan...');
    try{await call('PUT','/api/ncrh/'+encodeURIComponent(i.id)+'/respon',body);NHD.edit=null;await nhLoad(true);toast('Response NCR disimpan')}
    catch(x){err.textContent=x.message;nhBusy(btn,false)}};
}
function nhBusy(btn,on,label){if(!btn)return;btn.disabled=on;if(on){btn.dataset.l=btn.textContent;btn.textContent=label}else if(btn.dataset.l)btn.textContent=btn.dataset.l}

/* ----- Aksi umum di drawer: unggah, keterangan, hapus file, approval, status ----- */
function nhWireCommon(i){
  const q=s=>document.querySelectorAll('#nh-root '+s);
  if($('#nh-edit-ncr'))$('#nh-edit-ncr').onclick=()=>{NHD.edit='ncr';nhDraw();$('#nh-f-nodok').focus()};
  if($('#nh-edit-resp'))$('#nh-edit-resp').onclick=()=>{NHD.edit='resp';nhDraw();$('#nh-r-nodok').focus()};
  q('[data-up]').forEach(inp=>inp.onchange=()=>{const files=[...inp.files];inp.value='';if(files.length)nhUpload(i,inp.dataset.up,files)});
  q('[data-capsave]').forEach(b=>b.onclick=async()=>{const fid=b.dataset.capsave,inp=document.querySelector('#nh-root [data-cap="'+fid+'"]');nhBusy(b,true,'...');
    try{await call('PUT','/api/ncrh-file/'+encodeURIComponent(fid),{caption:inp.value});await nhLoad(true);toast('Keterangan disimpan')}catch(e){toast(e.message);nhBusy(b,false)}});
  q('[data-cap]').forEach(inp=>inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();const b=document.querySelector('#nh-root [data-capsave="'+inp.dataset.cap+'"]');if(b)b.click()}});
  q('[data-rm]').forEach(b=>b.onclick=async()=>{const f=(i.files||[]).find(x=>x.id===b.dataset.rm);if(!f||!confirm('Hapus '+f.name+'?'))return;nhBusy(b,true,'...');
    try{await call('DELETE','/api/ncrh-file/'+encodeURIComponent(f.id));await nhLoad(true);toast('File dihapus')}catch(e){toast(e.message);nhBusy(b,false)}});
  q('[data-zoom]').forEach(img=>img.onclick=()=>{const z=document.createElement('div');z.className='nh-zoom';z.innerHTML='<img src="'+img.dataset.zoom+'" alt="'+esc(img.alt)+'">';z.onclick=()=>z.remove();document.body.appendChild(z)});
  q('[data-sign]').forEach(b=>b.onclick=()=>{NHD.sign=b.dataset.sign;nhDraw();const f=document.querySelector('#nh-root [data-signform] input[name=nama]');if(f)f.focus()});
  q('[data-signcancel]').forEach(b=>b.onclick=()=>{NHD.sign=null;nhDraw()});
  q('[data-signform]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const btn=f.querySelector('[type=submit]');nhBusy(btn,true,'Menyimpan...');
    try{await call('PUT','/api/ncrh/'+encodeURIComponent(i.id)+'/approval',{key:f.dataset.signform,nama:f.nama.value,ok:f.ok.checked,...(f.jabatan?{jabatan:f.jabatan.value}:{})});NHD.sign=null;await nhLoad(true);toast(f.ok.checked?'Stempel APPROVED diberikan':'Approval disimpan')}
    catch(x){toast(x.message);nhBusy(btn,false)}});
  if($('#nh-st')){const hint=()=>{const r={O:0,P:1,C:2},back=r[$('#nh-st').value]<r[i.status];$('#nh-why-l').textContent=back?'(wajib, minimal 5 karakter)':'(opsional)';$('#nh-st-save').disabled=$('#nh-st').value===i.status};
    $('#nh-st').onchange=hint;hint();
    $('#nh-st-save').onclick=async e=>{const btn=e.currentTarget;nhBusy(btn,true,'Menyimpan...');
      try{await call('PUT','/api/ncrh/'+encodeURIComponent(i.id)+'/status',{status:$('#nh-st').value,alasan:$('#nh-why').value});await nhLoad(true);toast('Status NCR disimpan')}catch(x){toast(x.message);nhBusy(btn,false)}}}
}
async function nhImgSize(file){try{const b=await createImageBitmap(file);const r={w:b.width,h:b.height};b.close&&b.close();return r}catch(e){return {w:0,h:0}}}
async function nhUpload(i,kind,files){const k=nhK()[kind],rest=k.max-nhFiles(i,kind).length;
  if(files.length>rest){toast(k.label+': sisa '+rest+' file lagi (maks '+k.max+'). Pilih lebih sedikit file.');return}
  for(const f of files){const ext=(f.name.split('.').pop()||'').toLowerCase().replace('jpeg','jpg');
    if(!k.types.includes(ext)){toast(f.name+': harus '+k.types.map(t=>t.toUpperCase()).join(', ')+'.');return}
    if(f.size>k.size*1048576){toast(f.name+' terlalu besar ('+fmtSize(f.size)+'). Maksimal '+k.size+' MB.');return}}
  let ok=0;
  for(const f of files){toast('Mengunggah '+(ok+1)+' dari '+files.length+': '+f.name);
    const ext=(f.name.split('.').pop()||'').toLowerCase(),mime=NH_MIME[ext],sz=mime.startsWith('image/')?await nhImgSize(f):{w:0,h:0};
    const u='/api/ncrh/'+encodeURIComponent(i.id)+'/file?kind='+kind+'&name='+encodeURIComponent(f.name)+'&w='+sz.w+'&h='+sz.h;
    const r=await fetch(u,{method:'POST',headers:{'content-type':mime},body:f});const d=await r.json().catch(()=>({}));
    if(r.status===401){location.href='/login';return}
    if(!r.ok){toast(f.name+': '+(d.error||'gagal diunggah'));break}ok++}
  await nhLoad(true);if(ok===files.length)toast(ok+' file diunggah')}
async function nhDelete(i){if(!confirm('Hapus '+nhLabel(i)+' beserta semua lampirannya? Tindakan ini tidak bisa dibatalkan.'))return;
  try{await call('DELETE','/api/ncrh/'+encodeURIComponent(i.id));NHD=null;$('#nh-root').innerHTML='';await nhLoad(true);toast(nhLabel(i)+' dihapus')}catch(e){toast(e.message)}}

/* ====== EXPORT PDF ======
   Satu NCR = halaman NCR (+lampiran PDF dokumentasi temuan), halaman Response NCR, lalu dokumen bukti closing digabung apa adanya.
   Export semua = seluruh NCR berurutan dalam satu file. */
function nhLib(){return window.PDFLib?Promise.resolve(window.PDFLib):new Promise((ok,no)=>{const s=document.createElement('script');s.src='/vendor/pdf-lib.min.js';s.onload=()=>ok(window.PDFLib);s.onerror=()=>no(new Error('Pustaka PDF gagal dimuat.'));document.head.appendChild(s)})}
// Gambar diperkecil (maks 1600 px) dan dijadikan JPEG supaya ukuran PDF wajar; logo dipotong tepi putihnya dan disimpan PNG
async function nhCanvasImg(url,{max=1600,trim=false}={}){
  const r=await fetch(url);if(!r.ok)throw new Error('Gambar gagal dimuat');const bmp=await createImageBitmap(await r.blob());
  let sx=0,sy=0,sw=bmp.width,sh=bmp.height;
  if(trim){const c=document.createElement('canvas');c.width=sw;c.height=sh;const x=c.getContext('2d');x.drawImage(bmp,0,0);const d=x.getImageData(0,0,sw,sh).data;let x0=sw,y0=sh,x1=-1,y1=-1;
    for(let y=0;y<sh;y++)for(let xx=0;xx<sw;xx++){const o=(y*sw+xx)*4;if(d[o+3]>20&&(d[o]<235||d[o+1]<235||d[o+2]<235)){if(xx<x0)x0=xx;if(xx>x1)x1=xx;if(y<y0)y0=y;if(y>y1)y1=y}}
    if(x1>x0&&y1>y0){sx=x0;sy=y0;sw=x1-x0+1;sh=y1-y0+1}}
  const s=Math.min(1,max/Math.max(sw,sh)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(sw*s));c.height=Math.max(1,Math.round(sh*s));
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(bmp,sx,sy,sw,sh,0,0,c.width,c.height);bmp.close&&bmp.close();
  const blob=await new Promise(ok=>c.toBlob(ok,trim?'image/png':'image/jpeg',.85));return {bytes:new Uint8Array(await blob.arrayBuffer()),png:trim,w:c.width,h:c.height}}
async function nhPdfBuild(items,prog){
  const L=await nhLib(),{PDFDocument,StandardFonts,rgb,degrees}=L;
  const pdf=await PDFDocument.create();pdf.setTitle(items.length===1?nhLabel(items[0])+' '+(items[0].judul||''):(nhTlk()?'NCR PLTGU Tambak Lorok':'NCR PLTM Harjosari'));pdf.setCreator('Dashboard Monitoring Evaluasi Konstruksi');
  const F=await pdf.embedFont(StandardFonts.Helvetica),FB=await pdf.embedFont(StandardFonts.HelveticaBold);
  const emb=async im=>({img:im.png?await pdf.embedPng(im.bytes):await pdf.embedJpg(im.bytes),w:im.w,h:im.h});
  const logo={ik:await emb(await nhCanvasImg(NH_LOGO.ik,{max:600,trim:true})),ip:await emb(await nhCanvasImg(NH_LOGO.ip,{max:900,trim:true})),hk:await emb(await nhCanvasImg(NH_LOGO.hk,{max:600,trim:true}))};
  if(nhTlk()){logo.ip2=await emb(await nhCanvasImg(NH_LOGO.ip2,{max:900,trim:true}));logo.te=await emb(await nhCanvasImg(NH_LOGO.te,{max:900,trim:true}))}
  Object.keys(logo).forEach(k=>logo[k].key=k);
  const W=595.28,H=841.89,M=34,CW=W-2*M,BLACK=rgb(0,0,0),BLUE=rgb(.863,.933,.961),RED=rgb(.70,.15,.12),GREY=rgb(.45,.5,.52);
  const S={page:null,y:0,cont:''};
  // Huruf yang tidak ada di font standar PDF diganti tanda tanya, supaya export tidak gagal
  const okCh={};const clean=(t,f)=>String(t??'').replace(/\r/g,'').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/≤/g,'<=').replace(/≥/g,'>=').replace(/\t/g,' ')
    .split('').map(ch=>{if(ch==='\n')return ch;const k=ch;if(okCh[k]==null){try{f.widthOfTextAtSize(ch,10);okCh[k]=true}catch(e){okCh[k]=false}}return okCh[k]?ch:'?'}).join('');
  const tw=(t,f,s)=>f.widthOfTextAtSize(t,s);
  function wrap(t,f,s,w){const out=[];clean(t,f).split('\n').forEach(par=>{let line='';par.split(/\s+/).filter(Boolean).forEach(word=>{
      while(tw(word,f,s)>w){let n=word.length;while(n>1&&tw(word.slice(0,n),f,s)>w)n--;if(line){out.push(line);line=''}out.push(word.slice(0,n));word=word.slice(n)}
      const cand=line?line+' '+word:word;if(tw(cand,f,s)<=w)line=cand;else{out.push(line);line=word}});out.push(line)});
    while(out.length&&out[out.length-1]==='')out.pop();return out}
  function newPage(){S.page=pdf.addPage([W,H]);S.y=H-M;if(S.cont){S.page.drawText(clean(S.cont,F),{x:M,y:S.y-8,size:8,font:F,color:GREY});S.y-=16}}
  const box=(x,yTop,w,h,fill)=>S.page.drawRectangle({x,y:yTop-h,width:w,height:h,borderColor:BLACK,borderWidth:.9,color:fill||undefined});
  const text=(t,x,y,s,f,c)=>S.page.drawText(clean(t,f),{x,y,size:s,font:f,color:c||BLACK});
  const ctext=(t,cx,y,s,f,c)=>{t=clean(t,f);S.page.drawText(t,{x:cx-tw(t,f,s)/2,y,size:s,font:f,color:c||BLACK})};
  const ensure=h=>{if(S.y-h<M)newPage()};
  function drawImg(im,x,yTop,w,h){const s=Math.min(w/im.w,h/im.h),dw=im.w*s,dh=im.h*s;S.page.drawImage(im.img,{x:x+(w-dw)/2,y:yTop-h+(h-dh)/2,width:dw,height:dh})}
  // Sama dengan nhFitKop di layar: kolom logo kiri dan kanan sama lebar supaya tulisan kop tepat di tengah; bila kolom tengah
  // terlalu sempit, kedua logo diperkecil dengan persentase yang sama. PLN 50% kop (halaman NCR) / 63% (Response NCR),
  // logo lain penuh setinggi kop.
  function kop(left,right,rows){const h=rows.length===3?66:56,pad=4,ih=h-pad*2,tall=im=>Math.min(ih,(im.w/im.h>3?h*(rows.length===2?.63:.5):ih)*NH_LOGO_SKALA[rows.length]*(NH_LOGO_EKSTRA[im.key]||1));ensure(h+8);const y=S.y;
    const txt=rows.map(r=>{const f=r[1]?F:FB,s=r[1]?9.5:11,t=clean(r[0],f);return {t,f,s,w:tw(t,f,s)}}),need=Math.max(...txt.map(x=>x.w))+12;
    let side=Math.max(...[left,right].map(im=>im.w/im.h*tall(im)))+pad*2,k=1;
    if(CW-2*side<need){k=Math.max(.3,((CW-need)/2-pad*2)/(side-pad*2));side=(side-pad*2)*k+pad*2}
    box(M,y,CW,h);S.page.drawLine({start:{x:M+side,y},end:{x:M+side,y:y-h},thickness:.9,color:BLACK});S.page.drawLine({start:{x:M+CW-side,y},end:{x:M+CW-side,y:y-h},thickness:.9,color:BLACK});
    [[left,M+pad],[right,M+CW-side+pad]].forEach(([im,x])=>{const th=tall(im)*k;drawImg(im,x,y-(h-th)/2,side-pad*2,th)});
    const rh=h/rows.length,mx=M+side,mw=CW-2*side;txt.forEach((x,ix)=>{if(ix)S.page.drawLine({start:{x:mx,y:y-rh*ix},end:{x:mx+mw,y:y-rh*ix},thickness:.9,color:BLACK});
      const s=Math.max(6.5,Math.min(x.s,(mw-10)/tw(x.t,x.f,1)));ctext(x.t,mx+mw/2,y-rh*ix-rh/2-s*.35,s,x.f)});S.y=y-h-10}
  // Kop tanpa kotak (format Tambak Lorok): logo kiri dan kanan sama lebar, judul di tengah, garis di bawah
  function kopFlat(left,right,rows){const h=62,lh=h*.6;ensure(h+12);const y=S.y;
    // Logo tidak boleh menutupi judul: lebar kolom logo dibatasi oleh sisa ruang di kiri-kanan judul (kedua logo sama lebar)
    const need=Math.max(...rows.map(r=>tw(clean(r[0],r[1]?F:FB),r[1]?F:FB,r[2]||(r[1]?8.5:11.5))))+24;
    const side=Math.min(Math.max(...[left,right].map(im=>im.w/im.h*lh)),(CW-need)/2);[[left,M],[right,M+CW-side]].forEach(([im,x])=>drawImg(im,x,y-(h-lh)/2,side,lh));
    let ty=y-12;rows.forEach(r=>{const f=r[1]?F:FB,s=r[2]||(r[1]?8.5:11.5);ctext(r[0],M+CW/2,ty,s,f);ty-=s+5});
    S.page.drawLine({start:{x:M,y:y-h},end:{x:M+CW,y:y-h},thickness:.9,color:BLACK});S.y=y-h-12}
  // Isi sel = daftar baris {t, x (indent), f, num, chk}
  const LH=12.5,PAD=5,FS=9.8;
  function linesText(t,w,{list=false,f=F}={}){if(!String(t||'').trim())return [];
    if(list){const out=[];nhItems(t).forEach(it=>{if(it.num)wrap(it.t,f,FS,w-16).forEach((x,j)=>out.push({t:x,x:16,f,num:j?'':it.num}));else wrap(it.t,f,FS,w).forEach(x=>out.push({t:x,x:0,f}))});return out}
    return wrap(t,f,FS,w).map(x=>({t:x,x:0,f}))}
  function linesTl(tl,w){tl=tl||{};const out=[];[['perbaikan','Perbaikan'],['penggantian','Penggantian'],['bongkar','Bongkar']].forEach(([k,l])=>out.push({t:l,x:16,f:tl[k]?FB:F,chk:!!tl[k]}),{});
    const o=tl.other&&tl.other!=='Other...'?'Other... '+tl.other:'Other...';wrap(o,F,FS,w-16).forEach((x,j)=>out.push({t:x,x:16,f:F,chk:j?null:!!tl.other}));
    return out.flatMap(l=>[l,{t:'',x:0,f:F,gap:true}]).slice(0,-1)}
  function drawLines(ls,x,yTop){ls.forEach((l,ix)=>{const by=yTop-PAD-LH*(ix+1)+3;if(l.num)text(l.num,x+PAD,by,FS,F);
    if(l.chk!=null&&l.chk!==undefined){S.page.drawRectangle({x:x+PAD,y:by-1,width:8,height:8,borderColor:BLACK,borderWidth:.8});if(l.chk){S.page.drawLine({start:{x:x+PAD+1.5,y:by+3},end:{x:x+PAD+3.5,y:by+.5},thickness:1.2,color:BLACK});S.page.drawLine({start:{x:x+PAD+3.5,y:by+.5},end:{x:x+PAD+7.5,y:by+7},thickness:1.2,color:BLACK})}}
    if(l.t)text(l.t,x+PAD+l.x,by,FS,l.f)})}
  function headRow(cols){const h=17;ensure(h+LH*2+PAD*2);cols.forEach(c=>{box(c.x,S.y,c.w,h,BLUE);text(c.title,c.x+PAD,S.y-12,10,FB)});S.y-=h}
  // Baris isi yang bisa terpotong ke halaman berikutnya bila terlalu panjang
  function valRow(cols,minH=LH*2){const idx=cols.map(()=>0);let first=true;
    for(;;){let avail=S.y-M;const rem=cols.map((c,k)=>c.lines.length-idx[k]),maxRem=Math.max(...rem);
      if(avail<PAD*2+LH*Math.min(3,Math.max(1,maxRem))){newPage();avail=S.y-M}
      const fit=Math.floor((avail-PAD*2)/LH),done=maxRem<=fit,n=Math.min(maxRem,fit);
      const h=Math.max(PAD*2+LH*n,done&&first?minH:0);
      cols.forEach((c,k)=>{box(c.x,S.y,c.w,h);drawLines(c.lines.slice(idx[k],idx[k]+Math.min(rem[k],fit)),c.x,S.y);idx[k]+=Math.min(rem[k],fit)});
      S.y-=h;first=false;if(done)break;newPage()}}
  const half=CW/2,L2=[{x:M,w:half},{x:M+half,w:half}],FULL=[{x:M,w:CW}];
  const two=(t1,l1,t2,l2,minH)=>{headRow([{...L2[0],title:t1},{...L2[1],title:t2}]);valRow([{...L2[0],lines:l1},{...L2[1],lines:l2}],minH)};
  async function gallery(files,emptyTxt){
    const imgs=files.filter(f=>!nhIsPdf(f)),pdfs=files.filter(nhIsPdf);
    if(!imgs.length&&!pdfs.length){valRow([{...FULL[0],lines:[{t:emptyTxt,x:0,f:F}]}]);return}
    const per=3,cw=CW/per,ih=118;
    for(let r=0;r<imgs.length;r+=per){const row=imgs.slice(r,r+per),caps=row.map((f,j)=>wrap(f.caption||'Gb '+(r+j+1)+'.',F,8.5,cw-14).slice(0,3)),ch=Math.max(...caps.map(c=>c.length))*10.5,h=ih+ch+16;
      ensure(h);box(M,S.y,CW,h);
      for(let j=0;j<row.length;j++){const x=M+cw*j;try{const im=await emb(await nhCanvasImg(nhSrc(row[j])));drawImg(im,x+7,S.y-6,cw-14,ih)}catch(e){ctext('(gambar gagal dimuat)',x+cw/2,S.y-ih/2,8,F,GREY)}
        caps[j].forEach((c,k)=>ctext(c,x+cw/2,S.y-ih-16-k*10.5,8.5,F))}
      S.y-=h}
    if(pdfs.length)valRow([{...FULL[0],lines:pdfs.map(f=>({t:'Lampiran PDF: '+f.name+(f.caption?' ('+f.caption+')':'')+' - dilampirkan setelah halaman ini',x:0,f:F}))}])}
  function stamp(cx,cy,date){const a=-7*Math.PI/180,R=(dx,dy)=>({x:cx+dx*Math.cos(a)-dy*Math.sin(a),y:cy+dx*Math.sin(a)+dy*Math.cos(a)}),w=104,h=38,rot=degrees(-7);
    let p=R(-w/2,-h/2);S.page.drawRectangle({x:p.x,y:p.y,width:w,height:h,borderColor:RED,borderWidth:2,rotate:rot,opacity:0,borderOpacity:.9});
    p=R(-w/2+3,-h/2+3);S.page.drawRectangle({x:p.x,y:p.y,width:w-6,height:h-6,borderColor:RED,borderWidth:.7,rotate:rot,opacity:0,borderOpacity:.9});
    let t='APPROVED',tws=tw(t,FB,15);p=R(-tws/2,-1);S.page.drawText(t,{x:p.x,y:p.y,size:15,font:FB,color:RED,rotate:rot,opacity:.9});
    t=clean(date,F);tws=tw(t,F,7.5);p=R(-tws/2,-13);S.page.drawText(t,{x:p.x,y:p.y,size:7.5,font:F,color:RED,rotate:rot,opacity:.9})}
  // Kolom tanda tangan; c.jab (format Tambak Lorok): jabatan dicetak di bawah nama
  function signs(cells,hh){const h=hh||128,cw=CW/cells.length;ensure(h+4);
    cells.forEach((c,j)=>{const x=M+cw*j,cx=x+cw/2;box(x,S.y,cw,h);ctext(c.role,cx,S.y-15,c.jab?9:9.8,F);if(c.co)ctext(c.co,cx,S.y-28,9.8,FB);
      const a=c.a||{};if(a.ok)stamp(cx,S.y-(c.jab?50:66),fmtDate(a.at));
      const nm=a.nama||'',ny=S.y-h+(c.jab?26:16);if(nm)ctext(nm,cx,ny,c.jab?9:9.8,FB);if(c.jab&&(a.jabatan||c.jab!==true))ctext(a.jabatan||c.jab,cx,ny-13,8.5,F);
      S.page.drawLine({start:{x:cx-Math.max(50,tw(clean(nm,FB),FB,9.8)/2+6),y:ny-3},end:{x:cx+Math.max(50,tw(clean(nm,FB),FB,9.8)/2+6),y:ny-3},thickness:.6,color:BLACK,dashArray:[1.5,1.5]})});
    S.y-=h}
  async function appendPdf(f,label){try{const r=await fetch(nhSrc(f));if(!r.ok)throw new Error();const src=await PDFDocument.load(new Uint8Array(await r.arrayBuffer()),{ignoreEncryption:true});
      (await pdf.copyPages(src,src.getPageIndices())).forEach(p=>pdf.addPage(p))}
    catch(e){S.cont='';newPage();text(label+': '+f.name,M,S.y-14,11,FB);text('Dokumen ini tidak bisa digabung ke PDF (mungkin terkunci atau rusak). Buka dokumennya langsung dari dashboard.',M,S.y-32,9.5,F,GREY)}}

  // Alat gambar untuk format dokumen Tambak Lorok (ncr-tlk.js)
  const P={S,newPage,kop,kopFlat,two,headRow,valRow,gallery,signs,appendPdf,linesText,wrap,text,ctext,ensure,box,drawLines,clean,tw,F,FB,FS,LH,PAD,M,CW,half,FULL,L2,logo,BLUE,GREY,BLACK};
  for(let n=0;n<items.length;n++){const i=items[n],r=i.respon||{};prog&&prog(n+1,items.length);
    if(nhTlk()){await nhTlkPdf(P,i);continue}
    const lbl=nhLabel(i)+' · '+(i.noDok||'');
    // Halaman NCR
    S.cont='';newPage();S.cont=lbl+' (lanjutan)';
    kop(logo.ik,logo.ip,[['NON CONFORMANCE REPORT (NCR)'],[NH_PROJ],['No. Dokumen : '+(i.noDok||'-'),1]]);
    two('Tanggal :',linesText(fmtDate(i.tanggal),half-PAD*2),'Lokasi :',linesText(i.lokasi,half-PAD*2),LH+PAD*2);
    two('Temuan Ketidaksesuaian :',linesText(i.temuan,half-PAD*2,{list:true}),'Referensi :',linesText(i.referensi,half-PAD*2,{list:true}),LH*6);
    if(nhFiles(i,'ref').length){headRow([{...FULL[0],title:'Gambar Referensi :'}]);await gallery(nhFiles(i,'ref'),'')}
    headRow([{...FULL[0],title:'Dokumentasi Temuan :'}]);await gallery(nhFiles(i,'doc'),'Tidak ada dokumentasi temuan.');
    two('Dampak Ketidaksesuaian :',linesText(i.dampak,half-PAD*2,{list:true}),'Tindaklanjut :',linesTl(i.tl,half-PAD*2),LH*4);
    S.y-=12;signs([{role:'Konsultan Supervisi',co:NH_CO.konsultan,a:i.appr&&i.appr.konsultan},{role:'Pemilik Proyek',co:NH_CO.owner,a:i.appr&&i.appr.owner}]);
    for(const f of nhFiles(i,'doc').filter(nhIsPdf))await appendPdf(f,'Dokumentasi temuan');
    // Response NCR
    S.cont='';newPage();S.cont=nhLabel(i)+' · Response NCR (lanjutan)';
    kop(logo.ip,logo.hk,[['RESPONSE NCR'],[NH_PROJ]]);
    two('Nomor Referensi Dokumen NCR :',linesText(i.noDok,half-PAD*2),'Nomor Dokumen :',linesText(r.noDok,half-PAD*2),LH+PAD*2);
    two('Tanggal Dokumen :',linesText(r.tanggal?fmtDate(r.tanggal):'',half-PAD*2),'Penanggung Jawab :',linesText(r.pj,half-PAD*2),LH+PAD*2);
    headRow([{...FULL[0],title:'Analisa Penyebab :'}]);valRow([{...FULL[0],lines:linesText(r.analisa,CW-PAD*2)}],LH*8);
    if(nhFiles(i,'analisa').length)await gallery(nhFiles(i,'analisa'),'');
    const ren=[['Nama Sub Kontraktor : ',r.subkon],['Tanggal Mulai : ',r.mulai?fmtDate(r.mulai):''],['Tanggal Selesai : ',r.selesai?fmtDate(r.selesai):'']].flatMap(([k,v],ix)=>[...wrap(k+(v||''),F,FS,half-PAD*2).map(t=>({t,x:0,f:F})),...(ix<2?[{t:'',x:0,f:F}]:[])]);
    two('Tindak Lanjut Ketidaksesuaian :',linesTl(r.tl,half-PAD*2),'Rencana Tindak Lanjut :',ren,LH*6);
    S.y-=12;signs([{role:'Diajukan Oleh',co:r.kontraktor||'Kontraktor',a:r.appr&&r.appr.kontraktor},{role:'Disetujui Oleh',co:NH_CO.konsultan,a:r.appr&&r.appr.konsultan},{role:'Diketahui',co:NH_CO.owner,a:r.appr&&r.appr.owner}]);
    // Bukti closing dari kontraktor, digabung apa adanya
    for(const f of nhFiles(i,'closing'))await appendPdf(f,'Bukti closing');
  }
  return pdf.save();
}
async function nhExport(items,btn){if(!items.length)return;nhBusy(btn,true,'Menyusun PDF...');
  try{const bytes=await nhPdfBuild(items,(n,t)=>{if(t>1)toast('Menyusun PDF: NCR '+n+' dari '+t+'...')});
    const name=(items.length===1?nhLabel(items[0]).replace(/\s+/g,'-')+' '+(items[0].judul||''):(nhTlk()?'NCR PLTGU Tambak Lorok':'NCR PLTM Harjosari')+' - semua NCR').replace(/[\\/:*?"<>|]+/g,' ').trim().slice(0,150)+'.pdf';
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    toast('PDF siap: '+name)}
  catch(e){console.error(e);toast('Export PDF gagal: '+e.message)}
  finally{nhBusy(btn,false)}}

/* ----- Pasang ke dashboard ----- */
$('#nh-q').oninput=e=>{NHF.q=e.target.value;nhRenderList()};
$('#nh-f-st').onchange=e=>{NHF.st=e.target.value;nhRenderList()};
$('#nh-add').onclick=nhOpenAdd;
$('#nh-export-all').onclick=e=>{const all=(NH||[]).slice().sort((a,b)=>a.seq-b.seq);if(confirm('Export '+all.length+' NCR ke satu file PDF? Proses bisa memakan waktu karena dokumen bukti closing ikut digabung.'))nhExport(all,e.currentTarget)};
document.addEventListener('click',e=>{const t=e.target.closest('tr[data-nh]');if(t&&!e.target.closest('#nh-root'))nhOpen(t.dataset.nh)});
document.addEventListener('keydown',e=>{if(e.key==='Enter'){const t=e.target.closest&&e.target.closest('tr[data-nh]');if(t)nhOpen(t.dataset.nh)}
  if(e.key==='Escape'&&NHD){const z=document.querySelector('.nh-zoom');if(z)z.remove();else nhClose()}});
// Menu NCR: PLTM Harjosari langsung membuka format dokumen. PLTGU Tambak Lorok membuka "Dokumen NCR" sebagai menu utama,
// dengan sub-menu CRS (Ringkasan, Tambah, Format Spreadsheet) tetap tersedia di sebelahnya.
const nhBaseSwitch=switchView;
switchView=function(v){if(['dash','new','sheet'].includes(v)&&nhIsHjs())v='nh';nhBaseSwitch(v);$('#view-nh').hidden=v!=='nh';
  if(v==='nh'&&nhTlk()){$('#ncr-sub').hidden=false;document.querySelectorAll('#ncr-sub .tab').forEach(t=>t.setAttribute('aria-selected',t.dataset.view==='nh'))}
  if(v==='nh'){if(NH_STATE==='idle')nhLoad();else nhRenderList()}};
// Beranda tampil sebelum data akun selesai dimuat; setelah project diketahui, muat NCR format dokumen untuk kartu NCR
ME_READY.then(()=>{
  if(nhTlk()){$('#tab-nh').hidden=false;$('#tab-dash').textContent='Ringkasan CRS';$('#tab-new').textContent='+ Tambah CRS';$('#tab-sheet').textContent='Format Spreadsheet CRS'}
  if(nhProj()&&NH_STATE==='idle')nhLoad()});
