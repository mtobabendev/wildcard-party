import test from 'node:test'
import assert from 'node:assert/strict'
import {createStripagramEngagementHandler} from '../api/stripagram/engagement.js'
const actor={id:'123e4567-e89b-12d3-a456-426614174000'},publicId='e1fc7255-afd5-4b4e-a7dc-52f3435490b9',privateId='123e4567-e89b-12d3-a456-426614174001'
const headers={origin:'https://party.wildcarddev.com',host:'party.wildcarddev.com'}
const response=()=>({code:0,setHeader(){},status(n){this.code=n;return this},json(data){this.data=data;return this}})
test('member engagement requires a session, same origin, precise post and private grant',async()=>{
 let loggedIn=false,allowed=false,moderator=false,reads=0,writes=0
 const state={comments:[],commentCount:0,reactionCount:1,reaction:'🔥'}
 const handler=createStripagramEngagementHandler({account:async()=>loggedIn?actor:null,owner:async()=>moderator,grant:async(_,area)=>allowed&&area==='lucy',catalog:async()=>({content:{posts:[{id:privateId}]}}),read:async()=>{reads++;return state},write:async(a,ref,action,mod)=>{assert.equal(a,actor.id);assert.equal(mod,moderator);assert.equal(ref.area,'erica');assert.deepEqual(action,{action:'reaction',value:'🔥'});writes++;return {engagement:state}}})
 async function call(method,area,postId,body,actualHeaders=headers){const res=response();await handler({method,query:{area,postId},body,headers:actualHeaders},res);return res}
 assert.equal((await call('GET','erica',publicId)).code,401)
 loggedIn=true
 assert.equal((await call('GET','erica',publicId)).code,200)
 assert.equal((await call('POST','erica',publicId,{action:'reaction',value:'🔥'},{})).code,403)
 assert.equal((await call('POST','erica',publicId,{action:'reaction',value:'bad'})).code,400)
 assert.equal((await call('GET','lucy',privateId)).code,404)
 assert.equal((await call('GET','penny','lights')).code,400)
 allowed=true
 assert.equal((await call('GET','lucy',privateId)).code,200)
 assert.equal((await call('GET','lucy',publicId)).code,404)
 assert.equal((await call('GET','penny',privateId)).code,404)
 moderator=true
 assert.equal((await call('GET','penny',privateId)).code,200)
 assert.equal((await call('POST','erica',publicId,{action:'reaction',value:'🔥'})).code,200)
 assert.equal(reads,3);assert.equal(writes,1)
})
