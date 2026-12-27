/* ====== DNP (DEFECT NOTIFICATION PERIOD) PLTGU TAMBAK LOROK ======
   Warranty claim selama masa DNP, mengikuti formulir asli "Warranty Claim Notification Form" (Attachment 1)
   Tambak Lorok Combined Cycle Power Plant Block 3. Logo: PLN Indonesia Power (kiri) dan konsorsium GE - HK - Marubeni (kanan;
   GE kiri atas, HK kanan atas, Marubeni rata di bawah keduanya).
   Dimuat setelah ncr-hjs.js dan memakai helper umum di sana (nhLines, nhV, nhBusy, nhImgSize, nhLib, nhCanvasImg).
   Server: /api/dnp dan /api/dnp-file (src/ncrh.js dengan tabel dnp*). Hak akses:
   - Owner/Engineer: membuat DNP, mengisi bagian owner (system s.d. attachment), inspection, approval pihak owner, status,
     gambar description of defect, dokumentasi temuan.
   - EPC Contractor (konsorsium): disposition & action plan, action taken, gambar action plan, dokumentasi penyelesaian,
     bukti closing, approval Consortium (Warranty Team) dan Consortium Warranty Lead.
   - Admin: semuanya, termasuk menghapus DNP. */
const DP_ST={O:'Open',P:'On Progress',C:'Closed'};
const OW=['admin','owner'],EP=['admin','epc'];
const DP_KIND={
  desc:{label:'Gambar description of defect',max:10,size:2,types:['jpg','png'],roles:OW},
  plan:{label:'Gambar disposition & action plan',max:10,size:2,types:['jpg','png'],roles:EP},
  doc:{label:'Dokumentasi temuan',max:10,size:2,types:['jpg','png','pdf'],roles:OW},
  done:{label:'Dokumentasi penyelesaian',max:10,size:2,types:['jpg','png','pdf'],roles:EP},
  closing:{label:'Dokumen bukti closing warranty claim',max:5,size:5,types:['pdf'],roles:EP}};
const DP_APPR={'wc.issued':OW,'wc.verified':OW,'disp.consortium':EP,'close.inspected':OW,'close.consLead':EP,'close.ownerLead':OW};
const DP_DISC=[['T','Gas Turbine Mechanical'],['GS','Gas Facility'],['S','Steam Turbine Mechanical'],['E','Electrical'],['G','Generator Mechanical'],['K','Control & Instrument'],
  ['H','HRSG Mechanical'],['C','Civil / Structure / Building'],['BOP','BOP Mechanical'],['TD','Substation/ Transmission Line']];
const DP_GR=[['GR1','Special Facility'],['GR2','Gas Turbine'],['GR3','Others']];
const DP_TITLE=['Tambak Lorok Combined Cycle Power Plant Block 3 Project with Net','Dependable Capacity Of 600-850 MW'];
const DP_LOGO={ip:'/dnp/logo-pln-ip.png',ks:'/dnp/logo-konsorsium.png'};
let DP=null,DP_LOG=[],DP_STATE='idle',DPF={q:'',st:'',gr:'',disc:''},DPD=null;
const dpOn=()=>!!(ME&&ME.project&&ME.project.id==='tlk');
const dpCan={wc:()=>OW.includes(ROLE()),disp:()=>EP.includes(ROLE()),close:()=>OW.includes(ROLE()),status:()=>OW.includes(ROLE()),del:()=>ROLE()==='admin',
  kind:k=>!!DP_KIND[k]&&DP_KIND[k].roles.includes(ROLE()),appr:k=>(DP_APPR[k]||[]).includes(ROLE())};
// No. WCR mengikuti folder dokumen; bila kosong dipakai nomor urut. Beberapa klaim lama memakai nomor WCR yang sama.
const dpNo=i=>String(i.wcrNo||i.seq).padStart(3,'0');
const dpSort=(a,b)=>(parseInt(a.wcrNo,10)||a.seq)-(parseInt(b.wcrNo,10)||b.seq)||a.seq-b.seq;
const dpLabel=i=>'WCR '+dpNo(i);
const dpFiles=(i,k)=>(i.files||[]).filter(f=>f.kind===k);
const dpSrc=f=>'/api/dnp-file/'+encodeURIComponent(f.id);
const dpIsPdf=f=>f.mime==='application/pdf';
const dpPill=s=>'<span class="pill st-'+s+'">'+DP_ST[s]+'</span>';
const dpA=(o,k)=>(o&&o.appr&&o.appr[k])||{};
const dpDisp=i=>i.disp||{},dpCl=i=>i.close||{};
const dpHasDisp=i=>{const d=dpDisp(i);return !!(d.warranty||d.plan||d.actionTaken)};
const dpDiscTxt=k=>{const d=DP_DISC.find(x=>x[0]===k);return d?k+' = '+d[1]:''};
const dpPdfCard=(f,label)=>'<a class="pl-pdf" href="'+dpSrc(f)+'" target="_blank" rel="noopener" aria-label="Buka '+esc(label||f.name)+' (PDF, tab baru)"><span class="pl-pdf-b">PDF</span><span class="pl-pdf-n">'+esc(f.name)+' · '+fmtSize(f.size)+'</span></a>';
const dpApprKeys=[['wc','issued'],['wc','verified'],['disp','consortium'],['close','inspected'],['close','consLead'],['close','ownerLead']];
const dpApprObj=(i,pg)=>pg==='wc'?i:pg==='disp'?dpDisp(i):dpCl(i);
const dpApprN=i=>dpApprKeys.filter(([p,k])=>dpA(dpApprObj(i,p),k).ok).length;

/* ----- Data ----- */
async function dpLoad(quiet){if(!quiet)DP_STATE='loading';
  try{const d=await call('GET','/api/dnp');DP=d.items.sort(dpSort);DP_LOG=d.log||[];DP_STATE='ok'}catch(e){if(!DP)DP_STATE='error';toast(e.message)}
  dpRenderList();if(DPD&&DPD.mode==='view')dpDraw();if(typeof renderHome==='function'&&!$('#view-home').hidden)renderHome()}
const dpGet=id=>(DP||[]).find(x=>x.id===id);

/* ----- Register ----- */
function dpFiltered(){const q=DPF.q.trim().toLowerCase();
  return (DP||[]).filter(i=>(!DPF.st||i.status===DPF.st)&&(!DPF.gr||i.grup===DPF.gr)&&(!DPF.disc||i.disiplin===DPF.disc)&&
    (!q||[dpLabel(i),i.noDok,i.system,i.kks,i.equip,i.deskripsi,dpDisp(i).plan,dpDisp(i).actionTaken].join(' ').toLowerCase().includes(q)))}
