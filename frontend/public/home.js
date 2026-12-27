/* ====== BERANDA ======
   Halaman utama berisi dashboard NCR, Punchlist, Monthly/Weekly Meeting, dan DNP (khusus PLTGU Tambak Lorok). Baris menu atas hanya memuat tombol Beranda
   dan nama dashboard yang sedang dibuka, jadi pindah dashboard selalu lewat Beranda.
   Dimuat paling akhir: memakai DB & summarize (NCR), PL & plLoad (punch.js), MM & mmLoad (mm.js, Monthly dan Weekly Meeting). */
const HOME_NAME={nh:'NCR',dash:'NCR',new:'NCR',sheet:'NCR',punch:'Punchlist',mm:'Monthly Meeting',wm:'Weekly Meeting',users:'Pengguna',dnp:'DNP'};
let HOME_LOADING=false;
function homeCount(xs,key){const c={O:0,P:0,C:0};xs.forEach(x=>{const s=key(x);if(c[s]!=null)c[s]++});return c}
function homeCard(view,title,desc,c,total,unit,lbl){
  const seg=k=>c[k]?'<span class="st-'+k+'" style="width:'+(c[k]/Math.max(1,total)*100)+'%"></span>':'';
  return '<button class="panel home-mod" type="button" data-home="'+view+'"><span class="home-mod-t">'+title+'</span><span class="home-mod-d">'+desc+'</span>'+
    (total==null?'<span class="muted">Memuat data...</span>':
    '<span class="home-mod-n"><b>'+(c.O+c.P)+'</b> dari '+total+' '+unit+' belum '+lbl.C+'</span><span class="home-track" aria-hidden="true">'+seg('O')+seg('P')+seg('C')+'</span>'+
    '<span class="home-mod-s"><span><b>'+c.O+'</b> '+lbl.O+'</span><span><b>'+c.P+'</b> '+lbl.P+'</span><span><b>'+c.C+'</b> '+lbl.C+'</span></span>')+
    '<span class="home-go">Buka dashboard '+title+'</span></button>';
}
function renderHome(){
  // NCR: hanya data proyek, tanpa NCR contoh
  // Project PLTM Harjosari memakai NCR format dokumen Harjosari (ncr-hjs.js)
  const hj=!!nhProj(),nhOk=NH_STATE==='ok';
  const ncr=hj?(nhOk?NH:[]):(typeof DB!=='undefined'?DB:[]).filter(n=>!n.demo);
  const nc=hj?homeCount(ncr,n=>n.status):homeCount(ncr,n=>{const s=summarize(n).status;return s==='Open'?'O':s==='Pending'?'P':'C'});
  const pl=PL_STATE==='ok'?PL:null,pc=pl?homeCount(pl,p=>p.status):null;
  // Monthly dan Weekly Meeting: angka dari rapat terbaru masing-masing
  const rapat=j=>{const d=mmData(j),mt=d.MM_STATE==='ok'&&d.MM.meetings[0]?d.MM.meetings[0]:null,mi=mt?d.MM.items.filter(i=>i.meeting===mt.id):null;
    return {mt,mi,mc:mi?homeCount(mi,i=>i.status):null,total:mi?mi.length:(d.MM_STATE==='error'||(d.MM_STATE==='ok'&&!mt)?0:null)}};
  const mo=rapat('monthly'),we=rapat('weekly');
  $('#home-cards').innerHTML=
    (hj?homeCard(nhTlk()?'nh':'dash','NCR',nhTlk()?'Non Conformance Report format dokumen Tambak Lorok (issuer, analisa kontraktor, close-out) beserta CRS.':'Non Conformance Report format dokumen Harjosari: temuan, Response NCR kontraktor, approval, dan bukti closing.',nc,nhOk?ncr.length:(NH_STATE==='error'?0:null),'NCR',{O:'Open',P:'On Progress',C:'Closed'})
    :homeCard('dash','NCR','Non Conformance Report dari CRS: komentar Owner, balasan EPC per step, dan status persetujuan.',nc,ncr.length,'NCR',{O:'Open',P:'Closed, cek lapangan',C:'Closed'}))+
    homeCard('punch','Punchlist','Temuan punchlist per area lengkap dengan foto kondisi, tindak lanjut EPC, dan dokumentasi penyelesaian.',pc,pl?pl.length:(PL_STATE==='error'?0:null),'temuan',{O:'Open',P:'On Progress',C:'Close'})+
    homeCard('mm','Monthly Meeting','Isu dan pembahasan rapat bulanan beserta tindak lanjut penyelesaian.'+(mo.mt?' Angka dari '+esc(mo.mt.label.replace('Monthly Meeting ',''))+'.':''),mo.mc||{O:0,P:0,C:0},mo.total,'isu',{O:'Open',P:'On Progress',C:'Closed'})+
    (dpOn()?homeCard('dnp','DNP','Defect Notification Period: warranty claim (Warranty Claim Notification Form), disposition konsorsium, inspection, dan bukti closing.',homeCount(DP_STATE==='ok'?DP:[],x=>x.status),DP_STATE==='ok'?DP.length:(DP_STATE==='error'?0:null),'warranty claim',{O:'Open',P:'On Progress',C:'Closed'}):'')+
    homeCard('wm','Weekly Meeting','Isu dan pembahasan rapat mingguan beserta tindak lanjut penyelesaian.'+(we.mt?' Angka dari '+esc(we.mt.label.replace('Weekly Meeting ',''))+'.':''),we.mc||{O:0,P:0,C:0},we.total,'isu',{O:'Open',P:'On Progress',C:'Closed'});
}
function homeLoad(){
  renderHome();if(HOME_LOADING)return;HOME_LOADING=true;
  Promise.all([PL_STATE==='idle'?plLoad():null,mmData('monthly').MM_STATE==='idle'?mmLoad('monthly'):null,mmData('weekly').MM_STATE==='idle'?mmLoad('weekly'):null,nhProj()&&NH_STATE==='idle'?nhLoad():null,dpOn()&&DP_STATE==='idle'?dpLoad():null]).finally(()=>{HOME_LOADING=false;if(!$('#view-home').hidden)renderHome()});
}
const homeBaseSwitch=switchView;
switchView=function(v){homeBaseSwitch(v);const home=v==='home',name=HOME_NAME[v]||'';
  $('#nav-home').classList.toggle('on',home);if(home)$('#nav-home').setAttribute('aria-current','page');else $('#nav-home').removeAttribute('aria-current');
  $('#nav-sep').hidden=home;$('#nav-cur').textContent=home?'':name;
  if(home)homeLoad();window.scrollTo(0,0)};
$('#nav-home').onclick=()=>switchView('home');
$('#home-cards').addEventListener('click',e=>{const b=e.target.closest('[data-home]');if(b)switchView(b.dataset.home)});
$('#home-users').onclick=()=>switchView('users');
switchView('home');
// Data NCR dimuat di awal oleh dashboard; begitu siap, perbarui kartu NCR di Beranda
const homeRenderAll=renderAll;
renderAll=function(){homeRenderAll();if(!$('#view-home').hidden)renderHome()};
