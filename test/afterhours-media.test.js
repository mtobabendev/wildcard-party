import test from 'node:test'
import assert from 'node:assert/strict'
import { validMediaType, validMediaSize, linkPrivateMedia } from '../lib/afterhours-media.js'
import media, { createMediaHandler } from '../api/afterhours/media.js'
import ownerMedia, { createMediaAdminHandler } from '../api/afterhours/media-admin.js'

function response() {
  return {
    statusCode: 200, headers: {},
    setHeader(key, value) { this.headers[key] = value; return this },
    status(code) { this.statusCode = code; return this },
    json(data) { this.body = data; return this },
    end(data) { this.body = data; return this },
  }
}
function request(method, query = {}, headers = {}) {
  return { method, query, headers: { host: 'party.wildcarddev.com', ...headers }, cookies: {} }
}

test('private vault accepts only bounded image and video types', () => {
  for (const mime of ['video/mp4', 'video/webm', 'image/jpeg', 'image/png', 'image/webp', 'image/gif']) {
    assert.equal(validMediaType(mime), mime)
  }
  for (const mime of ['image/svg+xml', 'text/html', 'application/javascript', 'application/pdf', '', 'video/quicktime']) {
    assert.equal(validMediaType(mime), '')
  }
  assert.equal(validMediaSize(1), true)
  assert.equal(validMediaSize(150 * 1024 * 1024), true)
  assert.equal(validMediaSize(0), false)
  assert.equal(validMediaSize(150 * 1024 * 1024 + 1), false)
  assert.equal(validMediaSize(Infinity), false)
})

test('private media endpoint rejects invalid IDs, invalid areas, and unauthenticated requests', async () => {
  const bad = response()
  await media(request('GET', { id: 'not-a-uuid' }), bad)
  assert.equal(bad.statusCode, 400)
  const area = response()
  await media(request('GET', { area: 'penny' }), area)
  assert.equal(area.statusCode, 401)
  const byId = response()
  await media(request('GET', { id: '123e4567-e89b-12d3-a456-426614174000' }), byId)
  assert.equal(byId.statusCode, 401)
})

test('private upload endpoint denies non-owner, cross-site, and wrong methods before DB or storage', async () => {
  const guest = response()
  await ownerMedia(request('POST'), guest)
  assert.equal(guest.statusCode, 401)
  const foreign = response()
  await ownerMedia(request('POST', {}, { origin: 'https://example.invalid' }), foreign)
  assert.equal(foreign.statusCode, 403)
  const method = response()
  await ownerMedia(request('GET'), method)
  assert.equal(method.statusCode, 405)
})

const ownerId='aaaaaaaa-aaaa-4aaa-aaaa-000000000001'
const itemId='aaaaaaaa-aaaa-4aaa-aaaa-000000000002'
const aliasId='aaaaaaaa-aaaa-4aaa-aaaa-000000000003'
const linkBody={action:'link-existing',area:'penny',targetArea:'jenna',id:itemId,name:'Video.mp4'}
const linkedReq=(origin='https://party.wildcarddev.com',body=linkBody)=>({...request('POST',{},origin?{origin}:{}),body})
test('only the same-origin Owner browser may authorize new destination media access',async()=>{
 let calls=0
 const owner={id:ownerId},manager={id:aliasId}
 const handler=(account,paired=null)=>createMediaAdminHandler({
  authenticate:async()=>account,ownerCheck:a=>a?.id===ownerId,managerCheck:async a=>a===manager,
  paired:async()=>paired,linker:async args=>{calls++;assert.equal(args.actor,ownerId);assert.equal(args.targetArea,'jenna');return {id:aliasId,reused:false}}
 })
 for(const [auth,req] of [[handler(manager),linkedReq()],[handler(null,owner),linkedReq(null)],[handler(owner),linkedReq(null)],[handler(owner),linkedReq('https://example.invalid')]]){
  const r=response();await auth(req,r);assert.equal(r.statusCode,403)
 }
 assert.equal(calls,0)
 const invalid=response();await handler(owner)(linkedReq(undefined,{...linkBody,targetArea:'penny'}),invalid);assert.equal(invalid.statusCode,400)
 const ok=response();await handler(owner)(linkedReq(),ok);assert.equal(ok.statusCode,201);assert.deepEqual(ok.body,{ok:true,id:aliasId,reused:false,area:'jenna'})
 assert.equal(calls,1)
})
test('link service rejects paid, stale, unavailable and non-JSON sources before creating a reference',async()=>{
 const source={id:itemId,area:'penny',display_name:'Video.mp4',pny_price:0}
 const args={...linkBody,actor:ownerId}
 let writes=0
 const deps={filesEnabled:()=>true,download:async()=>source,available:async()=>true,catalog:()=>({link:async({source:s,targetArea})=>{
  writes++;assert.equal(s,source);assert.equal(targetArea,'jenna');return {id:aliasId,reused:false}
 }})}
 for(const override of [{filesEnabled:()=>false},{download:async()=>({...source,pny_price:10})},{download:async()=>({...source,area:'beth'})},{download:async()=>null},{available:async()=>false}])
  assert.equal(await linkPrivateMedia(args,{...deps,...override}),null)
 assert.equal(writes,0)
 assert.deepEqual(await linkPrivateMedia(args,deps),{id:aliasId,reused:false})
 assert.equal(writes,1)
})
test('original and linked ID each require access to their respective creator',async()=>{
 const items={[itemId]:{id:itemId,area:'penny',pny_price:0},[aliasId]:{id:aliasId,area:'jenna',pny_price:0}}
 let signs=0
 const handler=allowed=>createMediaHandler({authenticate:async()=>({id:ownerId}),manages:async()=>false,
  granted:async(_,area)=>allowed===area,download:async id=>items[id],sign:async()=>{signs++;return 'https://example.invalid/verified'}})
 for(const [area,id,code] of [['penny',itemId,302],['penny',aliasId,404],['jenna',aliasId,302],['jenna',itemId,404]]){
  const r=response();await handler(area)(request('GET',{id}),r);assert.equal(r.statusCode,code)
 }
 assert.equal(signs,2)
})
