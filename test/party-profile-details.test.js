import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {postgresTag} from '../lib/database-sql.js'
import {changeFriend} from '../lib/friends-db.js'
import {setProfileAudience} from '../lib/profile-privacy.js'
import {reservePhoto,finishPhoto,editPhoto,beginDelete,finishDelete} from '../lib/photos.js'
import {getProfileDetails,ownPhotoChoices,saveProfileDetails} from '../lib/profile-details.js'
import {emptyDetails,normalizeDetails,safeWebsite} from '../src/profiles/profile-details-model.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002'
test('bounded details and safe website protocols',()=>{
 assert.ok(normalizeDetails(emptyDetails()))
 assert.equal(normalizeDetails({...emptyDetails(),theme:'evil'}),null)
 assert.equal(normalizeDetails({...emptyDetails(),interests:'x'.repeat(301)}),null)
 for(const url of ['javascript:alert(1)','http://example.com','https://user:pass@example.com','https://example.com/a b'])assert.equal(safeWebsite(url),null)
 assert.equal(safeWebsite('https://example.com'),'https://example.com/')
})
test('isolated PostgreSQL: profile details, ownership and photo audiences',{skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const url=new URL(process.env.PARTY_FRIEND_TEST_URL),admin=new pg.Pool({connectionString:url.href})
 await admin.query('CREATE DATABASE party_profile_details_test');await admin.end();url.pathname='/party_profile_details_test'
 const pool=new pg.Pool({connectionString:url.href})
 try{
 await pool.query('CREATE TABLE public.wildcard_accounts(id uuid PRIMARY KEY,handle text UNIQUE,display_name text,bio text);CREATE TABLE public.wildcard_posts(id uuid PRIMARY KEY)')
 await pool.query("INSERT INTO public.wildcard_accounts VALUES($1,'alpha','Alpha',''),($2,'beta','Beta','')",[a,b])
 for(const n of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql','013_party_photos.sql','018_party_profile_details.sql'])await pool.query(readFileSync(new URL('../db/'+n,import.meta.url),'utf8'))
 const sql=postgresTag((q,v)=>pool.query(q,v))
 const photo=await reservePhoto(sql,a,{album:'Art',caption:'Photo',audience:'private'}),v={...emptyDetails(),theme:'moon',tagline:'Hello',featuredPhoto:photo}
 assert.equal(await saveProfileDetails(sql,a,v),false)
 await finishPhoto(sql,a,photo)
 assert.equal(await saveProfileDetails(sql,b,v),false)
 assert.equal(await saveProfileDetails(sql,a,v),true)
 assert.equal((await getProfileDetails(sql,a,a)).featuredPhoto,photo)
 assert.equal((await ownPhotoChoices(sql,b)).length,0)
 assert.equal(await getProfileDetails(sql,b,a),null)
 await setProfileAudience(sql,a,'public')
 assert.equal((await getProfileDetails(sql,b,a)).tagline,'Hello')
 assert.equal((await getProfileDetails(sql,b,a)).featuredPhoto,null)
 await editPhoto(sql,a,photo,{album:'Art',caption:'Photo',audience:'friends'})
 assert.equal((await getProfileDetails(sql,b,a)).featuredPhoto,null)
 await changeFriend(sql,a,b,'request');await changeFriend(sql,b,a,'accept')
 assert.equal((await getProfileDetails(sql,b,a)).featuredPhoto,photo)
 await changeFriend(sql,b,a,'block')
 assert.equal(await getProfileDetails(sql,b,a),null)
 await beginDelete(sql,a,photo)
 assert.equal((await getProfileDetails(sql,a,a)).featuredPhoto,null)
 await finishDelete(sql,a,photo)
 assert.equal((await pool.query('SELECT featured_photo FROM party_social.profile_details WHERE account_id=$1',[a])).rows[0].featured_photo,null)
 }finally{await pool.end()}
})
