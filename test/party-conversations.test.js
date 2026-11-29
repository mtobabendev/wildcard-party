import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {postgresTag} from '../lib/database-sql.js'
import {changeFriend} from '../lib/friends-db.js'
import {listNotifications} from '../lib/notifications.js'
import {setPin,getPin} from '../lib/profile-pins.js'
import {discoveryParts,threadComments} from '../src/profiles/discovery-model.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',c='10000000-0000-4000-8000-000000000003',p='20000000-0000-4000-8000-000000000001',other='20000000-0000-4000-8000-000000000002',root='30000000-0000-4000-8000-000000000001',reply='30000000-0000-4000-8000-000000000002'
test('link token parsing and one-level thread ordering',()=>{
 assert.deepEqual(discoveryParts('Hi @alpha #Party x@y.com').filter(p=>p.search).map(p=>p.search),['@alpha','#Party'])
 assert.equal(discoveryParts('<script>').map(p=>p.text).join(''),'<script>')
 assert.deepEqual(threadComments([{id:'r'},{id:'x'},{id:'c',parentId:'r'}]).map(c=>c.id),['r','c','x'])
})
test('isolated PostgreSQL: replies, notification recipients and pins',{skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const url=new URL(process.env.PARTY_FRIEND_TEST_URL),admin=new pg.Pool({connectionString:url.href})
 await admin.query('CREATE DATABASE party_conversation_test');await admin.end();url.pathname='/party_conversation_test'
 const pool=new pg.Pool({connectionString:url.href})
 try{
 await pool.query('CREATE TABLE public.wildcard_accounts(id uuid PRIMARY KEY,handle text UNIQUE,display_name text,bio text);CREATE TABLE public.wildcard_posts(id uuid PRIMARY KEY,account_id uuid,body text,created_at timestamptz DEFAULT now());CREATE TABLE public.wildcard_comments(id uuid PRIMARY KEY,post_id uuid,account_id uuid)')
 await pool.query("INSERT INTO public.wildcard_accounts VALUES($1,'alpha','Alpha',''),($2,'beta','Beta',''),($3,'gamma','Gamma','')",[a,b,c])
 await pool.query("INSERT INTO public.wildcard_posts(id,account_id,body) VALUES($1,$2,'first'),($3,$4,'second')",[p,a,other,b])
 for(const n of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql','011_party_notifications.sql','015_party_conversations.sql'])await pool.query(readFileSync(new URL('../db/'+n,import.meta.url),'utf8'))
 const sql=postgresTag((q,v)=>pool.query(q,v))
 await pool.query('INSERT INTO public.wildcard_comments(id,post_id,account_id) VALUES($1,$2,$3)',[root,p,b])
 await assert.rejects(pool.query('INSERT INTO public.wildcard_comments(id,post_id,account_id,parent_id) VALUES(gen_random_uuid(),$1,$2,$3)',[other,c,root]),e=>e.code==='P0001')
 await assert.rejects(pool.query('INSERT INTO public.wildcard_comments(id,post_id,account_id,parent_id) VALUES(gen_random_uuid(),$1,NULL,$2)',[p,root]),e=>e.code==='P0001')
 await pool.query('INSERT INTO public.wildcard_comments(id,post_id,account_id,parent_id) VALUES($1,$2,$3,$4)',[reply,p,c,root])
 assert.equal((await listNotifications(sql,b))[0].kind,'reply')
 assert.ok((await listNotifications(sql,a)).some(n=>n.kind==='comment'))
 await assert.rejects(pool.query('INSERT INTO public.wildcard_comments(id,post_id,account_id,parent_id) VALUES(gen_random_uuid(),$1,$2,$3)',[p,a,reply]),e=>e.code==='P0001')
 await changeFriend(sql,b,c,'block')
 assert.equal((await listNotifications(sql,b)).filter(n=>n.kind==='reply').length,0)
 await assert.rejects(pool.query('INSERT INTO public.wildcard_comments(id,post_id,account_id,parent_id) VALUES(gen_random_uuid(),$1,$2,$3)',[p,c,root]),e=>e.code==='P0001')
 await pool.query('DELETE FROM public.wildcard_comments WHERE id=$1',[root])
 assert.equal((await pool.query('SELECT parent_id FROM public.wildcard_comments WHERE id=$1',[reply])).rows[0].parent_id,null)
 assert.equal(await setPin(sql,a,other),false);assert.equal(await setPin(sql,a,p),true)
 assert.equal((await getPin(sql,a)).id,p);assert.equal(await getPin(sql,b),null)
 await pool.query('DELETE FROM public.wildcard_posts WHERE id=$1',[p]);assert.equal(await getPin(sql,a),null)
 assert.equal(await setPin(sql,a,null),true)
 }finally{await pool.end()}
})
