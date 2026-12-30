import test from 'node:test'
import assert from 'node:assert/strict'
import {RECOVERY_TARGETS,restoreVerifiedOriginal} from '../lib/afterhours-restore-originals.js'
import {readFileSync} from 'node:fs'

function fixture({present=false,badSource=false,badDestination=false,wrongBytes=false,rejectedWrite=false}={}){
 const target=RECOVERY_TARGETS[0], row={id:target.id,area:target.area,storage_key:'afterhours-v2/'+target.area+'/'+target.id,byte_size:target.size,content_type:target.type}
 const bytes=Buffer.alloc(target.size,17),meta={ContentLength:target.size,ContentType:target.type}
 let destination=present?Buffer.from(bytes):null,writeCount=0
 const deps={
  lookup:async id=>(assert.equal(id,target.id),row),
  head:async()=>destination?{...meta,ContentLength:badDestination?1:destination.length}:null,
  readOriginal:async()=>({...meta,bytes:badSource?bytes.subarray(1):bytes}),
  write:async(_,source)=>{writeCount++;assert.equal(destination,null);if(rejectedWrite)return false;destination=Buffer.from(source);return true},
  readDestination:async()=>wrongBytes?Buffer.alloc(target.size,18):destination
 }
 return {deps,row,writes:()=>writeCount}
}
test('only eleven exact audited IDs, then restore and compare byte-for-byte',async()=>{
 assert.equal(RECOVERY_TARGETS.length,11)
 assert.equal(new Set(RECOVERY_TARGETS.map(t=>t.id)).size,11)
 const f=fixture()
 const result=await restoreVerifiedOriginal(0,f.deps)
 assert.deepEqual(result,{ok:true,status:'restored',area:RECOVERY_TARGETS[0].area,byteSize:RECOVERY_TARGETS[0].size})
 assert.equal(f.writes(),1)
})
test('prior verified destination is never written again',async()=>{
 const f=fixture({present:true})
 assert.equal((await restoreVerifiedOriginal(0,f.deps)).status,'already-verified')
 assert.equal(f.writes(),0)
})
test('reject out of range, altered catalog, mismatched source or existing destination before write',async()=>{
 const f=fixture(); await assert.rejects(()=>restoreVerifiedOriginal(11,f.deps),/Invalid/)
 f.row.storage_key='afterhours-v2/penny/'+f.row.id
 await assert.rejects(()=>restoreVerifiedOriginal(0,f.deps),/Catalog/)
 for(const opts of [{badSource:true},{present:true,badDestination:true}]){
  const g=fixture(opts)
  await assert.rejects(()=>restoreVerifiedOriginal(0,g.deps),/match|differs/)
  assert.equal(g.writes(),0)
 }
})
test('write denial or unequal bytes cannot be reported as successful recovery',async()=>{
 await assert.rejects(()=>restoreVerifiedOriginal(0,fixture({rejectedWrite:true}).deps),/not accepted/)
 await assert.rejects(()=>restoreVerifiedOriginal(0,fixture({wrongBytes:true}).deps),/bytes do not match/)
})
test('recovery endpoint is owner-only, same-origin JSON and not workstation token authorized',()=>{
 const api=readFileSync(new URL('../api/afterhours/media-admin.js',import.meta.url),'utf8')
 const section=api.split("body.action === 'recover-original'")[1].split('// Gallery moves')[0]
 assert.match(section,/!ownerBrowser/)
 assert.match(section,/!req.headers.origin/)
 assert.match(section,/application\/json/)
 assert.match(section,/restoreApprovedOriginal\(body.index\)/)
})
