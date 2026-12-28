import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext, Script } from 'node:vm'
import { validThumbnail, decodeVideoThumbnail, THUMBNAIL_MAX_BYTES } from '../lib/video-thumbnail.js'

const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
const still=readFileSync(new URL('../public/assets/thumbnails/creative-spotlight.webp',import.meta.url))

test('all shipped thumbnails are bounded real still WebP files',()=>{
 for(const name of ['creative-spotlight','penny-mirror','kandy-mirror','kandy-encore','kandy-violet']){
  const bytes=readFileSync(new URL('../public/assets/thumbnails/'+name+'.webp',import.meta.url))
  assert.ok(validThumbnail(bytes),name);assert.ok(bytes.length<26000)
 }
 assert.deepEqual(decodeVideoThumbnail(still.toString('base64'),still.length),still)
 assert.equal(decodeVideoThumbnail(still.toString('base64'),still.length+1),null)
 assert.equal(validThumbnail(still.subarray(0,25)),false)
 assert.equal(validThumbnail(Buffer.alloc(THUMBNAIL_MAX_BYTES+1)),false)
 assert.equal(validThumbnail(Buffer.from('<svg></svg>')),false)
 const invalid=Buffer.from(still);invalid.writeUInt32LE(0,4)
 assert.equal(validThumbnail(invalid),false)
})
test('Chromium-style extended WebP accepts only a bounded flagged color profile',()=>{
 // Canvas WebP has VP8X, ICCP, VP8 in this order. Reuse a real shipped VP8 frame.
 const main=still.subarray(12),vp8x=Buffer.alloc(18),iccp=Buffer.alloc(136)
 vp8x.write('VP8X');vp8x.writeUInt32LE(10,4);vp8x[8]=32
 vp8x.writeUIntLE(359,12,3);vp8x.writeUIntLE(479,15,3)
 iccp.write('ICCP');iccp.writeUInt32LE(128,4)
 const header=Buffer.from(still.subarray(0,12)),bytes=Buffer.concat([header,vp8x,iccp,main])
 bytes.writeUInt32LE(bytes.length-8,4)
 assert.ok(validThumbnail(bytes))
 const unflagged=Buffer.from(bytes);unflagged[20]=0;assert.equal(validThumbnail(unflagged),false)
 const animated=Buffer.from(bytes);animated[20]|=2;assert.equal(validThumbnail(animated),false)
 const oversized=Buffer.from(bytes);oversized.writeUIntLE(480,24,3);assert.equal(validThumbnail(oversized),false)
})
test('profile grid uses stills, honors override and denies thumbnails of locked videos',()=>{
 const code=html.slice(html.indexOf('function gridPoster('),html.indexOf('function tileFor('))
 const media={video:{type:'video/mp4',hasThumbnail:true},locked:{type:'video/mp4',hasThumbnail:true,unlocked:false},image:{type:'image/webp'},old:{type:'video/mp4'}}
 const poster=runInNewContext(code+';gridPoster',{getAsset:(who,id)=>media[id],postMediaId:p=>p.mediaId,mediaUrl:id=>'media:'+id,thumbnailUrl:id=>'still:'+id})
 assert.equal(poster({who:'erica',mediaId:'video'}),'still:video')
 assert.equal(poster({who:'erica',mediaId:'video',posterId:'image'}),'media:image')
 assert.equal(poster({who:'erica',mediaId:'video',publicPoster:'/explicit.webp'}),'/explicit.webp')
 assert.equal(poster({who:'erica',mediaId:'locked'}),null)
 assert.equal(poster({who:'erica',mediaId:'old'}),null)
 assert.equal(poster({who:'erica',reel:{poster:'/real.webp'}}),'/real.webp')
 assert.equal(poster({who:'erica',reel:{}}),null)
 const tile=html.slice(html.indexOf('function tileFor('),html.indexOf('function postCard('))
 assert.doesNotMatch(tile,/assetNode\(|decorativeSource\(|node\('video'/)
 assert.match(tile,/publicPostImage\(poster/)
 for(const m of html.matchAll(/<script(?:\s[^>]*?)?>([\s\S]*?)<\/script>/g))if(m[1].trim())new Script(m[1])
})
