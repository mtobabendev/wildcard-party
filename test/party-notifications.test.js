import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {postgresTag} from '../lib/database-sql.js'
import {changeFriend} from '../lib/friends-db.js'
import {setEngagement} from '../lib/post-engagement.js'
import {listNotifications,notificationCount,markNotifications,savePreferences,notificationPreferences,validNoticeId} from '../lib/notifications.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',p='20000000-0000-4000-8000-000000000001'
test('notice identifiers are bounded bigint strings',()=>{assert.equal(validNoticeId('1'),true);assert.equal(validNoticeId('9223372036854775808'),false);assert.equal(validNoticeId('0'),false)})
test('isolated PostgreSQL: notification routing, preferences, deduplication and blocking',{skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const url=new URL(process.env.PARTY_FRIEND_TEST_URL),admin=new pg.Pool({connectionString:url.href})
 await admin.query('CREATE DATABASE party_notification_test');await admin.end();url.pathname='/party_notification_test'
 const pool=new pg.Pool({connectionString:url.href})
 try{
 await pool.query('CREATE TABLE public.wildcard_accounts(id uuid PRIMARY KEY,handle text UNIQUE,display_name text,bio text);CREATE TABLE public.wildcard_posts(id uuid PRIMARY KEY,account_id uuid);CREATE TABLE public.wildcard_comments(id uuid PRIMARY KEY,post_id uuid,account_id uuid)')
 await pool.query("INSERT INTO public.wildcard_accounts VALUES($1,'alpha','Alpha',''),($2,'beta','Beta','')",[a,b])
 await pool.query('INSERT INTO public.wildcard_posts VALUES($1,$2)',[p,a])
 for(const name of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql','011_party_notifications.sql','015_party_conversations.sql'])await pool.query(readFileSync(new URL('../db/'+name,import.meta.url),'utf8'))
 const sql=postgresTag((q,v)=>pool.query(q,v))
 await changeFriend(sql,b,a,'request')
 let notes=await listNotifications(sql,a)
 assert.equal(notes.length,1);assert.equal(notes[0].kind,'request')
 assert.equal(await markNotifications(sql,b,notes[0].id),false)
 assert.equal(await markNotifications(sql,a,notes[0].id),true)
 assert.equal(await notificationCount(sql,a),0)
 await changeFriend(sql,a,b,'accept')
 assert.equal((await listNotifications(sql,b))[0].kind,'accepted')
 await setEngagement(sql,b,p,'reaction','fire');await setEngagement(sql,b,p,'reaction','love');await setEngagement(sql,b,p,'saved',true)
 notes=await listNotifications(sql,a);assert.equal(notes.length,1);assert.equal(notes[0].kind,'reaction');assert.equal(notes[0].postId,p)
 await setEngagement(sql,a,p,'reaction','wow');assert.equal((await listNotifications(sql,a)).length,1)
 await savePreferences(sql,a,{friends:true,reactions:false,comments:true})
 assert.equal((await notificationPreferences(sql,a)).reactions,false);assert.equal((await listNotifications(sql,a)).length,0)
 await pool.query('INSERT INTO public.wildcard_comments(id,post_id,account_id) VALUES(gen_random_uuid(),$1,$2)',[p,b])
 assert.equal((await listNotifications(sql,a))[0].kind,'comment')
 await markNotifications(sql,a);assert.equal(await notificationCount(sql,a),0)
 await changeFriend(sql,a,b,'block')
 assert.equal((await listNotifications(sql,a)).length,0);assert.equal((await listNotifications(sql,b)).length,0)
 }finally{await pool.end()}
})
