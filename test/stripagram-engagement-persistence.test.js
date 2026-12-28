import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {registerAccount} from '../lib/auth-db.js'
import {readStripagramEngagement,writeStripagramEngagement} from '../lib/stripagram-engagement.js'
test('disposable PostgreSQL persists per-post reactions, comments, replay and moderation',{skip:!process.env.PARTY_RTC_TEST_URL},async()=>{
 assert.equal(process.env.PARTY_RTC_TEST_URL,'postgresql://party_test:party_test@127.0.0.1:5432/party_test')
 process.env.PARTY_DATABASE_URL=process.env.PARTY_RTC_TEST_URL
 const make=()=>registerAccount({handle:'strip_'+randomUUID().slice(0,8),displayName:'Test member',password:'strip-test-password'})
 const a=await make(),b=await make(),post={area:'erica',id:randomUUID()},other={area:'lucy',id:post.id},clientId=randomUUID()
 assert.deepEqual(await readStripagramEngagement(a.id,post),{comments:[],commentCount:0,reactionCount:0,reaction:null})
 await writeStripagramEngagement(a.id,post,{action:'reaction',value:'🔥'})
 await writeStripagramEngagement(b.id,post,{action:'reaction',value:'🤯'})
 await writeStripagramEngagement(a.id,post,{action:'reaction',value:'😍'})
 assert.equal((await readStripagramEngagement(a.id,post)).reaction,'😍')
 assert.equal((await readStripagramEngagement(b.id,post)).reactionCount,2)
 assert.equal((await readStripagramEngagement(b.id,other)).reactionCount,0)
 const action={action:'comment',body:'Test comment',clientId}
 await writeStripagramEngagement(a.id,post,action)
 await writeStripagramEngagement(a.id,post,action)
 assert.equal((await writeStripagramEngagement(a.id,post,{...action,body:'Changed'})).error,409)
 const mine=await readStripagramEngagement(a.id,post),theirs=await readStripagramEngagement(b.id,post)
 assert.equal(mine.commentCount,1);assert.equal(mine.comments[0].mine,true);assert.equal(mine.comments[0].canDelete,true)
 assert.equal(theirs.comments[0].mine,false);assert.equal(theirs.comments[0].canDelete,false);assert.equal(theirs.comments[0].handle,a.handle)
 assert.ok(!('accountId' in theirs.comments[0]));assert.ok(!('email' in theirs.comments[0]))
 assert.equal((await writeStripagramEngagement(b.id,post,{action:'delete',commentId:clientId})).error,404)
 assert.equal((await writeStripagramEngagement(b.id,other,{action:'delete',commentId:clientId},true)).error,404)
 await writeStripagramEngagement(b.id,post,{action:'delete',commentId:clientId},true)
 assert.equal((await readStripagramEngagement(a.id,post)).commentCount,0)
 await writeStripagramEngagement(a.id,post,{action:'reaction',value:null})
 assert.equal((await readStripagramEngagement(a.id,post)).reaction,null)
 assert.equal((await readStripagramEngagement(b.id,post)).reactionCount,1)
})
