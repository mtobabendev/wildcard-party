import { useEffect,useState,useRef } from 'react'
import { artworkSpec } from './artwork-policy.js'
async function compress(file,kind){return compressImage(file,artworkSpec(kind))}
export async function compressImage(file,spec,contain=false){
 if(!file||file.size>15*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Choose a JPEG, PNG or WebP under 15 MB.')
 const url=URL.createObjectURL(file)
 try{
  const img=new Image();img.src=url;await img.decode()
  if(!img.naturalWidth||!img.naturalHeight)throw new Error('Image could not be decoded.')
  const canvas=document.createElement('canvas');canvas.width=spec.width;canvas.height=spec.height
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Image processing unavailable.')
  ctx.fillStyle='#16111e';ctx.fillRect(0,0,spec.width,spec.height)
  const ratio=(contain?Math.min:Math.max)(spec.width/img.naturalWidth,spec.height/img.naturalHeight)
  const w=img.naturalWidth*ratio,h=img.naturalHeight*ratio
  ctx.drawImage(img,(spec.width-w)/2,(spec.height-h)/2,w,h)
  for(const quality of [.86,.76,.66,.55,.4,.25]){
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality))
   if(blob&&blob.type==='image/jpeg'&&blob.size<=spec.maxBytes){
    const bytes=new Uint8Array(await blob.arrayBuffer());let binary=''
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
    return btoa(binary)
   }
  }
  throw new Error('Could not compress this image enough. Try a simpler picture.')
 }finally{URL.revokeObjectURL(url)}
}
export function MemberArtwork({kind,artwork}){
 const [loaded,setLoaded]=useState(false)
 const version=artwork.versions[kind]||0,src='/api/profile?image='+kind+'&v='+version+(artwork.memberId?'&member='+encodeURIComponent(artwork.memberId):'')
 useEffect(()=>setLoaded(false),[src,artwork.accountId])
 return <img key={artwork.accountId+src} className={'party-member-artwork '+(loaded?'is-loaded':'')} src={src} alt="" decoding="async" onLoad={()=>setLoaded(true)} onError={()=>setLoaded(false)} />
}
export function useMemberArtwork(accountId){
 const [versions,setVersions]=useState({avatar:0,cover:0})
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('')
 const current=useRef(accountId);current.current=accountId
 useEffect(()=>{setVersions({avatar:0,cover:0});setMessage('');setBusy(false)},[accountId])
 async function change(kind,file,remove=false){
  const actor=accountId
  if(!actor||busy||(!remove&&!file))return
  if(remove&&!window.confirm('Remove your '+kind+' image?'))return
  setBusy(true);setMessage('')
  try{
   const image=remove?null:await compress(file,kind)
   if(current.current!==actor)return
   const response=await fetch('/api/profile?image='+kind,{method:remove?'DELETE':'POST',headers:{'Content-Type':'application/json'},...(remove?{}:{body:JSON.stringify({image})})})
   const result=await response.json()
   if(!response.ok)throw new Error(result.error||'Could not save artwork.')
   if(current.current===actor){setVersions(v=>({...v,[kind]:v[kind]+1}));setMessage(remove?'Image removed.':'Image saved.')}
  }catch(e){if(current.current===actor)setMessage(e.message)}
  finally{if(current.current===actor)setBusy(false)}
 }
 return {accountId,versions,editor:<section className="panel party-artwork-editor">
  <div><strong>Customize your profile</strong><p className="party-profile-muted">Images are center-cropped and compressed. Profile visibility controls who can view your artwork.</p></div>
  {['avatar','cover'].map(kind=><div key={kind} className="party-artwork-control"><label>{kind==='avatar'?'Profile picture':'Cover photo'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';change(kind,file)}}/></label><button type="button" disabled={busy} onClick={()=>change(kind,null,true)}>Remove</button></div>)}
  {busy&&<p role="status">Saving artwork…</p>}{message&&<p role="status">{message}</p>}
 </section>}
}
