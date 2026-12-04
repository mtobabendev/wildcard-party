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

test('Party defaults to still media on constrained devices and retains the user override',()=>{
 const source=read('src/components/party-media-policy.jsx');
 const initialStillMedia=new Function(source.slice(source.indexOf('export function initialStillMedia')).replace('export function','function')+';return initialStillMedia')();
 const fake=(nav={},saved=null,mode='')=>({navigator:nav,matchMedia:()=>({matches:false}),location:{href:'https://party.wildcarddev.com/?performance='+mode},localStorage:{getItem:()=>saved}});
 assert.equal(initialStillMedia(fake({deviceMemory:2})),true);
 assert.equal(initialStillMedia(fake({hardwareConcurrency:4},'0')),false);
 assert.equal(initialStillMedia(fake({deviceMemory:8},'1')),true);
 assert.equal(initialStillMedia(fake({deviceMemory:8},null,'lightweight')),true);
 assert.equal(initialStillMedia(fake({deviceMemory:2},null,'cinematic')),false);
});
