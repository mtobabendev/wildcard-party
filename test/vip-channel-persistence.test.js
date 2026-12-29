import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {registerAccount} from '../lib/auth-db.js'
import {createVipHandler} from '../api/afterhours/vip.js'
import {databaseSql,partyDatabaseUrl} from '../lib/database-sql.js'
const origin='https://party.wildcarddev.com'
function response(){const out={code:0,headers:{},data:null};const res={setHeader:(k,v)=>out.headers[k]=v,status:n=>{out.code=n;return res},json:v=>{out.data=v;return res}};return {out,res}}
test('VIP channels persist unique member/read/reaction counts, optional replies, polls, private media gates and unread settings',async()=>{
 assert.match(process.env.PARTY_RTC_TEST_URL,/^postgresql:\/\/party_test:party_test@127\.0\.0\.1:5432\/party_test$/)
 process.env.PARTY_DATABASE_URL=process.env.PARTY_RTC_TEST_URL
 const [host,member,other]=await Promise.all(['host','member','other'].map(handle=>registerAccount({handle:'vip_'+handle,displayName:'VIP '+handle,password:'test-password-'+handle})))
 const id=randomUUID(),mediaId=randomUUID(),foreignId=randomUUID(),area='erica',users=[host,member,other]
 let allowed=false,unlocked=false
 const handler=createVipHandler({account:async req=>users.find(u=>u.id===req.headers['x-test-id'])||null,manager:async u=>u.id===host.id,grant:async(uid,a)=>uid===member.id&&a===area&&allowed,
 catalog:async a=>a===area?[{id:mediaId,type:'video/mp4',pnyPrice:8,name:'Private.mp4'}]:[{id:foreignId,type:'image/png',name:'Foreign.png'}],owned:async()=>new Set(unlocked?[mediaId]:[])})
 async function call(method,user,body,query={},o=origin){
  const {out,res}=response()
  await handler({method,body,query,headers:{origin:o,host:'party.wildcarddev.com','x-test-id':user?.id}},res)
  return out
 }
 const read=(user,query={area})=>call('GET',user,null,query)
 const act=(user,action,extra={},a=area)=>call('POST',user,{action,area:a,...extra})
 const post={id,text:'Welcome to the channel!',media:[mediaId],poll:['Art','Tech'],replies:true,live:true}
 assert.equal((await read(null)).code,401)
 assert.equal((await read(member,{})).data.channels.length,10)
 assert.equal((await read(member)).data.members,0)
 assert.equal((await act(member,'publish',post)).code,403)
 assert.equal((await call('POST',member,{area,action:'join'},{},'https://evil.test')).code,403)
 assert.equal((await act(host,'publish',{...post,media:[foreignId]})).code,400)
 assert.equal((await act(host,'publish',post)).code,200)
 assert.equal((await act(host,'publish',post)).code,200)
 assert.equal((await act(host,'publish',{...post,text:'Other'})).code,403)
 assert.equal((await read(member)).data.posts.length,0)
 assert.equal((await act(other,'react',{id,emoji:'🔥',active:true})).code,403)
 await Promise.all([act(member,'join'),act(member,'join'),act(other,'join')])
 let d=(await read(member)).data
 assert.equal(d.members,2);assert.equal(d.unread,1);assert.equal(d.posts.length,1)
 assert.equal(d.posts[0].attachmentCount,1);assert.deepEqual(d.posts[0].media,[])
 assert.equal(JSON.stringify(d).includes(mediaId),false)
 assert.equal((await read(member,{area,catalog:'1'})).data.catalog,undefined)
 allowed=true;d=(await read(member)).data
 assert.deepEqual(d.posts[0].media,[{id:mediaId,type:'video/mp4',pnyPrice:8,unlocked:false}])
 unlocked=true;assert.equal((await read(member)).data.posts[0].media[0].unlocked,true)
 assert.equal((await read(other)).data.posts[0].media.length,0)
 assert.equal((await read(host,{area,catalog:'1'})).data.catalog[0].name,'Private.mp4')
 await Promise.all([act(member,'seen',{ids:[id]}),act(member,'seen',{ids:[id]}),act(other,'seen',{ids:[id]})])
 d=(await read(member)).data;assert.equal(d.unread,0);assert.equal(d.posts[0].seen,2)
 await Promise.all([act(member,'react',{id,emoji:'🔥',active:true}),act(member,'react',{id,emoji:'🔥',active:true}),act(other,'react',{id,emoji:'🔥',active:true})])
 assert.deepEqual((await read(member)).data.posts[0].reactions,[{emoji:'🔥',count:2,active:true}])
 assert.equal((await act(member,'react',{id,emoji:'🔥',active:false})).code,200)
 assert.deepEqual((await read(member)).data.posts[0].reactions,[{emoji:'🔥',count:1,active:false}])
 assert.equal((await act(member,'vote',{id,option:4})).code,403)
 await act(member,'vote',{id,option:0});await act(member,'vote',{id,option:1})
 assert.deepEqual((await read(member)).data.posts[0].votes,[{option:1,count:1,active:true}])
 assert.equal((await act(member,'reply',{id,replyId:randomUUID(),text:'Great update'})).code,200)
 assert.equal((await read(other)).data.posts[0].comments[0].text,'Great update')
 const next=randomUUID()
 await act(host,'publish',{id:next,text:'No replies',replies:false})
 assert.equal((await act(member,'reply',{id:next,replyId:randomUUID(),text:'No'})).code,403)
 assert.equal((await act(member,'delete',{id})).code,403)
 assert.equal((await act(member,'mute',{muted:true})).code,200)
 assert.equal((await read(member)).data.muted,true)
 assert.equal((await read(member)).data.unread,1)
 await act(member,'join',{},'jenn')
 assert.equal((await act(member,'react',{id,emoji:'🔥',active:true},'jenn')).code,403)
 assert.deepEqual((await read(member,{area:'jenn'})).data.posts,[])
 await act(member,'join',{},'penny')
 assert.equal((await act(member,'react',{id,emoji:'🔥',active:true},'penny')).code,403)
 assert.deepEqual((await read(member,{area:'penny'})).data.posts,[])
 assert.deepEqual((await read(member,{area,before:next})).data.posts.map(x=>x.id),[id])
 await act(member,'leave')
 assert.equal((await read(member)).data.joined,false);assert.deepEqual((await read(member)).data.posts,[])
 assert.equal((await act(member,'seen',{ids:[next]})).code,403)
 await act(member,'join')
 assert.equal((await read(member)).data.unread,1)
 await act(host,'delete',{id})
 assert.equal((await read(member)).data.posts.length,1)
 const sql=databaseSql(partyDatabaseUrl())
 const [gone]=await sql`SELECT count(*)::int AS n FROM wildcard_vip_seen WHERE post_id=${id}::uuid`
 assert.equal(gone.n,0)
})
