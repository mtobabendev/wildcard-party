import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {postgresTag} from '../lib/database-sql.js'
import {registerAccount,authenticateAccount,createSession,currentDeviceSession,changeAccountPassword} from '../lib/auth-db.js'
import {ensureSocialSchema,createPost,createComment} from '../lib/social-db.js'
import {ensureCommsSchema} from '../lib/comms-db.js'
import {listSessions,revokeSessions,exportPage,validExport,EXPORT_SECTIONS} from '../lib/account-settings.js'
test('export bounds and allowlisted sections',()=>{assert.equal(validExport('profile',0),true);assert.equal(validExport('password_hash',0),false);assert.equal(validExport('posts',-1),false);assert.equal(validExport('posts',1.5),false)})
test('isolated PostgreSQL: credential changes, session ownership and scoped exports',{skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const url=new URL(process.env.PARTY_FRIEND_TEST_URL),admin=new pg.Pool({connectionString:url.href})
 await admin.query('CREATE DATABASE party_account_settings_test');await admin.end();url.pathname='/party_account_settings_test';process.env.PARTY_DATABASE_URL=url.href
 const pool=new pg.Pool({connectionString:url.href})
 try{
 const a=await registerAccount({handle:'alpha',displayName:'Alpha',password:'old-password-one'}),b=await registerAccount({handle:'beta',displayName:'Beta',password:'old-password-two'})
 await ensureSocialSchema();await ensureCommsSchema()
 for(const n of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql','010_party_restricted_posts.sql','011_party_notifications.sql','012_party_wards.sql','013_party_photos.sql','014_party_control.sql','015_party_conversations.sql','016_party_ward_engagement.sql','017_party_events.sql','018_party_profile_details.sql'])await pool.query(readFileSync(new URL('../db/'+n,import.meta.url),'utf8'))
 const sql=postgresTag((q,v)=>pool.query(q,v))
 async function session(id){let cookie;await createSession({setHeader(_,value){cookie=value.split(';')[0]}},id);return await currentDeviceSession({headers:{cookie}})}
 const one=await session(a.id),two=await session(a.id),other=await session(b.id)
 assert.equal((await listSessions(sql,a.id,one.id)).length,2)
 assert.equal(await revokeSessions(sql,a.id,one.id,other.id),false)
 assert.equal(await revokeSessions(sql,a.id,one.id,one.id),false)
 assert.equal(await changeAccountPassword(sql,a.id,one.id,'wrong-password','new-password-one'),false)
 assert.equal(await changeAccountPassword(sql,a.id,other.id,'old-password-one','new-password-one'),false)
 assert.equal(await changeAccountPassword(sql,a.id,one.id,'old-password-one','new-password-one'),true)
 assert.equal(await authenticateAccount({handle:'alpha',password:'old-password-one'}),null)
 assert.equal((await authenticateAccount({handle:'alpha',password:'new-password-one'})).id,a.id)
 assert.deepEqual((await listSessions(sql,a.id,one.id)).map(s=>s.id),[one.id])
 assert.equal((await listSessions(sql,b.id,other.id)).length,1)
 assert.equal(await revokeSessions(sql,a.id,one.id,two.id),false)
 const three=await session(a.id);assert.equal(await revokeSessions(sql,a.id,one.id,three.id),true)
 await session(a.id);assert.equal(await revokeSessions(sql,a.id,one.id),true)
 const post=await createPost({account:a,body:'own post'})
 await createPost({account:b,body:'other private test marker'})
 await createComment({postId:post.id,account:b,body:'other comment'})
 for(const section of EXPORT_SECTIONS){const p=await exportPage(sql,a.id,section,0);assert.ok(Array.isArray(p.records));assert.doesNotMatch(JSON.stringify(p),/password_hash|token_hash|owner_token_hash|storage_key|other private test marker|other comment/)}
 assert.deepEqual((await exportPage(sql,a.id,'posts')).records.map(p=>p.body),['own post'])
 assert.equal((await exportPage(sql,a.id,'comments')).records.length,0)
 }finally{await pool.end()}
})
