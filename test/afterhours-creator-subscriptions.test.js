import test from 'node:test'
import assert from 'node:assert/strict'
import {createAccessHandler} from '../api/afterhours/access.js'
import {CREATOR_BOTS,normalizeSubscriptionAction,welcomeMessage,followupMessages} from '../lib/creator-subscriptions.js'
const account={id:'123e4567-e89b-12d3-a456-426614174000',handle:'test'}
const headers={origin:'https://party.wildcarddev.com',host:'party.wildcarddev.com'}
const response=()=>({code:200,setHeader(){},status(n){this.code=n;return this},json(data){this.data=data;return this}})
test('free subscriptions require login, prior approval, exact creator and explicit update opt-in',async()=>{
 let signedIn=true,grant=true,sub={active:false,followups:false},changes=0
 const handler=createAccessHandler({getAccount:async()=>signedIn?account:null,ownerCheck:()=>false,hasGrant:async(_,area)=>grant&&area==='erica',
  getSubscription:async()=>sub,changeSubscription:async(_,area,action)=>{assert.equal(area,'erica');changes++;sub={active:action.action!=='unsubscribe',followups:action.followups};return sub}})
 async function call(method,area='erica',body,origin=headers){const r=response();await handler({method,query:{area},body,headers:origin},r);return r}
 assert.equal((await call('GET')).data.reason,'subscription-required')
 assert.equal((await call('POST','erica',{action:'subscribe',followups:false},{})).code,403)
 assert.equal((await call('POST','erica',{action:'subscribe',followups:'true'})).code,400)
 assert.equal(changes,0)
 signedIn=false;assert.equal((await call('POST','erica',{action:'subscribe',followups:false})).code,401);signedIn=true
 grant=false;assert.equal((await call('POST','erica',{action:'subscribe',followups:false})).code,403);grant=true
 const joined=await call('POST','erica',{action:'subscribe',followups:false})
 assert.equal(joined.code,200);assert.equal(joined.data.allowed,true);assert.equal(joined.data.followups,false)
 assert.equal((await call('GET','lucy')).data.reason,'not-approved')
 assert.equal((await call('POST','erica',{action:'updates',followups:true})).data.followups,true)
 assert.equal((await call('POST','erica',{action:'unsubscribe'})).data.allowed,false)
 assert.equal((await call('GET')).data.reason,'subscription-required')
})
test('nine distinct identified service inboxes, bounded messages and strict actions',()=>{
 assert.equal(new Set(Object.values(CREATOR_BOTS).map(x=>x.id)).size,9)
 for(const area of Object.keys(CREATOR_BOTS)){
  assert.match(welcomeMessage(area),/Automated creator welcome/)
  assert.match(welcomeMessage(area),new RegExp('/'+area+'/after-hours'))
  assert.equal(followupMessages(area).length,3)
  assert.ok(followupMessages(area).every(x=>x.includes('Reply STOP')))
 }
 assert.equal(normalizeSubscriptionAction({action:'subscribe'}),null)
 assert.deepEqual(normalizeSubscriptionAction({action:'unsubscribe',followups:true}),{action:'unsubscribe',followups:false})
})
