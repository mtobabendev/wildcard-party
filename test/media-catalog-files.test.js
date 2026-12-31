import test from 'node:test'
import assert from 'node:assert/strict'
import {mediaCatalogFiles} from '../lib/media-catalog-files.js'
const still='UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoCAAIAAUAmJaQAA3AA/u4DAAA='
const inventory=Array.from({length:314},(_,i)=>({
 id:'aabbccdd-1234-1234-1234-'+i.toString(16).padStart(12,'0'),
 uploaded_by:'abcd1234-1234-1234-1234-123456789abc',area:['penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'][i%10],
 state:i<300?'ready':'pending',byte_size:1000+i,pny_price:0,created_at:'2026-12-30T00:00:00.000Z',
 storage_key:'private/test/'+i,content_type:i<13?'video/mp4':'image/webp',display_name:'Test '+i,collection_override:null,
 thumbnail_webp_base64:i<13?still:null
}))
function fixture(){
 const files=new Map()
 const provider={
  async read(s,a){const row=files.get(s+'/'+a);if(!row)throw Error('missing');return structuredClone(row)},
  async seed(s,a,row){const key=s+'/'+a,prev=files.get(key);if(prev)assert.deepEqual(prev,row);else files.set(key,structuredClone(row));return structuredClone(row)},
  async save(s,a,revision,content){const key=s+'/'+a,prev=files.get(key);if(prev?.revision!==revision)return null;const row={revision:revision+1,content};files.set(key,structuredClone(row));return row}
 }
 return {files,catalog:mediaCatalogFiles(provider)}
}
test('314 source records and 13 preview files roundtrip',async()=>{
 const {files,catalog}=fixture()
 await catalog.seed(inventory)
 const actual=await catalog.read()
 assert.equal(actual.length,inventory.length)
 for(const orig of inventory){
  const row=actual.find(r=>r.id===orig.id)
  for(const key of ['area','state','storage_key','display_name','content_type','uploaded_by','collection_override'])assert.equal(row[key],orig[key])
  assert.equal(row.byte_size,Number(orig.byte_size))
  assert.equal(Date.parse(row.created_at),Date.parse(orig.created_at))
  if(orig.thumbnail_webp_base64)assert.equal((await catalog.preview(row.id)).toString('base64'),orig.thumbnail_webp_base64)
 }
 assert.equal(files.size,1+inventory.filter(r=>r.thumbnail_webp_base64).length)
})
test('concurrent reserve, finish, move, removal and area filtering',async()=>{
 const {catalog}=fixture()
 await catalog.seed([])
 const row={...inventory[0],id:'aaaa1111-1111-1111-1111-111111111111',storage_key:'key1',byte_size:1,created_at:new Date().toISOString(),state:'pending',has_thumbnail:false}
 delete row.thumbnail_webp_base64;delete row.pny_price
 const second={...row,id:'bbbb1111-1111-1111-1111-111111111111',storage_key:'key2',area:'beth'}
 assert.deepEqual(await Promise.all([catalog.reserve(row),catalog.reserve(second)]),[true,true])
 assert.equal(await catalog.finish(row.id,'99999999-1111-1111-1111-111111111111'),false)
 assert.equal(await catalog.finish(row.id,row.uploaded_by),true)
 assert.equal((await catalog.ready(row.area)).length,1)
 assert.equal(await catalog.move({id:row.id,area:'invalid',name:row.display_name,collection:'changed'}),false)
 assert.equal(await catalog.move({id:row.id,area:row.area,name:row.display_name,collection:'changed'}),true)
 assert.equal((await catalog.find(row.id)).collection_override,'changed')
 assert.equal(await catalog.remove({id:row.id,area:row.area,name:row.display_name}),true)
 assert.equal(await catalog.find(row.id),null)
 assert.equal((await catalog.read()).length,1)
})
