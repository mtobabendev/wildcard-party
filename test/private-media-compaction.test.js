import test from 'node:test'
import assert from 'node:assert/strict'
import {mediaCatalogFiles} from '../lib/media-catalog-files.js'
import {duplicateCandidates,identicalPrivateObjects} from '../lib/private-media-compaction.js'
const id=n=>'aaaaaaaa-aaaa-4aaa-aaaa-'+String(n).padStart(12,'0')
const row=(n,area='penny')=>({id:id(n),uploaded_by:id(100),area,state:'ready',byte_size:3,content_type:'image/webp',display_name:'test-'+n+'.webp',collection_override:null,has_thumbnail:false,created_at:'2026-12-30T00:00:00.000Z',storage_key:'afterhours-v2/'+area+'/'+id(n)})
const fixture=entries=>{
 let stored={revision:0,content:{records:structuredClone(entries)}}
 return mediaCatalogFiles({
  async read(){return structuredClone(stored)},
  async save(s,a,revision,content){if(stored.revision!==revision)return null;stored={revision:revision+1,content:structuredClone(content)};return stored}
 })
}
const compare=map=>(a,b)=>identicalPrivateObjects(a,b,{sign:async r=>'https://example.invalid/'+r.id,fetcher:async url=>{const bytes=map[url.split('/').at(-1)];return new Response(bytes,{headers:{'Content-Type':'image/webp','Content-Length':String(bytes.length)}})}})
test('groups each ready physical object once; ignores pending rows',()=>{
 const a=row(1),b=row(2,'beth'),c={...row(3),storage_key:a.storage_key},d={...row(4),state:'pending'}
 assert.deepEqual(duplicateCandidates([a,b,c,d]),[{keepId:a.id,dropId:b.id,byteSize:3}])
})
test('exact duplicates preserve IDs, names, areas, galleries and independent removal',async()=>{
 const a=row(1),b={...row(2,'beth'),collection_override:'Gallery'},c=row(3,'annie'),catalog=fixture([a,b,c])
 const verify=compare({[a.id]:'abc',[b.id]:'abc',[c.id]:'xyz'})
 assert.equal(await catalog.consolidate(a.id,b.id,verify),true)
 assert.deepEqual(await catalog.find(b.id),{...b,storage_key:a.storage_key})
 assert.deepEqual(await catalog.ready('beth'),[{...b,storage_key:a.storage_key}])
 assert.equal(await catalog.consolidate(a.id,c.id,verify),false)
 assert.deepEqual(await catalog.find(c.id),c)
 assert.equal(await catalog.reserve({...row(4),storage_key:a.storage_key,state:'pending'}),false)
 assert.equal(await catalog.remove({id:a.id,area:a.area,name:a.display_name}),true)
 assert.deepEqual(await catalog.find(b.id),{...b,storage_key:a.storage_key})
})
test('conflicting references and pending aliases fail closed',async()=>{
 const a=row(1),b={...row(2),storage_key:a.storage_key,byte_size:4}
 await assert.rejects(fixture([a,b]).read(),/Conflicting/)
 await assert.rejects(fixture([a,{...b,byte_size:3,state:'pending'}]).read(),/Conflicting/)
})
test('changed records cannot commit stale verification',async()=>{
 const a=row(1),b=row(2),catalog=fixture([a,b])
 assert.equal(await catalog.consolidate(a.id,b.id,async()=>{await catalog.remove({id:b.id,area:b.area,name:b.display_name});return true}),false)
})
test('size mismatch rejects; different bytes remain distinct',async()=>{
 const a=row(1),b=row(2)
 await assert.rejects(compare({[a.id]:'abc',[b.id]:'ab'})(a,b),/metadata mismatch/)
 assert.equal(await compare({[a.id]:'abc',[b.id]:'abd'})(a,b),false)
})
