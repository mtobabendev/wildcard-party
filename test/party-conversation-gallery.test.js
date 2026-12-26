import test from 'node:test'
import assert from 'node:assert/strict'
import {conversationMedia,galleryStep,gallerySwipe} from '../src/comms/conversation-gallery.js'
test('only current authorized loaded image/video messages enter a gallery, ordered and deduplicated',()=>{
 const m=(id,kind,conversationId='chat')=>({conversationId,attachment:{id,isImage:kind==='image',isVideo:kind==='video'}})
 const items=conversationMedia([m('a','image'),m('b','audio'),m('c','video'),m('a','image'),m('d','image','other')],'chat')
 assert.deepEqual(items.map(x=>x.id),['a','c'])
 assert.equal(galleryStep(items,'a',1),'c');assert.equal(galleryStep(items,'c',-1),'a')
 assert.equal(galleryStep(items,'a',-1),null);assert.equal(galleryStep(items,'c',1),null)
 assert.equal(galleryStep(items,'unknown',1),null)
 assert.equal(gallerySwipe(-90,10),1);assert.equal(gallerySwipe(90,10),-1);assert.equal(gallerySwipe(20,90),0)
})
