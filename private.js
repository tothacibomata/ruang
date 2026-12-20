'use strict';
// Ruang 3.2 (vault protocol v2): no third-party JavaScript. Firebase REST calls use the user's ID token.
const CFG='ruang-v2-firebase', ACTIVE='ruang-v2-active', LAST_CLOUD='ruang-v2-last-cloud', LOCAL_CACHE='ruang-v2-local-vault', CACHE_PREFIX='ruang-v2-cache:', VERSION=2;
const encoder=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
const clone=x=>JSON.parse(JSON.stringify(x));
const random=n=>crypto.getRandomValues(new Uint8Array(n));
const bytes64=a=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)};
const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const pbkdfIterations=600000;
function loadJSON(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}}
function storeJSON(k,v){localStorage.setItem(k,JSON.stringify(v))}
function blank(){return {notes:[],tasks:[],events:[],plans:{}}}
function content(x){return {notes:x.notes,tasks:x.tasks,events:x.events,plans:x.plans}}
function normalize(x){
 if(!x||!Array.isArray(x.notes)||!Array.isArray(x.tasks)||!Array.isArray(x.events)||!x.plans||typeof x.plans!=='object'||Array.isArray(x.plans))throw Error('Format data tidak valid.');
 const y=blank(), str=(v,f='')=>typeof v==='string'?v:f, dateOK=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(dateObj(v));
 for(const kind of ['notes','tasks','events']){
  const seen=new Set();
  y[kind]=x[kind].map(o=>{
   if(!o||typeof o.title!=='string'||!['work','personal'].includes(o.space))throw Error('Catatan tidak valid.');
   let id=typeof o.id==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(o.id)&&!seen.has(o.id)?o.id:uid();seen.add(id);
   const a={id,title:o.title,space:o.space,date:dateOK(o.date)?o.date:kind==='tasks'?'':today(),updated:str(o.updated,'1970-01-01T00:00:00.000Z')};
   if(kind==='notes')Object.assign(a,{type:o.type==='plain'?'plain':'cornell',category:str(o.category),body:str(o.body),cues:str(o.cues),summary:str(o.summary)});
   if(kind==='tasks')Object.assign(a,{priority:['Tinggi','Sedang','Rendah'].includes(o.priority)?o.priority:'Sedang',detail:str(o.detail),done:o.done===true});
   if(kind==='events')Object.assign(a,{time:str(o.time),end:str(o.end),location:str(o.location),detail:str(o.detail)});
   return a;
  });
 }
 for(const [k,v] of Object.entries(x.plans)){
  if(/^(work|personal):(day|week):\d{4}-\d{2}-\d{2}$/.test(k)&&v&&typeof v==='object')y.plans[k]={focus:str(v.focus),schedule:str(v.schedule),reflection:str(v.reflection)};
 }
 return y;
}
const canonical=v=>v===undefined?'undefined':v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canonical).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
const equal=(a,b)=>canonical(a)===canonical(b);
const sameContent=(a,b)=>['notes','tasks','events'].every(k=>equal([...a[k]].sort((x,y)=>x.id.localeCompare(y.id)),[...b[k]].sort((x,y)=>x.id.localeCompare(y.id))))&&equal(a.plans,b.plans);
function hasData(d){return ['notes','tasks','events'].some(k=>d[k].length)||Object.keys(d.plans).length>0}
function conflictNote(result,k,p){const [room,mode,date]=k.split(':');result.notes.push({id:uid(),title:'Konflik planner '+date+' (salinan perangkat)',space:room,date,updated:new Date().toISOString(),type:'plain',category:'Konflik sinkronisasi',body:'Prioritas:\n'+p.focus+'\n\nRencana:\n'+p.schedule+'\n\nRefleksi:\n'+p.reflection,cues:'',summary:''})}
// Three-way merge: changes on one device survive; simultaneous conflicting edits are kept as copies.
function mergeData(base,local,remote){
 const out=blank();let conflicts=0;
 for(const k of ['notes','tasks','events']){
  const maps=[base,local,remote].map(d=>new Map(d[k].map(o=>[o.id,o])));
  for(const id of new Set(maps.flatMap(m=>[...m.keys()]))){
   const [b,l,r]=maps.map(m=>m.get(id));let selected;
   const habitMerge=k==='notes'?mergeHabitLog(b,l,r):null;
   if(habitMerge)selected=habitMerge;
   else if(equal(l,r)) selected=l;
   else if(equal(l,b)) selected=r;
   else if(equal(r,b)) selected=l;
   else{
    conflicts++;
    // Edit vs deletion: retain the edited item; never discard content.
    if(!l||!r) selected=l||r;
    else {selected=r;const financial=k==='notes'&&String(l.category||'').startsWith(R3+'finance');if(financial){out[k].push({id:uid(),title:'Konflik keuangan — periksa salinan',space:'personal',date:today(),updated:new Date().toISOString(),type:'plain',category:'Konflik sinkronisasi',body:'Dua perangkat mengedit isian keuangan yang sama. Versi cloud tetap dihitung. Salinan lokal di bawah hanya untuk pemeriksaan; tidak dihitung dua kali.\n'+l.body,cues:'',summary:''})}else out[k].push({...l,id:uid(),title:l.title+' (salinan konflik)',updated:new Date().toISOString()});}
   }
   if(selected)out[k].push(clone(selected));
  }
 }
 for(const k of new Set([...Object.keys(base.plans),...Object.keys(local.plans),...Object.keys(remote.plans)])){
  const b=base.plans[k],l=local.plans[k],r=remote.plans[k];let selected;
  if(equal(l,r))selected=l;else if(equal(l,b))selected=r;else if(equal(r,b))selected=l;else{
   if(!l||!r){conflicts++;selected=l||r}
   else{
    selected={};let conflicted=false;
    for(const f of ['focus','schedule','reflection']){
     const bv=b?.[f]||'',lv=l[f]||'',rv=r[f]||'';
     if(lv===rv||rv===bv)selected[f]=lv;else if(lv===bv)selected[f]=rv;else{selected[f]=rv;conflicted=true}
    }
    if(conflicted){conflicts++;conflictNote(out,k,l)}
   }
  }
  if(selected)out.plans[k]=clone(selected);
 }
 return {data:out,conflicts};
}
async function derive(pass,salt){
 if(!globalThis.crypto?.subtle)throw Error('Buka aplikasi dengan HTTPS atau localhost yang aman.');
 if(typeof salt!=='string'||from64(salt).length!==16)throw Error('Salt tidak valid.');
 const root=await crypto.subtle.importKey('raw',encoder.encode(pass.normalize('NFC')),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt:from64(salt),iterations:pbkdfIterations,hash:'SHA-256'},root,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function seal(key,salt,object,aad){
 const iv=random(12), ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(aad)},key,encoder.encode(JSON.stringify(object)));
 return {version:2,salt,iv:bytes64(iv),ciphertext:bytes64(new Uint8Array(ciphertext))};
}
async function unseal(key,e,aad){
 if(!e||e.version!==2||typeof e.ciphertext!=='string'||typeof e.iv!=='string'||from64(e.iv).length!==12)throw Error('Paket enkripsi tidak valid.');
 try{const p=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(e.iv),additionalData:encoder.encode(aad)},key,from64(e.ciphertext));return JSON.parse(decoder.decode(p))}
 catch{throw Error('Frasa rahasia salah atau data terenkripsi rusak. Data tidak diubah.')}
}
const cfgOK=c=>c&&typeof c.apiKey==='string'&&/^[A-Za-z0-9_-]{20,100}$/.test(c.apiKey)&&typeof c.projectId==='string'&&/^[a-z][a-z0-9-]{3,62}$/.test(c.projectId);
const ownerOK=u=>typeof u==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(u);
let config=loadJSON(CFG), active=loadJSON(ACTIVE), session=null, authorization=null, statusMessage='', statusKind='', syncBusy=false, syncingTimer=null, syncInterval=null, syncRequested=false, pendingWrites=0, writeError=false, persistTail=Promise.resolve(), lastActivity=Date.now(), lockBusy=false, loginBusy=false;
let mode=active?.mode==='cloud'||active?.mode==='local'?'locked':'legacy';
const stashId=(project,owner)=>CACHE_PREFIX+project+':'+owner;
const localAAD=s=>'ruang:v2:local:'+s.id, cloudAAD=s=>'ruang:v2:cloud:'+s.project+':'+s.owner;
function setStatus(msg,kind=''){statusMessage=msg;statusKind=kind;syncBadge()}
function syncBadge(){const a=$('#syncbar');if(!a)return;let t=mode==='legacy'?'Lokal lama · belum terenkripsi':mode==='locked'?'Vault terkunci':statusMessage|| (mode==='local'?'Vault lokal · terenkripsi':'Vault cloud · terenkripsi');a.className='syncbar '+statusKind;a.innerHTML='<span class="status-dot"></span><span>'+esc(t)+'</span><button onclick="settings()" aria-label="Buka pengaturan privasi">Kelola</button>'}
const originalCloseSheet=closeSheet;
closeSheet=function(){originalCloseSheet();$('#formbody').innerHTML='';};
const originalRender=render;
render=function(){
 if(mode==='locked'){
  $('#spaces').innerHTML='';$('#nav').innerHTML='';$('#nav').style.display='none';
  $('#view').innerHTML='<div class="panel lockcard"><div class="lockicon">🔒</div><h1>Vault terkunci</h1><p class="sub">Catatan terenkripsi. Buka dengan frasa rahasia Bapak.</p><button class="primary" onclick="openUnlock()">Buka vault</button><button class="secondary" onclick="openCloud()">Login / sambungkan cloud</button><button class="link" onclick="switchLegacy()">Buka ruang lokal lama</button></div>';
 }else{
  $('#nav').style.display='';originalRender();
 }
 syncBadge();
};
const originalSave=save;
save=function(){
 if(mode==='legacy')return Promise.resolve(originalSave());
 if(mode==='locked'||!session||lockBusy)return Promise.resolve(false);
 db.space=space;return persistEncrypted().then(ok=>{if(ok&&mode==='cloud')scheduleSync();return ok});
};
function persistEncrypted(){
 if(!session||mode==='locked')return Promise.resolve(false);
 const s=session, payload={data:clone(content(db)),base:clone(s.base),space};pendingWrites++;setStatus(mode==='cloud'?'Menyimpan lokal terenkripsi…':'Menyimpan vault lokal…','busy');
 const attempt=persistTail.catch(()=>{}).then(async()=>{
  const e=await seal(s.key,s.salt,payload,localAAD(s));
  storeJSON(s.id,e);writeError=false;
  return true;
 }).catch(()=>{writeError=true;setStatus('Gagal simpan lokal · jangan tutup aplikasi','error');return false}).finally(()=>pendingWrites--);
 persistTail=attempt;
 return attempt.then(ok=>{if(ok&&session===s&&!pendingWrites){setStatus(mode==='local'?'Vault lokal · tersimpan':authorization?'Tersimpan lokal · menunggu sync':'Tersimpan lokal · login untuk sync','');}return ok});
}
function readLegacy(){try{return normalize(loadJSON(KEY)||blank())}catch{return blank()}}
function clearSession(){
 clearTimeout(syncingTimer);clearInterval(syncInterval);syncInterval=null;syncRequested=false;authorization=null;session=null;db=fresh();space='all';query='';page='home';closeSheet();$('#formbody').innerHTML='';
}
async function lockVault(next='locked'){
 if(mode==='legacy'||mode==='locked'){mode=next;render();return true}
 if(lockBusy)return false;lockBusy=true;
 try{
  // Wait for in-progress sync; its fetch has a timeout.
  while(syncBusy)await new Promise(r=>setTimeout(r,80));
  const ok=await persistEncrypted();if(!ok){alert('Penyimpanan lokal gagal. Ekspor backup terenkripsi terlebih dahulu.');return false}
  clearSession();mode=next;render();return true;
 }finally{lockBusy=false}
}
async function switchLegacy(){
 if(mode==='legacy')return;
 if(mode!=='locked'&&!await lockVault('locked'))return;
 clearSession();mode='legacy';active=null;localStorage.removeItem(ACTIVE);db={...fresh(),...readLegacy()};space='all';setStatus('');render();toast('Ruang lokal lama · terpisah dari vault');
}
function openSession(s,data,sp='all'){
 session=s;mode=s.kind;active=s.kind==='cloud'?{mode:'cloud',project:s.project,owner:s.owner}:{mode:'local'};storeJSON(ACTIVE,active);if(s.kind==='cloud')storeJSON(LAST_CLOUD,active);db={...fresh(),...normalize(data)};space=['all','work','personal'].includes(sp)?sp:'all';page='home';query='';lastActivity=Date.now();closeSheet();$('#formbody').innerHTML='';render();
 if(mode==='cloud'){clearInterval(syncInterval);syncInterval=setInterval(()=>syncNow(false),12000)}
}
function passFields(confirmField=false){
 return '<label for="vpass">Frasa rahasia enkripsi</label><input id="vpass" type="password" autocomplete="off" required placeholder="Frasa rahasia (berbeda dari password login)">'+(confirmField?'<label for="vpass2">Ulangi frasa rahasia</label><input id="vpass2" type="password" autocomplete="off" required>':'');
}
function passOK(p){return p.length>=16&&p.length<=512}
function genPhrase(){let p=bytes64(random(24)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');const f=$('#vpass');f.type='text';f.value=p;if($('#vpass2'))$('#vpass2').value=p;alert('Simpan frasa ini di password manager atau catatan pemulihan offline. Jangan kirim kepada siapa pun.')}
function setupPhraseInfo(){return '<p class="small">Gunakan minimal 16 karakter yang kuat, idealnya frasa acak. Kehilangan frasa berarti kehilangan kemampuan membuka data; reset password akun tidak memulihkannya.</p><button type="button" class="link" onclick="genPhrase()">Buat frasa pemulihan acak yang kuat</button>'}
function migrateOption(){return hasData(readLegacy())?'<label class="checklabel"><input type="checkbox" id="migrate"> Salin data versi 1 dari perangkat ini ke vault (data lama tetap ada).</label>':''}
function showFormError(msg){const x=$('#verror');if(x)x.textContent=msg}
function openLocal(){
 if(mode==='local'){settings();return}
 if(mode==='cloud'){alert('Kunci vault cloud dahulu untuk pindah ruang.');return}
 const cache=loadJSON(LOCAL_CACHE), isNew=!cache;
 openSheet(isNew?'Buat vault lokal':'Buka vault lokal','<p class="sub">Vault ini terenkripsi dan tidak terhubung ke Firebase. Data hanya ada pada perangkat/browser ini.</p><form id="vform">'+passFields(isNew)+(isNew?setupPhraseInfo()+migrateOption():'')+'<p id="verror" class="error small" role="alert"></p><button class="primary full" type="submit">'+(isNew?'Buat vault lokal':'Buka')+'</button></form>');
 $('#vform').onsubmit=async e=>{
  e.preventDefault();if(loginBusy)return;loginBusy=true;const form=e.target,btn=form.querySelector('button[type=submit]');btn.disabled=true;
  try{const p=$('#vpass').value, migrate=$('#migrate')?.checked;if(isNew&&(!passOK(p)||p!==$('#vpass2').value))throw Error('Frasa minimal 16 karakter dan konfirmasi harus sama.');
   const salt=cache?.salt||bytes64(random(16)),key=await derive(p,salt),s={kind:'local',id:LOCAL_CACHE,key,salt,base:blank()};
   const d=cache?await unseal(key,cache,localAAD(s)):{data:migrate?readLegacy():blank(),space:'all'};
   const sanitized=normalize(d.data);openSession(s,sanitized,d.space);await persistEncrypted();toast('Vault lokal terbuka');
  }catch(err){showFormError(err.message)}finally{loginBusy=false;btn.disabled=false}
 };
}
function openUnlock(){
 if(active?.mode==='local'){openLocal();return}
 const target=active?.mode==='cloud'?active:loadJSON(LAST_CLOUD);
 if(target?.mode!=='cloud'){openCloud();return}
 const id=stashId(target.project,target.owner),cache=loadJSON(id);
 if(!cache){openCloud();return}
 openSheet('Buka vault cloud offline','<p class="sub">Buka salinan terenkripsi pada perangkat ini. Login diperlukan untuk melanjutkan sinkronisasi.</p><form id="vform">'+passFields()+'<p id="verror" class="error small" role="alert"></p><button class="primary full" type="submit">Buka salinan lokal</button><button class="link" type="button" onclick="openCloud()">Login dan sinkronkan</button></form>');
 $('#vform').onsubmit=async e=>{
  e.preventDefault();if(loginBusy)return;loginBusy=true;const btn=e.target.querySelector('button[type=submit]');btn.disabled=true;
  try{const s={kind:'cloud',project:target.project,owner:target.owner,id,salt:cache.salt,key:await derive($('#vpass').value,cache.salt),base:blank()};
   const d=await unseal(s.key,cache,localAAD(s));s.base=normalize(d.base);openSession(s,normalize(d.data),d.space);setStatus('Offline · login untuk sinkronisasi');
  }catch(err){showFormError(err.message)}finally{loginBusy=false;btn.disabled=false}
 };
}
function configure(){
 if(mode==='cloud'&&session){alert('Kunci vault sebelum mengganti konfigurasi.');return}
 openSheet('Konfigurasi Firebase','<p class="sub">Masukkan Project ID dan Web API Key dari Firebase Console → Project settings → Your apps. Ini bukan password atau kunci enkripsi.</p><form id="vconfig">'+field('Project ID','project',config?.projectId,'text',true)+field('Web API Key','apikey',config?.apiKey,'text',true)+'<p id="verror" class="error small" role="alert"></p><button type="submit" class="primary full">Simpan konfigurasi</button></form>');
 $('#vconfig').onsubmit=e=>{e.preventDefault();const c={projectId:$('#f-project').value.trim(),apiKey:$('#f-apikey').value.trim()};if(!cfgOK(c)){showFormError('Periksa Project ID dan Web API Key.');return}try{storeJSON(CFG,c);config=c;openCloud()}catch{showFormError('Konfigurasi tidak dapat disimpan di perangkat ini.')}};
}
async function http(url,options={}){
 const c=new AbortController(), t=setTimeout(()=>c.abort(),12000);
 try{const res=await fetch(url,{...options,signal:c.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});let result;try{result=await res.json()}catch{result={}}return {status:res.status,ok:res.ok,body:result}}finally{clearTimeout(t)}
}
async function login(email,password){
 const res=await http('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(config.apiKey),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
 if(!res.ok||!ownerOK(res.body.localId))throw Error('Login gagal. Periksa email, password, API key dan konfigurasi Authentication.');
 return {uid:res.body.localId,token:res.body.idToken,refresh:res.body.refreshToken,expires:Date.now()+Number(res.body.expiresIn||3600)*1000,key:config.apiKey,project:config.projectId};
}
async function authToken(a){
 if(a.expires>Date.now()+60000)return a.token;
 const res=await http('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(a.key),{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:a.refresh})});
 if(!res.ok||res.body.user_id!==a.uid)throw Error('Sesi login berakhir. Silakan login kembali.');
 a.token=res.body.id_token;a.refresh=res.body.refresh_token;a.expires=Date.now()+Number(res.body.expires_in||3600)*1000;return a.token;
}
const docURL=a=>'https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(a.project)+'/databases/(default)/documents/users/'+encodeURIComponent(a.uid)+'/vault/state';
function extractCloud(f){
 const e={version:Number(f?.version?.integerValue),salt:f?.salt?.stringValue,iv:f?.iv?.stringValue,ciphertext:f?.ciphertext?.stringValue};
 if(e.version!==2||!e.salt||!e.iv||!e.ciphertext||e.ciphertext.length>850000)throw Error('Format vault cloud tidak valid.');
 return e;
}
async function cloudRead(a){
 const token=await authToken(a),res=await http(docURL(a),{headers:{Authorization:'Bearer '+token}});
 if(res.status===404){if(res.body?.error?.status==='NOT_FOUND')return null;throw Error('Database Firestore belum tersedia.')}
 if(!res.ok)throw Error('Akses database gagal ('+res.status+'). Periksa Firestore Rules dan UID pemilik.');
 return {envelope:extractCloud(res.body.fields),time:res.body.updateTime};
}
async function cloudWrite(a,e,previous){
 if(e.ciphertext.length>850000)throw Error('Batas ukuran vault cloud tercapai. Ekspor backup terenkripsi dan kurangi data.');
 const token=await authToken(a),query=previous?'currentDocument.updateTime='+encodeURIComponent(previous):'currentDocument.exists=false';
 const res=await http(docURL(a)+'?'+query,{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({fields:{version:{integerValue:'2'},salt:{stringValue:e.salt},iv:{stringValue:e.iv},ciphertext:{stringValue:e.ciphertext}}})});
 if([409,412].includes(res.status)||['FAILED_PRECONDITION','ALREADY_EXISTS','ABORTED'].includes(res.body?.error?.status))return false;
 if(!res.ok)throw Error('Gagal menulis cloud ('+res.status+'). Periksa Rules, akses, dan kuota.');
 return true;
}
function openCloud(){
 if(mode==='local'){alert('Kunci vault lokal dahulu untuk pindah ruang.');return}
 if(!cfgOK(config)){configure();return}
 if(mode==='cloud'&&authorization){settings();return}
 openSheet('Login Private Sync','<p class="sub">Project: '+esc(config.projectId)+'. Gunakan email/password akun Firebase yang dibuat di Console. Frasa rahasia tidak dikirim ke Firebase.</p><form id="vform">'+field('Email akun','email','','email',true)+'<label for="accountpass">Password akun</label><input id="accountpass" type="password" autocomplete="current-password" required>'+passFields()+'<label for="vpass2">Ulangi frasa (wajib saat membuat vault baru)</label><input id="vpass2" type="password" autocomplete="off"><p class="small">Perangkat pertama: tentukan frasa rahasia kuat (min. 16 karakter). Perangkat berikutnya: gunakan frasa yang sama.</p>'+setupPhraseInfo()+migrateOption()+'<p id="verror" class="error small" role="alert"></p><button type="submit" class="primary full">Login & buka vault</button><button type="button" class="link" onclick="configure()">Ganti konfigurasi</button></form>');
 $('#vform').onsubmit=async e=>{
  e.preventDefault();if(loginBusy)return;loginBusy=true;const btn=e.target.querySelector('button[type=submit]');btn.disabled=true;
  try{
   const p=$('#vpass').value, confirmPass=$('#vpass2').value, migrate=$('#migrate')?.checked===true,email=$('#f-email').value.trim(),password=$('#accountpass').value;
   if(!passOK(p))throw Error('Frasa rahasia minimal 16 karakter.');
   const a=await login(email,password);
   if(mode==='cloud'&&session&& (session.project!==a.project||session.owner!==a.uid))throw Error('Akun berbeda dari vault yang terbuka. Kunci vault dahulu.');
   let remote=await cloudRead(a), id=stashId(a.project,a.uid), cache=loadJSON(id);if(!remote&&!cache&&p!==confirmPass)throw Error('Konfirmasi frasa rahasia diperlukan untuk vault baru.');
   if(cache&&remote&&cache.salt!==remote.envelope.salt)throw Error('Kunci vault cloud berbeda dari cache. Jangan hapus cache; ekspor backup dari vault offline.');
   const salt=remote?.envelope.salt||cache?.salt||bytes64(random(16));
   const s={kind:'cloud',id,project:a.project,owner:a.uid,salt,key:await derive(p,salt),base:blank()};
   let local=blank(),base=blank(),sp='all';
   if(cache){const d=await unseal(s.key,cache,localAAD(s));local=normalize(d.data);base=normalize(d.base);sp=d.space}
   if(mode==='cloud'&&session){await persistTail;if(writeError)throw Error('Simpan lokal gagal. Ekspor backup sebelum login ulang.');local=clone(content(db));base=clone(session.base);sp=space;}
   if(remote){const r=normalize(await unseal(s.key,remote.envelope,cloudAAD(s)));local=mergeData(base,local,r).data;base=r}
   else if(hasData(base))throw Error('Vault cloud tidak ditemukan, tetapi cache pernah tersinkron. Data lokal dipertahankan; periksa database sebelum melanjutkan.');
   if(migrate){if(!confirm('Salin data Ruang lama dari perangkat ini ke cloud dalam bentuk terenkripsi?'))throw Error('Migrasi dibatalkan.');local=mergeData(blank(),readLegacy(),local).data}
   if(!remote){const e=await seal(s.key,s.salt,local,cloudAAD(s));if(!await cloudWrite(a,e,null))throw Error('Vault baru dibuat perangkat lain. Silakan login kembali dengan frasa yang sama.');base=clone(local)}
   s.base=base;authorization=a;openSession(s,local,sp);await persistEncrypted();scheduleSync(0);toast('Vault cloud terbuka');
  }catch(err){showFormError(err.name==='AbortError'?'Koneksi habis waktu. Coba lagi.':err.message)}finally{loginBusy=false;btn.disabled=false}
 };
}
function scheduleSync(delay=650){if(mode!=='cloud'||!authorization||lockBusy)return;clearTimeout(syncingTimer);syncingTimer=setTimeout(()=>syncNow(false),delay)}
function editing(){return !$('#modal').hidden||['TEXTAREA','INPUT','SELECT'].includes(document.activeElement?.tagName)}
async function syncNow(explicit=false){
 if(mode!=='cloud'||!session||!authorization||lockBusy)return;
 if(syncBusy){syncRequested=true;return}
 if(!navigator.onLine){setStatus('Offline · data tersimpan terenkripsi');return}
 if(!explicit&&(document.hidden||editing()))return;
 const s=session,a=authorization;syncBusy=true;setStatus('Sinkronisasi terenkripsi…','busy');
 try{
  await persistTail;if(writeError)throw Error('Penyimpanan lokal gagal.');
  for(let attempt=0;attempt<3;attempt++){
   const remote=await cloudRead(a);
   if(session!==s||lockBusy)return;
   if(!remote)throw Error('Vault cloud tidak ditemukan. Cache dipertahankan.');
   if(remote.envelope.salt!==s.salt)throw Error('Kunci cloud berubah. Data lokal dipertahankan.');
   const r=normalize(await unseal(s.key,remote.envelope,cloudAAD(s)));
   if(session!==s||lockBusy)return;
   if(editing()){setStatus('Tersimpan lokal · sync setelah selesai edit');return}
   const l=clone(content(db)),merged=mergeData(s.base,l,r),different=!sameContent(l,merged.data);
   if(different){db={...fresh(),...merged.data};db.space=space;render();if(merged.conflicts)toast('Konflik edit: salinan dipertahankan')}
   s.base=clone(r);await persistEncrypted();if(writeError)throw Error('Penyimpanan lokal gagal.');
   const snapshot=clone(content(db));
   if(sameContent(snapshot,r)){setStatus('Tersinkron · '+new Date().toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}),'ok');return}
   const e=await seal(s.key,s.salt,snapshot,cloudAAD(s));
   if(!await cloudWrite(a,e,remote.time))continue;
   s.base=clone(snapshot);await persistEncrypted();
   if(writeError)throw Error('Cloud tersimpan, tetapi penyimpanan lokal gagal.');
   if(!sameContent(content(db),snapshot)){syncRequested=true;setStatus('Perubahan baru · menunggu sync');return}
   setStatus('Tersinkron · '+new Date().toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}),'ok');return;
  }
  throw Error('Vault berubah di perangkat lain. Sinkronisasi akan dicoba ulang.');
 }catch(err){setStatus((navigator.onLine?err.name==='AbortError'?'Koneksi habis waktu · data lokal aman':err.message:'Offline · menunggu koneksi'),'error')}
 finally{syncBusy=false;if(syncRequested){syncRequested=false;scheduleSync(900)}}
}
function downloadJSON(obj,name){const blob=new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),3000)}
const legacyExport=exportData;
exportData=async function(){
 if(mode==='legacy'){legacyExport();return}
 if(!session)return;
 try{const backup=await seal(session.key,session.salt,clone(content(db)),'ruang:v2:backup');downloadJSON({format:'ruang-encrypted-backup',envelope:backup},'Ruang-private-'+today()+'.json');toast('Backup terenkripsi dibuat')}
 catch{alert('Gagal membuat backup.')}
};
async function mergeImported(data){
 const clean=normalize(data);
 if(!confirm('Gabungkan data backup ke ruang aktif? Data saat ini tidak dihapus. Jika ID sama dan isi berbeda, salinan konflik dipertahankan.'))return;
 const merged=mergeData(blank(),clean,content(db));db={...fresh(),...merged.data};db.space=space;
 if(await save()){closeSheet();render();toast('Backup digabungkan')}
}
async function importPrivate(input){
 const f=input.files[0];if(!f)return;
 try{const data=JSON.parse(await f.text());
  if(data.format!=='ruang-encrypted-backup'){await mergeImported(data);return}
  openSheet('Buka backup terenkripsi','<p class="sub">Masukkan frasa rahasia dari backup, bukan password login.</p><form id="backupform">'+passFields()+'<p id="verror" class="error small" role="alert"></p><button type="submit" class="primary full">Buka & gabungkan</button></form>');
  $('#backupform').onsubmit=async e=>{
   e.preventDefault();const btn=e.target.querySelector('button');btn.disabled=true;try{const p=$('#vpass').value;await mergeImported(await unseal(await derive(p,data.envelope.salt),data.envelope,'ruang:v2:backup'))}catch(err){showFormError(err.message)}finally{btn.disabled=false}
  };
 }catch(err){alert(err.message||'Backup tidak valid.')}finally{input.value=''}
}
async function migrateLegacy(){
 if(mode==='legacy'||mode==='locked')return;
 const old=readLegacy();if(!hasData(old)){toast('Tidak ada data lama');return}
 if(!confirm('Salin data lama ke '+(mode==='cloud'?'vault cloud terenkripsi':'vault lokal')+'? Salinan lama tetap dipertahankan.'))return;
 const merged=mergeData(blank(),old,content(db));db={...fresh(),...merged.data};if(await save()){closeSheet();render();toast('Data lama disalin')}
}
function removeLegacy(){
 if(!confirm('Hapus hanya salinan Ruang v1 yang belum terenkripsi dari perangkat ini? Pastikan backup dan migrasi berhasil. Vault tidak dihapus.'))return;
 localStorage.removeItem(KEY);if(mode==='legacy'){db=fresh();space='all';render()}settings();toast('Salinan lama dihapus');
}
settings=function(){
 const local=mode==='local',cloud=mode==='cloud',locked=mode==='locked',legacy=mode==='legacy';
 let body='<div class="panel"><div class="settings-row"><h3>Privasi & sinkronisasi</h3><p class="sub">'+esc(legacy?'Ruang versi lama masih tersimpan di browser tanpa enkripsi aplikasi. Tidak pernah dikirim otomatis.':locked?'Vault terkunci.':local?'Vault lokal terenkripsi, tidak dikirim ke cloud.':'Vault cloud terenkripsi. '+(authorization?'Login aktif.':'Offline; login untuk melanjutkan sinkronisasi.'))+'</p>';
 if(locked)body+='<button class="primary full" onclick="openUnlock()">Buka vault</button>';
 if(cloud)body+='<button class="secondary full" onclick="'+(authorization?'closeSheet();syncNow(true)':'openCloud()')+'">'+(authorization?'Sinkronkan sekarang':'Login untuk sync')+'</button>';
 if(cloud||local)body+='<button class="secondary full" onclick="lockVault()">Kunci vault</button>';
 if(legacy&&loadJSON(LAST_CLOUD))body+='<button class="secondary full" onclick="openUnlock()">Buka salinan cloud offline</button>';
 if(legacy||locked)body+='<button class="primary full" onclick="openCloud()">Login / buat vault cloud</button><button class="secondary full" onclick="openLocal()">Vault lokal terenkripsi</button><button class="link" onclick="configure()">Konfigurasi Firebase</button>';
 if(!legacy)body+='<button class="link full" onclick="switchLegacy()">Buka ruang lokal lama (terpisah)</button>';
 body+='</div>';
 if(!locked)body+='<div class="settings-row"><h3>Backup & migrasi</h3><p class="sub">'+(legacy?'Backup versi lama tidak terenkripsi. Simpan aman.':'Backup terenkripsi membutuhkan frasa rahasia yang dipakai saat backup.')+'</p><button class="secondary full" onclick="exportData()">Ekspor '+(legacy?'backup JSON (plain)':'backup terenkripsi')+'</button><label>Gabungkan backup JSON lama atau terenkripsi</label><input type="file" accept=".json,application/json" onchange="importPrivate(this)">'+(!legacy&&hasData(readLegacy())?'<button class="secondary full" onclick="migrateLegacy()">Salin data v1 ke vault ini</button>':'')+(hasData(readLegacy())?'<button class="link danger" onclick="removeLegacy()">Hapus salinan lama setelah backup</button>':'')+'</div>';
 body+='<div class="settings-row"><h3>Ruang 3.2 · Life & Work</h3><p class="sub">Kunci otomatis setelah 5 menit tidak aktif. Frasa rahasia tidak disimpan atau dikirim; simpan di password manager. Vault cloud sinkron berkala saat aplikasi terbuka & online. Jangan simpan informasi yang dilarang kebijakan organisasi.</p></div></div>';
 openSheet('Pengaturan',body);
};
window.addEventListener('online',()=>scheduleSync(0));
window.addEventListener('offline',()=>{if(mode==='cloud')setStatus('Offline · akan sinkron saat online')});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if((mode==='cloud'||mode==='local')&&Date.now()-lastActivity>=300000)lockVault();else scheduleSync(0)}});
for(const evt of ['pointerdown','keydown','input','touchstart'])document.addEventListener(evt,()=>{lastActivity=Date.now()},{passive:true});
setInterval(()=>{if((mode==='cloud'||mode==='local')&&Date.now()-lastActivity>=300000&&!lockBusy)lockVault()},15000);
window.addEventListener('beforeunload',e=>{if(pendingWrites||writeError){e.preventDefault();e.returnValue=''}});
function initPrivate(){
 $('#settings').innerHTML=ico('settings');$('#settings').onclick=()=>settings();
 if(mode==='locked'){db=fresh();space='all';}else{db={...fresh(),...readLegacy()};}
 render();
 if('serviceWorker' in navigator&&['https:','http:'].includes(location.protocol))navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
initPrivate();