function dpRenderList(){
  const items=DP||[],c={O:0,P:0,C:0};items.forEach(i=>c[i.status]=(c[i.status]||0)+1);
  $('#dp-kpis').innerHTML=[['Total warranty claim',items.length],['Open',c.O],['On Progress',c.P],['Closed',c.C]].map(([l,v])=>'<div class="kpi"><span class="v">'+v+'</span><span class="l">'+l+'</span></div>').join('');
  $('#dp-add').hidden=!dpCan.wc();
  $('#dp-role').innerHTML=dpRoleNote();
  if(DP_STATE==='loading'&&!DP){$('#dp-rows').innerHTML='<tr><td colspan="8" class="empty">Memuat DNP...</td></tr>';return}
  if(DP_STATE==='error'&&!DP){$('#dp-rows').innerHTML='<tr><td colspan="8" class="empty">DNP gagal dimuat. Muat ulang halaman.</td></tr>';return}
  const rows=dpFiltered();
  $('#dp-count').textContent=rows.length===items.length?items.length+' warranty claim':rows.length+' dari '+items.length+' warranty claim';
  $('#dp-export-all').hidden=!rows.length;$('#dp-export-all').textContent=rows.length===items.length?'Export semua DNP (PDF)':'Export '+rows.length+' DNP hasil filter (PDF)';
  $('#dp-rows').innerHTML=rows.length?rows.map(i=>{const cl=dpFiles(i,'closing').length,n=dpApprN(i);
    return '<tr data-dp="'+esc(i.id)+'" tabindex="0" class="click"><td class="nh-no"><b>'+esc(dpLabel(i))+'</b><br><span class="muted">'+esc(i.noDok||'-')+'</span></td>'+
      '<td class="nh-t"><b>'+esc(i.equip||i.system||'-')+'</b><span>'+esc(nhLines(i.deskripsi).join(' '))+'</span></td>'+
      '<td style="white-space:nowrap">'+esc(i.grup||'-')+' · '+esc(i.disiplin||'-')+'</td><td style="white-space:nowrap">'+esc(fmtDate(i.tanggal))+'</td><td>'+dpPill(i.status)+'</td>'+
      '<td><span class="nh-chk'+(dpHasDisp(i)?' ok':'')+'"><i></i>'+(dpHasDisp(i)?'Diisi':'Belum ada')+'</span></td>'+
      '<td><span class="nh-chk'+(cl?' ok':'')+'"><i></i>'+(cl?cl+' dokumen':'Belum ada')+'</span></td>'+
      '<td><div class="nh-ap"><span class="'+(n===6?'ok':'')+'" title="Kolom tanda tangan yang sudah distempel APPROVED">'+n+'/6</span></div></td></tr>'}).join('')
    :'<tr><td colspan="8" class="empty">'+(items.length?'Tidak ada warranty claim yang cocok dengan filter.':'Belum ada warranty claim.')+'</td></tr>';
}
function dpRoleNote(){const r=ROLE();
  return 'Anda masuk sebagai <b>'+esc(ROLE_TXT[r]||'-')+'</b>. '+(r==='epc'?'Anda (konsorsium) mengisi Consortium Disposition and Action Plan, Action Taken, dokumentasi penyelesaian, dokumen bukti closing, serta approval Consortium (Warranty Team) dan Consortium Warranty Lead.':
    r==='owner'?'Anda membuat warranty claim, mengisi bagian owner (system sampai attachment), inspection, dokumentasi temuan, approval pihak owner, dan mengubah status. Disposition, action taken, dan bukti closing diisi konsorsium.':
    'Admin bisa mengubah semua bagian dan menghapus warranty claim.')}

/* ----- Drawer ----- */
function dpOpen(id,tab='wc'){if(!dpGet(id))return;DPD={mode:'view',id,tab,edit:null,sign:null};dpDraw();const b=$('#dp-close');if(b)b.focus()}
function dpClose(){const last=DPD;DPD=null;$('#dp-root').innerHTML='';
  if(last&&last.id)setTimeout(()=>{const r=document.querySelector('tr[data-dp="'+last.id+'"]');if(r)r.focus()},30)}
function dpShell(label,head,body){
  const old=$('#dp-root .drawer'),again=old&&old.getAttribute('aria-label')===label,top=again?$('#dp-root .dr-body').scrollTop:0;
  $('#dp-root').innerHTML='<div class="scrim" id="dp-scrim"></div><aside class="drawer'+(again?' pl-again':'')+'" role="dialog" aria-modal="true" aria-label="'+esc(label)+'">'+head+'<div class="dr-body">'+body+'</div></aside>';
  if(top)$('#dp-root .dr-body').scrollTop=top;
  $('#dp-scrim').onclick=dpClose;$('#dp-close').onclick=dpClose}
function dpDraw(){
  if(!DPD)return;
  if(DPD.mode==='add'){
    dpShell('Tambah warranty claim','<div class="dr-head"><div class="dr-top"><div class="grow"><h2 class="dr-title">Tambah warranty claim</h2></div><button class="btn" id="dp-close" type="button">Tutup</button></div><p class="nh-note" style="padding-bottom:12px">Isi bagian owner pada Warranty Claim Notification Form. Gambar deskripsi dan dokumentasi temuan diunggah setelah disimpan.</p></div>',
      '<section class="nh-sec">'+dpWcForm(null)+'</section>');dpWireWcForm(null);return}
  const i=dpGet(DPD.id);if(!i){dpClose();return}
  const tabs=[['wc','Formulir WCR'],['foto','Attachment Photo'],['closing','Bukti Closing & Status'],['log','Riwayat']];
  const head='<div class="dr-head"><div class="dr-top"><div class="grow"><div class="eyebrow">'+esc(dpLabel(i))+' · '+esc(i.noDok||'')+'</div><h2 class="dr-title">'+esc(nhLines(i.deskripsi)[0]||i.equip||'-')+'</h2></div>'+dpPill(i.status)+
    '<div class="dr-actions"><button class="btn volt" id="dp-exp1" type="button">Export PDF</button>'+(dpCan.del()?'<button class="btn" id="dp-del" type="button">Hapus</button>':'')+'<button class="btn" id="dp-close" type="button">Tutup</button></div></div>'+
    '<div class="dr-tabs" role="tablist">'+tabs.map(([k,l])=>'<button class="dr-tab" role="tab" type="button" data-dptab="'+k+'" aria-selected="'+(DPD.tab===k)+'">'+l+'</button>').join('')+'</div></div>';
  let body;
  if(DPD.tab==='wc')body=DPD.edit?dpEditBody(i):dpPaper(i);
  else if(DPD.tab==='foto')body=dpFotoTab(i);
  else if(DPD.tab==='closing')body=dpClosingTab(i);
  else body=dpLogTab(i);
  dpShell(dpLabel(i),head,body);
  document.querySelectorAll('#dp-root [data-dptab]').forEach(b=>b.onclick=()=>{DPD.tab=b.dataset.dptab;DPD.edit=null;DPD.sign=null;dpDraw();$('#dp-root .dr-body').scrollTop=0});
  $('#dp-exp1').onclick=e=>dpExport([i],e.currentTarget,true);
  if($('#dp-del'))$('#dp-del').onclick=()=>dpDelete(i);
  dpWire(i);
}

/* ----- Formulir (tampilan dokumen) ----- */
const dpBox=v=>'<b class="wc-bx" aria-hidden="true">'+(v?'✓':'')+'</b>';
const dpCk=(v,t)=>'<span class="wc-ck'+(v?' on':'')+'">'+dpBox(v)+'<span>'+t+'</span>'+(v?'<span class="sr-only"> (dicentang)</span>':'')+'</span>';
const dpKopHtml=()=>'<div class="wc-kop"><div class="lg"><img src="'+DP_LOGO.ip+'" alt="Logo PT PLN Indonesia Power"></div><div class="mid"><u>Attachment 1</u><u class="b">Warranty Claim Notification Form</u></div><div class="lg ks"><img src="'+DP_LOGO.ks+'" alt="Logo konsorsium GE, Hutama Karya, Marubeni"></div></div>';
const dpTx=(t,empty)=>t?'<div class="wc-tx">'+esc(t)+'</div>':'<div class="wc-tx empty">'+(empty||'Belum diisi')+'</div>';
// Kolom tanda tangan ringkas di dalam baris formulir: stempel APPROVED, nama yang diketik, tanggal
function dpSign(i,key,a){a=a||{};const can=dpCan.appr(key),open=DPD.sign===key;
  return '<div class="wc-sg">'+(a.ok?'<span class="nh-stamp" role="img" aria-label="Stempel approved '+esc(fmtDate(a.at))+'"><b>APPROVED</b><small>'+esc(fmtDate(a.at))+'</small></span>':'')+
    '<span class="nm'+(a.nama?'':' empty')+'">'+esc(a.nama||'Nama belum diisi')+'</span>'+
    (can?(open?'<form data-signform="'+key+'"><input class="field" name="nama" value="'+esc(a.nama||'')+'" placeholder="Ketik nama penanda tangan" aria-label="Nama penanda tangan" maxlength="120"><label class="ck"><input type="checkbox" name="ok"'+(a.ok?' checked':'')+'> Beri stempel APPROVED</label><div class="nh-actions"><button class="btn primary" type="submit">Simpan</button><button class="btn" type="button" data-signcancel>Batal</button></div></form>'
      :'<button class="btn sm" type="button" data-sign="'+key+'">'+(a.nama||a.ok?'Ubah approval':'Isi approval')+'</button>'):'')+'</div>'}
