import test from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import {artworkKey,artworkSpec} from '../src/profiles/artwork-policy.js'
import {decodeArtwork,putArtwork,deleteArtwork} from '../lib/profile-artwork.js'
import {listMemberTimeline,parseTimelineCursor} from '../lib/profile-timeline.js'
import {postgresTag} from '../lib/database-sql.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002'
test('fixed isolated keys and strict artwork bounds',async()=>{
 assert.equal(artworkKey(a,'avatar'),'party-profiles-v1/'+a+'/avatar.jpg')
 assert.throws(()=>artworkKey(a,'../afterhours'));assert.throws(()=>artworkKey('invalid','avatar'))
 assert.equal(artworkSpec('toString'),null)
 assert.equal(artworkSpec('avatar').maxBytes+artworkSpec('cover').maxBytes,400000)
 assert.equal(decodeArtwork('avatar',Buffer.from('<svg/>').toString('base64')),null)
 assert.equal(decodeArtwork('cover','A'.repeat(400004)),null)
 const jpeg=Buffer.from([255,216,255,192,0,11,8,1,64,1,64,1,1,17,0,255,218,0,2,255,217])
 assert.deepEqual(decodeArtwork('avatar',jpeg.toString('base64')),jpeg)
 assert.equal(decodeArtwork('cover',jpeg.toString('base64')),null)
 const commands=[],storage={bucket:'test',client:{send:async c=>commands.push(c.input)}}
 await putArtwork(a,'avatar',jpeg,storage);await putArtwork(a,'avatar',jpeg,storage);await deleteArtwork(a,'avatar',storage)
 assert.ok(commands.every(c=>c.Key===artworkKey(a,'avatar')))
 assert.equal(commands[0].ContentType,'image/jpeg')
})
test('timeline cursor validation',()=>{
 assert.equal(parseTimelineCursor('invalid'),null)
 const stamp='2026-11-29T16:00:00.123456Z'
 assert.deepEqual(parseTimelineCursor(Buffer.from(stamp+'|'+a).toString('base64url')),{stamp,id:a})
})
test('isolated PostgreSQL personal timeline walks tied timestamps without leaking other authors',{skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const pool=new pg.Pool({connectionString:process.env.PARTY_FRIEND_TEST_URL})
 try{
 await pool.query('CREATE TABLE public.wildcard_posts(id uuid PRIMARY KEY,account_id uuid,body text,created_at timestamptz NOT NULL); CREATE TABLE public.wildcard_comments(post_id uuid)')
 await pool.query("INSERT INTO public.wildcard_posts SELECT gen_random_uuid(),$1::uuid,'mine '||n,'2026-11-29 16:00:00.123456+00' FROM generate_series(1,45) n",[a])
 await pool.query("INSERT INTO public.wildcard_posts VALUES(gen_random_uuid(),$1::uuid,'other',now()),(gen_random_uuid(),NULL,'guest',now())",[b])
 const sql=postgresTag((q,p)=>pool.query(q,p))
 let seen=[],cursor=null
 do{const page=await listMemberTimeline(sql,a,cursor);seen.push(...page.posts);cursor=page.nextCursor?parseTimelineCursor(page.nextCursor):null}while(cursor)
 assert.equal(seen.length,45);assert.equal(new Set(seen.map(p=>p.id)).size,45);assert.ok(seen.every(p=>p.text.startsWith('mine ')))
 }finally{await pool.end()}
})
