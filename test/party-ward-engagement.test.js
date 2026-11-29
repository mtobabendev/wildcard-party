import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {postgresTag} from '../lib/database-sql.js'
import {createWard,changeMembership,createWardPost,wardDetail,editWard} from '../lib/wards.js'
import {wardEngage,wardDiscussion,wardBan} from '../lib/ward-engagement.js'
import {changeFriend} from '../lib/friends-db.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',c='10000000-0000-4000-8000-000000000003'
const spec={name:'Test Ward',description:'Test',visibility:'private',theme:'spade'}
test('isolated PostgreSQL: Ward discussion, pin, local reports and bans',{skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const url=new URL(process.env.PARTY_FRIEND_TEST_URL),admin=new pg.Pool({connectionString:url.href})
 await admin.query('CREATE DATABASE party_ward_engagement_test');await admin.end();url.pathname='/party_ward_engagement_test'
 const pool=new pg.Pool({connectionString:url.href})
 try{
 await pool.query('CREATE TABLE public.wildcard_accounts(id uuid PRIMARY KEY,handle text UNIQUE,display_name text,bio text);CREATE TABLE public.wildcard_posts(id uuid PRIMARY KEY)')
 await pool.query("INSERT INTO public.wildcard_accounts VALUES($1,'alpha','Alpha',''),($2,'beta','Beta',''),($3,'gamma','Gamma','')",[a,b,c])
 for(const n of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql','012_party_wards.sql','016_party_ward_engagement.sql'])await pool.query(readFileSync(new URL('../db/'+n,import.meta.url),'utf8'))
 const sql=postgresTag((q,v)=>pool.query(q,v))
 const w=await createWard(sql,a,spec);await createWardPost(sql,a,w,'first')
 const postId=(await wardDetail(sql,a,w)).posts[0].id
 const action=(actor,act,v={})=>wardEngage(sql,actor,w,act,{postId,...v})
 assert.equal(await wardDiscussion(sql,b,w,postId),null)
 assert.equal(await action(b,'reaction',{reaction:'fire'}),false)
 assert.equal(await action(b,'reportLocal',{reason:'hidden'}),false)
 await changeMembership(sql,b,w,'join');await changeMembership(sql,a,w,'approve',b)
 assert.equal(await action(b,'reaction',{reaction:'fire'}),true)
 assert.equal(await action(b,'reaction',{reaction:'love'}),true)
 assert.equal((await wardDetail(sql,a,w)).posts[0].reactions,1)
 assert.equal(await action(b,'comment',{body:'hello'}),true)
 assert.equal((await wardDiscussion(sql,b,w,postId)).comments.length,1)
 assert.equal(await action(b,'pin'),false)
 assert.equal(await action(a,'pin'),true)
 await createWardPost(sql,a,w,'newest')
 assert.equal((await wardDetail(sql,a,w)).posts[0].id,postId)
 assert.equal(await action(b,'reportLocal',{reason:'review'}),true)
 assert.equal(await action(b,'reportLocal',{reason:'duplicate'}),false)
 assert.equal((await wardDetail(sql,b,w)).reports.length,0)
 const report=(await wardDetail(sql,a,w)).reports[0]
 assert.equal(await action(b,'reviewReport',{reportId:report.id,status:'resolved'}),false)
 assert.equal(await action(a,'reviewReport',{reportId:report.id,status:'resolved'}),true)
 assert.equal(await wardBan(sql,b,w,a,'ban','wrong'),false)
 assert.equal(await wardBan(sql,a,w,b,'ban','reviewed'),true)
 assert.equal((await wardDetail(sql,b,w)).banned,true)
 assert.equal(await wardDiscussion(sql,b,w,postId),null)
 assert.equal(await changeMembership(sql,b,w,'join'),false)
 await editWard(sql,a,w,{...spec,visibility:'public'})
 assert.equal((await wardDetail(sql,b,w)).canRead,false)
 assert.equal(await createWardPost(sql,b,w,'blocked'),false)
 await assert.rejects(pool.query("INSERT INTO party_social.ward_members(ward_id,account_id,role) VALUES($1,$2,'member')",[w,b]),e=>e.code==='P0001')
 assert.equal(await wardBan(sql,a,w,b,'unban'),true)
 assert.equal((await wardDetail(sql,b,w)).canRead,true)
 assert.equal((await wardDetail(sql,b,w)).writable,false)
 await changeMembership(sql,b,w,'join')
 assert.equal(await action(b,'reaction',{reaction:null}),true)
 await changeFriend(sql,a,b,'block')
 assert.equal((await wardDiscussion(sql,b,w,postId)),null)
 assert.equal((await wardDiscussion(sql,a,w,postId)).comments.length,0)
 }finally{await pool.end()}
})
