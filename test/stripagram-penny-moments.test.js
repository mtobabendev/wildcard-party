import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {isPublicStripagramPost,stripagramPostRef} from '../lib/stripagram-engagement-model.js'
const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
const id='f5a65dfa-d2b2-4c49-939f-9f2579108a42'
const paths=["/assets/penny/Penny-WildCard-Moments-8898.webp","/assets/penny/Penny-WildCard-Moments-8806.webp","/assets/penny/Penny-WildCard-Moments-8805.webp","/assets/penny/Penny-WildCard-Moments-8804.webp","/assets/penny/Penny-WildCard-Moments-8803.webp","/assets/penny/Penny-WildCard-Moments-8802.webp","/assets/penny/Penny-WildCard-Moments-8801.webp","/assets/penny/Penny-WildCard-Moments-8799.webp","/assets/penny/Penny-WildCard-Moments-8800.webp"]
const decl=html.slice(html.indexOf('const ericaPublicPosts='),html.indexOf('const managed=new Map()'))
const funcs=html.slice(html.indexOf('function allPosts('),html.indexOf('function repostCount('))
const load=new Function('posts','ericaReels','managed',decl+funcs+';return {posts:allPosts(),reposts:creatorReposts}')
test('Penny has one ordered nine-image gallery with original WebP assets and public engagement identity',()=>{
 const {posts}=load([],[],new Map())
 const matches=posts.filter(p=>p.who==='penny'&&p.id===id)
 assert.equal(matches.length,1)
 assert.equal(posts.find(p=>p.who==='penny').id,id)
 assert.deepEqual(matches[0].publicGallery,paths)
 assert.equal(new Set(paths).size,9)
 for(const url of paths){
  const bytes=readFileSync(new URL('../public'+url,import.meta.url))
  assert.equal(bytes.toString('ascii',8,12),'WEBP')
  assert.ok(bytes.length>1000)
 }
 assert.equal(isPublicStripagramPost('penny',id),true)
 assert.deepEqual(stripagramPostRef('penny',id),{area:'penny',id})
 assert.equal(isPublicStripagramPost('beth',id),false)
})
test('Penny gallery deduplication preserves existing posts and Erica/Beth repost',()=>{
 const other={who:'penny',id:'00000000-0000-4000-8000-000000000001'}
 const {posts,reposts}=load([{who:'penny',id,caption:'Updated',mediaId:'private',galleryIds:['private']},other],[],new Map())
 const matches=posts.filter(p=>p.who==='penny'&&p.id===id)
 assert.equal(matches.length,1)
 assert.deepEqual(matches[0].publicGallery,paths)
 assert.equal(matches[0].mediaId,null)
 assert.equal(matches[0].caption,'Updated')
 assert.ok(posts.some(p=>p.id===other.id))
 assert.ok(reposts('beth').some(p=>p.who==='erica'&&p.id==='f57bc391-ab4f-45fc-aa78-e9ee39f72d29'))
})
