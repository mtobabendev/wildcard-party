import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWalletHandler,playAction} from '../lib/pny-wallet-handler.js'
const account={id:'11111111-1111-4111-8111-111111111111',handle:'test_player'}
const id='22222222-2222-4222-8222-222222222222'
const fresh=()=>({balance:6666,history:[],craps:null})
function harness(getUnlockPrice=async()=>null){
 let row={version:0,state:fresh()},writes=0,records=new Map(),reads=0
 const store={
  get:async()=>{reads++;return row},
  find:async(_,key)=>records.get(key),
  commit:async(_,version,key,action,result,state)=>{
   if(version!==row.version||records.has(key))return null
   writes++;row={version:version+1,state};const r={...row,action,result};records.set(key,r);return r
  },
  page:async()=>[...records.values()]
 }
 const handler=createWalletHandler({getAccount:async req=>req.auth?account:null,openStore:async()=>store,random:()=>0,getUnlockPrice})
 async function call(method,body,opts={}){
  const out={headers:{},code:0,data:null}
  const res={setHeader:(k,v)=>out.headers[k]=v,status:n=>{out.code=n;return res},json:data=>{out.data=data;return res},end:()=>res}
  await handler({method,body,auth:true,headers:{origin:'https://www.wildcarddev.com','content-type':'application/json'},...opts},res)
  return out
 }
 return {call,writes:()=>writes,reads:()=>reads}
}
const body=(over={})=>({requestId:id,accountId:account.id,version:0,action:{game:'slots',bet:10,lines:1},...over})
test('strict CORS, no anonymous grant or write, no forged balance',async()=>{
 const h=harness()
 assert.equal((await h.call('GET',null,{headers:{origin:'https://evil.example'}})).code,403)
 assert.equal((await h.call('GET',null,{auth:false})).code,401)
 assert.equal(h.reads(),0)
 assert.equal((await h.call('POST',body({balance:99999}))).code,400)
 assert.equal((await h.call('POST',body({accountId:id}))).code,409)
 assert.equal((await h.call('POST',body({action:{game:'slots',bet:10,lines:1,payout:1e9}}))).code,400)
 assert.equal(h.writes(),0)
})
test('one starting grant and idempotent action, stale revision rejected',async()=>{
 const h=harness()
 assert.equal((await h.call('GET')).data.wallet.balance,6666)
 const a=await h.call('POST',body())
 assert.equal(a.code,200);assert.equal(a.data.wallet.balance,6906);assert.equal(a.data.version,1)
 const b=await h.call('POST',body())
 assert.equal(b.data.replayed,true);assert.equal(h.writes(),1);assert.deepEqual(b.data.result,a.data.result)
 const c=await h.call('POST',body({requestId:'33333333-3333-4333-8333-333333333333'}))
 assert.equal(c.code,409);assert.equal(h.writes(),1)
})
test('concurrent distinct requests at same revision settle at most once',async()=>{
 const h=harness()
 const a=await Promise.all([h.call('POST',body()),h.call('POST',body({requestId:'33333333-3333-4333-8333-333333333333'}))])
 assert.deepEqual(a.map(x=>x.code).sort(),[200,409]);assert.equal(h.writes(),1)
})
test('craps point persists through slots, settles without second stake',()=>{
 let r=playAction(fresh(),{game:'craps',side:'pass',bet:10},()=>1)
 assert.equal(r.state.balance,6656);assert.equal(r.state.craps.point,4)
 r=playAction(r.state,{game:'slots',bet:10,lines:1},()=>0)
 assert.equal(r.state.balance,6896);assert.equal(r.state.craps.point,4)
 r=playAction(r.state,{game:'craps',side:'dont-pass',bet:100},()=>1)
 assert.equal(r.state.balance,6916);assert.equal(r.state.craps,null)
})
test('export stays bound to authenticated account',async()=>{
 const h=harness();await h.call('POST',body())
 assert.equal((await h.call('GET',null,{query:{export:'1',accountId:id,after:'0',through:'1'}})).code,409)
 const r=await h.call('GET',null,{query:{export:'1',accountId:account.id,after:'0',through:'1'}})
 assert.equal(r.code,200);assert.equal(r.data.rows.length,1)
})

const priced={game:'unlock-post',surface:'afterhours',area:'erica',postId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',price:250}
test('free PNY post unlock uses server price, debits once, persists through games, and is bound to surface',async()=>{
 const h=harness(async(_,action)=>action.surface==='afterhours'?250:null)
 assert.equal((await h.call('POST',body({action:{...priced,price:1}}))).code,422)
 assert.equal((await h.call('POST',body({action:{...priced,surface:'stripagram'}}))).code,422)
 const a=await h.call('POST',body({action:priced}))
 assert.equal(a.code,200);assert.equal(a.data.wallet.balance,6416);assert.equal(a.data.wallet.unlocks['afterhours/erica/'+priced.postId],true);assert.equal(a.data.wallet.history[0].game,'Post unlock')
 const replay=await h.call('POST',body({action:priced}));assert.equal(replay.code,200);assert.equal(replay.data.wallet.balance,6416)
 const again=await h.call('POST',body({action:priced,requestId:'33333333-3333-4333-8333-333333333333',version:1}));assert.equal(again.code,200);assert.equal(again.data.result.alreadyUnlocked,true);assert.equal(h.writes(),1)
 const play=await h.call('POST',body({requestId:'44444444-4444-4444-8444-444444444444',version:1}));assert.equal(play.code,200);assert.equal(play.data.wallet.unlocks['afterhours/erica/'+priced.postId],true)
})
test('PNY unlock refuses insufficient balance, invalid prices and originless writes',async()=>{
 const h=harness(async()=>7000)
 assert.equal((await h.call('POST',body({action:{...priced,price:7000}}))).code,422)
 assert.equal((await h.call('POST',body({action:{...priced,price:0}}))).code,400)
 assert.equal((await h.call('POST',body({action:priced}),{headers:{'sec-fetch-site':'same-origin','content-type':'application/json'}})).code,403)
 assert.equal((await h.call('GET',null,{headers:{'sec-fetch-site':'same-origin'}})).code,200)
 assert.equal(h.writes(),0)
})
