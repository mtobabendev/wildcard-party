import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {readFileSync} from 'node:fs'
import { registerAccount,createSession } from '../lib/auth-db.js'
import { databaseSql } from '../lib/database-sql.js'
import { ensureMediaSchema, saveVideoThumbnail, listPrivateMedia } from '../lib/afterhours-media.js'
import mediaAdmin from '../api/afterhours/media-admin.js'
import media, {createMediaHandler} from '../api/afterhours/media.js'
import worker from '../workers/private-media/index.js'

test('isolated PostgreSQL: authorized upload, original-ID restoration and playback', {skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
  const db=new URL(process.env.PARTY_FRIEND_TEST_URL)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(db.hostname),'Test database must be local')
  const env={PARTY_DATABASE_URL:db.href,PARTY_R2_MEDIA_URL:'https://wildcard-private-media.fixture.workers.dev',PARTY_R2_MEDIA_SECRET:'ab'.repeat(32)}
  const previous=Object.fromEntries(Object.keys(env).concat('PARTY_RECOVERY_OWNER_ACCOUNT_ID').map(k=>[k,process.env[k]]))
  Object.assign(process.env,env)
  const objects=new Map()
  const bindings={...env,PRIVATE_MEDIA:{
    async put(key,body,opts){if(objects.has(key))return null;assert.equal(opts.onlyIf.get('If-None-Match'),'*');const bytes=new Uint8Array(await new Response(body).arrayBuffer());const obj={size:bytes.length,httpMetadata:opts.httpMetadata,bytes};objects.set(key,obj);return obj},
    async head(key){return objects.get(key)||null},
    async get(key){const o=objects.get(key);return o?{...o,body:o.bytes}:null}
  }}
  const oldFetch=globalThis.fetch
  globalThis.fetch=async(url,opts={})=>{
    assert.equal(new URL(url).origin,env.PARTY_R2_MEDIA_URL)
    const headers=new Headers(opts.headers)
    if(opts.body)headers.set('Content-Length',String(opts.body.length))
    return worker.fetch(new Request(url,{...opts,headers}),bindings)
  }
  const host='party.wildcarddev.com',origin='https://'+host
  function res(){return {statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.statusCode=n;return this},json(x){this.body=x;return this},end(bytes){this.bytes=bytes;return this}}}
  async function call(body,cookie=''){const r=res();await mediaAdmin({method:'POST',body,headers:{host,origin,cookie}},r);return r}
  async function session(id){const r=res();await createSession(r,id);return r.headers['Set-Cookie'].split(';')[0]}
  const type='image/png',bytes=Buffer.from([137,80,78,71,13,10,26,10,1,2,3,4])
  try{
    const owner=await registerAccount({handle:'r2owner',displayName:'Owner',password:'fixture-only-password'})
    const guest=await registerAccount({handle:'r2guest',displayName:'Guest',password:'fixture-only-password'})
    process.env.PARTY_RECOVERY_OWNER_ACCOUNT_ID=owner.id
    const cookie=await session(owner.id),guestCookie=await session(guest.id)
    await ensureMediaSchema()
    const sql=databaseSql(db.href)
    await sql`CREATE TABLE wildcard_creator_admin (slot boolean PRIMARY KEY, account_id uuid NOT NULL)`
    const name='fresh.png',meta={area:'penny',name,contentType:type,byteSize:bytes.length}
    assert.equal((await call({action:'start',...meta})).statusCode,401)
    assert.equal((await call({action:'start',...meta},guestCookie)).statusCode,403)
    assert.equal((await call({action:'check',area:'penny',name},cookie)).body.exists,false)
    const start=await call({action:'start',...meta},cookie);assert.equal(start.statusCode,201)
    const ticket=start.body.upload
    assert.equal((await call({action:'finish',id:ticket.id},cookie)).statusCode,409)
    assert.equal((await fetch(ticket.uploadUrl,{method:'PUT',headers:{'Content-Type':type},body:bytes})).status,201)
    assert.equal((await call({action:'finish',id:ticket.id},cookie)).statusCode,200)
    assert.equal((await call({action:'check',area:'penny',name},cookie)).body.exists,true)
    const r=res();await media({method:'GET',query:{id:ticket.id},headers:{host,cookie}},r)
    assert.equal(r.statusCode,302)
    assert.deepEqual(Buffer.from(await (await fetch(r.headers.Location)).arrayBuffer()),bytes)
    const original=randomUUID(),key='afterhours-v2/penny/'+original
    await sql`INSERT INTO wildcard_afterhours_media (id,area,storage_key,display_name,content_type,byte_size,uploaded_by,state)
      VALUES (${original}::uuid,'penny',${key},'missing.png',${type},${bytes.length},${owner.id}::uuid,'ready')`
    assert.equal((await call({action:'check',area:'penny',name:'missing.png'},cookie)).body.exists,false)
    assert.equal((await call({action:'start',...meta,name:'missing.png',byteSize:bytes.length+1},cookie)).statusCode,409)
    const restored=await call({action:'relay',...meta,name:'missing.png',base64:bytes.toString('base64')},cookie)
    assert.equal(restored.statusCode,200)
    assert.deepEqual(objects.get(key).bytes,new Uint8Array(bytes))
    const rows=await sql`SELECT id,state FROM wildcard_afterhours_media WHERE display_name='missing.png'`
    assert.deepEqual(rows,[{id:original,state:'ready'}])
    assert.equal((await call({action:'check',area:'penny',name:'missing.png'},cookie)).body.exists,true)
    const replay=await call({action:'start',...meta,name:'missing.png'},cookie)
    assert.equal(replay.statusCode,409)
    const missingRead=res();await media({method:'GET',query:{id:original},headers:{host,cookie}},missingRead)
    assert.equal(missingRead.statusCode,302)
    assert.deepEqual(Buffer.from(await (await fetch(missingRead.headers.Location)).arrayBuffer()),bytes)
    const videoId=randomUUID(),still=readFileSync(new URL('../public/assets/thumbnails/creative-spotlight.webp',import.meta.url))
    await sql`INSERT INTO wildcard_afterhours_media (id,area,storage_key,display_name,content_type,byte_size,uploaded_by,state,pny_price)
      VALUES (${videoId}::uuid,'erica',${'afterhours-v2/erica/'+videoId},'preview.mp4','video/mp4',100,${owner.id}::uuid,'ready',10)`
    const payload={action:'thumbnail',area:'erica',id:videoId,byteSize:still.length,base64:still.toString('base64')}
    assert.equal((await call(payload,guestCookie)).statusCode,403)
    assert.equal(await saveVideoThumbnail({area:'erica',id:videoId,bytes:still,pairedOwnerId:guest.id}),false)
    assert.equal((await call({...payload,area:'penny'},cookie)).statusCode,409)
    assert.equal((await call({...payload,id:original,area:'penny'},cookie)).statusCode,409)
    assert.equal((await call(payload,cookie)).statusCode,200)
    assert.equal((await call(payload,cookie)).statusCode,409)
    const catalog=await listPrivateMedia('erica',0)
    assert.equal(catalog.length,1);assert.equal(catalog[0].hasThumbnail,true)
    async function getStill(account,grant,unlock){
      const response=res(),handler=createMediaHandler({authenticate:async()=>account,manages:async()=>false,granted:async()=>grant,unlocked:async()=>unlock})
      await handler({method:'GET',query:{id:videoId,thumbnail:'1'}},response)
      return response
    }
    assert.equal((await getStill(null,true,true)).statusCode,401)
    assert.equal((await getStill(guest,false,true)).statusCode,404)
    assert.equal((await getStill(guest,true,false)).statusCode,404)
    const preview=await getStill(guest,true,true)
    assert.equal(preview.statusCode,200)
    assert.deepEqual(preview.bytes,still)
    assert.equal(preview.headers['Content-Type'],'image/webp')
    assert.equal(preview.headers['Cache-Control'],'private, no-store')
  }finally{
    globalThis.fetch=oldFetch
    for(const [k,v] of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v}
  }
})

