import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const s=readFileSync('src/afterhours/MemberArea.jsx','utf8')
test('PennyVideos music layout uses existing authenticated media and stable cover slots',()=>{
 assert.ok(s.includes('data-cover-for={track.id}'))
 assert.ok(s.includes('mediaSrc(art.id)'))
 assert.ok(s.includes("get('layout') === 'covers'"))
 assert.ok(s.includes("status === 'approved' && area === 'kandy'"))
 assert.ok(s.includes('fetchPrivateMediaPages(area'))
 const c=JSON.parse(readFileSync('vercel.json','utf8'))
 const route=c.headers.find(h=>h.source==='/afterhours-members.html')
 assert.ok(route.headers.find(h=>h.key==='Content-Security-Policy').value.includes('frame-ancestors https://wildcarddev.com https://www.wildcarddev.com https://pennytv.wildcarddev.com;'))
})
