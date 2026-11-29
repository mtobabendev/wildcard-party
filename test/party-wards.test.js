import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {postgresTag} from '../lib/database-sql.js'
import {changeFriend} from '../lib/friends-db.js'
import {HQ_ID,listWards,wardDetail,createWard,editWard,changeMembership,createWardPost,deleteWardPost,validWard} from '../lib/wards.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',c='10000000-0000-4000-8000-000000000003'
const spec={name:'Private Ward',description:'Test community',visibility:'private',theme:'moon'}
test('Ward metadata validation',()=>{assert.ok(validWard(spec));assert.equal(validWard({...spec,theme:'https://untrusted'}),false)})
test('isolated PostgreSQL: Ward roles, privacy and moderation',{skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const url=new URL(process.env.PARTY_FRIEND_TEST_URL),admin=new pg.Pool({connectionString:url.href})
 await admin.query('CREATE DATABASE party_wards_test');await admin.end();url.pathname='/party_wards_test'
 const pool=new pg.Pool({connectionString:url.href})
 try{
 await pool.query('CREATE TABLE public.wildcard_accounts(id uuid PRIMARY KEY,handle text UNIQUE,display_name text,bio text);CREATE TABLE public.wildcard_posts(id uuid PRIMARY KEY)')
 await pool.query("INSERT INTO public.wildcard_accounts VALUES($1,'alpha','Alpha',''),($2,'beta','Beta',''),($3,'gamma','Gamma','')",[a,b,c])
 for(const name of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql','012_party_wards.sql','016_party_ward_engagement.sql'])await pool.query(readFileSync(new URL('../db/'+name,import.meta.url),'utf8'))
 const sql=postgresTag((q,v)=>pool.query(q,v))
 assert.equal((await listWards(sql,a))[0].id,HQ_ID)
 assert.equal(await changeMembership(sql,b,HQ_ID,'join'),true)
 assert.equal(await createWardPost(sql,b,HQ_ID,'test'),false)
 const id=await createWard(sql,a,spec)
 assert.ok(id);assert.equal((await wardDetail(sql,a,id)).role,'owner')
 assert.equal(await changeMembership(sql,a,id,'leave'),false)
 assert.equal(await createWardPost(sql,a,id,'private post'),true)
 assert.equal((await wardDetail(sql,b,id)).canRead,false)
 assert.equal((await wardDetail(sql,b,id)).posts.length,0)
 assert.equal(await changeMembership(sql,b,id,'join'),true)
 assert.equal(await createWardPost(sql,b,id,'pending'),false)
 assert.equal(await changeMembership(sql,b,id,'approve',b),false)
 assert.equal(await changeMembership(sql,c,id,'approve',b),false)
 assert.equal(await changeMembership(sql,a,id,'approve',b),true)
 assert.equal((await wardDetail(sql,b,id)).posts.length,1)
 assert.equal(await changeMembership(sql,b,id,'role',a,'member'),false)
 assert.equal(await editWard(sql,b,id,{...spec,visibility:'public'}),false)
 assert.equal(await changeMembership(sql,a,id,'role',b,'moderator'),true)
 assert.equal(await changeMembership(sql,c,id,'join'),true)
 assert.equal(await changeMembership(sql,b,id,'approve',c),true)
 assert.equal(await createWardPost(sql,c,id,'member post'),true)
 const post=(await wardDetail(sql,c,id)).posts.find(p=>p.body==='member post')
 assert.equal(await deleteWardPost(sql,b,id,post.id),true)
 assert.equal(await changeMembership(sql,b,id,'remove',c),false)
 assert.equal(await changeMembership(sql,a,id,'remove',c),true)
 assert.equal((await wardDetail(sql,c,id)).posts.length,0)
 assert.equal(await changeFriend(sql,b,a,'block'),true)
 assert.equal((await wardDetail(sql,b,id)).posts.length,0)
 assert.equal(await editWard(sql,a,id,{...spec,visibility:'public'}),true)
 assert.equal((await wardDetail(sql,c,id)).posts.length,1)
 }finally{await pool.end()}
})
