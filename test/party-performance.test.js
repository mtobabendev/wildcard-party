import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('secondary routes are split from the feed entry',()=>{
 const app=read('src/App.jsx')
 for(const name of ['AccountSettings','PartyEvents','PartySearch','PartyPhotos','PartyWards','NotificationInbox','RestrictedFeed','PartyProfiles','PartyControl']){
  assert.ok(app.includes("const "+name+"=lazy(()=>import('./profiles/"+name+".jsx'))"))
  assert.ok(!app.includes('import '+name+' from'))
 }
 assert.match(app,/StillMediaContext.Provider/)
 assert.match(app,/!stillMedia && !document.hidden/)
 assert.match(app,/!stillMedia && mediaAllowed && shouldLoad/)
 assert.match(read('src/components/PennyActiveAvatar.jsx'),/if \(!video \|\| still\) return/)
})
test('album grouping uses stable account identity',()=>{
 assert.ok(read('lib/photos.js').includes('accountId:r.account_id'))
 assert.ok(read('src/profiles/PartyPhotos.jsx').includes('JSON.stringify([p.accountId||p.id,p.album])'))
})
