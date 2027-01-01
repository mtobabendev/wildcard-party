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
test('Erica magazine accepts only its centerfold and requires an image in the creator catalog',()=>{
 const content={...emptyContent(),magazine:{published:true,pages:{8:page}}}
 const normalized=normalizeContent(content,'erica')
 assert.deepEqual(normalized,content)
 assert.equal(contentMediaValid(normalized,[{id,type:'image/webp'}]),true)
 assert.equal(contentMediaValid(normalized,[]),false)
 assert.equal(contentMediaValid(normalized,[{id,type:'video/mp4'}]),false)
 assert.equal(normalizeContent(make(),'erica'),null)
 assert.equal(normalizeContent(content,'lucy'),null)
})
function response(){return {code:0,body:null,setHeader(){},status(n){this.code=n;return this},json(v){this.body=v;return this}}}
test('unpublished magazine is visible to owner only; published is visible to granted members',async()=>{
 for(const area of ['penny','erica'])for(const published of [false,true])for(const own of [false,true]){
  const res=response()
  await createContentHandler({account:async()=>({id}),owner:async()=>own,grant:async()=>true,list:async()=>[{id,name:'studio.webp',type:'image/webp'}],read:async()=>({revision:0,content:area==='penny'?make(published):{...emptyContent(),magazine:{published,pages:{8:page}}}})})({method:'GET',headers:{},query:{area}},res)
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

import {magazineHref,magazineSlots,extraImageLimit,magazineLinkLimit,magazineImageRefs} from '../src/afterhours/contentModel.js'
test('expanded issue supports all requested capacities while preserving legacy IDs',()=>{
 const links=Array.from({length:magazineLinkLimit},(_,i)=>({label:'Studio '+(i+1),url:'https://example.com/studio?number='+i+'#notes'}))
 const pages=Object.fromEntries(magazineSlots.map(([key])=>[key,{...page,link:'https://example.com/art',images:Array(extraImageLimit(key)).fill(id)}]))
 const staff={avatars:Array(3).fill(id),photos:Array(4).fill(id)}
 const expanded={...emptyContent(),magazine:{published:true,pages,links,staff}}
 assert.deepEqual(normalizeContent(expanded,'penny'),expanded)
 assert.equal(magazineSlots.length,25)
 assert.equal(extraImageLimit(25)+1,20)
 for(const key of [22,23,24])assert.equal(extraImageLimit(key)+1,8)
 assert.equal(links.length,40)
 assert.equal(contentMediaValid(expanded,[{id,type:'image/webp'}]),true)
 assert.equal(contentMediaValid(expanded,[]),false)
 const overflow={...expanded.magazine,pages:{...pages,25:{...pages[25],images:Array(20).fill(id)}}}
 assert.equal(normalizeContent({...expanded,magazine:overflow},'penny'),null)
 const media=[{id,name:'studio.webp',type:'image/webp'}]
 const catalog=createCatalog(CATALOG_AREAS.flatMap(area=>CATALOG_SURFACES.map(surface=>({area,surface,content:surface==='stripagram'?emptyStripagram(area):area==='penny'?expanded:emptyContent(),media:area==='penny'?media:[]}))))
 const nextId='22345678-1234-1234-1234-123456789abc'
 const restored=restoreDraft(catalog,'penny','afterhours',[{...media[0],id:nextId}])
 assert.ok(magazineImageRefs(restored.magazine).every(x=>x===nextId))
 assert.deepEqual(restored.magazine.links,links)
})
test('magazine links accept HTTPS and local paths, reject unsafe schemes and credentials',()=>{
 for(const url of ['https://example.com/path?q=x#art','/creators'])assert.ok(magazineHref(url))
 for(const url of ['javascript:alert(1)','data:text/html,x','//example.com','https://user:pass@example.com','http://example.com','https://exa mple.com','https://'])assert.equal(magazineHref(url),null)
})
test('owner POST accepts 40 HTTPS links, retains revision and rejects invalid media',async()=>{
 const links=Array.from({length:40},(_,i)=>({label:'Art '+i,url:'https://example.com/'+i}))
 const content={...make(true),magazine:{...make(true).magazine,links,staff:{avatars:[id,null,id],photos:[id]},pages:{...make(true).magazine.pages,25:{...page,images:Array(19).fill(id)}}}}
 let saved
 const handler=createContentHandler({account:async()=>({id}),owner:async()=>true,list:async()=>[{id,name:'studio.webp',type:'image/webp'}],save:async(area,revision,value)=>{saved={area,revision,value};return {revision:revision+1,content:value}}})
 const req={method:'POST',headers:{origin:'https://party.wildcarddev.com',host:'party.wildcarddev.com','content-type':'application/json'},query:{area:'penny'},body:{revision:7,content}}
 const res=response();await handler(req,res)
 assert.equal(res.code,200);assert.equal(saved.revision,7);assert.equal(res.body.content.magazine.links.length,40)
 const bad=response();await handler({...req,body:{revision:8,content:{...content,magazine:{...content.magazine,staff:{avatars:['22345678-1234-1234-1234-123456789abc'],photos:[]}}}}},bad)
 assert.equal(bad.code,400)
})

test('October pictorial retains primary image and accepts exactly five additional slots',async()=>{
 const refs=Array.from({length:6},(_,i)=>'12345678-1234-1234-1234-123456789ab'+i);
 const pictorial={...page,imageId:refs[0],images:refs.slice(1)};
 const content={...make(true),magazine:{...make(true).magazine,pages:{...make(true).magazine.pages,6:pictorial}}};
 assert.equal(extraImageLimit(6),5);
 assert.deepEqual(normalizeContent(content,'penny'),content);
 const media=[...refs,id].map(id=>({id,type:'image/webp',name:id+'.webp'}));
 let saved;
 const handler=createContentHandler({account:async()=>({id}),owner:async()=>true,list:async()=>media,save:async(area,revision,value)=>{saved=value;return {revision:revision+1,content:value}}});
 const req={method:'POST',headers:{origin:'https://party.wildcarddev.com',host:'party.wildcarddev.com'},query:{area:'penny'},body:{revision:7,content}};
 const res=response();await handler(req,res);assert.equal(res.code,200);assert.deepEqual(saved.magazine.pages[6],pictorial);
 const bad=response();await handler({...req,body:{...req.body,content:{...content,magazine:{...content.magazine,pages:{...content.magazine.pages,6:{...pictorial,images:[...pictorial.images,id]}}}}}},bad);assert.equal(bad.code,400);
});

test('Behind the scenes saves nine images and preserves October pictorial',async()=>{
 const refs=Array.from({length:9},(_,i)=>'12345678-1234-1234-1234-123456789ab'+i);
 const behind={...page,title:'Behind the scenes',imageId:refs[0],images:refs.slice(1)};
 const content={...make(true),magazine:{...make(true).magazine,pages:{...make(true).magazine.pages,6:page,7:behind}}};
 assert.equal(extraImageLimit(7),8);
 assert.deepEqual(normalizeContent(content,'penny'),content);
 const media=[...new Set([...refs,id])].map(id=>({id,type:'image/webp',name:id+'.webp'}));
 let saved;
 const handler=createContentHandler({account:async()=>({id}),owner:async()=>true,list:async()=>media,save:async(area,revision,value)=>{saved=value;return {revision:revision+1,content:value}}});
 const req={method:'POST',headers:{origin:'https://party.wildcarddev.com',host:'party.wildcarddev.com'},query:{area:'penny'},body:{revision:7,content}};
 const res=response();await handler(req,res);assert.equal(res.code,200);assert.deepEqual(saved.magazine.pages[7],behind);assert.deepEqual(saved.magazine.pages[6],page);
 const bad=response();await handler({...req,body:{...req.body,content:{...content,magazine:{...content.magazine,pages:{...content.magazine.pages,7:{...behind,images:[...behind.images,id]}}}}}},bad);assert.equal(bad.code,400);
});
