import test from 'node:test'
import assert from 'node:assert/strict'
import {emptyContent,normalizeContent,contentMediaValid} from '../src/afterhours/contentModel.js'
import {createContentHandler} from '../api/afterhours/creator-content.js'
const id='12345678-1234-1234-1234-123456789abc'
const page={title:'Studio notes',author:'Editor',body:'Line one\nLine two',imageId:id,link:'/creators'}
const make=(published=false)=>({...emptyContent(),magazine:{published,pages:{2:page,8:{...page,title:'Fold-out'}}}})
test('magazine validates editorial slots and existing image references',()=>{
 const c=normalizeContent(make(),'penny')
 assert.deepEqual(c,make())
 assert.equal(contentMediaValid(c,[{id,type:'image/webp'}]),true)
 assert.equal(contentMediaValid(c,[{id,type:'video/mp4'}]),false)
 assert.equal(normalizeContent(make(),'lucy'),null)
 assert.equal(normalizeContent({...make(),magazine:{published:true,pages:{1:page}}},'penny'),null)
 assert.equal(normalizeContent({...make(),magazine:{published:true,pages:{2:{...page,link:'//external.test'}}}},'penny'),null)
})
function response(){return {code:0,body:null,setHeader(){},status(n){this.code=n;return this},json(v){this.body=v;return this}}}
test('unpublished magazine is visible to owner only; published is visible to granted members',async()=>{
 for(const published of [false,true])for(const own of [false,true]){
  const res=response()
  await createContentHandler({account:async()=>({id}),owner:async()=>own,grant:async()=>true,list:async()=>[{id,name:'studio.webp',type:'image/webp'}],read:async()=>({revision:0,content:make(published)})})({method:'GET',headers:{},query:{area:'penny'}},res)
  assert.equal(res.code,200)
  assert.equal(Boolean(res.body.content.magazine),own||published)
 }
})

import {createCatalog,restoreDraft,CATALOG_AREAS,CATALOG_SURFACES} from '../src/afterhours/catalogBackup.js'
import {emptyStripagram} from '../src/afterhours/stripagramModel.js'
test('portable catalog preserves magazine and rebinds image references',()=>{
 const media=[{id,name:'studio.webp',type:'image/webp'}]
 const catalog=createCatalog(CATALOG_AREAS.flatMap(area=>CATALOG_SURFACES.map(surface=>({area,surface,content:surface==='stripagram'?emptyStripagram(area):area==='penny'?make():emptyContent(),media:area==='penny'?media:[]}))))
 const nextId='22345678-1234-1234-1234-123456789abc'
 const restored=restoreDraft(catalog,'penny','afterhours',[{...media[0],id:nextId}])
 assert.equal(restored.magazine.pages[2].imageId,nextId)
 assert.equal(restored.magazine.published,false)
})
