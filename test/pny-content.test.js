import test from 'node:test'
import assert from 'node:assert/strict'
import {allocatePrice,quoteContent,settleContent,contentIds} from '../lib/pny-content.js'
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002'
test('prices allocate an exact gallery total, reject malformed IDs and quote only locked content',()=>{
 assert.equal(contentIds([a,a]),null)
 assert.equal(allocatePrice([a,b],1),null)
 assert.equal(allocatePrice([a],-1),null)
 assert.deepEqual(allocatePrice([b,a],101),[{id:a,price:51},{id:b,price:50}])
 assert.deepEqual(allocatePrice([a,b],0),[{id:a,price:0},{id:b,price:0}])
 const rows=[{id:a,pny_price:51},{id:b,pny_price:50}]
 assert.deepEqual(quoteContent(rows,[a,b],new Set([a])),{items:[{id:b,price:50}],cost:50})
 assert.equal(quoteContent(rows,[a,'missing'],new Set()),null)
 assert.equal(quoteContent([{id:a,pny_price:0}],[a],new Set()),null)
})
test('content purchases preserve casino state, reject overdrafts and record exact debits',()=>{
 const state={balance:100,craps:{point:4},history:[]}
 assert.equal(settleContent(state,101),null)
 const updated=settleContent(state,60)
 assert.equal(updated.balance,40);assert.deepEqual(updated.craps,state.craps)
 assert.equal(updated.history[0].wager,60);assert.equal(state.balance,100)
})
