import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import { validFriendTarget, friendState, listFriends, changeFriend } from '../lib/friends-db.js'
import { postgresTag } from '../lib/database-sql.js'
import { profileAccess,setProfileAudience } from '../lib/profile-privacy.js'
import { PENNYLINE_ID } from '../lib/pennyline.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',c='10000000-0000-4000-8000-000000000003'
test('friend state and target validation',()=>{
 assert.equal(validFriendTarget(a,a),false);assert.equal(validFriendTarget(a,PENNYLINE_ID),false);assert.equal(validFriendTarget(a,'invalid'),false);assert.equal(validFriendTarget(a,b),true)
 assert.equal(friendState({status:'pending',requested_by:a},a),'outgoing');assert.equal(friendState({status:'pending',requested_by:a},b),'incoming')
 assert.equal(friendState({status:'accepted',requested_by:a},b),'friend')
})
test('isolated PostgreSQL friendship lifecycle', {skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const pool=new pg.Pool({connectionString:process.env.PARTY_FRIEND_TEST_URL})
 try{
  await pool.query('CREATE TABLE public.wildcard_accounts(id uuid PRIMARY KEY,handle text NOT NULL UNIQUE,display_name text NOT NULL)')
  await pool.query('INSERT INTO public.wildcard_accounts VALUES ($1,$2,$3),($4,$5,$6),($7,$8,$9),($10,$11,$12)',[a,'alpha','Alpha',b,'beta','Beta',c,'gamma','Gamma',PENNYLINE_ID,'pennyline','Penny'])
  await pool.query(readFileSync(new URL('../db/007_party_friendships.sql',import.meta.url),'utf8'))
  await pool.query("ALTER TABLE public.wildcard_accounts ADD COLUMN bio text NOT NULL DEFAULT ''")
  await pool.query(readFileSync(new URL('../db/008_party_profile_privacy.sql',import.meta.url),'utf8'))
  const sql=postgresTag((q,p)=>pool.query(q,p))
  assert.deepEqual((await listFriends(sql,a,'penny')).members,[])
  assert.equal((await listFriends(sql,a,'beta')).members[0].relationship,'none')
  assert.equal(await changeFriend(sql,a,b,'request'),true)
  assert.equal(await changeFriend(sql,b,a,'request'),false)
  assert.equal(await changeFriend(sql,a,b,'accept'),false)
  assert.equal(await changeFriend(sql,c,b,'accept'),false)
  assert.equal((await listFriends(sql,b)).members[0].relationship,'incoming')
  assert.equal(await changeFriend(sql,b,a,'accept'),true)
  assert.equal((await listFriends(sql,a)).members[0].relationship,'friend')
  assert.equal(await changeFriend(sql,a,b,'remove'),true)
  assert.equal(await changeFriend(sql,a,b,'request'),true)
  assert.equal(await changeFriend(sql,a,b,'decline'),false)
  assert.equal(await changeFriend(sql,b,a,'decline'),true)
  assert.equal(await changeFriend(sql,a,b,'request'),true)
  assert.equal(await changeFriend(sql,b,a,'cancel'),false)
  assert.equal(await changeFriend(sql,a,b,'cancel'),true)
  assert.deepEqual((await listFriends(sql,a)).members,[])
  assert.equal(await profileAccess(sql,b,a),null)
  assert.equal((await profileAccess(sql,a,a)).audience,'private')
  await setProfileAudience(sql,a,'public');assert.equal((await profileAccess(sql,b,a)).id,a)
  await setProfileAudience(sql,a,'friends');assert.equal(await profileAccess(sql,b,a),null)
  await changeFriend(sql,a,b,'request');await changeFriend(sql,b,a,'accept');assert.equal((await profileAccess(sql,b,a)).id,a)
  await changeFriend(sql,b,a,'block');assert.equal(await profileAccess(sql,b,a),null);assert.equal(await changeFriend(sql,a,b,'request'),false)
  assert.equal((await listFriends(sql,b)).blocks[0].id,a);assert.equal((await listFriends(sql,a,'beta')).members.length,0)
  await changeFriend(sql,a,b,'block');await changeFriend(sql,b,a,'unblock');assert.equal(await changeFriend(sql,b,a,'request'),false)
  await changeFriend(sql,a,b,'unblock');assert.equal(await profileAccess(sql,b,a),null);assert.equal(await changeFriend(sql,b,a,'request'),true)
 }finally{await pool.end()}
})
