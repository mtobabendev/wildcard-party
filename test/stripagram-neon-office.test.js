import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
const id='f57bc391-ab4f-45fc-aa78-e9ee39f72d29'
const decl=html.slice(html.indexOf('const ericaPublicPosts='),html.indexOf('const managed=new Map()'))
const funcs=html.slice(html.indexOf('function allPosts('),html.indexOf('function repostCount('))
const load=new Function('posts','ericaReels','managed',decl+funcs+';return {posts:allPosts(),reposts:creatorReposts}')
test('Erica has one ordered public five-photo gallery and Beth has a credited repost without login',()=>{
 const {posts,reposts}=load([],[],new Map())
 const originals=posts.filter(p=>p.id===id)
 assert.equal(originals.length,1)
 const [p]=originals
 assert.equal(p.who,'erica')
 assert.deepEqual(p.publicGallery,[6878,6879,6876,6877,6875].map(n=>'/assets/erica/Erica-Neon-Office-'+n+'.webp'))
 for(const url of p.publicGallery){
  const bytes=readFileSync(new URL('../public'+url,import.meta.url))
  assert.equal(bytes.toString('ascii',8,12),'WEBP')
  assert.ok(bytes.length>1000)
 }
 assert.deepEqual(reposts('beth'),[p])
 assert.deepEqual(reposts('erica'),[])
 assert.match(html,/Reposted by '\+people\[repostedBy\]\.name/)
})
test('managed Erica duplicates and Beth repost duplicates retain a single public gallery and preserve unrelated reposts',()=>{
 const ref={area:'erica',id}
 const other={who:'penny',id:'00000000-0000-4000-8000-000000000001'}
 const managed=new Map([['beth',{content:{reposts:[ref,{area:other.who,id:other.id}]}}]])
 const {posts,reposts}=load([{who:'erica',id,caption:'Updated',mediaId:'private',galleryIds:['private']},other],[],managed)
 const original=posts.filter(p=>p.id===id)
 assert.equal(original.length,1)
 assert.equal(original[0].publicGallery.length,5)
 assert.equal(original[0].mediaId,null)
 assert.equal(original[0].caption,'Updated')
 assert.deepEqual(reposts('beth'),[original[0],other])
})
