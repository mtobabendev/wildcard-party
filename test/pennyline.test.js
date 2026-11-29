import test from 'node:test'
import assert from 'node:assert/strict'
import { PENNYLINE_ID, PENNYLINE_HANDLE, isPennyLine, pennyLineEnabled, pennyLineReply, ensurePennyLineAccount, replyToPennyLine } from '../lib/pennyline.js'

const on = { PENNYLINE_ENABLED: '1' }
const off = {}
const message = { id:'9d3f7d63-0dbd-47a7-93dd-e8a4a9d69830', conversationId:'99289d5f-7a73-4427-9ef0-047541683e5d', senderAccountId:'ae392cc7-d976-4fce-80c6-6e9c00fe4635', body:'hello' }
function recorder() {
  const calls = []
  const sql = async (strings, ...values) => { calls.push({text:strings.join('?'), values}); return [] }
  return { calls, sql }
}

test('default off, fixed identity, no handle-only impersonation', () => {
  assert.equal(pennyLineEnabled(off), false)
  assert.equal(pennyLineEnabled(on), true)
  assert.equal(isPennyLine(PENNYLINE_ID, PENNYLINE_HANDLE), true)
  assert.equal(isPennyLine(message.senderAccountId, PENNYLINE_HANDLE), false)
})

test('scripted answers are bounded and disclose automation', () => {
  assert.match(pennyLineReply('hello'), /automated assistant/)
  assert.match(pennyLineReply('labs'), /labs\.wildcarddev\.com/)
  assert.match(pennyLineReply('party'), /party\.wildcarddev\.com/)
  assert.match(pennyLineReply('owner'), /does not page the Owner/)
  assert.match(pennyLineReply(''), /can’t inspect attachments/)
  assert.match(pennyLineReply('unrecognized'), /scripted assistant/)
})

test('provision only for matching discovery while enabled; no existing identity overwrite', async () => {
  const {calls,sql}=recorder()
  await ensurePennyLineAccount(sql,'penny',off)
  await ensurePennyLineAccount(sql,'alice',on)
  assert.equal(calls.length,0)
  await ensurePennyLineAccount(sql,'penny',on)
  assert.equal(calls.length,1)
  assert.match(calls[0].text,/ON CONFLICT DO NOTHING/)
  assert.ok(calls[0].values.includes(PENNYLINE_ID))
  assert.ok(calls[0].values.includes(PENNYLINE_HANDLE))
})

test('no bot self reply, disabled no DB call, persisted source and participant checks', async () => {
  const {calls,sql}=recorder()
  await replyToPennyLine(sql,message,off)
  await replyToPennyLine(sql,{...message,senderAccountId:PENNYLINE_ID},on)
  assert.equal(calls.length,0)
  await replyToPennyLine(sql,message,on)
  await replyToPennyLine(sql,message,on)
  assert.equal(calls.length,2)
  for (const c of calls) {
    assert.match(c.text,/source\.id/)
    assert.match(c.text,/account_a_id = bot\.id AND c\.account_b_id = source\.sender_account_id/)
    assert.match(c.text,/bot\.password_hash/)
    assert.match(c.text,/ON CONFLICT \(sender_account_id, client_message_id\) DO NOTHING/)
    assert.ok(c.values.includes(message.id))
    assert.ok(c.values.includes(message.conversationId))
    assert.ok(c.values.includes(message.senderAccountId))
  }
})
