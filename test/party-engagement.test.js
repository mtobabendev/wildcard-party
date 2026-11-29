import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {postgresTag} from '../lib/database-sql.js'
import {listPosts,createPost,listComments,createComment,ensureSocialSchema} from '../lib/social-db.js'
import {setEngagement,validPostId,REACTIONS} from '../lib/post-engagement.js'
import {changeFriend} from '../lib/friends-db.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002'
test('reaction vocabulary and post ID validation',()=>{assert.equal(REACTIONS.length,6);assert.equal(validPostId(a),true);assert.equal(validPostId('oops'),false)})
test('isolated PostgreSQL: reactions, bookmarks, shared links and block filtering',{skip:!process.env.PARTY_FRIEND_TEST_URL},async()=>{
 const url=new URL(process.env.PARTY_FRIEND_TEST_URL)
 const admin=new pg.Pool({connectionString:url.href})
 await admin.query('CREATE DATABASE party_engagement_test')
 await admin.end()
 url.pathname='/party_engagement_test'
 process.env.PARTY_DATABASE_URL=url.href
 const pool=new pg.Pool({connectionString:url.href})
 try{
 await pool.query("CREATE TABLE public.wildcard_accounts(id uuid PRIMARY KEY,handle text UNIQUE,display_name text,bio text)")
 await pool.query("INSERT INTO public.wildcard_accounts VALUES($1,'alpha','Alpha',''),($2,'beta','Beta','')",[a,b])
 await ensureSocialSchema()
 for(const name of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql','011_party_notifications.sql','015_party_conversations.sql'])await pool.query(readFileSync(new URL('../db/'+name,import.meta.url),'utf8'))
 const sql=postgresTag((q,p)=>pool.query(q,p))
 const author={id:a,displayName:'Alpha',handle:'alpha'},viewer={id:b,displayName:'Beta',handle:'beta'}
 const post=await createPost({account:author,body:'public post'})
 assert.equal(await setEngagement(sql,b,post.id,'reaction','fire'),true)
 assert.equal(await setEngagement(sql,b,post.id,'reaction','love'),true)
 assert.equal(await setEngagement(sql,b,post.id,'saved',true),true)
 let rows=await listPosts({accountId:b,saved:true})
 assert.equal(rows.length,1);assert.equal(rows[0].myReaction,'love');assert.equal(rows[0].reactionCount,1)
 assert.equal((await listPosts({accountId:a,saved:true})).length,0)
 assert.equal((await listPosts({postId:post.id})).length,1)
 assert.ok(await createComment({postId:post.id,account:viewer,body:'comment'}))
 assert.equal((await listComments({postId:post.id,accountId:a})).length,1)
 assert.equal(await changeFriend(sql,a,b,'block'),true)
 assert.equal((await listPosts({accountId:b,postId:post.id})).length,0)
 assert.equal((await listPosts({accountId:b,saved:true})).length,0)
 assert.equal(await setEngagement(sql,b,post.id,'reaction','wow'),false)
 assert.equal(await createComment({postId:post.id,account:viewer,body:'blocked'}),null)
 assert.equal((await listComments({postId:post.id,accountId:b})).length,0)
 assert.equal((await listComments({postId:post.id,accountId:a})).length,0)
 assert.equal((await listPosts({accountId:a,postId:post.id}))[0].reactionCount,0)
 assert.equal((await listPosts({postId:post.id})).length,1) // public content remains public to signed-out visitors
 await changeFriend(sql,a,b,'unblock')
 assert.equal(await setEngagement(sql,b,post.id,'reaction',null),true)
 assert.equal(await setEngagement(sql,b,post.id,'saved',false),true)
 assert.equal((await listPosts({accountId:b,saved:true})).length,0)
 }finally{await pool.end()}
})
