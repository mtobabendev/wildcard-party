import {useEffect,useRef,useState} from 'react'
import {describePrivateMedia} from './mediaCollections.js'
import './MemberArea.css'
const mediaSrc=id=>'/api/afterhours/media?id='+encodeURIComponent(id)
export default function PennyCollection(){
 const [status,setStatus]=useState('checking'),[data,setData]=useState(null),[retry,setRetry]=useState(0),[selected,setSelected]=useState(null)
 useEffect(()=>{
  const controller=new AbortController()
  setStatus('checking');setData(null);setSelected(null)
  fetch('/api/afterhours/unlocks?collection=1',{credentials:'same-origin',cache:'no-store',signal:controller.signal})
   .then(async response=>{
    if(response.status===401){setStatus('login');return}
    const json=await response.json()
    if(!response.ok||!Array.isArray(json.items))throw new Error('Unavailable')
    setData(json);setStatus('ready')
   }).catch(error=>{if(error.name!=='AbortError')setStatus('error')})
  return()=>controller.abort()
 },[retry])
 const viewer=useRef(null)
 useEffect(()=>{const dialog=viewer.current;if(selected&&!dialog.open)dialog.showModal();if(!selected&&dialog.open)dialog.close()},[selected])
 const items=data?.items?.map(describePrivateMedia)||[]
 return <main className="vault"><div className="vault__shell">
   <header><p className="vault__breadcrumb">♠ WildCard DEV</p><h1 className="vault__title">My Collection</h1></header>
   <div className="vault__pny-bar"><a href="https://www.wildcarddev.com/">Home</a>
   {data&&<strong>{data.balance.toLocaleString()} PNY</strong>}<a href="https://www.wildcarddev.com/pennycoin/">Earn PNY</a><a href="/?app=messenger">Messages</a></div>
   {status==='checking'&&<p role="status">Loading collection…</p>}
   {status==='login'&&<p>Sign in to see your unlocked content. <a href="/?app=messenger">Sign in to Messenger</a></p>}
   {status==='error'&&<p role="alert">Collection unavailable. <button onClick={()=>setRetry(x=>x+1)}>Try again</button></p>}
   {status==='ready'&&(!items.length?<p className="vault__empty">Your unlocked photos and videos appear here while you have access to the creator's vault.</p>:<>
    <p>{items.length} unlocked {items.length===1?'item':'items'}</p>
    <div className="vault__grid">{items.map((item,index)=><button type="button" key={item.id} className="vault__tile" onClick={()=>setSelected(item)} aria-label={'Open '+item.area+' '+(item.type.startsWith('video/')?'video ':'photo ')+(index+1)}>
    <span className="vault__image-wrap">{item.type.startsWith('image/')?<img loading="lazy" decoding="async" alt="" src={mediaSrc(item.id)}/>:<span className="vault__locked"><span aria-hidden="true">▶</span>Video</span>}</span>
    <span className="vault__collection-caption">{item.area} · {item.collection}</span></button>)}</div></>)}
   <dialog ref={viewer} className="vault__viewer" aria-label="Unlocked media" onClose={()=>setSelected(null)} onClick={e=>{if(e.target===e.currentTarget)setSelected(null)}}>{selected&&<div className="vault__viewer-inner"><header className="vault__viewer-header"><strong>{selected.collection}</strong><button onClick={()=>setSelected(null)}>Close media</button></header><div className="vault__viewer-stage">
     {selected.type.startsWith('video/')?<video key={selected.id} src={mediaSrc(selected.id)} controls preload="metadata" playsInline/>:<img key={selected.id} src={mediaSrc(selected.id)} alt="Unlocked photo"/>}
   </div></div>}</dialog>
 </div></main>
}
