import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {databaseSql} from '../lib/database-sql.js'
import {ensureIdentitySchema,registerAccount} from '../lib/auth-db.js'
import {ensureSocialSchema} from '../lib/social-db.js'
import {ensureAfterHoursSchema} from '../lib/afterhours-access.js'
import {ensureCommsSchema,createMessage,listConversations} from '../lib/comms-db.js'
import {CREATOR_BOTS,changeCreatorSubscription,hasCreatorAccess,subscriptionFor,replyToCreatorInbox,deliverDueCreatorMessages} from '../lib/creator-subscriptions.js'
import {FIRST_FOLLOWUP_HOURS} from '../lib/creator-inbox-replies.js'

test('disposable PostgreSQL: creator-specific welcome, direct inbox identity, replies, opt-out/replay and due checks',{skip:!process.env.PARTY_RTC_TEST_URL},async()=>{
 const url=process.env.PARTY_RTC_TEST_URL
 assert.equal(url,'postgresql://party_test:party_test@127.0.0.1:5432/party_test');process.env.PARTY_DATABASE_URL=url
 await ensureIdentitySchema();await ensureSocialSchema();await ensureAfterHoursSchema();await ensureCommsSchema()
 const pool=new pg.Pool({connectionString:url}),sql=databaseSql(url)
 try{
  for(const name of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql','020_creator_subscriptions.sql','023_staff_creator_areas.sql','025_jenn_creator_area.sql'])await pool.query(readFileSync(new URL('../db/'+name,import.meta.url),'utf8'))
  const make=()=>registerAccount({handle:'creator_'+randomUUID().slice(0,8),displayName:'Inbox test member',password:'creator-test-password'})
  const a=await make(),b=await make()
  for(const area of Object.keys(CREATOR_BOTS)){
   await pool.query('INSERT INTO wildcard_afterhours_grants(account_id,area,granted_by) VALUES($1,$2,$3)',[a.id,area,b.id])
   const state=await changeCreatorSubscription(a.id,area,{action:'subscribe',followups:true},sql)
   assert.deepEqual(state,{active:true,followups:true});assert.equal(await hasCreatorAccess(a.id,area),true)
   await changeCreatorSubscription(a.id,area,{action:'subscribe',followups:true},sql)
  }
  assert.equal(await changeCreatorSubscription(b.id,'erica',{action:'subscribe',followups:true},sql),null)
  const subscriptions=(await pool.query('SELECT area,conversation_id,bot_account_id,extract(epoch from next_followup_at-now())/3600 AS hours FROM party_social.creator_subscriptions WHERE account_id=$1',[a.id])).rows
  assert.equal(subscriptions.length,10)
  for(const sub of subscriptions){
   assert.equal(sub.bot_account_id,CREATOR_BOTS[sub.area].id)
   assert.ok(Math.abs(Number(sub.hours)-FIRST_FOLLOWUP_HOURS[sub.area])<0.1)
   const rows=(await pool.query('SELECT body FROM wildcard_messages WHERE conversation_id=$1',[sub.conversation_id])).rows
   assert.equal(rows.length,1);assert.match(rows[0].body,/Automated creator welcome/)
  }
  const inbox=await listConversations(a.id)
  assert.ok(subscriptions.every(s=>inbox.some(c=>c.id===s.conversation_id&&c.otherAccount.isCreatorAssistant&&c.otherAccount.handle===CREATOR_BOTS[s.area].handle)))
  const erica=subscriptions.find(s=>s.area==='erica'),lucy=subscriptions.find(s=>s.area==='lucy')
  const send=async(body,sub=erica)=>{
   const result=await createMessage({accountId:a.id,conversationId:sub.conversation_id,clientMessageId:randomUUID(),body})
   await replyToCreatorInbox(sql,result.message);return result.message
  }
  const reply=async message=>(await pool.query('SELECT body FROM wildcard_messages WHERE conversation_id=$1 AND client_message_id=$2 AND sender_account_id<>$3',[message.conversationId,message.id,a.id])).rows
  const tech=await send('coding');assert.match((await reply(tech))[0].body,/Director of IT/)
  await replyToCreatorInbox(sql,tech);assert.equal((await reply(tech)).length,1)
  const athletic=await send('athletics',lucy);assert.match((await reply(athletic))[0].body,/Athletic Director/)
  const jenn=subscriptions.find(s=>s.area==='jenn');const art=await send('animation',jenn);assert.match((await reply(art))[0].body,/original art, animation/)
  const stop=await send('STOP');assert.match((await reply(stop))[0].body,/updates are now off/);assert.deepEqual(await subscriptionFor(a.id,'erica',sql),{active:true,followups:false})
  const start=await send('START');assert.match((await reply(start))[0].body,/updates are now enabled/);assert.deepEqual(await subscriptionFor(a.id,'erica',sql),{active:true,followups:true})
  await replyToCreatorInbox(sql,stop);assert.equal((await subscriptionFor(a.id,'erica',sql)).followups,true,'old STOP replay cannot undo a later opt-in')
  const status=await send('updates');assert.match((await reply(status))[0].body,/updates are on/)
  // Only a genuinely due, unmuted, eligible inbox may get a follow-up.
  await pool.query("UPDATE party_social.creator_subscriptions SET next_followup_at=now()-interval '1 hour' WHERE account_id=$1 AND area IN ('erica','lucy')",[a.id])
  await pool.query('INSERT INTO wildcard_conversation_preferences(conversation_id,account_id,muted) VALUES($1,$2,true)',[lucy.conversation_id,a.id])
  await deliverDueCreatorMessages(sql,a.id);await deliverDueCreatorMessages(sql,a.id)
  const delivered=(await pool.query('SELECT area,followup_count FROM party_social.creator_subscriptions WHERE account_id=$1 ORDER BY area',[a.id])).rows
  assert.equal(delivered.find(x=>x.area==='erica').followup_count,1);assert.equal(delivered.find(x=>x.area==='lucy').followup_count,0)
  assert.equal((await pool.query("SELECT count(*)::int AS count FROM wildcard_messages WHERE conversation_id=$1 AND body LIKE '%Automated update · Reply STOP%'",[erica.conversation_id])).rows[0].count,1)
  await pool.query('UPDATE party_social.creator_subscriptions SET followup_count=3,next_followup_at=NULL WHERE area=$1 AND account_id=$2',['erica',a.id])
  const exhausted=await send('START');assert.match((await reply(exhausted))[0].body,/all three scheduled check-ins/)
  await changeCreatorSubscription(a.id,'erica',{action:'unsubscribe'},sql)
  const unsubscribed=await send('hello');assert.equal((await reply(unsubscribed)).length,0)
  assert.equal(await hasCreatorAccess(a.id,'erica'),false)
 }finally{await pool.end()}
})
