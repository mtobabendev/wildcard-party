import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {ensureIdentitySchema,registerAccount} from '../lib/auth-db.js'
import {ensureSocialSchema} from '../lib/social-db.js'
import {ensureCommsSchema,createMessage,listMessages,listConversations,getAttachmentForParticipant} from '../lib/comms-db.js'

test('isolated PostgreSQL: legacy attachment migration, ordered atomic bundles, replay and access', {skip:!process.env.PARTY_RTC_TEST_URL}, async()=>{
 const url=process.env.PARTY_RTC_TEST_URL
 assert.equal(url,'postgresql://party_test:party_test@127.0.0.1:5432/party_test')
 process.env.PARTY_DATABASE_URL=url
 await ensureIdentitySchema()
 await ensureSocialSchema()
 const pool=new pg.Pool({connectionString:url})
 try {
  for(const name of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql']){
   await pool.query(readFileSync(new URL('../db/'+name,import.meta.url),'utf8'))
  }
  const account=()=>registerAccount({handle:'bundle_'+randomUUID().slice(0,8),displayName:'Bundle test',password:'bundle-test-password'})
  const [a,b,c]=await Promise.all([account(),account(),account()])
  const [lo,hi]=[a.id,b.id].sort(), conversationId=randomUUID(), legacyId=randomUUID(), legacyClient=randomUUID(), legacyAttachmentId=randomUUID()
  // Reproduce the old single-attachment schema, including its implicit unique constraint.
  await pool.query(`
    CREATE TABLE wildcard_conversations(id uuid PRIMARY KEY,account_a_id uuid NOT NULL REFERENCES wildcard_accounts(id),account_b_id uuid NOT NULL REFERENCES wildcard_accounts(id),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(account_a_id,account_b_id));
    CREATE TABLE wildcard_messages(id uuid PRIMARY KEY,conversation_id uuid NOT NULL REFERENCES wildcard_conversations(id),sender_account_id uuid NOT NULL REFERENCES wildcard_accounts(id),client_message_id uuid NOT NULL,body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 4000),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(sender_account_id,client_message_id));
    CREATE TABLE wildcard_message_attachments(id uuid PRIMARY KEY,message_id uuid NOT NULL UNIQUE REFERENCES wildcard_messages(id),uploader_account_id uuid NOT NULL REFERENCES wildcard_accounts(id),storage_key text NOT NULL UNIQUE,original_name varchar(180) NOT NULL,content_type varchar(160) NOT NULL,byte_size bigint NOT NULL CHECK(byte_size BETWEEN 1 AND 10485760),created_at timestamptz NOT NULL DEFAULT now());
  `)
  await pool.query('INSERT INTO wildcard_conversations(id,account_a_id,account_b_id) VALUES($1,$2,$3)',[conversationId,lo,hi])
  await pool.query("INSERT INTO wildcard_messages(id,conversation_id,sender_account_id,client_message_id,body,created_at) VALUES($1,$2,$3,$4,'legacy',now()-interval '1 day')",[legacyId,conversationId,a.id,legacyClient])
  await pool.query("INSERT INTO wildcard_message_attachments(id,message_id,uploader_account_id,storage_key,original_name,content_type,byte_size) VALUES($1,$2,$3,'legacy-key','legacy.png','image/png',12)",[legacyAttachmentId,legacyId,a.id])
  await ensureCommsSchema()
  const legacy=(await listMessages({accountId:b.id,conversationId})).messages[0]
  assert.equal(legacy.id,legacyId)
  assert.equal(legacy.attachment.id,legacyAttachmentId)
  assert.deepEqual(legacy.attachments,[legacy.attachment])
  const descriptor=(storageKey,name,contentType)=>({storageKey,name,contentType,size:12})
  const album=[descriptor('new-image','photo.png','image/png'),descriptor('new-video','clip.mp4','video/mp4')]
  const send={accountId:a.id,conversationId,clientMessageId:randomUUID(),body:'',attachments:album}
  const result=await createMessage(send)
  assert.equal(result.replayed,false)
  assert.deepEqual(result.message.attachments.map(x=>x.name),['photo.png','clip.mp4'])
  assert.equal(result.message.attachment.id,result.message.attachments[0].id)
  assert.ok(result.message.attachments.every(x=>!('storageKey' in x)&&!('attachment_storage_key' in x)))
  const replay=await createMessage(send)
  assert.equal(replay.replayed,true)
  assert.deepEqual(replay.message.attachments,result.message.attachments)
  await assert.rejects(createMessage({...send,attachments:album.slice().reverse()}),{code:'IDEMPOTENCY_CONFLICT'})
  const history=await listMessages({accountId:b.id,conversationId})
  assert.equal(history.messages.length,2)
  assert.deepEqual(history.messages[1].attachments,result.message.attachments)
  assert.deepEqual((await listMessages({accountId:b.id,conversationId,after:legacyId})).messages.map(m=>m.id),[result.message.id])
  assert.deepEqual((await listMessages({accountId:b.id,conversationId,before:result.message.id})).messages.map(m=>m.id),[legacyId])
  const inbox=await listConversations(b.id)
  assert.deepEqual(inbox.find(row=>row.id===conversationId).latestMessage.attachments,result.message.attachments)
  assert.equal(await listMessages({accountId:c.id,conversationId}),null)
  for(const item of result.message.attachments){
   assert.equal(await getAttachmentForParticipant(c.id,item.id),null)
   assert.equal((await getAttachmentForParticipant(b.id,item.id)).id,item.id)
  }
  const duplicate={...send,clientMessageId:randomUUID(),attachments:[descriptor('never-visible','a.png','image/png'),album[0]]}
  await assert.rejects(createMessage(duplicate),{code:'IDEMPOTENCY_CONFLICT'})
  assert.equal((await listMessages({accountId:b.id,conversationId})).messages.length,2)
  assert.equal((await pool.query("SELECT count(*)::int AS count FROM wildcard_message_attachments WHERE storage_key='never-visible'")).rows[0].count,0)
  const single=await createMessage({accountId:a.id,conversationId,clientMessageId:randomUUID(),body:'single',attachment:descriptor('legacy-client','old.png','image/png')})
  assert.equal(single.message.attachments.length,1)
  assert.equal(single.message.attachment.name,'old.png')
  const plain=await createMessage({accountId:a.id,conversationId,clientMessageId:randomUUID(),body:'text only'})
  assert.equal(plain.message.attachment,null)
  assert.deepEqual(plain.message.attachments,[])
 }finally{await pool.end()}
})
