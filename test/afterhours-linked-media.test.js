import test from 'node:test'
import assert from 'node:assert/strict'
import {linkedMediaViewer} from '../src/afterhours/mediaCollections.js'
const photos=[{id:'a',type:'image/webp',name:'wc-vault__Post__A.webp',pnyPrice:10,unlocked:false},{id:'b',type:'video/mp4',name:'wc-vault__Post__B.mp4',pnyPrice:20,unlocked:true}]
test('deep links open the exact selected media, retain entitlement and gallery navigation',()=>{
 const selected=linkedMediaViewer(photos,'b')
 assert.equal(selected.index,1)
 assert.deepEqual(selected.items.map(x=>[x.id,x.pnyPrice,x.unlocked]),[['a',10,false],['b',20,true]])
 assert.equal(selected.items[1].collection,'Post')
})
test('missing IDs and audio never open a viewer',()=>{
 assert.equal(linkedMediaViewer(photos,'other'),null)
 assert.equal(linkedMediaViewer(photos,''),null)
 assert.equal(linkedMediaViewer([{id:'a',type:'audio/mpeg'}],'a'),null)
})
