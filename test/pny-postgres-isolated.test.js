import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {registerAccount,authenticateAccount,createSession,currentAccount,deleteCurrentSession} from '../lib/auth-db.js'
import {openWalletStore} from '../lib/pny-wallet-store.js'
import {createWalletHandler} from '../lib/pny-wallet-handler.js'
import admin from '../api/afterhours/admin.js'
const origin='https://www.wildcarddev.com'
function response(){
 const out={headers:{},code:0,data:null}
 const res={setHeader:(k,v)=>out.headers[k]=v,status:n=>{out.code=n;return res},json:v=>{out.data=v;return res},end:()=>res}
 return {out,res}
}
test('real PostgreSQL: authenticated isolated wallets, atomic settlement, concurrency, export and logout',async()=>{
 assert.match(process.env.PARTY_DATABASE_URL,/^postgresql:\/\/party_test:party_test@127\.0\.0\.1:5432\/party_test$/)
 const a=await registerAccount({handle:'pny_test_a',displayName:'Test A',password:'test-password-a'})
 const b=await registerAccount({handle:'pny_test_b',displayName:'Test B',password:'test-password-b'})
 assert.equal((await authenticateAccount({handle:'pny_test_a',password:'test-password-a'})).id,a.id)
 async function session(id){
  const {out,res}=response();await createSession(res,id)
  assert.match(out.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax/)
  return out.headers['Set-Cookie'].split(';')[0]
 }
 const ca=await session(a.id),cb=await session(b.id)
 let draw=0
 const handler=createWalletHandler({getAccount:currentAccount,openStore:openWalletStore,random:()=>draw})
 async function call(method,cookie,body,query={},o=origin){
  const {out,res}=response()
  await handler({method,body,query,headers:{cookie,origin:o,'content-type':'application/json'}},res)
  return out
 }
 assert.equal((await call('OPTIONS','')).code,204)
 assert.equal((await call('GET','')).code,401)
 assert.equal((await call('GET',ca,null,{},'https://other.example')).code,403)
 const initial=await call('GET',ca)
 assert.equal(initial.code,200);assert.equal(initial.data.wallet.balance,6666)
 assert.equal(initial.headers['Access-Control-Allow-Origin'],origin)
 assert.equal((await call('GET',cb)).data.wallet.balance,6666)
 const wager=(version,action,requestId=randomUUID())=>({accountId:a.id,version,action,requestId})
 const slot={game:'slots',bet:10,lines:1},craps={game:'craps',bet:10,side:'pass'}
 const first=wager(0,slot)
 const spin=await call('POST',ca,first)
 assert.equal(spin.code,200);assert.equal(spin.data.wallet.balance,6906)
 const replay=await call('POST',ca,first)
 assert.equal(replay.data.replayed,true);assert.equal(replay.data.version,1)
 assert.equal((await call('POST',cb,wager(1,slot))).code,409)
 draw=1
 const held=await call('POST',ca,wager(1,craps))
 assert.equal(held.code,200);assert.equal(held.data.wallet.craps.point,4);assert.equal(held.data.wallet.balance,6896)
 draw=0
 const concurrent=await Promise.all([call('POST',ca,wager(2,slot)),call('POST',ca,wager(2,slot))])
 assert.deepEqual(concurrent.map(r=>r.code).sort(),[200,409])
 const after=await call('GET',ca)
 assert.equal(after.data.version,3);assert.equal(after.data.wallet.balance,7136);assert.equal(after.data.wallet.craps.point,4)
 draw=1
 const final=await call('POST',ca,wager(3,craps))
 assert.equal(final.data.wallet.balance,7156);assert.equal(final.data.wallet.craps,null)
 const exported=await call('GET',ca,null,{export:'1',accountId:a.id,after:'0',through:'4'})
 assert.equal(exported.code,200);assert.deepEqual(exported.data.rows.map(r=>r.version),[1,2,3,4])
 assert.equal((await call('GET',cb,null,{export:'1',accountId:a.id,after:'0',through:'4'})).code,409)
 assert.equal((await call('GET',cb)).data.wallet.balance,6666)
 const table=await call('POST',ca,wager(4,{game:'craps-table',add:[{spot:'pass',stake:10}],remove:[]}))
 assert.equal(table.code,200);assert.equal(table.data.wallet.crapsTable.point,4)
 const heldExport=await call('GET',ca,null,{export:'1',accountId:a.id,after:'4',through:'5'})
 assert.equal(heldExport.data.rows[0].crapsTable.point,4)
 const settled=await call('POST',ca,wager(5,{game:'craps-table',add:[{spot:'odds-pass',stake:30},{spot:'field',stake:10}],remove:[]}))
 assert.equal(settled.code,200);assert.equal(settled.data.result.payout,130);assert.equal(settled.data.wallet.balance,7236)
 process.env.PARTY_RECOVERY_OWNER_ACCOUNT_ID=a.id
 const grant={action:'grant-pny',accountId:b.id,amount:666,requestId:randomUUID()}
 async function grantCall(cookie,o='https://party.wildcarddev.com'){
  const {out,res}=response()
  await admin({method:'POST',body:grant,headers:{cookie,origin:o,host:'party.wildcarddev.com','content-type':'application/json'}},res)
  return out
 }
 assert.equal((await grantCall(cb)).code,403)
 assert.equal((await grantCall(ca,'https://other.example')).code,403)
 const issued=await grantCall(ca);assert.equal(issued.code,200);assert.equal(issued.data.result.balance,7332)
 assert.equal((await grantCall(ca)).data.replayed,true)
 assert.equal((await call('GET',cb)).data.wallet.balance,7332)
 const bExport=await call('GET',cb,null,{export:'1',accountId:b.id,after:'0',through:'1'})
 assert.equal(bExport.data.rows[0].action.game,'owner-grant')
 assert.equal((await call('GET',ca)).data.wallet.balance,7236)
 const {res}=response();await deleteCurrentSession({headers:{cookie:ca}},res)
 assert.equal((await call('GET',ca)).code,401)
})
