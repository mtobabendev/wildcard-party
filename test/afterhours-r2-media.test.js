import test from 'node:test'
import assert from 'node:assert/strict'
import { signedR2MediaUrl, verifyR2ReadTicket, requireOriginalMediaStorage } from '../lib/afterhours-r2-ticket.js'
import worker, { parseByteRange } from '../workers/private-media/index.js'

const secret='ab'.repeat(32)
const env={PARTY_R2_MEDIA_URL:'https://wildcard-private-media.example.workers.dev',PARTY_R2_MEDIA_SECRET:secret}
const row={storage_key:'afterhours-v2/penny/123e4567-e89b-12d3-a456-426614174000',content_type:'video/mp4'}
const payload=new Uint8Array([1,2,3,4,5,6])
let calls
function bindings(){
  calls=[]
  return {...env,PRIVATE_MEDIA:{
    async head(k){calls.push(['head',k]);return k===row.storage_key?{size:payload.length,httpMetadata:{contentType:'video/mp4'}}:null},
    async get(k,options){calls.push(['get',k,options]);if(k!==row.storage_key)return null;
      const range=options?.range;return {size:payload.length,body:range?payload.slice(range.offset,range.offset+range.length):payload}}
  }}
}
test('only migrated keys are signed and partial configuration fails closed',async()=>{
  assert.equal(await signedR2MediaUrl(row,{}),null)
  assert.equal(await signedR2MediaUrl({...row,storage_key:'afterhours/penny/legacy.mp4'},env),null)
  await assert.rejects(signedR2MediaUrl(row,{PARTY_R2_MEDIA_URL:env.PARTY_R2_MEDIA_URL}),{code:'STORAGE_NOT_CONFIGURED'})
  await assert.rejects(signedR2MediaUrl(row,{...env,PARTY_R2_MEDIA_URL:'https://evil.example/'}),{code:'STORAGE_NOT_CONFIGURED'})
})
test('ticket binds key, type, expiration and rejects tampering',async()=>{
  const now=10000,url=new URL(await signedR2MediaUrl(row,env,now))
  assert.deepEqual(await verifyR2ReadTicket(url,secret,now),{key:row.storage_key,type:row.content_type})
  assert.equal(await verifyR2ReadTicket(url,secret,now+900),null)
  assert.equal(await verifyR2ReadTicket(url,'cd'.repeat(32),now),null)
  for(const [k,v] of [['key',row.storage_key.replace('penny','kandy')],['type','image/png'],['expires','10901'],['sig','00'.repeat(32)]]){
    const changed=new URL(url);changed.searchParams.set(k,v);assert.equal(await verifyR2ReadTicket(changed,secret,now),null)
  }
  url.searchParams.append('sig','0');assert.equal(await verifyR2ReadTicket(url,secret,now),null)
})
test('unsigned and wrong-method requests never reach R2',async()=>{
  const b=bindings(),url=await signedR2MediaUrl(row,env)
  assert.equal((await worker.fetch(new Request(env.PARTY_R2_MEDIA_URL+'/media'),b)).status,403)
  assert.equal((await worker.fetch(new Request(url,{method:'PUT'}),b)).status,405)
  assert.equal(calls.length,0)
})
test('signed full GET and HEAD preserve private headers and exact bytes',async()=>{
  const b=bindings(),url=await signedR2MediaUrl(row,env)
  const response=await worker.fetch(new Request(url),b)
  assert.equal(response.status,200);assert.equal(response.headers.get('Content-Type'),'video/mp4')
  assert.equal(response.headers.get('Cache-Control'),'private, no-store')
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()),payload)
  const head=await worker.fetch(new Request(url,{method:'HEAD'}),b)
  assert.equal(head.status,200);assert.equal(head.headers.get('Content-Length'),'6')
  assert.equal((await head.arrayBuffer()).byteLength,0)
})
test('video seeking, suffix ranges and invalid ranges return correct HTTP responses',async()=>{
  const b=bindings(),url=await signedR2MediaUrl(row,env)
  const response=await worker.fetch(new Request(url,{headers:{Range:'bytes=2-4'}}),b)
  assert.equal(response.status,206);assert.equal(response.headers.get('Content-Range'),'bytes 2-4/6')
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()),payload.slice(2,5))
  const suffix=await worker.fetch(new Request(url,{headers:{Range:'bytes=-2'}}),b)
  assert.deepEqual(new Uint8Array(await suffix.arrayBuffer()),payload.slice(4))
  for(const r of ['bytes=6-','bytes=3-1','bytes=0-1,3-4','bytes=-0','invalid']){
    const bad=await worker.fetch(new Request(url,{headers:{Range:r}}),b)
    assert.equal(bad.status,416);assert.equal(bad.headers.get('Content-Range'),'bytes */6')
  }
  assert.deepEqual(parseByteRange('bytes=4-99',6),{start:4,end:5,length:2})
})
test('missing object returns 404 and foreign origins receive no CORS grant',async()=>{
  const b=bindings()
  const url=await signedR2MediaUrl({...row,storage_key:row.storage_key.replace('penny','kandy')},env)
  const response=await worker.fetch(new Request(url,{headers:{Origin:'https://evil.example'}}),b)
  assert.equal(response.status,404);assert.equal(response.headers.get('Access-Control-Allow-Origin'),null)
})

test('read-only recovery prevents writes to the displaced v2 bucket',()=>{
  assert.doesNotThrow(()=>requireOriginalMediaStorage(row.storage_key,{}))
  assert.throws(()=>requireOriginalMediaStorage(row.storage_key,env),{code:'STORAGE_NOT_CONFIGURED'})
  assert.doesNotThrow(()=>requireOriginalMediaStorage('afterhours/penny/legacy.mp4',env))
})

test('staff namespaces sign exact keys without permitting unregistered areas',async()=>{
 const now=10000
 for(const area of ['beth','jenna','annie','ling','jenn']){
  const key=row.storage_key.replace('/penny/','/'+area+'/')
  const url=await signedR2MediaUrl({...row,storage_key:key},env,now)
  assert.deepEqual(await verifyR2ReadTicket(new URL(url),secret,now),{key,type:row.content_type})
 }
 assert.equal(await signedR2MediaUrl({...row,storage_key:row.storage_key.replace('/penny/','/unknown/')},env),null)
})
