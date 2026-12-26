import {useState} from 'react'
export default function ReportButton({kind,target,description='The Owner receives your reason and a short text excerpt of the reported content. Do not include personal information.'}){
 const [open,setOpen]=useState(false),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 async function send(e){
  e.preventDefault();if(busy||!reason.trim())return
  setBusy(true);setMessage('')
  try{const r=await fetch('/api/party-control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'report',kind,target,reason})}),p=await r.json();if(!r.ok)throw new Error(p.error||'Report failed.');setMessage('Report submitted.');setOpen(false);setReason('')}
  catch(e){setMessage(e.message)}finally{setBusy(false)}
 }
 return <div className="party-report"><button type="button" aria-expanded={open} onClick={()=>{setOpen(v=>!v);setMessage('')}}>Report</button>{open&&<form onSubmit={send}><label>Reason for report<textarea value={reason} maxLength={300} required onChange={e=>setReason(e.target.value)} rows={2}/></label><small>{description}</small><button disabled={busy||!reason.trim()}>Submit report</button></form>}{message&&<small role="status">{message}</small>}</div>
}