function dpPaper(i){const d=dpDisp(i),c=dpCl(i);
  const bar=[dpCan.wc()?'<button class="btn primary" type="button" data-edit="wc">Edit bagian owner</button>':'',dpCan.disp()?'<button class="btn primary" type="button" data-edit="disp">'+(dpHasDisp(i)?'Edit disposition & action taken':'Isi disposition & action taken')+'</button>':'',
    dpCan.close()?'<button class="btn" type="button" data-edit="close">Isi inspection</button>':''].join('');
  const row=(label,cells,cls)=>'<div class="wc-r'+(cls?' '+cls:'')+'"><div class="l">'+label+'</div>'+cells+'</div>';
  return (bar?'<div class="nh-bar"><p class="nh-note grow">'+(dpHasDisp(i)||dpCan.disp()?'':'Disposition dan action taken diisi konsorsium.')+'</p>'+bar+'</div>':'')+
  (/CANCELLED/.test(i.statusNote||'')?'<p class="nh-warn"><b>CANCELLED.</b> '+esc(i.statusNote)+'</p>':'')+
  '<div class="nh-paper wc">'+dpKopHtml()+'<div class="wc-tb">'+
    '<div class="wc-title"><div>'+DP_TITLE[0]+'</div><div>'+DP_TITLE[1]+'</div><b>Warranty Claim Notification Form</b></div>'+
    row('System:','<div class="v">'+dpTx(i.system,'-')+'</div><div class="v r"><span class="sub">Consortium:<small>(GE/MC/HK)</small></span>'+(i.consortium&&i.consortium!=='GE/MC/HK'?'<div class="wc-tx">'+esc(i.consortium)+'</div>':'')+'</div>','c3')+
    row('Equipment:','<div class="v"><div class="wc-kv"><span>KKS /Tag Number:</span> '+esc(i.kks||'')+'</div><div class="wc-kv"><span>Name/Description:</span> '+esc(i.equip||'')+'</div></div><div class="v r wc-cks">'+DP_GR.map(([k,l])=>dpCk(i.grup===k,k+' = '+l)).join('')+'</div>','c3')+
    row('Discipline','<div class="v wc-disc">'+DP_DISC.map(([k,l])=>dpCk(i.disiplin===k,k+' = '+l)).join('')+'</div>')+
    row('Date Issue:<small>(DD-MM-YYYY)</small>','<div class="v">'+dpTx(i.tanggal?fmtDate(i.tanggal):'','-')+'</div><div class="v r2"><span class="sub">WC Number:</span> <b>'+esc(i.noDok||'')+'</b><small class="hint">(TBL-WC-GR1-X-No.)</small></div>','c2')+
    row('Issued By:<small>(Owner O&amp;M UBP)</small>','<div class="v">'+dpTx(dpA(i,'issued').nama,'-')+'</div><div class="v r2"><span class="sub">Signature:</span>'+dpSign(i,'wc.issued',dpA(i,'issued'))+'</div>','c2')+
    row('Verified By:<small>(Owner Warranty UPR)</small>','<div class="v">'+dpTx(dpA(i,'verified').nama,'-')+'</div><div class="v r2"><span class="sub">Signature:</span>'+dpSign(i,'wc.verified',dpA(i,'verified'))+'</div>','c2')+
    row('Description of Defect:','<div class="v">'+dpTx(i.deskripsi)+(dpFiles(i,'desc').length||dpCan.kind('desc')?dpGallery(i,'desc',''):'')+'</div>')+
    row('Attachment','<div class="v wc-cks row">'+dpCk(i.attPhoto,'Photo')+dpCk(i.attDrawing,'Drawing')+dpCk(i.attSpec,'Specification')+dpCk(i.attOther,'Others (Maintenance Record, Operation Record and etc.)'+(i.attOtherTxt?': '+esc(i.attOtherTxt):''))+'</div>')+
    row('Consortium Disposition and Action Plan','<div class="v"><div class="wc-cks row"><span class="sub">Warranty Defect</span>'+dpCk(d.warranty==='yes','YES (List action plan below)')+dpCk(d.warranty==='no','NO (explain below)')+'</div>'+
      dpTx(d.plan,'Belum diisi konsorsium')+(dpFiles(i,'plan').length||dpCan.kind('plan')?dpGallery(i,'plan',''):'')+'</div>')+
    row('Consortium<small>(Warranty Team)</small>','<div class="v"><span class="sub">Name/Signature:</span>'+dpSign(i,'disp.consortium',dpA(d,'consortium'))+'</div><div class="v r2"><span class="sub">Date:</span>'+dpTx(dpA(d,'consortium').at?fmtDate(dpA(d,'consortium').at):'','-')+'</div>','c2')+
    row('Action Taken','<div class="v">'+dpTx(d.actionTaken,'Belum diisi konsorsium')+'</div>')+
    row('Inspection<small>(Lead O&amp;M/UBP)</small>','<div class="v"><span class="sub">Inspected by:<small>(name/signature/date)</small></span>'+dpSign(i,'close.inspected',dpA(c,'inspected'))+(c.inspDate?'<div class="wc-kv"><span>Tanggal inspeksi:</span> '+esc(fmtDate(c.inspDate))+'</div>':'')+(c.inspNote?dpTx(c.inspNote):'')+'</div><div class="v r2 wc-cks">'+dpCk(c.inspReport==='yes','Inspection Report/Photo')+'</div>','c2')+
    row('Warranty Item Cleared<small>(Signature / Date)</small>','<div class="v"><span class="sub">Consortium Warranty Lead</span>'+dpSign(i,'close.consLead',dpA(c,'consLead'))+'</div><div class="v r2"><span class="sub">Owner UPR Warranty Lead</span>'+dpSign(i,'close.ownerLead',dpA(c,'ownerLead'))+'</div>','c2')+
  '</div></div>'}
function dpGallery(i,kind,emptyTxt){const fs=dpFiles(i,kind),can=dpCan.kind(kind);
  const items=fs.map((f,ix)=>{const cap=f.caption||'';
    const media=dpIsPdf(f)?dpPdfCard(f,cap||f.name):'<img src="'+dpSrc(f)+'" alt="'+esc(cap||DP_KIND[kind].label+' '+(ix+1))+'" loading="lazy" data-zoom="'+dpSrc(f)+'">';
    return '<figure>'+media+(can?'<div class="cap"><input class="field" data-cap="'+esc(f.id)+'" value="'+esc(f.caption)+'" placeholder="Keterangan (opsional)" aria-label="Keterangan '+esc(f.name)+'"><button class="btn" type="button" data-capsave="'+esc(f.id)+'">Simpan</button></div><button class="rm" type="button" data-rm="'+esc(f.id)+'" aria-label="Hapus '+esc(f.name)+'">Hapus</button>':(cap?'<figcaption>'+esc(cap)+'</figcaption>':''))+'</figure>'}).join('');
  return (fs.length?'<div class="nh-gal">'+items+'</div>':(can||!emptyTxt?'':'<div class="nh-none">'+emptyTxt+'</div>'))+dpUploader(i,kind)}
function dpUploader(i,kind){const k=DP_KIND[kind];if(!dpCan.kind(kind))return '';const rest=k.max-dpFiles(i,kind).length;
  if(rest<=0)return '<p class="nh-note" style="padding:0 0 8px">Sudah '+k.max+' file (batas maksimal). Hapus salah satu untuk menambah.</p>';
  return '<div class="pl-up" style="padding:4px 0 8px"><input type="file" id="dp-up-'+kind+'" data-up="'+kind+'" multiple accept="'+k.types.map(t=>'.'+t).join(',')+(k.types.includes('jpg')?',.jpeg':'')+'"><label for="dp-up-'+kind+'">+ Unggah '+esc(k.label.toLowerCase())+'</label><span class="muted pl-hint">'+k.types.map(t=>t.toUpperCase()).join(', ')+', maks '+k.size+' MB per file. Bisa pilih beberapa sekaligus, sisa '+rest+' dari '+k.max+'.</span></div>'}
