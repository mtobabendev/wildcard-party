import {useEffect,useRef} from 'react'
import {galleryIndex,galleryStep,gallerySwipe} from './conversation-gallery.js'
export default function ConversationMediaGallery({items,selected,onSelect,onClose,canPlay}){
 const dialog=useRef(null),touch=useRef(null)
 const index=galleryIndex(items,selected),item=items[index]
 const move=direction=>{const next=galleryStep(items,selected,direction);if(next)onSelect(next)}
 useEffect(()=>{
  if(item&&!dialog.current?.open)dialog.current?.showModal()
 },[item?.id])
 if(!item)return null
 const url='/api/comms/attachment?id='+encodeURIComponent(item.id)
 return <dialog ref={dialog} className="comms-gallery" aria-label="Conversation photos and clips" onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===dialog.current)onClose()}}
  onKeyDown={e=>{if(e.target?.tagName==='VIDEO')return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}}}>
  <div className="comms-gallery__content">
   <header><strong>♠ Conversation media</strong><span aria-live="polite">{index+1} / {items.length}</span><button type="button" onClick={onClose} aria-label="Close gallery">×</button></header>
   <div className="comms-gallery__stage" onTouchStart={e=>{const t=e.touches[0];if(e.target?.tagName==='VIDEO'&&t.clientY>=e.target.getBoundingClientRect().bottom-52){touch.current=null;return}touch.current={x:t.clientX,y:t.clientY}}}
    onTouchEnd={e=>{const start=touch.current,t=e.changedTouches[0];touch.current=null;if(start&&t){const dir=gallerySwipe(t.clientX-start.x,t.clientY-start.y);if(dir)move(dir)}}} onTouchCancel={()=>touch.current=null}>
    {item.isImage?<img key={item.id} src={url} alt={item.name||'Conversation photo'}/>:canPlay(item)?<video key={item.id} src={url} controls playsInline preload="metadata" aria-label={item.name||'Conversation video'}/>:<p>Video preview unavailable. Download the original file.</p>}
   </div>
   <footer><button type="button" onClick={()=>move(-1)} disabled={index===0} aria-label="Previous media">←</button><a href={url} download={item.name}>Download</a><button type="button" onClick={()=>move(1)} disabled={index===items.length-1} aria-label="Next media">→</button></footer>
   <small>Photos and clips in loaded conversation history. Load earlier messages for more.</small>
  </div>
 </dialog>
}
