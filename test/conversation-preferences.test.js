import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeConversationPreferences,publicConversationPreferences,preferenceDefaults} from '../lib/conversation-preferences.js'
import {filterConversations} from '../src/comms/inbox-model.js'
test('account preferences accept only bounded nicknames and actual booleans',()=>{
 assert.deepEqual(normalizeConversationPreferences({nickname:'  Erica  ',favorite:true}),{nickname:'Erica',favorite:true})
 for(const bad of [null,[],{}, {accountId:'other'},{muted:1},{nickname:'x'.repeat(81)},{restricted:'true'}])assert.equal(normalizeConversationPreferences(bad),null)
 assert.deepEqual(publicConversationPreferences(null),preferenceDefaults)
 assert.deepEqual(normalizeConversationPreferences({nickname:'',muted:false,restricted:true}),{nickname:'',muted:false,restricted:true})
})
test('archived and restricted chats are isolated; favorites and nickname search work',()=>{
 const chats=[{id:'1',preferences:{favorite:true,nickname:'Star'}},{id:'2',preferences:{archived:true}},{id:'3',preferences:{restricted:true}},{id:'4'}]
 assert.deepEqual(filterConversations(chats).map(c=>c.id),['1','4'])
 assert.deepEqual(filterConversations(chats,'','favorites').map(c=>c.id),['1'])
 assert.deepEqual(filterConversations(chats,'star').map(c=>c.id),['1'])
 assert.deepEqual(filterConversations(chats,'','archived').map(c=>c.id),['2'])
 assert.deepEqual(filterConversations(chats,'','restricted').map(c=>c.id),['3'])
})
