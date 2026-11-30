import {POLL} from './poll-policy.js'

// One in-flight request per poll. Delay starts on completion, not on a fixed clock.
export function pollDelay(base,previous,status){
 if(status>=200&&status<300)return base
 if(status===401||status===403)return Math.max(base,POLL.signedOut)
 return Math.min(POLL.maxBackoff,Math.max(base,previous)*2)
}
export function startVisiblePoll(task,{interval,immediate=true,page=document,host=window,online=()=>navigator.onLine!==false,now=Date.now}){
 let disposed=false,timer=null,controller=null,delay=interval,due=now()+(immediate?0:interval)
 const available=()=>!disposed&&!page.hidden&&online()
 function cancel(){
  if(timer!==null)host.clearTimeout(timer)
  timer=null
  if(controller){const c=controller;controller=null;c.abort()}
 }
 function schedule(){
  if(!available()||timer!==null||controller)return
  const wait=Math.max(0,due-now())
  if(!wait){void run();return}
  timer=host.setTimeout(()=>{timer=null;void run()},wait)
 }
 async function run(){
  if(!available()||controller)return
  const c=new AbortController();controller=c
  let status=0
  try{status=await task(c)||0}catch(e){status=e?.status||0}
  finally{
   if(controller===c){
    controller=null
    if(!disposed&&!c.signal.aborted){delay=pollDelay(interval,delay,status);due=now()+delay;schedule()}
   }
  }
 }
 function visibility(){if(!available())cancel();else schedule()}
 function recovery(){schedule()}
 function connected(){if(!available())return;if(timer!==null){host.clearTimeout(timer);timer=null}if(!controller){due=now();schedule()}}
 page.addEventListener('visibilitychange',visibility)
 host.addEventListener('focus',recovery)
 host.addEventListener('pageshow',recovery)
 host.addEventListener('offline',visibility)
 host.addEventListener('online',connected)
 schedule()
 return ()=>{disposed=true;cancel();page.removeEventListener('visibilitychange',visibility);host.removeEventListener('focus',recovery);host.removeEventListener('pageshow',recovery);host.removeEventListener('offline',visibility);host.removeEventListener('online',connected)}
}
