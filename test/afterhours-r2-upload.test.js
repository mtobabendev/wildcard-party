import test from 'node:test'
import assert from 'node:assert/strict'
import { signedR2UploadUrl, verifyR2UploadTicket, r2MediaHead, matchesR2Metadata } from '../lib/afterhours-r2-upload.js'
import { signedR2MediaUrl } from '../lib/afterhours-r2-ticket.js'
import worker from '../workers/private-media/index.js'

const secret='ab'.repeat(32)
const env={PARTY_R2_MEDIA_URL:'https://wildcard-private-media.example.workers.dev',PARTY_R2_MEDIA_SECRET:secret}
const bytes=new Uint8Array([1,2,3,4,5,6])
const row={storage_key:'afterhours-v2/penny/123e4567-e89b-12d3-a456-426614174000',content_type:'video/mp4',byte_size:bytes.length}
const origin='https://party.wildcarddev.com'
function fixture(){
  const objects=new Map()
  const b={...env,PRIVATE_MEDIA:{
    async put(key,body,options){
      assert.equal(options.onlyIf.get('If-None-Match'),'*')
      if(objects.has(key))return null
      const data=new Uint8Array(await new Response(body).arrayBuffer())
      const obj={size:data.length,httpMetadata:options.httpMetadata,data}
      objects.set(key,obj);return obj
    },
    async head(key){return objects.get(key)||null},
    async get(key){const obj=objects.get(key);return obj?{...obj,body:obj.data}:null}
  }}
  const fetcher=(url,init)=>worker.fetch(new Request(url,init),b)
  return {b,objects,fetcher}
}
const put=(url,b,headers={},body=bytes)=>worker.fetch(new Request(url,{method:'PUT',headers:{'Content-Type':row.content_type,'Content-Length':String(body.length),Origin:origin,...headers},body}),b)
test('upload ticket is independent from read ticket and bound to exact size, type and key',async()=>{
  const now=10000,url=new URL(await signedR2UploadUrl(row,env,now))
  assert.deepEqual(await verifyR2UploadTicket(url,secret,now),{key:row.storage_key,type:row.content_type,size:bytes.length})
  assert.equal(await verifyR2UploadTicket(url,secret,now+900),null)
  for(const [key,value] of [['size','7'],['type','image/png'],['key',row.storage_key.replace('penny','kandy')],['sig','0'.repeat(64)]]){
    const t=new URL(url);t.searchParams.set(key,value);assert.equal(await verifyR2UploadTicket(t,secret,now),null)
  }
  await assert.rejects(signedR2UploadUrl({...row,byte_size:50_000_001},env))
  assert.equal(await verifyR2UploadTicket(new URL(await signedR2MediaUrl(row,env,now)),secret,now),null)
})
test('browser preflight permits only trusted origins and PUT with Content-Type',async()=>{
  const {b}=fixture(),url=await signedR2UploadUrl(row,env)
  const pre=origin=>worker.fetch(new Request(url,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'PUT','Access-Control-Request-Headers':'content-type'}}),b)
  const ok=await pre(origin);assert.equal(ok.status,204);assert.equal(ok.headers.get('Access-Control-Allow-Origin'),origin)
  assert.equal(ok.headers.get('Access-Control-Allow-Headers'),'Content-Type')
  assert.equal((await pre('https://evil.example')).status,403)
})
test('new object uploads, verifies actual metadata and plays; replay cannot overwrite',async()=>{
  const {b,objects,fetcher}=fixture(),url=await signedR2UploadUrl(row,env)
  assert.equal(await r2MediaHead(row,env,fetcher),null)
  assert.equal((await put(url,b)).status,201)
  assert(matchesR2Metadata(row,await r2MediaHead(row,env,fetcher)))
  const read=await fetcher(await signedR2MediaUrl(row,env))
  assert.deepEqual(new Uint8Array(await read.arrayBuffer()),bytes)
  const other=new Uint8Array(bytes.length).fill(9)
  assert.equal((await put(url,b,{},other)).status,409)
  assert.deepEqual(objects.get(row.storage_key).data,bytes)
})
test('invalid upload never writes any object',async()=>{
  const {b,objects}=fixture(),url=await signedR2UploadUrl(row,env)
  assert.equal((await put(url,b,{'Content-Length':'7'})).status,400)
  assert.equal((await put(url,b,{'Content-Type':'image/png'})).status,400)
  assert.equal((await put(url,b,{Origin:'https://evil.example'})).status,403)
  const bad=new URL(url);bad.searchParams.delete('sig')
  assert.equal((await put(bad,b)).status,403)
  assert.equal(objects.size,0)
})
test('verification does not confuse backend failure with a missing object',async()=>{
  await assert.rejects(r2MediaHead(row,env,async()=>new Response(null,{status:503})))
  assert.equal(matchesR2Metadata(row,{ContentLength:bytes.length,ContentType:'image/png'}),false)
  assert.equal(matchesR2Metadata(row,{ContentLength:bytes.length+1,ContentType:row.content_type}),false)
})
