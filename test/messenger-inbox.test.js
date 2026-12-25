import test from 'node:test'
import assert from 'node:assert/strict'
import {filterConversations, conversationTimestamp} from '../src/comms/inbox-model.js'

const chats = [
  {id:'1', otherAccount:{displayName:'Kandy',handle:'kandy'}, unreadCount:3, otherPresence:{isOnline:true}, latestMessage:{body:'Hello Six'}},
  {id:'2', otherAccount:{displayName:'Erica',handle:'erica'}, unreadCount:0, otherPresence:{isOnline:false}, latestMessage:{body:'Good morning'}},
  {id:'3', otherAccount:{displayName:'Penny',handle:'lilith.root'}, unreadCount:1, otherPresence:{isOnline:false}},
]
test('inbox filters existing conversations without changing their order', () => {
  assert.deepEqual(filterConversations(chats).map(c=>c.id), ['1','2','3'])
  assert.deepEqual(filterConversations(chats,'','unread').map(c=>c.id), ['1','3'])
  assert.deepEqual(filterConversations(chats,'','online').map(c=>c.id), ['1'])
  assert.deepEqual(filterConversations(chats,'@LILITH').map(c=>c.id), ['3'])
  assert.deepEqual(filterConversations(chats,'good morning').map(c=>c.id), ['2'])
  assert.deepEqual(filterConversations(chats,'erica','unread'), [])
  assert.deepEqual(filterConversations(chats,'missing'), [])
})
test('timestamps distinguish today, yesterday and older chat history', () => {
  const now=new Date(2026,11,25,16,0)
  assert.equal(conversationTimestamp(null,now),'')
  assert.equal(conversationTimestamp('invalid',now),'')
  assert.equal(conversationTimestamp(new Date(2026,11,24,5),now),'Yesterday')
  assert.match(conversationTimestamp(new Date(2026,11,25,11,15),now), /11:15/)
  assert.notEqual(conversationTimestamp(new Date(2026,11,23,5),now),'')
})
