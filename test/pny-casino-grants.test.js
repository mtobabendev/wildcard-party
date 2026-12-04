import test from 'node:test'
import assert from 'node:assert/strict'
import {grantCredits,validGrant} from '../lib/pny-grants.js'
import {createWalletHandler,playAction} from '../lib/pny-wallet-handler.js'
const id='11111111-1111-4111-8111-111111111111',actor='22222222-2222-4222-8222-222222222222',requestId='33333333-3333-4333-8333-333333333333'
const body={action:'grant-pny',accountId:id,requestId,amount:666}
const fresh=()=>({balance:6666,history:[],craps:null})
test('grant bounded, revisioned, attributable and idempotent; no existing holds lost',async()=>{
 let row={version:0,state:{...fresh(),crapsTable:{point:4,bets:[{spot:'pass',stake:10,point:4}]}}},record,writes=0
 const store={accountExists:async target=>target===id,get:async()=>row,find:async()=>record,commit:async(_,v,key,action,result,state)=>{if(v!==row.version||record)return null;writes++;row={version:v+1,state};record={action,result};return row}}
 assert.equal(validGrant({...body,amount:-1}),false)
 assert.equal(validGrant({...body,amount:100001}),false)
 assert.equal((await grantCredits(store,actor,{...body,accountId:actor})).status,404)
 assert.equal((await grantCredits(store,actor,body)).status,200)
 assert.equal(row.state.balance,7332);assert.equal(row.state.crapsTable.bets[0].stake,10);assert.equal(record.action.actorId,actor)
 assert.equal((await grantCredits(store,actor,body)).replayed,true);assert.equal(writes,1)
 assert.equal((await grantCredits(store,actor,{...body,amount:667})).status,409)
})
test('server expanded table and slots share state; legacy cannot overwrite active table',()=>{
 const r=playAction(fresh(),{game:'craps-table',add:[{spot:'pass',stake:10}],remove:[]},()=>1)
 assert.equal(r.state.balance,6656);assert.equal(r.state.crapsTable.point,4)
 assert.throws(()=>playAction(r.state,{game:'craps',side:'pass',bet:10},()=>1),/expanded table/)
 const s=playAction(r.state,{game:'slots',bet:10,lines:1},()=>0)
 assert.deepEqual(s.state.crapsTable,r.state.crapsTable)
 const t=playAction(s.state,{game:'craps-table',add:[],remove:[]},()=>1)
 assert.equal(t.state.crapsTable.bets.length,0);assert.equal(t.result.payout,20)
})
test('table action receipt deduplication compares every wager',async()=>{
 let row={version:0,state:fresh()},record,writes=0
 const store={get:async()=>row,find:async()=>record,commit:async(_,v,k,action,result,state)=>{writes++;row={version:v+1,state};record={action,result};return row}}
 const handler=createWalletHandler({getAccount:async()=>({id,handle:'test'}),openStore:async()=>store,random:()=>1})
 const call=async action=>{let status,data;const res={setHeader(){},status(n){status=n;return this},json(v){data=v;return this}};await handler({method:'POST',headers:{origin:'https://www.wildcarddev.com','content-type':'application/json'},body:{accountId:id,version:0,requestId,action}},res);return {status,data}}
 const action={game:'craps-table',add:[{spot:'pass',stake:10}],remove:[]}
 assert.equal((await call(action)).status,200);assert.equal((await call(action)).data.replayed,true);assert.equal(writes,1)
 assert.equal((await call({...action,add:[{spot:'pass',stake:25}]})).status,409)
})
