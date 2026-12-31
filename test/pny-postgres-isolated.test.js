import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {randomUUID} from 'node:crypto'
import {registerAccount,authenticateAccount,createSession,currentAccount,deleteCurrentSession} from '../lib/auth-db.js'
import {openWalletStore} from '../lib/pny-wallet-store.js'
import {createWalletHandler} from '../lib/pny-wallet-handler.js'
import admin from '../api/afterhours/admin.js'
const origin='https://www.wildcarddev.com'
function response(){
 const out={headers:{},code:0,data:null}
 const res={setHeader:(k,v)=>out.headers[k]=v,status:n=>{out.code=n;return res},json:v=>{out.data=v;return res},end:()=>res}
 return {out,res}
}
test('real PostgreSQL: authenticated isolated wallets, atomic settlement, concurrency, export and logout',async()=>{
 assert.match(process.env.PARTY_DATABASE_URL,/^postgresql:\/\/party_test:party_test@127\.0\.0\.1:5432\/party_test$/)
 const a=await registerAccount({handle:'pny_test_a',displayName:'Test A',password:'test-password-a'})
 const b=await registerAccount({handle:'pny_test_b',displayName:'Test B',password:'test-password-b'})
 assert.equal((await authenticateAccount({handle:'pny_test_a',password:'test-password-a'})).id,a.id)
 async function session(id){
  const {out,res}=response();await createSession(res,id)
  assert.match(out.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax/)
  return out.headers['Set-Cookie'].split(';')[0]
 }
 const ca=await session(a.id),cb=await session(b.id)
 let draw=0
 const handler=createWalletHandler({getAccount:currentAccount,openStore:openWalletStore,random:()=>draw})
 async function call(method,cookie,body,query={},o=origin){
  const {out,res}=response()
  await handler({method,body,query,headers:{cookie,origin:o,'content-type':'application/json'}},res)
  return out
 }
 assert.equal((await call('OPTIONS','')).code,204)
 assert.equal((await call('GET','')).code,401)
 assert.equal((await call('GET',ca,null,{},'https://other.example')).code,403)
 const initial=await call('GET',ca)
 assert.equal(initial.code,200);assert.equal(initial.data.wallet.balance,6666)
 assert.equal(initial.headers['Access-Control-Allow-Origin'],origin)
 assert.equal((await call('GET',cb)).data.wallet.balance,6666)
 const wager=(version,action,requestId=randomUUID())=>({accountId:a.id,version,action,requestId})
 const slot={game:'slots',bet:10,lines:1},craps={game:'craps',bet:10,side:'pass'}
 const first=wager(0,slot)
 const spin=await call('POST',ca,first)
 assert.equal(spin.code,200);assert.equal(spin.data.wallet.balance,6906)
 const replay=await call('POST',ca,first)
 assert.equal(replay.data.replayed,true);assert.equal(replay.data.version,1)
 assert.equal((await call('POST',cb,wager(1,slot))).code,409)
 draw=1
 const held=await call('POST',ca,wager(1,craps))
 assert.equal(held.code,200);assert.equal(held.data.wallet.craps.point,4);assert.equal(held.data.wallet.balance,6896)
 draw=0
 const concurrent=await Promise.all([call('POST',ca,wager(2,slot)),call('POST',ca,wager(2,slot))])
 assert.deepEqual(concurrent.map(r=>r.code).sort(),[200,409])
 const after=await call('GET',ca)
 assert.equal(after.data.version,3);assert.equal(after.data.wallet.balance,7136);assert.equal(after.data.wallet.craps.point,4)
 draw=1
 const final=await call('POST',ca,wager(3,craps))
 assert.equal(final.data.wallet.balance,7156);assert.equal(final.data.wallet.craps,null)
 const exported=await call('GET',ca,null,{export:'1',accountId:a.id,after:'0',through:'4'})
 assert.equal(exported.code,200);assert.deepEqual(exported.data.rows.map(r=>r.version),[1,2,3,4])
 assert.equal((await call('GET',cb,null,{export:'1',accountId:a.id,after:'0',through:'4'})).code,409)
 assert.equal((await call('GET',cb)).data.wallet.balance,6666)
 const table=await call('POST',ca,wager(4,{game:'craps-table',add:[{spot:'pass',stake:10}],remove:[]}))
 assert.equal(table.code,200);assert.equal(table.data.wallet.crapsTable.point,4)
 const heldExport=await call('GET',ca,null,{export:'1',accountId:a.id,after:'4',through:'5'})
 assert.equal(heldExport.data.rows[0].crapsTable.point,4)
 const settled=await call('POST',ca,wager(5,{game:'craps-table',add:[{spot:'odds-pass',stake:30},{spot:'field',stake:10}],remove:[]}))
 assert.equal(settled.code,200);assert.equal(settled.data.result.payout,130);assert.equal(settled.data.wallet.balance,7236)
 process.env.PARTY_RECOVERY_OWNER_ACCOUNT_ID=a.id
 const grant={action:'grant-pny',accountId:b.id,amount:666,requestId:randomUUID()}
 async function grantCall(cookie,o='https://party.wildcarddev.com'){
  const {out,res}=response()
  await admin({method:'POST',body:grant,headers:{cookie,origin:o,host:'party.wildcarddev.com','content-type':'application/json'}},res)
  return out
 }
 assert.equal((await grantCall(cb)).code,403)
 assert.equal((await grantCall(ca,'https://other.example')).code,403)
 const issued=await grantCall(ca);assert.equal(issued.code,200);assert.equal(issued.data.result.balance,7332)
 assert.equal((await grantCall(ca)).data.replayed,true)
 assert.equal((await call('GET',cb)).data.wallet.balance,7332)
 const bExport=await call('GET',cb,null,{export:'1',accountId:b.id,after:'0',through:'1'})
 assert.equal(bExport.data.rows[0].action.game,'owner-grant')
 assert.equal((await call('GET',ca)).data.wallet.balance,7236)
 const {res}=response();await deleteCurrentSession({headers:{cookie:ca}},res)
 assert.equal((await call('GET',ca)).code,401)
})

