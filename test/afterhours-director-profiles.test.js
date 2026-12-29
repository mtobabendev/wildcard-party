import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAccessHandler } from '../api/afterhours/access.js'
import { createContentHandler } from '../api/afterhours/creator-content.js'
import { emptyStripagram, normalizeStripagram } from '../src/afterhours/stripagramModel.js'
import { emptyContent } from '../src/afterhours/contentModel.js'
import { parseCatalog, createCatalog, CATALOG_AREAS, CATALOG_SURFACES } from '../src/afterhours/catalogBackup.js'

const directorIds=['lucy','erica','beth','jenna','annie','ling','jenn']
const account={id:'123e4567-e89b-12d3-a456-426614174000'}
const response=()=>({statusCode:200,setHeader(){},status(code){this.statusCode=code;return this},json(body){this.body=body;return this}})
test('director defaults are independent, owner editable, and round trip through Stripagram validation',()=>{
 for(const [area,role] of [['lucy','Athletic Director'],['erica','Director of IT'],['beth',"Penny's intern"],['jenna',"Penny's administrative assistant"],['annie',"Erica's administrative assistant"],['ling','Head Server Technician'],['jenn','Original art & animation']]){
  const profile=emptyStripagram(area)
  assert.equal(profile.profile.handle,area)
  assert.equal(profile.profile.role,role)
  assert.deepEqual(profile.posts,[])
  assert.deepEqual(normalizeStripagram(profile),profile)
 }
})
test('director vault access stays separate and fails closed',async()=>{
 for(const area of directorIds){
  for(const [user,allowed,code] of [[null,false,401],[account,false,403],[account,true,200]]){
   const res=response()
   await createAccessHandler({getAccount:async()=>user,ownerCheck:()=>false,getSubscription:async()=>({active:true,followups:false}),hasGrant:async(id,requested)=>allowed&&id===account.id&&requested===area})({method:'GET',query:{area}},res)
   assert.equal(res.statusCode,code)
   assert.equal(res.body.allowed,code===200)
  }
  const denied=response()
  await createContentHandler({account:async()=>account,owner:()=>false,grant:async(_,requested)=>requested==='penny',list:async()=>{throw Error('unauthorized media lookup')}})({method:'GET',headers:{},query:{area,surface:'stripagram'}},denied)
  assert.equal(denied.statusCode,403)
 }
})
test('catalog exports all twenty pages and imports complete legacy six- and ten-page backups',()=>{
 const pages=CATALOG_AREAS.flatMap(area=>CATALOG_SURFACES.map(surface=>({area,surface,content:surface==='stripagram'?emptyStripagram(area):emptyContent(),media:[]})))
 const current=createCatalog(pages)
 assert.equal(current.pages.length,20)
 const nine={...current,pages:current.pages.filter(p=>p.area!=='jenn')}
 assert.equal(parseCatalog(nine).pages.length,18)
 const previous={...current,pages:current.pages.filter(p=>!['beth','jenna','annie','ling','jenn'].includes(p.area))}
 assert.equal(parseCatalog(previous).pages.length,10)
 const legacy={...current,pages:current.pages.filter(p=>!directorIds.includes(p.area))}
 assert.equal(parseCatalog(legacy).pages.length,6)
 assert.throws(()=>parseCatalog({...legacy,pages:[...legacy.pages.slice(0,5),current.pages.find(p=>p.area==='lucy')]}))
})
test('migration only broadens four creator area constraints and includes all existing areas',()=>{
 const sql=readFileSync(new URL('../db/005_director_profile_areas.sql',import.meta.url),'utf8')
 assert.equal((sql.match(/ADD CONSTRAINT/g)||[]).length,4)
 assert.equal((sql.match(/CHECK \(area IN \('penny','kandy','ashley','lucy','erica'\)\)/g)||[]).length,4)
 assert.doesNotMatch(sql,/\b(?:DELETE|TRUNCATE|DROP TABLE|UPDATE|INSERT)\b/i)
})

test('staff migration expands every exact creator constraint without changing rows or access policies',()=>{
 const sql=readFileSync(new URL('../db/023_staff_creator_areas.sql',import.meta.url),'utf8')
 assert.equal((sql.match(/ADD CONSTRAINT/g)||[]).length,8)
 assert.equal((sql.match(/CHECK \(area IN \('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling'\)\)/g)||[]).length,8)
 assert.doesNotMatch(sql,/\b(?:DELETE|TRUNCATE|DROP TABLE|UPDATE|INSERT|GRANT|DISABLE ROW LEVEL SECURITY)\b/i)
})


test('Jenn migration broadens all eight creator constraints without changing any rows or access policies',()=>{
 const sql=readFileSync(new URL('../db/025_jenn_creator_area.sql',import.meta.url),'utf8')
 assert.equal((sql.match(/ADD CONSTRAINT/g)||[]).length,8)
 assert.equal((sql.match(/CHECK \(area IN \('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'\)\)/g)||[]).length,8)
 assert.doesNotMatch(sql,/\b(?:DELETE|TRUNCATE|DROP TABLE|UPDATE|INSERT|GRANT|DISABLE ROW LEVEL SECURITY)\b/i)
})
