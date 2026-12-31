import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../workers/private-media/index.js'
import { creatorLayoutFiles } from '../lib/creator-layout-files.js'
const env={PARTY_R2_MEDIA_URL:'https://private.example.workers.dev/',PARTY_R2_MEDIA_SECRET:'11'.repeat(32)}
const pages=['penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn']
function fixture(){
  const objects=new Map()
  let version=0
  const PRIVATE_MEDIA={
    async get(key){const obj=objects.get(key);return obj?{body:obj.bytes.slice(),size:obj.bytes.length,httpEtag:obj.etag}:null},
    async put(key,bytes,{onlyIf}){
      const prev=objects.get(key)
      if(onlyIf.get('If-None-Match')==='*'&&prev)return null
      if(onlyIf.has('If-Match')&&prev?.etag!==onlyIf.get('If-Match'))return null
      const etag='"'+(++version).toString(16)+'"'
      objects.set(key,{bytes:bytes.slice(),etag})
      return {httpEtag:etag,size:bytes.length}
    }
  }
  let last
  const fetcher=async(url,init)=>{last=new Request(url,init);return worker.fetch(last.clone(),{...env,PRIVATE_MEDIA})}
  return {objects,PRIVATE_MEDIA,store:creatorLayoutFiles(env,fetcher),last:()=>last}
}
test('roundtrip all twenty creator layouts without database access',async()=>{
  const {store,objects}=fixture()
  for(const surface of ['afterhours','stripagram'])for(const area of pages){
    const row={revision:7,content:{posts:[{title:area}],bannerId:null}}
    assert.deepEqual(await store.seed(surface,area,row),row)
    assert.deepEqual(await store.read(surface,area),row)
  }
  assert.equal(objects.size,20)
})
test('atomic revision/ETag compare and swap rejects concurrent writes',async()=>{
  const {store}=fixture()
  await store.seed('afterhours','beth',{revision:8,content:{posts:[]}})
  const results=await Promise.all([
    store.save('afterhours','beth',8,{posts:['first']}),
    store.save('afterhours','beth',8,{posts:['second']})
  ])
  assert.equal(results.filter(Boolean).length,1)
  assert.equal((await store.read('afterhours','beth')).revision,9)
  assert.equal(await store.save('afterhours','beth',8,{posts:[]}),null)
})
test('missing files fail closed and seed never overwrites an existing layout',async()=>{
  const {store}=fixture()
  await assert.rejects(store.read('stripagram','annie'))
  await assert.rejects(store.save('stripagram','annie',0,{posts:[]}))
  const row={revision:2,content:{posts:[]}}
  await store.seed('stripagram','annie',row)
  assert.deepEqual(await store.seed('stripagram','annie',row),row)
  await assert.rejects(store.seed('stripagram','annie',{revision:3,content:{posts:[]}}))
  assert.deepEqual(await store.read('stripagram','annie'),row)
})
test('untrusted origin, unsigned, modified key and modified content do not write',async()=>{
  const f=fixture(),row={revision:1,content:{posts:[]}}
  await f.store.seed('afterhours','penny',row)
  // Capture the authenticated PUT through the normal transport.
  const writes=[]
  const store=creatorLayoutFiles(env,async(url,init)=>{
    const request=new Request(url,init)
    if(request.method==='PUT')writes.push(request.clone())
    return worker.fetch(request,{...env,PRIVATE_MEDIA:f.PRIVATE_MEDIA})
  })
  await store.save('afterhours','penny',1,{posts:['updated']})
  const request=writes[0],url=new URL(request.url)
  const forged=new Headers(request.headers)
  forged.set('Origin','https://party.wildcarddev.com')
  assert.equal((await worker.fetch(new Request(request.url,{method:'PUT',headers:forged,body:await request.clone().arrayBuffer()}),{...env,PRIVATE_MEDIA:f.PRIVATE_MEDIA})).status,403)
  assert.equal((await worker.fetch(new Request(request.url),{...env,PRIVATE_MEDIA:f.PRIVATE_MEDIA})).status,403)
  url.searchParams.set('key','creator-layouts-v1/afterhours/beth.json')
  assert.equal((await worker.fetch(new Request(url,{method:'PUT',headers:request.headers,body:await request.clone().arrayBuffer()}),{...env,PRIVATE_MEDIA:f.PRIVATE_MEDIA})).status,403)
  const tampered=(await request.clone().text()).replace('updated','altered')
  forged.delete('Origin')
  assert.equal((await worker.fetch(new Request(request.url,{method:'PUT',headers:forged,body:tampered}),{...env,PRIVATE_MEDIA:f.PRIVATE_MEDIA})).status,403)
  assert.equal(f.objects.size,1)
  assert.equal((await store.read('afterhours','penny')).revision,2)
})
test('invalid key, over-limit JSON and invalid revision rejected',async()=>{
  const {store,objects}=fixture()
  await assert.rejects(store.seed('afterhours','../other',{revision:0,content:{}}))
  await assert.rejects(store.seed('afterhours','beth',{revision:0,content:{x:'a'.repeat(1024*1024)}}))
  await assert.rejects(store.seed('afterhours','beth',{revision:-1,content:{}}))
  assert.equal(objects.size,0)
})
test('catalog and separate previews use strictly scoped ordinary JSON files',async()=>{
  const {store,objects}=fixture()
  const id='76543210-abcd-1234-abcd-0123456789ab'
  const catalog={revision:0,content:{records:[{id,area:'penny',has_thumbnail:true}]}}
  const preview={revision:0,content:{webp:'aGVsbG8='}}
  await store.seed('catalog','all',catalog)
  await store.seed('preview',id,preview)
  assert.deepEqual(await store.read('catalog','all'),catalog)
  assert.deepEqual(await store.read('preview',id),preview)
  assert.equal(objects.size,2)
  await assert.rejects(store.seed('preview','../../catalog',{revision:0,content:{}}))
  await assert.rejects(store.seed('preview',id,{revision:0,content:{webp:'a'.repeat(256*1024)}}))
})
test('readback remains valid when edge compression strips or weakens the HTTP ETag',async()=>{
 const f=fixture()
 const store=creatorLayoutFiles(env,async(url,init)=>{
  const res=await worker.fetch(new Request(url,init),{...env,PRIVATE_MEDIA:f.PRIVATE_MEDIA})
  if(res.status!==200)return res
  const headers=new Headers(res.headers)
  headers.set('ETag','W/'+headers.get('ETag'))
  return new Response(res.body,{status:res.status,headers})
 })
 const row={revision:2,content:{posts:[]}}
 assert.deepEqual(await store.seed('afterhours','beth',row),row)
 assert.deepEqual(await store.save('afterhours','beth',2,{posts:['updated']}),{revision:3,content:{posts:['updated']}})
})
