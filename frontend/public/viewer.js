/* ====== PENAMPIL FILE (semua dashboard dan project) ======
   Klik foto atau tautan file (PDF/gambar) dari server dashboard membuka penampil di atas halaman, tidak pindah tab:
   - Foto: scroll wheel untuk memperbesar/memperkecil di titik kursor, seret untuk menggeser, klik dua kali untuk
     beralih pas-layar / 100%, tombol + / − / Pas layar / 100%, panah atau +/- di keyboard. Halaman di belakang tidak ikut bergulir.
   - PDF: tampil di penampil PDF browser di dalam halaman.
   Berlaku untuk gambar dan tautan berawalan /api/ (lampiran NCR, NCR format dokumen, DNP, Punchlist, Monthly/Weekly Meeting).
   Thumbnail di baris tabel (.pl-thumb) tetap membuka detail barisnya. File Word/Excel tetap diunduh seperti biasa. */
(function(){
  const css=document.createElement('style');
  css.textContent=`.fv{position:fixed;inset:0;z-index:60;background:rgba(5,25,30,.92);display:grid;grid-template-rows:auto minmax(0,1fr);color:#fff;font-family:var(--f-body,system-ui)}
.fv-bar{display:flex;gap:6px;align-items:center;padding:8px 10px;flex-wrap:wrap;background:rgba(0,0,0,.35)}
.fv-bar .t{flex:1;min-width:120px;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fv-bar button,.fv-bar a{min-height:40px;min-width:40px;padding:0 12px;border-radius:6px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.08);color:#fff;font:inherit;font-size:14px;cursor:pointer;display:inline-flex;align-items:center;text-decoration:none}
.fv-bar button:hover,.fv-bar a:hover{background:rgba(255,255,255,.2)}
.fv-bar button:focus-visible,.fv-bar a:focus-visible{outline:3px solid #F5E600;outline-offset:1px}
.fv-bar .z{font-variant-numeric:tabular-nums;font-size:13px;min-width:52px;text-align:center}
.fv-stage{position:relative;overflow:hidden;cursor:grab;touch-action:none;overscroll-behavior:contain}
.fv-stage.drag{cursor:grabbing}
.fv-stage img{position:absolute;left:0;top:0;transform-origin:0 0;max-width:none;user-select:none;-webkit-user-drag:none;background:#fff;box-shadow:0 4px 30px rgba(0,0,0,.5)}
.fv-doc{overflow:auto;overscroll-behavior:contain;padding:16px 20px 30px;display:grid;justify-content:center;align-content:start;gap:14px}
.fv-doc:focus{outline:none}
.fv-pg{position:relative;background:#fff;box-shadow:0 4px 24px rgba(0,0,0,.5);justify-self:center}
.fv-pg canvas{width:100%;height:100%;display:block}
.fv-pg span{position:absolute;right:6px;bottom:6px;font-size:11px;background:rgba(0,0,0,.55);color:#fff;padding:1px 6px;border-radius:3px}
.fv-msg{color:#fff;font-size:14px;text-align:center;margin:40px 0}
.fv-hint{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);font-size:12.5px;background:rgba(0,0,0,.55);padding:5px 10px;border-radius:4px;pointer-events:none}
@media (max-width:600px){.fv-bar .hide-s{display:none}}`;
  document.head.appendChild(css);
  const FILE_RE=/^\/(api\/(ncrh-file|dnp-file|ncr-file|mm-file|punch-foto)\/|punchlist-foto\/)/;
  const extOf=s=>((String(s||'').split('?')[0].match(/\.([a-z0-9]{2,5})\s*$/i)||[])[1]||'').toLowerCase();
  const isImgExt=e=>['jpg','jpeg','png','webp','gif'].includes(e);
  let st=null,lastFocus=null;
  function close(){if(!st)return;st.el.remove();document.documentElement.style.overflow=st.ov;document.removeEventListener('keydown',onKey,true);st=null;if(lastFocus&&lastFocus.focus)lastFocus.focus()}
  function shell(title,href,body,isImg){
    lastFocus=document.activeElement;close();
    const el=document.createElement('div');el.className='fv';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Penampil file: '+title);
    el.innerHTML='<div class="fv-bar"><span class="t"></span>'+(isImg?'<button type="button" data-a="out" aria-label="Perkecil">−</button><span class="z" aria-live="polite">100%</span><button type="button" data-a="in" aria-label="Perbesar">+</button><button type="button" data-a="fit">Pas layar</button><button type="button" data-a="one" class="hide-s">100%</button>':'')+
      '<a target="_blank" rel="noopener" class="hide-s">Buka di tab baru</a><button type="button" data-a="close" aria-label="Tutup penampil">Tutup ✕</button></div>'+body;
    el.querySelector('.t').textContent=title;el.querySelector('a').href=href;
    document.body.appendChild(el);
    st={el,ov:document.documentElement.style.overflow};document.documentElement.style.overflow='hidden';
    el.querySelector('[data-a=close]').onclick=close;
    document.addEventListener('keydown',onKey,true);
    el.querySelector('[data-a=close]').focus();
    return el}
  // PDF dirender dengan pdf.js lokal (public/vendor/pdfjs) supaya tampil sama di semua browser: gulir untuk pindah halaman,
  // Ctrl + scroll atau tombol +/− untuk zoom. Halaman dirender saat mendekati layar.
  let pdfLib=null;
  async function lib(){if(!pdfLib){pdfLib=await import('/vendor/pdfjs/pdf.min.mjs');pdfLib.GlobalWorkerOptions.workerSrc='/vendor/pdfjs/pdf.worker.min.mjs'}return pdfLib}
  async function openPdf(href,title){
    const el=shell(title,href,'<div class="fv-doc" tabindex="0" aria-label="Isi dokumen PDF"><p class="fv-msg">Memuat PDF...</p></div>',true);
    const box=el.querySelector('.fv-doc'),z=el.querySelector('.z'),me=st;el.querySelector('[data-a=one]').textContent='Lebar penuh';
    let doc,base=[],scale=1,fitW=1,obs;
    try{const L=await lib();doc=await L.getDocument({url:href}).promise}catch(e){box.innerHTML='<p class="fv-msg">PDF tidak bisa ditampilkan di sini. Gunakan "Buka di tab baru".</p>';return}
    if(st!==me)return;
    for(let n=1;n<=doc.numPages;n++){const p=await doc.getPage(n);const vp=p.getViewport({scale:1});base.push({p,w:vp.width,h:vp.height})}
    if(st!==me)return;
    box.innerHTML=base.map((b,ix)=>'<div class="fv-pg" data-n="'+ix+'"><canvas></canvas><span>'+(ix+1)+' / '+base.length+'</span></div>').join('');
    const pgs=[...box.querySelectorAll('.fv-pg')];
    const layout=keep=>{const rel=keep&&box.scrollHeight?box.scrollTop/box.scrollHeight:0;
      pgs.forEach((d,ix)=>{d.style.width=base[ix].w*scale+'px';d.style.height=base[ix].h*scale+'px';d.dataset.r=''});z.textContent=Math.round(scale*100)+'%';
      if(keep)box.scrollTop=rel*box.scrollHeight;obs&&obs.disconnect();obs=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)draw(+e.target.dataset.n)}),{root:box,rootMargin:'600px 0px'});pgs.forEach(d=>obs.observe(d))};
    async function draw(ix){const d=pgs[ix],key=String(scale);if(d.dataset.r===key)return;d.dataset.r=key;
      const dpr=Math.min(2,window.devicePixelRatio||1),vp=base[ix].p.getViewport({scale:scale*dpr}),c=document.createElement('canvas');c.width=vp.width;c.height=vp.height;
      await base[ix].p.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;if(d.dataset.r===key)d.replaceChild(c,d.querySelector('canvas'))}
    // Pas layar: satu halaman penuh terlihat (lebar dan tinggi)
    const fit=()=>{fitW=Math.min(...base.map(b=>(box.clientWidth-40)/b.w));scale=Math.max(.1,Math.min(fitW,(box.clientHeight-46)/base[0].h));layout(false)};
    const zoom=f=>{scale=Math.min(Math.max(scale*f,fitW*.25),fitW*6);layout(true)};
    fitW=Math.min(...base.map(b=>(box.clientWidth-40)/b.w));fit();
    st.zoomAt=s=>{zoom(s/st.v.s)};st.v={get s(){return scale}};st.fit=fit;
    el.querySelector('[data-a=in]').onclick=()=>zoom(1.25);el.querySelector('[data-a=out]').onclick=()=>zoom(1/1.25);
    el.querySelector('[data-a=fit]').onclick=fit;el.querySelector('[data-a=one]').onclick=()=>{scale=fitW;layout(true)};
    box.addEventListener('wheel',e=>{e.stopPropagation();if(e.ctrlKey){e.preventDefault();zoom(Math.exp(-e.deltaY*.0025))}},{passive:false});
    st.onResize=()=>{const r=scale/fitW;fitW=Math.min(...base.map(b=>(box.clientWidth-40)/b.w));scale=fitW*r;layout(true)};
    box.focus()}
  function openImg(src,title){
    const el=shell(title,src,'<div class="fv-stage"><img alt=""><span class="fv-hint">Scroll untuk zoom · seret untuk geser · klik dua kali: pas layar / 100%</span></div>',true);
    const stage=el.querySelector('.fv-stage'),img=stage.querySelector('img'),z=el.querySelector('.z');img.alt=title;
    const v={s:1,x:0,y:0,fit:1,w:0,h:0};Object.assign(st,{v});
    const apply=()=>{img.style.transform='translate('+v.x+'px,'+v.y+'px) scale('+v.s+')';z.textContent=Math.round(v.s*100)+'%'};
    const clampPos=()=>{const W=stage.clientWidth,H=stage.clientHeight,iw=v.w*v.s,ih=v.h*v.s;
      v.x=iw<=W?(W-iw)/2:Math.min(0,Math.max(W-iw,v.x));v.y=ih<=H?(H-ih)/2:Math.min(0,Math.max(H-ih,v.y))};
    const zoomAt=(ns,cx,cy)=>{ns=Math.min(Math.max(ns,v.fit*.5,.05),8);const r=stage.getBoundingClientRect();cx=cx==null?r.width/2:cx-r.left;cy=cy==null?r.height/2:cy-r.top;
      v.x=cx-(cx-v.x)*ns/v.s;v.y=cy-(cy-v.y)*ns/v.s;v.s=ns;clampPos();apply()};
    const fit=()=>{v.fit=Math.min(1,(stage.clientWidth-24)/v.w,(stage.clientHeight-24)/v.h);v.s=v.fit;clampPos();apply()};
    st.zoomAt=zoomAt;st.fit=fit;
    img.onload=()=>{v.w=img.naturalWidth;v.h=img.naturalHeight;img.style.width=v.w+'px';img.style.height=v.h+'px';fit()};
    img.src=src;
    stage.addEventListener('wheel',e=>{e.preventDefault();e.stopPropagation();zoomAt(v.s*Math.exp(-e.deltaY*(e.deltaMode===1?.05:.0015)),e.clientX,e.clientY)},{passive:false});
    let drag=null;const pts=new Map();
    stage.addEventListener('pointerdown',e=>{stage.setPointerCapture(e.pointerId);pts.set(e.pointerId,{x:e.clientX,y:e.clientY});drag={x:e.clientX,y:e.clientY,vx:v.x,vy:v.y,d:pts.size===2?dist():0,s:v.s};stage.classList.add('drag')});
    const dist=()=>{const [a,b]=[...pts.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
    stage.addEventListener('pointermove',e=>{if(!drag||!pts.has(e.pointerId))return;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(pts.size===2&&drag.d){const [a,b]=[...pts.values()];zoomAt(drag.s*dist()/drag.d,(a.x+b.x)/2,(a.y+b.y)/2);return}
      v.x=drag.vx+e.clientX-drag.x;v.y=drag.vy+e.clientY-drag.y;clampPos();apply()});
    const up=e=>{pts.delete(e.pointerId);if(!pts.size){drag=null;stage.classList.remove('drag')}else drag={x:[...pts.values()][0].x,y:[...pts.values()][0].y,vx:v.x,vy:v.y,d:0,s:v.s}};
    stage.addEventListener('pointerup',up);stage.addEventListener('pointercancel',up);
    stage.addEventListener('dblclick',e=>{if(Math.abs(v.s-v.fit)<.01)zoomAt(1,e.clientX,e.clientY);else fit()});
    el.querySelector('[data-a=in]').onclick=()=>zoomAt(v.s*1.25);el.querySelector('[data-a=out]').onclick=()=>zoomAt(v.s/1.25);
    el.querySelector('[data-a=fit]').onclick=fit;el.querySelector('[data-a=one]').onclick=()=>zoomAt(1);
    st.onResize=()=>{const wasFit=Math.abs(v.s-v.fit)<.01;v.fit=Math.min(1,(stage.clientWidth-24)/v.w,(stage.clientHeight-24)/v.h);if(wasFit)fit();else{clampPos();apply()}}}
  window.addEventListener('resize',()=>{if(st&&st.onResize)st.onResize()});
  function onKey(e){if(!st)return;
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();return}
    if(st.zoomAt&&(e.key==='+'||e.key==='=')){e.preventDefault();st.zoomAt(st.v.s*1.25)}
    else if(st.zoomAt&&(e.key==='-'||e.key==='_')){e.preventDefault();st.zoomAt(st.v.s/1.25)}
    else if(st.zoomAt&&e.key==='0'){e.preventDefault();st.fit()}
    else if(e.key==='Tab'){const f=[...st.el.querySelectorAll('button,a')];const i=f.indexOf(document.activeElement);e.preventDefault();f[(i+(e.shiftKey?-1:1)+f.length)%f.length].focus()}}
  // Klik pada foto/tautan file ditangkap lebih dulu supaya tidak membuka tab baru atau penampil lama
  document.addEventListener('click',e=>{
    if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey)return;
    const img=e.target.closest&&e.target.closest('img');
    if(img&&!img.closest('.fv')&&!img.classList.contains('pl-thumb')){const src=img.dataset.zoom||img.getAttribute('src')||'';
      if(FILE_RE.test(src)||/^blob:/.test(src)&&img.closest('.drawer')){e.preventDefault();e.stopImmediatePropagation();openImg(src,img.alt||'Foto');return}}
    const a=e.target.closest&&e.target.closest('a[href]');if(!a||a.closest('.fv'))return;
    const href=a.getAttribute('href')||'';if(!FILE_RE.test(href))return;
    const name=(a.querySelector('.pl-pdf-n')||a).textContent.replace(/\s·\s.*$/,'').trim(),ext=extOf(name);
    const pdf=a.classList.contains('pl-pdf')||ext==='pdf'||/\bPDF\b/.test(a.parentElement?a.parentElement.textContent:'')&&!isImgExt(ext);
    if(pdf){e.preventDefault();e.stopImmediatePropagation();openPdf(href,name||'Dokumen PDF')}
    else if(isImgExt(ext)||/^\/(api\/punch-foto|punchlist-foto)\//.test(href)){e.preventDefault();e.stopImmediatePropagation();openImg(href,name||'Foto')}
  },true);
  window.fileViewer={openImg,openPdf,close};
})();