function dpFotoTab(i){
  return '<div class="nh-paper wc">'+
    '<div class="wc-kop box"><div class="lg"><img src="'+DP_LOGO.ip+'" alt="Logo PT PLN Indonesia Power"></div><div class="mid"><b>Attachment Photo</b><b>Warranty Claim Notification Form</b></div><div class="lg ks"><img src="'+DP_LOGO.ks+'" alt="Logo konsorsium GE, Hutama Karya, Marubeni"></div></div>'+
    '<div class="wc-info"><div>Equipment</div><div></div><div>KKS /Tag Number</div><div>: '+esc(i.kks||'')+'</div><div>Name/Description</div><div>: '+esc(i.equip||'')+'</div><div>Description of Defect</div><div>: '+esc(i.deskripsi||'')+'</div></div>'+
    '<h4 class="wc-h">Dokumentasi temuan</h4>'+dpGallery(i,'doc','Belum ada dokumentasi temuan')+
    '<h4 class="wc-h">Dokumentasi penyelesaian</h4>'+dpGallery(i,'done','Belum ada dokumentasi penyelesaian')+'</div>'}
function dpClosingTab(i){const fs=dpFiles(i,'closing'),can=dpCan.kind('closing');
  return '<section class="nh-sec"><h3>Dokumen bukti closing warranty claim (opsional)</h3>'+(can?'<p class="nh-note">Lampiran tambahan bila ada. Ikut digabung saat export PDF bila dipilih.</p>':'')+
    (fs.length?'<div class="nh-closing">'+fs.map(f=>'<div class="row">'+dpPdfCard(f)+(can?'<button class="btn" type="button" data-rm="'+esc(f.id)+'">Hapus</button>':'')+'</div>').join('')+'</div>':'<p class="nh-note">Tidak ada lampiran bukti closing.</p>')+
    dpUploader(i,'closing')+'</section>'+
  '<section class="nh-sec"><h3>Status warranty claim</h3><p class="nh-note">Status sekarang '+dpPill(i.status)+(i.statusBy?' · diubah '+esc(i.statusBy)+(i.statusAt?' pada '+esc(fmtDate(i.statusAt.slice(0,10))):''):'')+(i.statusNote?'<br>Catatan: '+esc(i.statusNote):'')+'</p>'+
    (dpCan.status()?'<div class="nh-form"><label class="f">Ubah status<select class="field" id="dp-st">'+Object.entries(DP_ST).map(([k,l])=>'<option value="'+k+'"'+(k===i.status?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
      '<label class="f span2">Alasan <span class="hint" id="dp-why-l">(wajib saat status dimundurkan)</span><textarea class="field" id="dp-why" maxlength="1000"></textarea></label>'+
      '<div class="span2 nh-actions"><button class="btn primary" type="button" id="dp-st-save">Simpan status</button></div></div><p class="nh-note">Ubah ke Closed setelah formulir WCR terisi sampai Warranty Item Cleared. Bukti closing tidak wajib.</p>'
      :'<p class="nh-note">Status otomatis menjadi On Progress setelah Anda mengisi disposition. Status Closed ditetapkan oleh owner.</p>')+'</section>'}
function dpLogTab(i){const l=DP_LOG.filter(x=>x.ncr_id===i.id);
  return (i.importNote?'<section class="nh-sec"><h3>Catatan impor dokumen asli</h3><p class="nh-note">Bacaan tulisan tangan atau isian scan yang tidak pasti. Cocokkan dengan dokumen asli di Bukti Closing bila perlu.</p><p class="nh-note" style="white-space:pre-wrap;color:var(--ink)">'+esc(i.importNote)+'</p></section>':'')+'<section class="nh-sec"><h3>Riwayat aktivitas</h3>'+(l.length?'<div class="nh-log">'+l.map(x=>'<div>'+esc(x.what)+'<small>'+esc(x.who)+' · '+esc(new Date(x.at).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'}))+'</small></div>').join('')+'</div>':'<p class="nh-note">Belum ada riwayat.</p>')+'</section>'}

/* ----- Form edit ----- */
const dpSel=(id,opts,val)=>'<select class="field" id="'+id+'">'+opts.map(([v,l])=>'<option value="'+esc(v)+'"'+(v===(val||'')?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select>';
function dpEditBody(i){const e=DPD.edit,warn=o=>dpApprKeys.some(([p,k])=>p===e&&dpA(o,k).ok)?'<p class="nh-warn">Menyimpan perubahan isi akan melepas stempel APPROVED di bagian ini.</p>':'';
  if(e==='wc')return '<section class="nh-sec"><h3>Edit bagian owner</h3>'+warn(i)+dpWcForm(i)+'</section>';
  if(e==='disp'){const d=dpDisp(i);return '<section class="nh-sec"><h3>Consortium Disposition, Action Plan & Action Taken</h3>'+warn(d)+'<div class="nh-form">'+
    '<label class="f">Warranty Defect'+dpSel('dp-d-war',[['','-'],['yes','YES (list action plan below)'],['no','NO (explain below)']],d.warranty)+'</label><div></div>'+
    '<label class="f span2">Disposition and action plan <span class="hint">gambar diunggah di formulir setelah disimpan</span><textarea class="field" id="dp-d-plan" rows="6" maxlength="8000">'+esc(d.plan||'')+'</textarea></label>'+
    '<label class="f span2">Action Taken<textarea class="field" id="dp-d-act" rows="4" maxlength="8000">'+esc(d.actionTaken||'')+'</textarea></label>'+
    '<p class="nh-note span2">Nama dan stempel Consortium (Warranty Team) diisi lewat tombol "Isi approval" di formulir.</p>'+
    '<p class="err span2" id="dp-e-err" role="alert"></p><div class="span2 nh-actions"><button class="btn primary" type="button" id="dp-e-save">Simpan</button><button class="btn" type="button" id="dp-e-cancel">Batal</button></div></div></section>'}
  const c=dpCl(i);return '<section class="nh-sec"><h3>Inspection</h3>'+warn(c)+'<div class="nh-form">'+
    '<label class="f">Tanggal inspeksi<input class="field" id="dp-c-date" type="date" value="'+esc(c.inspDate||'')+'"></label>'+
    '<label class="f">Inspection Report/Photo'+dpSel('dp-c-rep',[['','Tidak dicentang'],['yes','Dicentang (ada laporan/foto)']],c.inspReport)+'</label>'+
    '<label class="f span2">Catatan inspeksi (opsional)<textarea class="field" id="dp-c-note" rows="3" maxlength="8000">'+esc(c.inspNote||'')+'</textarea></label>'+
    '<p class="nh-note span2">Nama dan stempel Inspected by, Consortium Warranty Lead, dan Owner UPR Warranty Lead diisi lewat tombol "Isi approval" di formulir.</p>'+
    '<p class="err span2" id="dp-e-err" role="alert"></p><div class="span2 nh-actions"><button class="btn primary" type="button" id="dp-e-save">Simpan</button><button class="btn" type="button" id="dp-e-cancel">Batal</button></div></div></section>'}
function dpWcForm(i){const v=i||{seq:(DP||[]).reduce((m,x)=>Math.max(m,x.seq),0)+1,consortium:'GE/MC/HK'};
  const ck=(id,val,l)=>'<label><input type="checkbox" id="'+id+'"'+(val?' checked':'')+'> '+l+'</label>';
  return '<div class="nh-form">'+
  '<label class="f">No. urut WCR<input class="field" id="dp-f-seq" type="number" min="1" max="9999" value="'+esc(v.seq)+'"><span class="hint">Tampil sebagai WCR '+String(v.seq).padStart(3,'0')+'</span></label>'+
  '<label class="f">No. WCR (opsional)<input class="field" id="dp-f-wcr" value="'+esc(v.wcrNo||'')+'" placeholder="kosongkan = sama dengan no. urut" maxlength="20"></label><div></div>'+
  '<label class="f">WC Number<input class="field" id="dp-f-nodok" value="'+esc(v.noDok||'')+'" placeholder="TBL-WC-GR1-E-0263" maxlength="300"></label>'+
  '<label class="f">System<input class="field" id="dp-f-sys" value="'+esc(v.system||'')+'" maxlength="300"></label>'+
  '<label class="f">Consortium<input class="field" id="dp-f-kons" value="'+esc(v.consortium||'')+'" placeholder="GE/MC/HK" maxlength="300"></label>'+
  '<label class="f">KKS /Tag Number<input class="field" id="dp-f-kks" value="'+esc(v.kks||'')+'" maxlength="300"></label>'+
  '<label class="f">Equipment Name/Description<input class="field" id="dp-f-equip" value="'+esc(v.equip||'')+'" maxlength="300"></label>'+
  '<label class="f">Group'+dpSel('dp-f-gr',[['','-'],...DP_GR.map(([k,l])=>[k,k+' = '+l])],v.grup)+'</label>'+
  '<label class="f">Discipline'+dpSel('dp-f-disc',[['','-'],...DP_DISC.map(([k,l])=>[k,k+' = '+l])],v.disiplin)+'</label>'+
  '<label class="f">Date Issue<input class="field" id="dp-f-tgl" type="date" value="'+esc(v.tanggal||'')+'" required></label><div></div>'+
  '<label class="f span2">Description of Defect <span class="hint">gambar diunggah di formulir setelah disimpan</span><textarea class="field" id="dp-f-desk" rows="5" maxlength="8000" required>'+esc(v.deskripsi||'')+'</textarea></label>'+
  '<div class="f span2"><span style="font-size:13px;font-weight:600;color:var(--ink-2)">Attachment</span><div class="tlbox">'+ck('dp-f-aph',v.attPhoto,'Photo')+ck('dp-f-adr',v.attDrawing,'Drawing')+ck('dp-f-asp',v.attSpec,'Specification')+ck('dp-f-aot',v.attOther,'Others')+
    '<label style="flex:1;min-width:200px"><input class="field" id="dp-f-aotx" value="'+esc(v.attOtherTxt||'')+'" placeholder="Keterangan others (Maintenance Record, Operation Record, dll.)" style="flex:1" aria-label="Keterangan attachment others"></label></div></div>'+
  '<p class="nh-note span2">Nama dan stempel Issued By serta Verified By diisi lewat tombol "Isi approval" di formulir.</p>'+
  '<p class="err span2" id="dp-f-err" role="alert"></p><div class="span2 nh-actions"><button class="btn primary" type="button" id="dp-f-save">'+(i?'Simpan':'Simpan warranty claim')+'</button><button class="btn" type="button" id="dp-f-cancel">Batal</button></div></div>'}
function dpWireWcForm(i){
  $('#dp-f-cancel').onclick=()=>{if(i){DPD.edit=null;dpDraw()}else dpClose()};
  $('#dp-f-save').onclick=async e=>{const btn=e.currentTarget,err=$('#dp-f-err');err.textContent='';const y=id=>$(id).checked?'yes':'';
    const body={seq:$('#dp-f-seq').value,wcrNo:$('#dp-f-wcr').value,noDok:$('#dp-f-nodok').value,system:$('#dp-f-sys').value,consortium:$('#dp-f-kons').value,kks:$('#dp-f-kks').value,equip:$('#dp-f-equip').value,
      grup:$('#dp-f-gr').value,disiplin:$('#dp-f-disc').value,tanggal:$('#dp-f-tgl').value,deskripsi:$('#dp-f-desk').value,
      attPhoto:y('#dp-f-aph'),attDrawing:y('#dp-f-adr'),attSpec:y('#dp-f-asp'),attOther:y('#dp-f-aot'),attOtherTxt:$('#dp-f-aotx').value};
    nhBusy(btn,true,'Menyimpan...');
    try{const it=i?await call('PUT','/api/dnp/'+encodeURIComponent(i.id)+'/wc',body):await call('POST','/api/dnp',body);
      await dpLoad(true);DPD={mode:'view',id:it.id,tab:'wc',edit:null,sign:null};dpDraw();toast(i?'Formulir disimpan':'Warranty claim dibuat. Unggah gambar dan isi approval di formulir.')}
    catch(x){err.textContent=x.message;nhBusy(btn,false)}}}

/* ----- Aksi di drawer ----- */
function dpWire(i){
  const q=s=>document.querySelectorAll('#dp-root '+s);
  q('[data-edit]').forEach(b=>b.onclick=()=>{DPD.edit=b.dataset.edit;DPD.sign=null;dpDraw();const f=document.querySelector('#dp-root .nh-form .field');if(f)f.focus()});
  if(DPD.edit==='wc')dpWireWcForm(i);
  if($('#dp-e-save')){$('#dp-e-cancel').onclick=()=>{DPD.edit=null;dpDraw()};
    $('#dp-e-save').onclick=async e=>{const btn=e.currentTarget,pg=DPD.edit;
      const body=pg==='disp'?{warranty:$('#dp-d-war').value,plan:$('#dp-d-plan').value,actionTaken:$('#dp-d-act').value}:{inspDate:$('#dp-c-date').value,inspReport:$('#dp-c-rep').value,inspNote:$('#dp-c-note').value};
      nhBusy(btn,true,'Menyimpan...');
      try{await call('PUT','/api/dnp/'+encodeURIComponent(i.id)+'/'+pg,body);DPD.edit=null;await dpLoad(true);toast('Disimpan')}catch(x){$('#dp-e-err').textContent=x.message;nhBusy(btn,false)}}}
  q('[data-up]').forEach(inp=>inp.onchange=()=>{const files=[...inp.files];inp.value='';if(files.length)dpUpload(i,inp.dataset.up,files)});
  q('[data-capsave]').forEach(b=>b.onclick=async()=>{const fid=b.dataset.capsave,inp=document.querySelector('#dp-root [data-cap="'+fid+'"]');nhBusy(b,true,'...');
    try{await call('PUT','/api/dnp-file/'+encodeURIComponent(fid),{caption:inp.value});await dpLoad(true);toast('Keterangan disimpan')}catch(e){toast(e.message);nhBusy(b,false)}});
  q('[data-cap]').forEach(inp=>inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();const b=document.querySelector('#dp-root [data-capsave="'+inp.dataset.cap+'"]');if(b)b.click()}});
  q('[data-rm]').forEach(b=>b.onclick=async()=>{const f=(i.files||[]).find(x=>x.id===b.dataset.rm);if(!f||!confirm('Hapus '+f.name+'?'))return;nhBusy(b,true,'...');
    try{await call('DELETE','/api/dnp-file/'+encodeURIComponent(f.id));await dpLoad(true);toast('File dihapus')}catch(e){toast(e.message);nhBusy(b,false)}});
  q('[data-zoom]').forEach(img=>img.onclick=()=>{const z=document.createElement('div');z.className='nh-zoom';z.innerHTML='<img src="'+img.dataset.zoom+'" alt="'+esc(img.alt)+'">';z.onclick=()=>z.remove();document.body.appendChild(z)});
  q('[data-sign]').forEach(b=>b.onclick=()=>{DPD.sign=b.dataset.sign;dpDraw();const f=document.querySelector('#dp-root [data-signform] input[name=nama]');if(f)f.focus()});
  q('[data-signcancel]').forEach(b=>b.onclick=()=>{DPD.sign=null;dpDraw()});
  q('[data-signform]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const btn=f.querySelector('[type=submit]');nhBusy(btn,true,'Menyimpan...');
    try{await call('PUT','/api/dnp/'+encodeURIComponent(i.id)+'/approval',{key:f.dataset.signform,nama:f.nama.value,ok:f.ok.checked});DPD.sign=null;await dpLoad(true);toast(f.ok.checked?'Stempel APPROVED diberikan':'Approval disimpan')}
    catch(x){toast(x.message);nhBusy(btn,false)}});
  if($('#dp-st')){const hint=()=>{const r={O:0,P:1,C:2},back=r[$('#dp-st').value]<r[i.status];$('#dp-why-l').textContent=back?'(wajib, minimal 5 karakter)':'(opsional)';$('#dp-st-save').disabled=$('#dp-st').value===i.status};
    $('#dp-st').onchange=hint;hint();
    $('#dp-st-save').onclick=async e=>{const btn=e.currentTarget;nhBusy(btn,true,'Menyimpan...');
      try{await call('PUT','/api/dnp/'+encodeURIComponent(i.id)+'/status',{status:$('#dp-st').value,alasan:$('#dp-why').value});await dpLoad(true);toast('Status disimpan')}catch(x){toast(x.message);nhBusy(btn,false)}}}
}
async function dpUpload(i,kind,files){const k=DP_KIND[kind],rest=k.max-dpFiles(i,kind).length;
  if(files.length>rest){toast(k.label+': sisa '+rest+' file lagi (maks '+k.max+'). Pilih lebih sedikit file.');return}
  for(const f of files){const ext=(f.name.split('.').pop()||'').toLowerCase().replace('jpeg','jpg');
    if(!k.types.includes(ext)){toast(f.name+': harus '+k.types.map(t=>t.toUpperCase()).join(', ')+'.');return}
    if(f.size>k.size*1048576){toast(f.name+' terlalu besar ('+fmtSize(f.size)+'). Maksimal '+k.size+' MB.');return}}
  let ok=0;
  for(const f of files){toast('Mengunggah '+(ok+1)+' dari '+files.length+': '+f.name);
    const ext=(f.name.split('.').pop()||'').toLowerCase(),mime=NH_MIME[ext],sz=mime.startsWith('image/')?await nhImgSize(f):{w:0,h:0};
    const r=await fetch('/api/dnp/'+encodeURIComponent(i.id)+'/file?kind='+kind+'&name='+encodeURIComponent(f.name)+'&w='+sz.w+'&h='+sz.h,{method:'POST',headers:{'content-type':mime},body:f});
    const d=await r.json().catch(()=>({}));if(r.status===401){location.href='/login';return}
    if(!r.ok){toast(f.name+': '+(d.error||'gagal diunggah'));break}ok++}
  await dpLoad(true);if(ok===files.length)toast(ok+' file diunggah')}
async function dpDelete(i){if(!confirm('Hapus '+dpLabel(i)+' beserta semua lampirannya? Tindakan ini tidak bisa dibatalkan.'))return;
  try{await call('DELETE','/api/dnp/'+encodeURIComponent(i.id));DPD=null;$('#dp-root').innerHTML='';await dpLoad(true);toast(dpLabel(i)+' dihapus')}catch(e){toast(e.message)}}

/* ====== EXPORT PDF ======
   Satu DNP = halaman Warranty Claim Notification Form (A4, kop & tabel seperti aslinya), halaman Attachment Photo
   (dokumentasi temuan lalu dokumentasi penyelesaian), lampiran PDF dokumentasi, lalu dokumen bukti closing digabung apa adanya. */
async function dpPdfBuild(items,withClosing,prog){
  const {PDFDocument,StandardFonts,rgb,degrees}=await nhLib();
  const pdf=await PDFDocument.create();pdf.setTitle(items.length===1?dpLabel(items[0])+' '+(items[0].noDok||''):'DNP PLTGU Tambak Lorok - Warranty Claim');pdf.setCreator('Sistem Monitoring Evaluasi Konstruksi');
  const F=await pdf.embedFont(StandardFonts.TimesRoman),FB=await pdf.embedFont(StandardFonts.TimesRomanBold),FI=await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const emb=async im=>({img:im.png?await pdf.embedPng(im.bytes):await pdf.embedJpg(im.bytes),w:im.w,h:im.h});
  const L={ip:await emb(await nhCanvasImg(DP_LOGO.ip,{max:900,trim:true})),ks:await emb(await nhCanvasImg(DP_LOGO.ks,{max:900,trim:true}))};
  const W=595.28,H=841.89,M=30,CW=W-2*M,K=rgb(0,0,0),RED=rgb(.70,.15,.12),GREY=rgb(.45,.5,.52);
  const S={page:null,y:0};
  const okCh={};const clean=(t,f)=>String(t??'').replace(/\r/g,'').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[–—]/g,'-').replace(/\t/g,' ')
    .split('').map(ch=>{if(ch==='\n')return ch;if(okCh[ch]==null){try{f.widthOfTextAtSize(ch,10);okCh[ch]=true}catch(e){okCh[ch]=false}}return okCh[ch]?ch:'?'}).join('');
  const tw=(t,f,s)=>f.widthOfTextAtSize(clean(t,f),s);
  function wrap(t,f,s,w){const out=[];clean(t,f).split('\n').forEach(par=>{let line='';par.split(/\s+/).filter(Boolean).forEach(word=>{
      while(f.widthOfTextAtSize(word,s)>w&&word.length>1){let n=word.length;while(n>1&&f.widthOfTextAtSize(word.slice(0,n),s)>w)n--;if(line){out.push(line);line=''}out.push(word.slice(0,n));word=word.slice(n)}
      const cand=line?line+' '+word:word;if(f.widthOfTextAtSize(cand,s)<=w)line=cand;else{out.push(line);line=word}});out.push(line)});
    while(out.length&&out[out.length-1]==='')out.pop();return out}
  const text=(t,x,y,s,f,c)=>S.page.drawText(clean(t,f),{x,y,size:s,font:f||F,color:c||K});
  const ctext=(t,cx,y,s,f,c)=>{t=clean(t,f);S.page.drawText(t,{x:cx-f.widthOfTextAtSize(t,s)/2,y,size:s,font:f,color:c||K})};
  const line=(x1,y1,x2,y2,th)=>S.page.drawLine({start:{x:x1,y:y1},end:{x:x2,y:y2},thickness:th||.8,color:K});
  const rect=(x,yTop,w,h)=>S.page.drawRectangle({x,y:yTop-h,width:w,height:h,borderColor:K,borderWidth:.8});
  function drawImg(im,x,yTop,w,h){const s=Math.min(w/im.w,h/im.h),dw=im.w*s,dh=im.h*s;S.page.drawImage(im.img,{x:x+(w-dw)/2,y:yTop-h+(h-dh)/2,width:dw,height:dh})}
  function chk(x,y,on){S.page.drawRectangle({x,y,width:8,height:8,borderColor:K,borderWidth:.7});if(on){line(x+1.5,y+4,x+3.5,y+1.2,1.2);line(x+3.5,y+1.2,x+8.5,y+10,1.2)}}
  function stamp(cx,cy,date){const a=-7*Math.PI/180,R=(dx,dy)=>({x:cx+dx*Math.cos(a)-dy*Math.sin(a),y:cy+dx*Math.sin(a)+dy*Math.cos(a)}),w=92,h=32,rot=degrees(-7);
    let p=R(-w/2,-h/2);S.page.drawRectangle({x:p.x,y:p.y,width:w,height:h,borderColor:RED,borderWidth:1.8,rotate:rot,opacity:0,borderOpacity:.9});
    p=R(-w/2+3,-h/2+3);S.page.drawRectangle({x:p.x,y:p.y,width:w-6,height:h-6,borderColor:RED,borderWidth:.6,rotate:rot,opacity:0,borderOpacity:.9});
    const H1=FB,t1='APPROVED',w1=H1.widthOfTextAtSize(t1,13);p=R(-w1/2,-1);S.page.drawText(t1,{x:p.x,y:p.y,size:13,font:H1,color:RED,rotate:rot,opacity:.9});
    const t2=clean(date,F),w2=F.widthOfTextAtSize(t2,7);p=R(-w2/2,-11);S.page.drawText(t2,{x:p.x,y:p.y,size:7,font:F,color:RED,rotate:rot,opacity:.9})}
  const newPage=()=>{S.page=pdf.addPage([W,H]);S.y=H-M};
  // Kop: logo PLN Indonesia Power kiri, judul tengah bergaris bawah, logo konsorsium kanan
  function kop(){const h=52,y=S.y;drawImg(L.ip,M,y-6,140,38);drawImg(L.ks,M+CW-100,y,100,h);
    const u=(t,s,yy)=>{const w=FB.widthOfTextAtSize(t,s),x=M+CW/2-w/2;text(t,x,yy,s,FB);line(x,yy-2,x+w,yy-2,.7)};
    u('Attachment 1',11.5,y-14);u('Warranty Claim Notification Form',12,y-40);S.y=y-h-8}
  function kopBox(){const h=52,y=S.y,c1=CW*.3,c3=CW*.27;rect(M,y,CW,h);line(M+c1,y,M+c1,y-h);line(M+CW-c3,y,M+CW-c3,y-h);line(M+c1,y-h/2,M+CW-c3,y-h/2);
    drawImg(L.ip,M+8,y-8,c1-16,h-16);drawImg(L.ks,M+CW-c3+8,y-4,c3-16,h-8);const mc=M+c1+(CW-c1-c3)/2;
    ctext('Attachment Photo',mc,y-h/4-4,11,FB);ctext('Warranty Claim Notification Form',mc,y-h*3/4-4,11,FB);S.y=y-h-12}
  const LW=CW*.2,FS=9.6,LH=11.6,PAD=4;
  const cell=(x,w,ls,y0)=>ls.forEach((l,k)=>{const by=y0-PAD-LH*(k+1)+3;if(l.chk!=null)chk(x+PAD+(l.x||0),by-1,l.chk);if(l.t)text(l.t,x+PAD+(l.x||0)+(l.chk!=null?12:0),by,l.s||FS,l.f||F,l.c)});
  const T=(t,w,o={})=>wrap(t,o.f||F,o.s||FS,w-PAD*2-(o.ind||0)).map(x=>({t:x,f:o.f,s:o.s,x:o.ind||0,c:o.c}));
  const lab=(t,sub)=>[...T(t,LW,{}),...(sub?T(sub,LW,{f:FI,s:7.5}):[])];
  // Baris tabel: kolom label + beberapa kolom isi; bila terlalu tinggi untuk sisa halaman, baris dilanjutkan di halaman berikutnya
  function row(label,cols,minH,after){const idx=cols.map(()=>0);let labIdx=0,first=true;
    // Baris tanda tangan tidak dipotong: bila tidak muat di sisa halaman, pindah utuh ke halaman berikutnya
    if(cols.some(c=>c.draw)){const tot=Math.max(minH||0,PAD*2+LH*Math.max(label.length,...cols.map(c=>c.ls.length)));if(S.y-tot<M&&tot<H-2*M)newPage()}
    for(;;){let avail=S.y-M;const need=Math.max(label.length-labIdx,...cols.map((c,k)=>c.ls.length-idx[k]));
      if(avail<PAD*2+LH*Math.min(3,Math.max(1,need))){newPage();avail=S.y-M}
      const fit=Math.floor((avail-PAD*2)/LH),done=need<=fit,n=Math.min(need,fit);
      const h=Math.max(PAD*2+LH*n,done&&first?(minH||0):0);
      rect(M,S.y,CW,h);line(M+LW,S.y,M+LW,S.y-h);cell(M,LW,label.slice(labIdx,labIdx+n),S.y);labIdx+=n;
      let x=M+LW;cols.forEach((c,k)=>{if(k)line(x,S.y,x,S.y-h);if(c.draw&&first)c.draw(x,S.y,c.w,h);cell(x,c.w,c.ls.slice(idx[k],idx[k]+n),S.y);idx[k]+=n;x+=c.w});
      S.y-=h;first=false;if(done)break;newPage()}
    if(after)return after()}
  // Gambar di dalam sel isi (deskripsi / action plan): 3 per baris, menyambung baris tabel
  async function imgRows(files){const imgs=files.filter(f=>!dpIsPdf(f));const per=3,vw=CW-LW,cw=vw/per,ih=96;
    for(let r=0;r<imgs.length;r+=per){const h=ih+12;if(S.y-h<M)newPage();rect(M,S.y,CW,h);line(M+LW,S.y,M+LW,S.y-h);
      for(let j=0;j<per&&r+j<imgs.length;j++){try{drawImg(await emb(await nhCanvasImg(dpSrc(imgs[r+j]))),M+LW+cw*j+6,S.y-6,cw-12,ih)}catch(e){ctext('(gambar gagal dimuat)',M+LW+cw*j+cw/2,S.y-ih/2,8,F,GREY)}}
      S.y-=h}}
  const VW=CW-LW,sigLines=(a,o={})=>{a=a||{};return [{t:'',f:F},{t:'',f:F},{t:'',f:F},...(a.nama?[{t:a.nama,f:FB}]:[]),...(o.date!==false&&a.ok&&a.at?[{t:fmtDate(a.at),f:F,s:9}]:[])]};
  const sigDraw=(a,offY)=>(x,y,w,h)=>{if(a&&a.ok)stamp(x+w/2+20,y-(offY==='mid'?h/2:offY||24),fmtDate(a.at))};
  async function photoPages(i,kind,title){const imgs=dpFiles(i,kind).filter(f=>!dpIsPdf(f));if(!imgs.length)return;
    for(let k=0;k<imgs.length;k+=2){newPage();kopBox();
      const info=[['Equipment',''],['KKS /Tag Number',': '+(i.kks||'')],['Name/Description',': '+(i.equip||'')],['Description of Defect',': '+(i.deskripsi||'').replace(/\s+/g,' ')]];
      info.forEach(([a,b])=>{text(a,M,S.y-10,10.5,F);const ls=wrap(b,F,10.5,CW-140);ls.slice(0,3).forEach((l,j)=>text(l,M+130,S.y-10-j*13,10.5,F));S.y-=13*Math.max(1,Math.min(3,ls.length))});
      S.y-=8;text(title+' ('+(k+1)+(imgs[k+1]?'-'+(k+2):'')+' dari '+imgs.length+')',M,S.y-10,10.5,FB);S.y-=22;
      const pair=imgs.slice(k,k+2),slot=Math.min(380,(S.y-M-(pair.length-1)*12)/pair.length);
      for(const f of pair){const capH=f.caption?14:0;try{drawImg(await emb(await nhCanvasImg(dpSrc(f),{max:1800})),M,S.y,CW,slot-capH)}catch(e){ctext('(gambar gagal dimuat)',M+CW/2,S.y-slot/2,9,F,GREY)}
        if(f.caption)ctext(f.caption,M+CW/2,S.y-slot+3,9.5,FI);S.y-=slot+12}}}
  async function appendPdf(f,label){try{const r=await fetch(dpSrc(f));if(!r.ok)throw new Error();const src=await PDFDocument.load(new Uint8Array(await r.arrayBuffer()),{ignoreEncryption:true});
      (await pdf.copyPages(src,src.getPageIndices())).forEach(p=>pdf.addPage(p))}
    catch(e){newPage();text(label+': '+f.name,M,S.y-14,11,FB);text('Dokumen ini tidak bisa digabung ke PDF (mungkin terkunci atau rusak). Buka dokumennya langsung dari dashboard.',M,S.y-32,9.5,F,GREY)}}

  for(let n=0;n<items.length;n++){const i=items[n],d=dpDisp(i),c=dpCl(i);prog&&prog(n+1,items.length);
    newPage();kop();
    // Judul tabel
    {const h=48;rect(M,S.y,CW,h);ctext(DP_TITLE[0],M+CW/2,S.y-13,11,F);ctext(DP_TITLE[1],M+CW/2,S.y-26,11,F);ctext('Warranty Claim Notification Form',M+CW/2,S.y-42,13,FB);S.y-=h}
    const c2=VW*.38,c3=VW*.62;
    const a1=VW*.62,a2=VW-a1;
    row(lab('System:'),[{w:a1,ls:T(i.system,a1)},{w:a2,ls:[{t:'Consortium:',f:F},{t:'(GE/MC/HK)',f:FI,s:7},...(i.consortium&&i.consortium!=='GE/MC/HK'?T(i.consortium,a2):[])]}],LH*2+PAD*2);
    row(lab('Equipment:'),[{w:a1,ls:[...T('KKS /Tag Number: '+(i.kks||''),a1),...T('Name/Description: '+(i.equip||''),a1)]},{w:a2,ls:DP_GR.map(([k,l])=>({t:k+' = '+l,chk:i.grup===k}))}],LH*3+PAD*2);
    {const h2=VW/2,L1=[],L2=[];DP_DISC.forEach(([k,l],ix)=>(ix%2?L2:L1).push({t:k+' = '+l,chk:i.disiplin===k}));row(lab('Discipline'),[{w:h2,ls:L1},{w:h2,ls:L2}])}
    row(lab('Date Issue:','(DD-MM-YYYY)'),[{w:c3*.6,ls:T(i.tanggal?i.tanggal.split('-').reverse().join('-'):'',c3*.6)},{w:VW-c3*.6,ls:[{t:'WC Number: '+(i.noDok||''),f:FB},{t:'(TBL-WC-GR1-X-No.)',f:FI,s:7}]}]);
    const sg=(nm,key,o,pg)=>{const a=dpA(pg,key);return [{w:c3*.6,ls:T(a.nama||'',c3*.6)},{w:VW-c3*.6,ls:[{t:'Signature:',f:F}],draw:sigDraw(a,'mid')}]};
    row(lab('Issued By:','(Owner O&M UBP)'),sg('','issued',{},i),38);
    row(lab('Verified By:','(Owner Warranty UPR)'),sg('','verified',{},i),38);
    row(lab('Description of Defect:'),[{w:VW,ls:T(i.deskripsi,VW)}],LH*3);await imgRows(dpFiles(i,'desc'));
    {const at=[{t:'Photo',chk:!!i.attPhoto,x:0},{t:'Drawing',chk:!!i.attDrawing,x:0},{t:'Specification',chk:!!i.attSpec,x:0},{t:'Others (Maintenance Record, Operation Record and etc.)'+(i.attOtherTxt?': '+i.attOtherTxt:''),chk:!!i.attOther,x:0}];
      const q=VW/4;row(lab('Attachment'),[{w:q*.7,ls:[at[0]]},{w:q*.85,ls:[at[1]]},{w:q*1.05,ls:[at[2]]},{w:VW-q*2.6,ls:T(at[3].t,VW-q*2.6,{ind:12}).map((l,k)=>k?l:{...l,x:0,chk:at[3].chk})}])}
    row(lab('Consortium Disposition and Action Plan'),[{w:VW,ls:[{t:'Warranty Defect',f:F},{t:'YES (List action plan below)',chk:d.warranty==='yes',x:12},{t:'NO (explain below)',chk:d.warranty==='no',x:12},{t:'',f:F},...T(d.plan,VW)]}],LH*5);
    await imgRows(dpFiles(i,'plan'));
    const cs=dpA(d,'consortium');
    row(lab('Consortium','(Warranty Team)'),[{w:c3,ls:[{t:'Name/Signature:'},...sigLines(cs,{date:false})],draw:sigDraw(cs,37)},{w:VW-c3,ls:[{t:'Date:'},...(cs.at?[{t:''},{t:fmtDate(cs.at)}]:[])]}],LH*4);
    row(lab('Action Taken'),[{w:VW,ls:T(d.actionTaken,VW)}],LH*3);
    const ins=dpA(c,'inspected');
    row(lab('Inspection','(Lead O&M/UBP)'),[{w:c3,ls:[{t:'Inspected by:'},{t:'(name/signature/date)',f:FI,s:7.5},...sigLines(ins).slice(1),...(c.inspDate?[{t:'Tanggal inspeksi: '+fmtDate(c.inspDate),s:9}]:[]),...T(c.inspNote,c3,{s:9})],draw:sigDraw(ins,34)},{w:VW-c3,ls:[{t:'Inspection Report/Photo',chk:c.inspReport==='yes'}]}],LH*4);
    const cl=dpA(c,'consLead'),ol=dpA(c,'ownerLead');
    row(lab('Warranty Item Cleared','(Signature / Date)'),[{w:c3,ls:[{t:'Consortium Warranty Lead'},...sigLines(cl)],draw:sigDraw(cl,37)},{w:VW-c3,ls:[{t:'Owner UPR Warranty Lead'},...sigLines(ol)],draw:sigDraw(ol,37)}],LH*5);
    await photoPages(i,'doc','Dokumentasi Temuan');
    await photoPages(i,'done','Dokumentasi Penyelesaian');
    for(const f of [...dpFiles(i,'doc'),...dpFiles(i,'done')].filter(dpIsPdf))await appendPdf(f,'Dokumentasi');
    if(withClosing)for(const f of dpFiles(i,'closing'))await appendPdf(f,'Bukti closing');
  }
  return pdf.save()}
async function dpExport(items,btn,withClosing){if(!items.length)return;nhBusy(btn,true,'Menyusun PDF...');
  try{const bytes=await dpPdfBuild(items,withClosing,(n,t)=>{if(t>1&&(n%5===1||n===t))toast('Menyusun PDF: DNP '+n+' dari '+t+'...')});
    const name=(items.length===1?dpLabel(items[0])+' '+(items[0].noDok||''):'DNP PLTGU Tambak Lorok - '+items.length+' warranty claim').replace(/[\\/:*?"<>|]+/g,' ').trim().slice(0,150)+'.pdf';
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    toast('PDF siap: '+name)}
  catch(e){console.error(e);toast('Export PDF gagal: '+e.message)}
  finally{nhBusy(btn,false)}}

/* ----- Pasang ke dashboard ----- */
$('#dp-q').oninput=e=>{DPF.q=e.target.value;dpRenderList()};
$('#dp-f-st').onchange=e=>{DPF.st=e.target.value;dpRenderList()};
$('#dp-f-gr').onchange=e=>{DPF.gr=e.target.value;dpRenderList()};
$('#dp-f-disc').innerHTML='<option value="">Semua discipline</option>'+DP_DISC.map(([k,l])=>'<option value="'+k+'">'+k+' = '+esc(l)+'</option>').join('');
$('#dp-f-disc').onchange=e=>{DPF.disc=e.target.value;dpRenderList()};
$('#dp-add').onclick=()=>{DPD={mode:'add'};dpDraw();$('#dp-f-nodok').focus()};
$('#dp-export-all').onclick=e=>{const all=dpFiltered().slice().sort(dpSort),ck=$('#dp-exp-closing').checked;
  if(confirm('Export '+all.length+' DNP ke satu file PDF'+(ck?' termasuk dokumen bukti closing':'')+'? Proses bisa memakan waktu beberapa menit.'))dpExport(all,e.currentTarget,ck)};
document.addEventListener('click',e=>{const t=e.target.closest('tr[data-dp]');if(t&&!e.target.closest('#dp-root'))dpOpen(t.dataset.dp)});
document.addEventListener('keydown',e=>{if(e.key==='Enter'){const t=e.target.closest&&e.target.closest('tr[data-dp]');if(t)dpOpen(t.dataset.dp)}
  if(e.key==='Escape'&&DPD){const z=document.querySelector('.nh-zoom');if(z)z.remove();else dpClose()}});
const dpBaseSwitch=switchView;
switchView=function(v){if(v==='dnp'&&!dpOn())v='home';dpBaseSwitch(v);$('#view-dnp').hidden=v!=='dnp';if(v==='dnp'){if(DP_STATE==='idle')dpLoad();else dpRenderList()}};
ME_READY.then(()=>{if(dpOn()&&DP_STATE==='idle')dpLoad()});
