import test from 'node:test'
import assert from 'node:assert/strict'
import {createStripagramRelationshipsHandler} from '../api/stripagram/relationships.js'
import {relationshipState} from '../lib/stripagram-relationships-model.js'

test('relationship API requires an authenticated viewer and same-origin explicit patches',async()=>{
 const actor='123e4567-e89b-12d3-a456-426614174000'
 const headers={origin:'https://party.wildcarddev.com',host:'party.wildcarddev.com'}
 const patch={area:'erica',key:'following',value:true}
 let signedIn=false,read=0,write=0
 const handler=createStripagramRelationshipsHandler({
  account:async()=>signedIn?{id:actor}:null,
  read:async id=>{assert.equal(id,actor);read++;return {erica:relationshipState()}},
  write:async(id,change)=>{assert.equal(id,actor);assert.deepEqual(change,patch);write++;return {relationship:relationshipState({following:true})}}
 })
 async function call(method,body,actualHeaders=headers){
  const res={headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(data){this.data=data;return this}}
  await handler({method,headers:actualHeaders,body},res);return res
 }
 assert.equal((await call('GET')).code,401)
 assert.equal((await call('POST',patch)).code,401)
 signedIn=true
 const get=await call('GET')
 assert.equal(get.code,200);assert.equal(get.headers['Cache-Control'],'private, no-store')
 assert.equal(get.data.relationships.erica.following,false)
 assert.equal((await call('POST',patch,{})).code,403)
 assert.equal((await call('POST',patch,{...headers,origin:'https://other.example'})).code,403)
 assert.equal((await call('POST',{...patch,accountId:'forged'})).code,400)
 assert.equal((await call('POST',{...patch,key:'subscribe'})).code,400)
 assert.equal((await call('POST',patch)).data.relationship.following,true)
 assert.equal((await call('DELETE')).code,405)
 assert.equal(read,1);assert.equal(write,1)
})
