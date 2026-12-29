import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {CREATOR_BOTS,creatorInboxArea,creatorInboxTarget} from '../lib/creator-inbox-model.js'
import {creatorInboxReply,creatorUpdateCommand,FIRST_FOLLOWUP_HOURS,followupMessages} from '../lib/creator-inbox-replies.js'
test('ten inbox targets require exact identity and never open archived or restricted chats',()=>{
 for(const [area,bot] of Object.entries(CREATOR_BOTS)){
  const correct={id:'real-'+area,otherAccount:{id:bot.id,handle:bot.handle,isCreatorAssistant:true}}
  const spoof={id:'spoof',otherAccount:{id:'wrong',handle:bot.handle,isCreatorAssistant:true}}
  assert.equal(creatorInboxTarget([spoof,correct],area),correct)
  assert.equal(creatorInboxTarget([{...correct,preferences:{archived:true}}],area),null)
  assert.equal(creatorInboxTarget([{...correct,preferences:{restricted:true}}],area),null)
  assert.equal(creatorInboxTarget([{...correct,otherAccount:{...correct.otherAccount,isCreatorAssistant:false}}],area),null)
 }
 assert.equal(creatorInboxArea('constructor'),'');assert.equal(creatorInboxTarget([], 'erica'),null)
 const page=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 assert.ok(page.includes("msg.href='/?app=messenger&creator='+encodeURIComponent(person)"))
 const messenger=readFileSync(new URL('../src/comms/Messenger.jsx',import.meta.url),'utf8')
 assert.match(messenger,/requestedCreator=\{requestedCreator\}/)
})
test('creator-specific replies and staggered bounded optional check-ins',()=>{
 const topics={penny:'wildcard labs',kandy:'music',ashley:'time capsule',lucy:'athletics',erica:'coding',beth:'intern',jenna:'office',annie:'assistant',ling:'servers',jenn:'animation'}
 const greetings=Object.keys(CREATOR_BOTS).map(area=>creatorInboxReply(area,'hello'))
 assert.equal(new Set(greetings).size,10)
 for(const [area,question] of Object.entries(topics)){
  assert.match(creatorInboxReply(area,question),new RegExp('/'+area+'/after-hours'))
  assert.match(creatorInboxReply(area,'hello'),/Automated .* inbox/)
  assert.match(creatorInboxReply(area,'video call'),/not a live call/)
  assert.match(creatorInboxReply(area,'PennyCoin'),/free virtual currency/)
  assert.match(creatorInboxReply(area,'human support'),/does not notify or impersonate/)
  assert.match(creatorInboxReply(area,'reels'),new RegExp('profile='+area))
  assert.match(creatorInboxReply(area,''),/cannot inspect attachments/)
  assert.equal(followupMessages(area).length,3)
  assert.ok(followupMessages(area).every(s=>s.includes('Reply STOP')&&s.includes('/'+area+'/after-hours')))
 }
 assert.equal(new Set(Object.values(FIRST_FOLLOWUP_HOURS)).size,10)
 assert.match(creatorInboxReply('ashley','time capsule'),/not a live or personal message from Ashley/)
 assert.equal(creatorInboxReply('invalid','hello'),null)
})
test('explicit preference commands do not misinterpret ordinary conversation',()=>{
 for(const s of ['STOP','stop messages','unsubscribe','no more updates','opt out!'])assert.equal(creatorUpdateCommand(s),'stop')
 for(const s of ['START','start updates','resume optional updates'])assert.equal(creatorUpdateCommand(s),'start')
 assert.equal(creatorUpdateCommand('update status'),'status')
 for(const s of ['stop by later','start a project','can I unsubscribe from the platform?'])assert.equal(creatorUpdateCommand(s),'')
})