test('real PostgreSQL: PNY content prices, atomic gallery unlocks, ownership and membership isolation',async()=>{
 const {default:unlocks}=await import('../api/afterhours/unlocks.js')
 const {default:media}=await import('../api/afterhours/media.js')
 const {ensureMediaSchema}=await import('../lib/afterhours-media.js')
 const {changeAreaGrant}=await import('../lib/afterhours-access.js')
 const {databaseSql,partyDatabaseUrl}=await import('../lib/database-sql.js')
 const owner=await registerAccount({handle:'unlock_owner',displayName:'Owner',password:'test-unlock-owner'})
 const buyer=await registerAccount({handle:'unlock_buyer',displayName:'Buyer',password:'test-unlock-buyer'})
 const other=await registerAccount({handle:'unlock_other',displayName:'Other',password:'test-unlock-other'})
 process.env.PARTY_RECOVERY_OWNER_ACCOUNT_ID=owner.id
 await ensureMediaSchema()
 const sql=databaseSql(partyDatabaseUrl())
 await sql`CREATE TABLE IF NOT EXISTS wildcard_creator_admin (slot boolean PRIMARY KEY, account_id uuid NOT NULL, assigned_by uuid NOT NULL, assigned_at timestamptz NOT NULL DEFAULT now())`
 const {ensureCommsSchema}=await import('../lib/comms-db.js')
 const {ensureAfterHoursSchema}=await import('../lib/afterhours-access.js')
 const {changeCreatorSubscription,subscriptionFor,deliverDueCreatorMessages,replyToCreatorInbox}=await import('../lib/creator-subscriptions.js')
 await ensureCommsSchema();await ensureAfterHoursSchema()
 const pool=new pg.Pool({connectionString:partyDatabaseUrl()})
 try{
  await pool.query('CREATE TABLE IF NOT EXISTS wildcard_posts(id uuid PRIMARY KEY)')
  for(const name of ['007_party_friendships','008_party_profile_privacy','009_party_post_engagement','020_creator_subscriptions'])await pool.query(readFileSync(new URL('../db/'+name+'.sql',import.meta.url),'utf8'))
 }finally{await pool.end()}
 const area='erica',ids=[randomUUID(),randomUUID(),randomUUID()]
 for (const id of ids) {
  await sql`INSERT INTO wildcard_afterhours_media(id,area,storage_key,display_name,content_type,byte_size,uploaded_by,state)
   VALUES(${id}::uuid,${area},${'test/'+id},${id+'.jpg'},'image/jpeg',123,${owner.id}::uuid,'ready')`
 }
 async function cookie(id){const {out,res}=response();await createSession(res,id);return out.headers['Set-Cookie'].split(';')[0]}
 const oc=await cookie(owner.id),bc=await cookie(buyer.id),xc=await cookie(other.id)
 async function call(handler,method,cookie,body,query={},o='https://party.wildcarddev.com'){
  const {out,res}=response()
  await handler({method,body,query,headers:{cookie,origin:o,host:'party.wildcarddev.com','content-type':'application/json'}},res)
  return out
 }
 const price={action:'price',area,ids:ids.slice(0,2),total:101}
 assert.equal((await call(unlocks,'POST',bc,price)).code,403)
 assert.equal((await call(unlocks,'POST',oc,price,{},'https://elsewhere.test')).code,403)
 const priced=await call(unlocks,'POST',oc,price)
 assert.equal(priced.code,200);assert.equal(priced.data.items.reduce((sum,x)=>sum+x.price,0),101)
 const snapshot=await call(unlocks,'GET',bc)
 assert.equal(snapshot.data.balance,6666)
 const purchase={action:'unlock',area,ids:ids.slice(0,2),cost:101,accountId:buyer.id,version:snapshot.data.version,requestId:randomUUID()}
 assert.equal((await call(unlocks,'POST',bc,purchase)).code,403)
 await changeAreaGrant({actorId:owner.id,accountId:buyer.id,area,grant:true})
 await changeAreaGrant({actorId:owner.id,accountId:other.id,area,grant:true})
 assert.equal((await call(media,'GET',bc,null,{area})).code,403)
 assert.equal((await call(unlocks,'POST',bc,purchase)).code,403)
 assert.equal(await changeCreatorSubscription(buyer.id,'lucy',{action:'subscribe',followups:true}),null)
 await Promise.all([changeCreatorSubscription(buyer.id,area,{action:'subscribe',followups:true}),changeCreatorSubscription(buyer.id,area,{action:'subscribe',followups:true})])
 const [sub]=await sql`SELECT * FROM party_social.creator_subscriptions WHERE account_id=${buyer.id}::uuid AND area=${area}`
 const [welcomes]=await sql`SELECT count(*)::int AS n FROM wildcard_messages WHERE conversation_id=${sub.conversation_id}::uuid`
 assert.equal(welcomes.n,1)
 await sql`UPDATE party_social.creator_subscriptions SET next_followup_at=now()-interval '1 minute' WHERE id=${sub.id}::uuid`
 await Promise.all([deliverDueCreatorMessages(sql,buyer.id),deliverDueCreatorMessages(sql,buyer.id)])
 const [updates]=await sql`SELECT count(*)::int AS n FROM wildcard_messages WHERE conversation_id=${sub.conversation_id}::uuid`
 assert.equal(updates.n,2)
 const stopId=randomUUID()
 await sql`INSERT INTO wildcard_messages(id,conversation_id,sender_account_id,client_message_id,body)VALUES(${stopId}::uuid,${sub.conversation_id}::uuid,${buyer.id}::uuid,${randomUUID()}::uuid,'STOP')`
 await replyToCreatorInbox(sql,{id:stopId,conversationId:sub.conversation_id,senderAccountId:buyer.id,body:'STOP'})
 assert.deepEqual(await subscriptionFor(buyer.id,area),{active:true,followups:false})
 await changeCreatorSubscription(buyer.id,area,{action:'unsubscribe'})
 assert.equal((await call(media,'GET',bc,null,{area})).code,403)
 await changeCreatorSubscription(buyer.id,area,{action:'subscribe',followups:false})
 await changeCreatorSubscription(other.id,area,{action:'subscribe',followups:false})
 const catalog=await call(media,'GET',bc,null,{area})
 assert.equal(catalog.code,200);assert.equal(catalog.data.media.filter(x=>x.pnyPrice>0&&x.unlocked===false).length,2)
 assert.equal((await call(media,'GET',bc,null,{id:ids[0]})).code,404)
 assert.equal((await call(media,'GET',bc,null,{area,name:ids[0]+'.jpg'})).code,404)
 assert.equal((await call(unlocks,'POST',bc,{...purchase,cost:1})).code,409)
 assert.equal((await call(unlocks,'GET',bc)).data.balance,6666)
 const concurrent=await Promise.all([call(unlocks,'POST',bc,purchase),call(unlocks,'POST',bc,{...purchase,requestId:randomUUID()})])
 assert.ok(concurrent.some(x=>x.code===200))
 assert.ok(concurrent.every(x=>[200,409].includes(x.code)))
 const after=await call(unlocks,'GET',bc)
 assert.equal(after.data.balance,6565);assert.equal(after.data.version,1)
 assert.deepEqual([...after.data.owned].sort(),ids.slice(0,2).sort())
 assert.equal((await call(unlocks,'POST',bc,purchase)).code,200)
 assert.equal((await call(unlocks,'POST',bc,{...purchase,requestId:randomUUID()})).data.alreadyOwned,true)
 assert.equal((await call(unlocks,'GET',bc)).data.balance,6565)
 assert.equal((await call(unlocks,'GET',xc)).data.balance,6666)
 const collection=await call(unlocks,'GET',bc,null,{collection:'1'})
 assert.equal(collection.code,200);assert.equal(collection.data.items.length,2)
 assert.equal((await call(unlocks,'GET',xc,null,{collection:'1'})).data.items.length,0)
 const unlocked=await call(media,'GET',bc,null,{area})
 assert.equal(unlocked.data.media.filter(x=>x.unlocked===true).length,2)
 assert.equal((await call(media,'GET',xc,null,{id:ids[0]})).code,404)
 await changeAreaGrant({actorId:owner.id,accountId:buyer.id,area,grant:false})
 assert.equal((await call(media,'GET',bc,null,{id:ids[0]})).code,404)
 assert.equal((await call(unlocks,'GET',bc,null,{collection:'1'})).data.items.length,0)
 assert.equal((await call(unlocks,'GET',bc)).data.owned.length,2)
 await changeAreaGrant({actorId:owner.id,accountId:buyer.id,area,grant:true})
 assert.equal((await call(unlocks,'GET',bc,null,{collection:'1'})).data.items.length,2)
})

