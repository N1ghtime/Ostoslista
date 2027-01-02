const prefix='ostoslista:'+self.registration.scope,version=prefix+'27c7790313fa0f07',files=["apache-license.txt","app.mjs","app.webmanifest","archive-ui.mjs","archive.mjs","bag.svg","capture.mjs","catalogue-import.mjs","catalogue-ui.mjs","daily.mjs","data.mjs","departments.mjs","device.mjs","dictionary.mjs","editor.mjs","family-catalog.mjs","family-data.mjs","family-sync.mjs","family-ui.mjs","family-wire.mjs","handwriting.mjs","help.mjs","history.mjs","icon.svg","index.html","NOTICE.txt","ocr.mjs","ort-license.txt","personal.mjs","planner.mjs","reading.mjs","recipes.mjs","release.mjs","share.mjs","shop.mjs","starter.txt","ui.css","ui.mjs","views.mjs","zip.mjs","words.txt","qrcode.mjs"]
// Reuse previously installed recognition files only if this build expects identical bytes.
const optionalHashes={"detect.onnx":"d2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9","latin.onnx":"b20bd37c168a570f583afbc8cd7925603890efbcdc000a59e22c269d160b5f5a","chars.txt":"3c0a8a79b612653c25f765271714f71281e4e955962c153e272b7b8c1d2b13ff","ort.wasm.min.mjs":"6ef726f355b791129f7ddf3f62e7877a16b9b777abe87004b8ab306e6b9cf265","ort-wasm-simd-threaded.wasm":"71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4","ort-wasm-simd-threaded.mjs":"30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8"}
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
