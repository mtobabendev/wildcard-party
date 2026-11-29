import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {postgresTag} from '../lib/database-sql.js'
import {createWard,changeMembership} from '../lib/wards.js'
import {wardBan} from '../lib/ward-engagement.js'
import {changeFriend} from '../lib/friends-db.js'
import {createEvent,listEvents,changeEvent} from '../lib/party-events.js'
import {validEvent} from '../src/profiles/event-model.js'
import {calendarEntry} from '../lib/event-calendar.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',c='10000000-0000-4000-8000-000000000003'
const v=(audience='private',wardId=null)=>({title:'Party event',description:'Text',location:'',audience,wardId,startsAt:new Date(Date.now()+86400000).toISOString(),endsAt:new Date(Date.now()+90000000).toISOString()})
test('event dates and calendar escaping',()=>{
 assert.equal(validEvent(v()),true);assert.equal(validEvent({...v(),endsAt:'bad'}),false)
 const x=calendarEntry({...v(),id:a,updatedAt:new Date().toISOString(),revision:1,title:'Hi\r\nATTENDEE:fake,;\\',description:'♠'.repeat(100),cancelled:true})
 assert.ok(x.includes('STATUS:CANCELLED\r\n'))
 assert.ok(x.includes('SUMMARY:Hi\\nATTENDEE:fake\\,\\;\\\\'))
 assert.ok(!x.includes('\r\nATTENDEE:'))
 assert.ok(x.split('\r\n').every(l=>Buffer.byteLength(l)<=75))
})
test('isolated PostgreSQL: event access, RSVP, invitation and cancellation',{skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const url=new URL(process.env.PARTY_FRIEND_TEST_URL),admin=new pg.Pool({connectionString:url.href})
 await admin.query('CREATE DATABASE party_events_test');await admin.end();url.pathname='/party_events_test'
 const pool=new pg.Pool({connectionString:url.href})
 try{
 await pool.query('CREATE TABLE public.wildcard_accounts(id uuid PRIMARY KEY,handle text UNIQUE,display_name text,bio text);CREATE TABLE public.wildcard_posts(id uuid PRIMARY KEY,account_id uuid);CREATE TABLE public.wildcard_comments(id uuid PRIMARY KEY,account_id uuid);CREATE TABLE public.wildcard_conversations(id uuid PRIMARY KEY,account_a_id uuid,account_b_id uuid);CREATE TABLE public.wildcard_messages(id uuid PRIMARY KEY,conversation_id uuid)')
 await pool.query("INSERT INTO public.wildcard_accounts VALUES($1,'alpha','Alpha',''),($2,'beta','Beta',''),($3,'gamma','Gamma','')",[a,b,c])
 for(const n of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql','010_party_restricted_posts.sql','012_party_wards.sql','013_party_photos.sql','014_party_control.sql','016_party_ward_engagement.sql','017_party_events.sql'])await pool.query(readFileSync(new URL('../db/'+n,import.meta.url),'utf8'))
 const sql=postgresTag((q,v)=>pool.query(q,v))
 const own=await createEvent(sql,a,v()),friends=await createEvent(sql,a,v('friends')),pub=await createEvent(sql,a,v('public'))
 assert.ok(own&&friends&&pub)
 assert.deepEqual((await listEvents(sql,b)).map(x=>x.id),[pub])
 assert.equal(await changeEvent(sql,b,'rsvp',own,{status:'going'}),false)
 assert.equal(await changeEvent(sql,a,'invite',pub,{handle:'beta'}),false)
 await changeFriend(sql,a,b,'request');await changeFriend(sql,b,a,'accept')
 assert.equal(await changeEvent(sql,a,'invite',friends,{handle:'@beta'}),true)
 assert.equal(await changeEvent(sql,a,'invite',friends,{handle:'beta'}),false)
 assert.equal((await listEvents(sql,b,'invited'))[0].id,friends)
 assert.equal(await changeEvent(sql,b,'rsvp',friends,{status:'going'}),true)
 assert.equal((await listEvents(sql,b,'mine'))[0].id,friends)
 assert.equal(await changeEvent(sql,b,'cancel',friends),false)
 assert.equal(await changeEvent(sql,a,'edit',friends,v('public')),false)
 const w=await createWard(sql,a,{name:'Party Ward',description:'',theme:'spade',visibility:'public'})
 assert.equal(await createEvent(sql,b,v('ward',w)),null)
 const we=await createEvent(sql,a,v('ward',w));assert.ok(we)
 assert.equal((await listEvents(sql,b,'all',we)).length,0)
 await changeMembership(sql,b,w,'join');assert.equal((await listEvents(sql,b,'all',we)).length,1)
 assert.equal(await wardBan(sql,a,w,b,'ban','test'),true)
 assert.equal((await listEvents(sql,b,'all',we)).length,0)
 assert.equal(await changeEvent(sql,b,'rsvp',we,{status:'going'}),false)
 await changeFriend(sql,b,a,'block')
 assert.equal((await listEvents(sql,b)).length,0)
 assert.equal(await changeEvent(sql,a,'cancel',pub),true)
 assert.equal((await listEvents(sql,c,'all',pub))[0].cancelled,true)
 assert.equal(await changeEvent(sql,c,'rsvp',pub,{status:'going'}),false)
 }finally{await pool.end()}
})
