import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {postgresTag} from '../lib/database-sql.js'
import {createControlHandler} from '../lib/party-control-handler.js'
import {submitReport,ownerAction,dashboard} from '../lib/party-control.js'
import {HQ_ID} from '../lib/wards.js'
const a='a0000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',p='20000000-0000-4000-8000-000000000001'
test('Owner gate rejects spoofed owner, missing origin and preview mutations',async()=>{
 let calls=0
 async function request(session,method='GET',body=null,env='production',origin=true){
  const h=createControlHandler({currentAccount:async()=>session?{id:session,handle:'owner'}:null,sameOrigin:()=>true,env:{VERCEL_ENV:env,PARTY_DATABASE_URL:'test',PARTY_RECOVERY_OWNER_ACCOUNT_ID:a},database:()=>{calls++;return {}},act:async()=>true,read:async()=>({ok:true})})
  const res={status(n){this.code=n;return this},json(v){this.body=v;return this},setHeader(){}}
  await h({method,headers:origin?{origin:'https://party.example'}:{},body,query:{}},res);return res.code
 }
 assert.equal(await request(null),401);assert.equal(await request(b,'POST',{action:'claim_hq',target:HQ_ID,actor:a}),403)
 assert.equal(await request(a,'POST',{},'preview'),503);assert.equal(await request(a,'POST',{},'production',false),403);assert.equal(calls,0)
 assert.equal(await request(a),200);assert.equal(calls,1)
})
test('isolated PostgreSQL: report access, audit and reversible publishing restrictions',{skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const url=new URL(process.env.PARTY_FRIEND_TEST_URL),admin=new pg.Pool({connectionString:url.href})
 await admin.query('CREATE DATABASE party_control_test');await admin.end();url.pathname='/party_control_test'
 const pool=new pg.Pool({connectionString:url.href})
 try{
 await pool.query('CREATE TABLE public.wildcard_accounts(id uuid PRIMARY KEY,handle text UNIQUE,display_name text,bio text);CREATE TABLE public.wildcard_posts(id uuid PRIMARY KEY,account_id uuid,body text);CREATE TABLE public.wildcard_comments(id uuid PRIMARY KEY,account_id uuid,post_id uuid);CREATE TABLE public.wildcard_conversations(id uuid PRIMARY KEY,account_a_id uuid,account_b_id uuid);CREATE TABLE public.wildcard_messages(id uuid PRIMARY KEY,conversation_id uuid)')
 await pool.query("INSERT INTO public.wildcard_accounts VALUES($1,'alpha','Alpha',''),($2,'beta','Beta','')",[a,b])
 for(const n of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql','010_party_restricted_posts.sql','012_party_wards.sql','013_party_photos.sql','014_party_control.sql','016_party_ward_engagement.sql','019_party_conversation_reports.sql'])await pool.query(readFileSync(new URL('../db/'+n,import.meta.url),'utf8'))
 const sql=postgresTag((q,v)=>pool.query(q,v))
 await pool.query("INSERT INTO public.wildcard_posts VALUES($1,$2,'public text')",[p,b])
 const privateId='30000000-0000-4000-8000-000000000001'
 await pool.query("INSERT INTO party_social.restricted_posts(id,account_id,body,audience) VALUES($1,$2,'private text','private')",[privateId,b])
 assert.equal(await submitReport(sql,a,'restricted',privateId,'test'),false)
 assert.equal(await submitReport(sql,a,'post',p,'test'),true)
 assert.equal(await submitReport(sql,a,'post',p,'again'),false)
 const d=await dashboard(sql);assert.equal(d.reports.length,1)
 assert.equal(await ownerAction(sql,a,'resolve',d.reports[0].id,'reviewed'),true)
 assert.equal(await ownerAction(sql,a,'restrict',a,'self'),false)
 assert.equal(await ownerAction(sql,a,'restrict',a.toUpperCase(),'self uppercase'),false)
 assert.equal(await ownerAction(sql,a,'restrict',b,'review'),true)
 await assert.rejects(pool.query("INSERT INTO public.wildcard_posts VALUES(gen_random_uuid(),$1,'blocked')",[b]),e=>e.code==='P0001')
 await assert.rejects(pool.query("INSERT INTO party_social.restricted_posts(id,account_id,body,audience) VALUES(gen_random_uuid(),$1,'blocked','private')",[b]),e=>e.code==='P0001')
 assert.equal(await ownerAction(sql,a,'reinstate',b,'review complete'),true)
 await pool.query("INSERT INTO public.wildcard_posts VALUES(gen_random_uuid(),$1,'allowed')",[b])
 assert.equal(await ownerAction(sql,a,'claim_hq',HQ_ID,'founding owner'),true)
 assert.equal(await ownerAction(sql,b,'claim_hq',HQ_ID,'second claim'),false)
 assert.equal((await dashboard(sql)).audit.length,4)
 const conversation='40000000-0000-4000-8000-000000000001', outsider='50000000-0000-4000-8000-000000000001'
 await pool.query('INSERT INTO public.wildcard_conversations VALUES($1,$2,$3)',[conversation,a,b])
 assert.equal(await submitReport(sql,outsider,'conversation',conversation,'not a participant'),false)
 assert.equal(await submitReport(sql,a,'conversation',conversation,'chat concern'),true)
 assert.equal(await submitReport(sql,a,'conversation',conversation,'again'),false)
 const report=(await dashboard(sql)).reports.find(r=>r.kind==='conversation');assert.equal(report.excerpt,'Member @beta')
 }finally{await pool.end()}
})
