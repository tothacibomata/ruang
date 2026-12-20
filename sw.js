const CACHE='ruang-private-v3.2.0';const ASSETS=['./','./index.html','./private.js','./growth.js','./finance.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('ruang-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope))return;
 if(!ASSETS.some(a=>new URL(a,self.registration.scope).href===u.href)&&e.request.mode!=='navigate')return;
 e.respondWith((async()=>{try{const r=await fetch(e.request);if(r.ok){const c=await caches.open(CACHE);await c.put(e.request,r.clone());}return r}catch{return (await caches.match(e.request))||(e.request.mode==='navigate'?await caches.match('./index.html'):null)||Response.error()}})());
});
