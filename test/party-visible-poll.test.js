import test from 'node:test'
import assert from 'node:assert/strict'
import {startVisiblePoll,pollDelay} from '../src/comms/visible-poll.js'
const flush=async()=>{await Promise.resolve();await Promise.resolve()}
function fixture(){
 let time=0,seq=0,connected=true
 const page=Object.assign(new EventTarget(),{hidden:false}),host=new EventTarget(),timers=new Map()
 host.setTimeout=(fn,ms)=>{timers.set(++seq,{fn,at:time+ms});return seq}
 host.clearTimeout=id=>timers.delete(id)
 async function advance(ms){
  time+=ms
  for(const [id,t] of [...timers])if(t.at<=time){timers.delete(id);t.fn()}
  await flush()
 }
 return {page,host,timers,advance,setOnline:v=>{connected=v;host.dispatchEvent(new Event(v?'online':'offline'))},options:{page,host,online:()=>connected,now:()=>time,interval:30000}}
}
test('healthy cadence and failure backoff',async()=>{
 assert.equal(pollDelay(4000,4000,503),8000)
 assert.equal(pollDelay(30000,240000,0),300000)
 assert.equal(pollDelay(30000,300000,200),30000)
 assert.equal(pollDelay(45000,45000,401),120000)
 const f=fixture();let calls=0
 const stop=startVisiblePoll(async()=>++calls===1?503:200,f.options)
 await flush();assert.equal(calls,1)
 f.host.dispatchEvent(new Event('focus'));f.host.dispatchEvent(new Event('pageshow'))
 await f.advance(30000);assert.equal(calls,1)
 await f.advance(30000);assert.equal(calls,2)
 await f.advance(30000);assert.equal(calls,3)
 stop();assert.equal(f.timers.size,0)
})
test('one active request, hidden/offline cancellation, resume and cleanup',async()=>{
 const f=fixture(),calls=[]
 const stop=startVisiblePoll(c=>{calls.push(c);return new Promise(resolve=>c.signal.addEventListener('abort',()=>resolve(0),{once:true}))},f.options)
 assert.equal(calls.length,1)
 f.host.dispatchEvent(new Event('focus'));await f.advance(60000);assert.equal(calls.length,1)
 f.page.hidden=true;f.page.dispatchEvent(new Event('visibilitychange'));assert.equal(calls[0].signal.aborted,true)
 await flush();await f.advance(60000);assert.equal(calls.length,1)
 f.page.hidden=false;f.page.dispatchEvent(new Event('visibilitychange'));assert.equal(calls.length,2)
 f.setOnline(false);assert.equal(calls[1].signal.aborted,true)
 await flush();f.setOnline(true);assert.equal(calls.length,3)
 stop();assert.equal(calls[2].signal.aborted,true);await flush();assert.equal(f.timers.size,0)
 f.host.dispatchEvent(new Event('online'));assert.equal(calls.length,3)
})
test('active chat waits for initial history and polls at four seconds',async()=>{
 const f=fixture();let calls=0
 const stop=startVisiblePoll(async()=>{calls++;return 200},{...f.options,interval:4000,immediate:false})
 assert.equal(calls,0);await f.advance(3999);assert.equal(calls,0);await f.advance(1);assert.equal(calls,1);await f.advance(4000);assert.equal(calls,2);stop()
})
