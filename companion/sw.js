const prefix='ostoslista:'+self.registration.scope,version=prefix+'__REVISION__',files=/*FILES*/[]
// Reuse previously installed recognition files only if this build expects identical bytes.
const optionalHashes=/*OPTIONAL*/{}
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const fresh=await caches.open(version)
 await fresh.addAll(['./',...files])
 for(const key of await caches.keys()){
  if(!key.startsWith(prefix)||key===version)continue
  const old=await caches.open(key)
  for(const [name,expected] of Object.entries(optionalHashes)){
   try{
    const response=await old.match(name)
    if(!response)continue
    const bytes=await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer())
    if(Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')===expected)await fresh.put(name,response)
   }catch{/* Optional assets can be reinstalled from settings. */}
  }
 }
})()))
self.addEventListener('message',e=>{if(e.data==='activate')self.skipWaiting()})
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==version)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(e.request.method!=='GET'||!u.href.startsWith(self.registration.scope)||u.search)return
 const path=u.href.slice(self.registration.scope.length)
 const optional=['ocr.mjs','detect.onnx','latin.onnx','chars.txt','words.txt','ort.wasm.min.mjs','ort-wasm-simd-threaded.wasm','ort-wasm-simd-threaded.mjs','sql-wasm.js','sql-wasm.wasm']
 if(path&&!files.includes(path)&&!optional.includes(path))return
 e.respondWith((async()=>{
 const cache=await caches.open(version),saved=await cache.match(e.request)
 if(saved)return saved
 const response=await fetch(e.request)
 if(response.ok)await cache.put(e.request,response.clone())
 return response
 })())
})
