import {useEffect,useState} from 'react'
async function json(url,opts){const r=await fetch(url,opts),p=await r.json();if(!r.ok)throw new Error(p.error||'Owner Control unavailable.');return p}
export default function OwnerControlLink({account,onOpen}){
 const [ready,setReady]=useState(false)
 useEffect(()=>{const c=new AbortController();setReady(false);if(account?.id)json('/api/party-control?view=status',{signal:c.signal}).then(p=>{if(!c.signal.aborted)setReady(p.owner===true&&p.ready===true)}).catch(()=>{});return()=>c.abort()},[account?.id])
 return ready?<button type="button" onClick={onOpen}>♠ Owner Control</button>:null
}
