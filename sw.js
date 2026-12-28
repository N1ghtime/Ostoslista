const prefix='ostoslista:'+self.registration.scope,version=prefix+'d7852210c4174fc2',files=["apache-license.txt","app.mjs","app.webmanifest","bag.svg","data.mjs","device.mjs","editor.mjs","history.mjs","icon.svg","index.html","NOTICE.txt","ort-license.txt","personal.mjs","planner.mjs","recipes.mjs","share.mjs","shop.mjs","ui.css","ui.mjs","starter.txt"]
self.addEventListener('install',e=>e.waitUntil(caches.open(version).then(c=>c.addAll(['./',...files]))))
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
