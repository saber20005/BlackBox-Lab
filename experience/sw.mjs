import { CACHE, PUBLIC_GUIDE, requestKind } from './policy.mjs';
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const url = new URL(PUBLIC_GUIDE, self.location.origin);
    const response = await fetch(url, {credentials:'omit',cache:'no-store',redirect:'error'});
    if (!response.ok || response.redirected || !response.headers.get('content-type')?.includes('text/html') ||
        !(await response.clone().text()).includes('data-offline-public="blackbox-v1"')) throw new Error('Public guide unavailable');
    const cache = await caches.open(CACHE);
    await cache.put(url.href, response);
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if(key.startsWith('blackbox-public-guide-') && key!==CACHE) await caches.delete(key);
  })());
});
self.addEventListener('fetch', event => {
  const kind=requestKind(event.request,self.location.origin);
  if(!kind)return;
  event.respondWith((async()=>{
    const cached=()=>caches.open(CACHE).then(c=>c.match(new URL(PUBLIC_GUIDE,self.location.origin).href));
    if(kind==='guide'){const guide=await cached();if(guide)return guide;}
    try{return await fetch(event.request);}
    catch{const guide=await cached();return guide||Response.error();}
  })());
});
