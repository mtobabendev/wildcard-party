import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Script} from 'node:vm'
import {isPublicStripagramPost,stripagramPostRef} from '../lib/stripagram-engagement-model.js'
const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
const decl=html.slice(html.indexOf('const ericaPublicPosts='),html.indexOf('const managed=new Map()'))
const funcs=html.slice(html.indexOf('function allPosts('),html.indexOf('function repostCount('))
const load=new Function('posts','ericaReels','managed',decl+funcs+';return allPosts()')
test('Ling has ten credited, distinct public reels in filename order and usable posters',()=>{
 assert.doesNotThrow(()=>new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]))
 const posts=load([],[],new Map()).filter(p=>p.who==='ling')
 assert.equal(posts.length,10)
 assert.equal(new Set(posts.map(p=>p.id)).size,10)
 posts.forEach((p,i)=>{
  const root='/assets/ling/ling-jenny-'+(12842+i*2)
  assert.equal(p.publicVideo,root+'.mp4');assert.equal(p.publicPoster,root+'.webp')
  assert.equal(p.creditHandle,'itsjennyling')
  assert.equal(isPublicStripagramPost('ling',p.id),true)
  assert.equal(isPublicStripagramPost('beth',p.id),false)
  assert.deepEqual(stripagramPostRef('ling',p.id),{area:'ling',id:p.id})
  const video=readFileSync(new URL('../public'+p.publicVideo,import.meta.url))
  const poster=readFileSync(new URL('../public'+p.publicPoster,import.meta.url))
  assert.equal(video.toString('ascii',4,8),'ftyp');assert.equal(poster.toString('ascii',8,12),'WEBP')
 })
 const copy=load([{who:'ling',id:posts[0].id,mediaId:'private',caption:'Edited'}],[],new Map())
 assert.equal(copy.filter(p=>p.who==='ling').length,10)
 assert.equal(copy.find(p=>p.id===posts[0].id).publicVideo,posts[0].publicVideo)
 assert.equal(copy.find(p=>p.id===posts[0].id).mediaId,null)
})
