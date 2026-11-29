import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {postgresTag} from '../lib/database-sql.js'
import {changeFriend} from '../lib/friends-db.js'
import {PHOTO} from '../src/profiles/photo-policy.js'
import {decodePhoto,photoKey,putPhoto,removePhoto} from '../lib/photo-storage.js'
import {reservePhoto,finishPhoto,visiblePhotos,photoQuota,editPhoto,beginDelete,finishDelete} from '../lib/photos.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002'
const spec={album:'Test',caption:'Photo',audience:'private'}
test('photo size and isolated object key',async()=>{
 assert.equal(PHOTO.globalSlots*PHOTO.maxBytes,30000000);assert.equal(PHOTO.memberSlots*PHOTO.maxBytes,3000000)
 assert.throws(()=>photoKey('../afterhours'));assert.equal(photoKey(a),'party-photos-v1/'+a+'.jpg')
 const jpeg=Buffer.from([255,216,255,192,0,11,8,2,208,3,192,1,1,17,0,255,218,0,2,255,217])
 assert.deepEqual(decodePhoto(jpeg.toString('base64')),jpeg);assert.equal(decodePhoto('A'.repeat(400004)),null)
 const calls=[],s={bucket:'test',client:{send:async c=>calls.push(c.input)}}
 await putPhoto(a,jpeg,s);await removePhoto(a,s);assert.ok(calls.every(c=>c.Key===photoKey(a)))
})
test('isolated PostgreSQL: slot limits, pending safety and photo audience',{skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const url=new URL(process.env.PARTY_FRIEND_TEST_URL),admin=new pg.Pool({connectionString:url.href})
 await admin.query('CREATE DATABASE party_photos_test');await admin.end();url.pathname='/party_photos_test'
 const pool=new pg.Pool({connectionString:url.href})
 try{
 await pool.query('CREATE TABLE public.wildcard_accounts(id uuid PRIMARY KEY,handle text UNIQUE,display_name text,bio text);CREATE TABLE public.wildcard_posts(id uuid PRIMARY KEY)')
 await pool.query("INSERT INTO public.wildcard_accounts VALUES($1,'alpha','Alpha',''),($2,'beta','Beta','')",[a,b])
 for(const n of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql','013_party_photos.sql'])await pool.query(readFileSync(new URL('../db/'+n,import.meta.url),'utf8'))
 const sql=postgresTag((q,v)=>pool.query(q,v))
 const id=await reservePhoto(sql,a,spec);assert.ok(id)
 assert.equal((await visiblePhotos(sql,a,{id})).length,0);assert.equal(await beginDelete(sql,a,id),false)
 assert.equal(await finishPhoto(sql,a,id),true)
 assert.equal((await visiblePhotos(sql,a,{id})).length,1);assert.equal((await visiblePhotos(sql,b,{id})).length,0)
 assert.equal(await editPhoto(sql,b,id,{...spec,audience:'public'}),false)
 await editPhoto(sql,a,id,{...spec,audience:'friends'});assert.equal((await visiblePhotos(sql,b,{id})).length,0)
 await changeFriend(sql,a,b,'request');await changeFriend(sql,b,a,'accept');assert.equal((await visiblePhotos(sql,b,{id})).length,1)
 await changeFriend(sql,b,a,'block');assert.equal((await visiblePhotos(sql,b,{id})).length,0)
 await editPhoto(sql,a,id,{...spec,audience:'public'});assert.equal((await visiblePhotos(sql,b,{id})).length,0)
 for(let i=0;i<9;i++)assert.ok(await reservePhoto(sql,a,spec))
 assert.equal((await photoQuota(sql,a)).used,10);assert.equal(await reservePhoto(sql,a,spec),null)
 assert.equal(await beginDelete(sql,b,id),false);assert.equal(await beginDelete(sql,a,id),true)
 assert.equal((await visiblePhotos(sql,a,{id})).length,0);assert.equal(await reservePhoto(sql,a,spec),null)
 await finishDelete(sql,a,id);assert.ok(await reservePhoto(sql,a,spec))
 // Fill remaining global slots using independent accounts without touching object storage.
 await pool.query("INSERT INTO public.wildcard_accounts SELECT gen_random_uuid(),'test'||n,'Test','' FROM generate_series(1,9) n")
 const accounts=await pool.query("SELECT id FROM public.wildcard_accounts WHERE handle LIKE 'test%'")
 for(const r of accounts.rows)for(let i=0;i<10;i++)assert.ok(await reservePhoto(sql,r.id,spec))
 assert.equal(await reservePhoto(sql,b,spec),null)
 }finally{await pool.end()}
})
