import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {normalizeVipAction,VIP_AREAS} from '../lib/vip-channel-model.js'
test('VIP actions are scoped, bounded and explicit',()=>{
 const id=randomUUID(),area='erica'
 assert.equal(VIP_AREAS.length,10)
 assert.equal(normalizeVipAction({area:'unknown',action:'join'}),null)
 assert.equal(normalizeVipAction({area,action:'publish',id,text:'',media:[],poll:[],replies:false}),null)
 assert.equal(normalizeVipAction({area,action:'publish',id,text:'x',media:[],poll:['a','a'],replies:false}),null)
 assert.equal(normalizeVipAction({area,action:'react',id,emoji:'🔥',active:'true'}),null)
 assert.equal(normalizeVipAction({area,action:'seen',ids:Array(31).fill(id)}),null)
 assert.deepEqual(normalizeVipAction({area,action:'seen',ids:[id,id]}).ids,[id])
 assert.deepEqual(normalizeVipAction({area,action:'publish',id,text:'  Hello ',media:[id,id],poll:[' X ','Y'],replies:true}).poll,['X','Y'])
 assert.equal(normalizeVipAction({area,action:'publish',id,text:'a',media:[id],poll:[],replies:false,live:'yes'}),null)
})