test('real PostgreSQL: file-backed media keeps PennyCoin prices and debits atomic',async()=>{
 const {seedPriceLedger,pricesForArea,assignMediaPrices,tombstoneMediaPrice}=await import('../lib/pny-media-prices.js')
 const {changeAreaGrant}=await import('../lib/afterhours-access.js')
 const {changeCreatorSubscription}=await import('../lib/creator-subscriptions.js')
 const owner=await registerAccount({handle:'file_price_owner',displayName:'Test Owner',password:'test-file-owner'})
 const buyer=await registerAccount({handle:'file_price_buyer',displayName:'Test Buyer',password:'test-file-buyer'})
 const area='erica',a=randomUUID(),b=randomUUID()
 const old=process.env.PARTY_MEDIA_CATALOG_FILES
 process.env.PARTY_MEDIA_CATALOG_FILES='1'
 try{
  await seedPriceLedger([{id:a,area,state:'ready',pny_price:50},{id:b,area,state:'ready',pny_price:51}])
  const {databaseSql,partyDatabaseUrl}=await import('../lib/database-sql.js')
  const sql=databaseSql(partyDatabaseUrl())
  const [rule]=await sql`SELECT relrowsecurity FROM pg_class WHERE oid='wildcard_pny_media_prices'::regclass`
  assert.equal(rule.relrowsecurity,true)
  assert.deepEqual(await pricesForArea(area),{[a]:50,[b]:51})
  await changeAreaGrant({actorId:owner.id,accountId:buyer.id,area,grant:true})
  await changeCreatorSubscription(buyer.id,area,{action:'subscribe',followups:false})
  const store=await openWalletStore(),wallet=await store.get(buyer.id)
  const action={game:'content-unlock',area},result={mediaIds:[a],cost:50}
  const next={...wallet.state,balance:wallet.state.balance-50}
  assert.ok(await store.commitContent(buyer.id,wallet.version,randomUUID(),action,result,next,[{id:a,price:50}]))
  assert.equal((await store.get(buyer.id)).state.balance,6616)
  assert.deepEqual(await store.ownedContent(buyer.id),[a])
  assert.equal(await tombstoneMediaPrice(area,b),true)
  assert.equal(await assignMediaPrices(area,[{id:a,price:99},{id:b,price:99}]),false)
  assert.equal((await pricesForArea(area))[a],50)
  const after=await store.get(buyer.id)
  assert.equal(await store.commitContent(buyer.id,after.version,randomUUID(),action,{mediaIds:[b]}, {...after.state,balance:after.state.balance-51},[{id:b,price:51}]),undefined)
  assert.equal((await store.get(buyer.id)).state.balance,6616)
 }finally{
  if(old===undefined)delete process.env.PARTY_MEDIA_CATALOG_FILES
  else process.env.PARTY_MEDIA_CATALOG_FILES=old
 }
})

