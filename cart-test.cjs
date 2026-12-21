const z=require('node:zlib'),assert=require('node:assert/strict');
const ids=['110880850','110854467','100717437','111210842','100000646'];
const entries=ids.map((id,i)=>['id',id+'_'+(i===3?2:1)+'_'+(i===1?'KG':'KPL')]);
const data=new URLSearchParams(entries).toString();
const payload=z.deflateRawSync(data).toString('base64');
assert.deepEqual([...new URLSearchParams(z.inflateRawSync(Buffer.from(payload,'base64')).toString())],entries);
console.log('https://www.s-kaupat.fi/ostoskoriin/'+encodeURIComponent(payload)+'?title=Ostoslista');
