import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {registerAccount} from '../lib/auth-db.js'
import {databaseSql,partyDatabaseUrl} from '../lib/database-sql.js'
import {createLiveHandler} from '../api/afterhours/live.js'
import {ensureLiveSchema} from '../lib/live-broadcast-store.js'
const origin='https://party.wildcarddev.com'
function response(){const out={code:0,headers:{},data:null};const res={setHeader:(k,v)=>out.headers[k]=v,status:n=>{out.code=n;return res},json:v=>{out.data=v;return res}};return {out,res}}
test('isolated PostgreSQL: host lease, capacity, actual signaling authorization and chat',async()=>{
 assert.match(process.env.PARTY_RTC_TEST_URL,/^postgresql:\/\/party_test:party_test@127\.0\.0\.1:5432\/party_test$/)
 process.env.PARTY_DATABASE_URL=process.env.PARTY_RTC_TEST_URL
 const users=[]
 for(let i=0;i<8;i++)users.push(await registerAccount({handle:'live_test_'+i,displayName:'Live Test '+i,password:'test-password-'+i}))
 await ensureLiveSchema()
 const [host,otherHost,...viewers]=users
 const handler=createLiveHandler({account:async req=>users.find(u=>u.id===req.headers['x-test-id'])||null,manager:async u=>[host.id,otherHost.id].includes(u.id),grant:async id=>viewers.slice(0,5).some(u=>u.id===id)})
 async function call(method,user,body,query={},o=origin){
  const {out,res}=response()
  await handler({method,body,query,headers:{origin:o,host:'party.wildcarddev.com','x-test-id':user?.id}},res)
  return out
 }
 const roomId=randomUUID(),area='erica',base={area,roomId}
 const cmd=(action,extra={})=>({...base,action,...extra})
 assert.equal((await call('POST',null,cmd('start'))).code,401)
 assert.equal((await call('POST',viewers[0],cmd('start'))).code,403)
 assert.equal((await call('POST',host,cmd('start'),{},'https://evil.test')).code,403)
 const starts=await Promise.all([call('POST',host,cmd('start')),call('POST',otherHost,{...cmd('start'),roomId:randomUUID()})])
 const winner=starts[0].code===200?host:otherHost
 const session=starts.find(r=>r.code===200).data.snapshot
 base.roomId=session.roomId
 assert.deepEqual(starts.map(r=>r.code).sort(),[200,409])
 const publicStatus=await call('GET',null,null,{},'https://www.wildcarddev.com')
 assert.equal(publicStatus.code,200);assert.deepEqual(publicStatus.data.rooms,[{area:'erica',live:true,viewers:0}])
 assert.equal(publicStatus.headers['Access-Control-Allow-Origin'],'https://www.wildcarddev.com')
 const permitted=await call('GET',viewers[0],null,{area,session:'1'})
 assert.equal(permitted.data.rooms[0].roomId,base.roomId)
 const forbidden=await call('GET',viewers[5],null,{area,session:'1'})
 assert.equal(forbidden.data.canWatch,false);assert.equal(forbidden.data.rooms[0].roomId,undefined)
 assert.equal((await call('POST',viewers[5],cmd('join',{peerId:randomUUID()}))).code,403)
 const ids=viewers.slice(0,5).map(()=>randomUUID())
 const joined=await Promise.all(viewers.slice(0,5).map((u,i)=>call('POST',u,cmd('join',{peerId:ids[i]}))))
 assert.equal(joined.filter(r=>r.code===200).length,4)
 assert.equal(joined.filter(r=>r.code===409).length,1)
 const i=joined.findIndex(r=>r.code===200),j=joined.findIndex((r,k)=>r.code===200&&k!==i)
 const offer={description:{type:'offer',sdp:'v=0'},candidates:[],complete:true}
 const answer={description:{type:'answer',sdp:'v=0'},candidates:[],complete:true}
 assert.equal((await call('POST',winner,cmd('pulse',{signals:[{id:ids[i],signal:offer}]}))).code,200)
 const readA=await call('POST',viewers[i],cmd('pulse',{peerId:ids[i],signals:[{id:ids[i],signal:answer}]}))
 assert.equal(readA.data.snapshot.signal.description.type,'offer')
 const readB=await call('POST',viewers[j],cmd('pulse',{peerId:ids[j],signals:[]}))
 assert.equal(readB.data.snapshot.signal,null)
 assert.equal((await call('POST',viewers[j],cmd('pulse',{peerId:ids[i],signals:[]}))).code,403)
 const chat=await call('POST',viewers[i],cmd('chat',{peerId:ids[i],text:'Hello'}))
 assert.equal(chat.data.snapshot.chat[0].text,'Hello');assert.equal(chat.data.snapshot.chat[0].authorId,undefined)
 assert.equal((await call('POST',viewers[i],cmd('end'))).code,403)
 assert.equal((await call('POST',winner,cmd('end'))).code,200)
 assert.deepEqual((await call('GET',null,null)).data.rooms,[])
 const next=await call('POST',host,{action:'start',area,roomId:randomUUID()})
 assert.equal(next.code,200)
 const sql=databaseSql(partyDatabaseUrl())
 await sql`UPDATE wildcard_live_rooms SET expires_at=now()-interval '1 second' WHERE area=${area}`
 assert.deepEqual((await call('GET',null,null)).data.rooms,[])
 assert.equal((await call('POST',host,{action:'start',area,roomId:randomUUID()})).code,200)
})
