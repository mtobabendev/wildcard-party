import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {postgresTag} from '../lib/database-sql.js'
import {createRestricted,listRestricted,editRestricted,deleteRestricted,restrictedAudience} from '../lib/restricted-posts.js'
import {changeFriend} from '../lib/friends-db.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',c='10000000-0000-4000-8000-000000000003',conv='20000000-0000-4000-8000-000000000001'
test('restricted audiences never include public',()=>{assert.equal(restrictedAudience('public'),false);assert.equal(restrictedAudience('friends'),true)})
test('isolated PostgreSQL: restricted posts and legacy Messenger database guards',{skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const url=new URL(process.env.PARTY_FRIEND_TEST_URL),admin=new pg.Pool({connectionString:url.href})
 await admin.query('CREATE DATABASE party_restricted_test');await admin.end();url.pathname='/party_restricted_test'
 const pool=new pg.Pool({connectionString:url.href})
 try{
 await pool.query("CREATE TABLE public.wildcard_accounts(id uuid PRIMARY KEY,handle text UNIQUE,display_name text,bio text);CREATE TABLE public.wildcard_posts(id uuid PRIMARY KEY);CREATE TABLE public.wildcard_conversations(id uuid PRIMARY KEY,account_a_id uuid,account_b_id uuid);CREATE TABLE public.wildcard_messages(id uuid PRIMARY KEY,conversation_id uuid)")
 await pool.query("INSERT INTO public.wildcard_accounts VALUES($1,'alpha','Alpha',''),($2,'beta','Beta',''),($3,'gamma','Gamma','')",[a,b,c])
 for(const name of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql','010_party_restricted_posts.sql'])await pool.query(readFileSync(new URL('../db/'+name,import.meta.url),'utf8'))
 const sql=postgresTag((q,p)=>pool.query(q,p))
 const id=await createRestricted(sql,a,'private payload','private')
 assert.equal((await listRestricted(sql,a,{id})).length,1)
 assert.equal((await listRestricted(sql,b,{id})).length,0)
 assert.equal((await listRestricted(sql,null,{id})).length,0)
 assert.equal(await editRestricted(sql,b,id,'steal','friends'),false)
 assert.equal(await deleteRestricted(sql,b,id),false)
 assert.equal(await editRestricted(sql,a,id,'friends payload','friends'),true)
 assert.equal((await listRestricted(sql,b,{id})).length,0)
 await changeFriend(sql,a,b,'request');await changeFriend(sql,b,a,'accept')
 assert.equal((await listRestricted(sql,b,{id}))[0].body,'friends payload')
 assert.equal((await listRestricted(sql,c,{id})).length,0)
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM public.wildcard_posts')).rows[0].n,0)
 await pool.query('INSERT INTO public.wildcard_conversations VALUES($1,$2,$3)',[conv,a,b])
 await pool.query('INSERT INTO public.wildcard_messages VALUES(gen_random_uuid(),$1)',[conv])
 await changeFriend(sql,b,a,'block')
 assert.equal((await listRestricted(sql,b,{id})).length,0)
 await assert.rejects(pool.query('INSERT INTO public.wildcard_messages VALUES(gen_random_uuid(),$1)',[conv]),e=>e.code==='P0001')
 await assert.rejects(pool.query('INSERT INTO public.wildcard_conversations VALUES(gen_random_uuid(),$1,$2)',[a,b]),e=>e.code==='P0001')
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM public.wildcard_messages')).rows[0].n,1)
 await changeFriend(sql,b,a,'unblock')
 await pool.query('INSERT INTO public.wildcard_messages VALUES(gen_random_uuid(),$1)',[conv])
 assert.equal((await listRestricted(sql,b,{id})).length,0)
 assert.equal(await deleteRestricted(sql,a,id),true)
 }finally{await pool.end()}
})
