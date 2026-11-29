import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { memberTimeline, profileInitial } from '../src/profiles/profile-model.js'
test('timeline uses authenticated account ID, not matching display names or guest ownership', () => {
 const posts=[{id:1,persisted:true,accountId:'a',author:'Same'},{id:2,persisted:true,accountId:'b',author:'Same'},{id:3,persisted:false,accountId:'a'},{id:4,persisted:true,accountId:null,owned:true}]
 assert.deepEqual(memberTimeline(posts,'a').map(p=>p.id),[1])
 assert.deepEqual(memberTimeline(posts,null),[])
 assert.equal(profileInitial(' Matt'),'M')
})
test('profile preview uses existing data and does not add network requests or invented friend counts', () => {
 const src=readFileSync(new URL('../src/profiles/PartyProfiles.jsx',import.meta.url),'utf8')
 assert.doesNotMatch(src,/fetch\(|setInterval\(|\/api\//)
 assert.match(src,/Friends &amp; Photos · planned/)
 assert.match(src,/Full timeline history is planned/)
})
