import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {postgresTag} from '../lib/database-sql.js'
import {changeFriend} from '../lib/friends-db.js'
import {setProfileAudience} from '../lib/profile-privacy.js'
import {reservePhoto,finishPhoto} from '../lib/photos.js'
import {createRestricted} from '../lib/restricted-posts.js'
import {createWard} from '../lib/wards.js'
import {validSearch,searchParty,formatSearch} from '../lib/party-search.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002'
test('bounded search and result formatting',()=>{
 assert.equal(validSearch('a','all'),false);assert.equal(validSearch('ab','bad'),false);assert.equal(validSearch(['ab'],'all'),false)
 assert.equal(validSearch('ab','all'),true)
 const p=formatSearch(Array.from({length:21},(_,i)=>({kind:'post',id:i,title:'Test',excerpt:'x',stamp:null})))
 assert.equal(p.results.length,20);assert.equal(p.truncated,true)
})
test('isolated PostgreSQL: search enforces current audiences and blocks',{skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const url=new URL(process.env.PARTY_FRIEND_TEST_URL),admin=new pg.Pool({connectionString:url.href})
 await admin.query('CREATE DATABASE party_search_test');await admin.end();url.pathname='/party_search_test'
 const pool=new pg.Pool({connectionString:url.href})
 try{
 await pool.query('CREATE TABLE public.wildcard_accounts(id uuid PRIMARY KEY,handle text UNIQUE,display_name text,bio text);CREATE TABLE public.wildcard_posts(id uuid PRIMARY KEY,account_id uuid,author_name text,body text,created_at timestamptz DEFAULT now())')
 await pool.query("INSERT INTO public.wildcard_accounts VALUES($1,'alpha','Alpha needle',''),($2,'beta','Beta','')",[a,b])
 for(const n of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql','010_party_restricted_posts.sql','012_party_wards.sql','013_party_photos.sql']){
  if(n==='010_party_restricted_posts.sql')await pool.query('CREATE TABLE public.wildcard_conversations(id uuid PRIMARY KEY,account_a_id uuid,account_b_id uuid);CREATE TABLE public.wildcard_messages(id uuid PRIMARY KEY,conversation_id uuid)')
  await pool.query(readFileSync(new URL('../db/'+n,import.meta.url),'utf8'))
 }
 const sql=postgresTag((q,v)=>pool.query(q,v))
 await pool.query("INSERT INTO public.wildcard_posts(id,account_id,author_name,body) VALUES(gen_random_uuid(),$1,'Alpha','needle public')",[a])
 const own=await createRestricted(sql,a,'needle private','private'),friend=await createRestricted(sql,a,'needle friend','friends')
 const photo=await reservePhoto(sql,a,{album:'needle album',caption:'',audience:'friends'})
 await createWard(sql,a,{name:'needle Ward',description:'discoverable',visibility:'private',theme:'spade'})
 let rows=await searchParty(sql,b,'needle')
 assert.deepEqual(rows.map(r=>r.kind).sort(),['post','ward'])
 await finishPhoto(sql,a,photo)
 await setProfileAudience(sql,a,'friends')
 await changeFriend(sql,a,b,'request');await changeFriend(sql,b,a,'accept')
 rows=await searchParty(sql,b,'needle')
 assert.deepEqual(rows.map(r=>r.kind).sort(),['member','photo','post','restricted','ward'])
 assert.ok(rows.some(r=>r.id===friend));assert.ok(!rows.some(r=>r.id===own))
 assert.equal((await searchParty(sql,b,'@alpha','member')).length,1)
 assert.equal((await searchParty(sql,b,'needle','post')).length,1)
 assert.equal((await searchParty(sql,b,'needle%','all')).length,0)
 await changeFriend(sql,b,a,'block')
 assert.deepEqual((await searchParty(sql,b,'needle')).map(r=>r.kind),['ward'])
 assert.ok((await searchParty(sql,a,'needle','restricted')).some(r=>r.id===own))
 }finally{await pool.end()}
})
