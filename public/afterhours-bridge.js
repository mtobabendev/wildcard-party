const permittedParents = new Set(['https://wildcarddev.com', 'https://www.wildcarddev.com'])
const params = new URLSearchParams(location.search)
const parentOrigin = params.get('parent')
const area = params.get('area')
if (!permittedParents.has(parentOrigin) || !['penny', 'kandy', 'ashley', 'lucy', 'erica', 'beth', 'jenna', 'annie', 'ling', 'jenn'].includes(area)) {
 document.body.textContent = 'Access bridge unavailable.'
} else {
 let running=false,changing=false
 async function request(action,followups){
  const result={type:'wildcard:afterhours:access:v1',area,allowed:false,status:503,...(action?{action}:{})}
  try{
   const response=await fetch('/api/afterhours/access?area='+encodeURIComponent(area),{
    credentials:'same-origin',cache:'no-store',...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,followups})}:{})
   })
   const data=await response.json().catch(()=>({}))
   Object.assign(result,{allowed:response.ok&&data.allowed===true,status:response.status,reason:data.reason,
    subscribed:data.subscribed===true,followups:data.followups===true,creatorAdmin:data.creatorAdmin===true})
  }catch{}
  window.parent.postMessage(result,parentOrigin)
 }
 async function verify(){
  if(running||changing)return
  running=true
  try{await request()}finally{running=false}
 }
 window.addEventListener('message',async event=>{
  if(event.source === window.parent && event.origin === parentOrigin && event.data?.area===area){
   const data=event.data
   if(data.type==='wildcard:afterhours:verify:v1')void verify()
   else if(data.type==='wildcard:afterhours:subscription:v1'&&['subscribe','unsubscribe','updates'].includes(data.action)&&typeof data.followups==='boolean'&&!changing){
    changing=true
    try{while(running)await new Promise(resolve=>setTimeout(resolve,50));await request(data.action,data.followups)}finally{changing=false}
   }
  }
 })
 void verify()
}
