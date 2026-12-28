// Decode one still locally; do not play the clip or transfer its video bytes.
const MAX_BYTES=128*1024
const MAX_EDGE=480
function waitFor(video,event,ready,timeout=10000){
 if(ready())return Promise.resolve()
 return new Promise((resolve,reject)=>{
  const finish=error=>{clearTimeout(timer);video.removeEventListener(event,done);video.removeEventListener('error',fail);error?reject(error):resolve()}
  const done=()=>finish(),fail=()=>finish(Error('Video could not be decoded'))
  const timer=setTimeout(()=>finish(Error('Thumbnail decoding timed out')),timeout)
  video.addEventListener(event,done,{once:true});video.addEventListener('error',fail,{once:true})
 })
}
export async function makeVideoThumbnail(file){
 const url=URL.createObjectURL(file),video=document.createElement('video')
 try{
  video.preload='metadata';video.muted=true;video.playsInline=true
  const metadata=waitFor(video,'loadedmetadata',()=>video.readyState>=1)
  video.src=url
  await metadata
  if(!video.videoWidth||!video.videoHeight)throw Error('Video dimensions unavailable')
  const time=Number.isFinite(video.duration)?Math.min(.7,video.duration*.2):0
  if(time>.01){const seek=waitFor(video,'seeked',()=>false);video.currentTime=time;await seek}
  await waitFor(video,'loadeddata',()=>video.readyState>=2)
  const scale=Math.min(1,MAX_EDGE/Math.max(video.videoWidth,video.videoHeight))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale))
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('Thumbnail drawing unavailable')
  ctx.drawImage(video,0,0,canvas.width,canvas.height)
  for(const quality of [.78,.6,.42]){
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality))
   if(blob?.type==='image/webp'&&blob.size>0&&blob.size<=MAX_BYTES)return blob
  }
  throw Error('WebP encoding unavailable or still too large')
 }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url)}
}
