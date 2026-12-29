import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('all ten creator choices expose the same profile and orbit settings',()=>{
 const s=readFileSync(new URL('../src/afterhours/OwnerContentEditor.jsx',import.meta.url),'utf8')
 assert.match(s,/AREAS=\['penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'\]/)
 // October is a Penny-specific editorial feature, not a shared profile setting.
 assert.match(s,/area==='penny'&&<section id="october-magazine"/)
 assert.doesNotMatch(s.replace(/area==='penny'&&<section id="october-magazine"/g,''),/area==='penny'&&<section/)
 for(const id of ['bannerId','coverVideoId','avatarId','profileVideoId','orbitCards']) assert.ok(s.includes('content.'+id))
})
