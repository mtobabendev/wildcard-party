import test from 'node:test'
import assert from 'node:assert/strict'
import {parseAttachmentBundle, MAX_MESSAGE_ATTACHMENTS} from '../lib/comms-attachment-bundle.js'

const descriptor=(key)=>({key,originalName:key+'.png'})
test('attachment bundle parsing supports legacy single files and empty messages',()=>{
 assert.deepEqual(parseAttachmentBundle({}),[])
 assert.deepEqual(parseAttachmentBundle({attachment:null}),[])
 assert.deepEqual(parseAttachmentBundle({attachment:descriptor('a')}),[descriptor('a')])
 assert.deepEqual(parseAttachmentBundle({attachments:[descriptor('a'),descriptor('b')]}),[descriptor('a'),descriptor('b')])
})
test('bundle validation refuses ambiguity, duplicates and over-limit requests',()=>{
 assert.equal(parseAttachmentBundle({attachments:[descriptor('a')],attachment:descriptor('b')}),null)
 assert.equal(parseAttachmentBundle({attachments:[descriptor('a'),descriptor('a')]}),null)
 assert.equal(parseAttachmentBundle({attachments:[descriptor('a'),descriptor(' a ')]}),null)
 assert.equal(parseAttachmentBundle({attachments:[null]}),null)
 assert.equal(parseAttachmentBundle({attachments:{}}),null)
 assert.equal(parseAttachmentBundle({attachment:'invalid'}),null)
 assert.equal(parseAttachmentBundle({attachments:[{key:'x',originalName:' '}]}),null)
 assert.equal(parseAttachmentBundle({attachments:Array.from({length:MAX_MESSAGE_ATTACHMENTS+1},(_,i)=>descriptor(String(i)))}),null)
})
