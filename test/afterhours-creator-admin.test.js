import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {canManageCreators,assignCreatorAdmin,revokeCreatorAdmin} from '../lib/creator-admin.js'
import {isOwner} from '../lib/penny-owner.js'
import {createAccessHandler} from '../api/afterhours/access.js'
import {createContentHandler} from '../api/afterhours/creator-content.js'
import {emptyContent} from '../src/afterhours/contentModel.js'
const owner={id:'123e4567-e89b-12d3-a456-426614174001'}
const kandy={id:'123e4567-e89b-12d3-a456-426614174002'}
const other={id:'123e4567-e89b-12d3-a456-426614174003',handle:'kandy'}
const env={PENNYCORE_OWNER_ACCOUNT_ID:owner.id}
const lookup=async()=>kandy.id
const permission=(account)=>canManageCreators(account,env,lookup)
const response=()=>({statusCode:200,setHeader(){},status(code){this.statusCode=code;return this},json(body){this.body=body;return this}})
test('delegated creator administrator is bound to a single account UUID, not a name',async()=>{
 assert.equal(await permission(owner),true)
 assert.equal(await permission(kandy),true)
 assert.equal(await permission(other),false)
 assert.equal(await permission(null),false)
 assert.equal(isOwner(kandy,env),false)
 assert.equal(await canManageCreators(kandy,env,async()=>null),false)
 assert.equal(await assignCreatorAdmin(kandy,other.id,env),false)
 assert.equal(await revokeCreatorAdmin(kandy,env),false)
})
test('delegated administrator can read every vault and save profile content without gaining Owner identity',async()=>{
 for(const area of ['penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn']){
  const r=response()
  await createAccessHandler({getAccount:async()=>kandy,ownerCheck:permission,hasGrant:async()=>false,env})({method:'GET',query:{area}},r)
  assert.equal(r.statusCode,200);assert.equal(r.body.creatorAdmin,true);assert.equal(r.body.owner,false)
  const write=response()
  await createContentHandler({account:async()=>kandy,owner:permission,grant:async()=>false,list:async()=>[],save:async()=>({revision:1,content:emptyContent()})})({method:'POST',headers:{origin:'https://party.wildcarddev.com',host:'party.wildcarddev.com'},query:{area},body:{revision:0,content:emptyContent()}},write)
  assert.equal(write.statusCode,200)
 }
})
test('membership alone does not grant creator administration and role assignment remains Owner-only',async()=>{
 const r=response()
 await createContentHandler({account:async()=>other,owner:permission,grant:async()=>true})({method:'POST',headers:{origin:'https://party.wildcarddev.com',host:'party.wildcarddev.com'},query:{area:'lucy'},body:{revision:0,content:emptyContent()}},r)
 assert.equal(r.statusCode,403)
 const source=readFileSync(new URL('../api/afterhours/admin.js',import.meta.url),'utf8')
 assert.ok(source.indexOf("if (!owner) return res.status(403)")<source.indexOf("body.action === 'assign-creator-admin'"))
 const media=readFileSync(new URL('../api/afterhours/media-admin.js',import.meta.url),'utf8')
 assert.match(media,/if \(!ownerBrowser\) return res.status\(403\)/)
})
