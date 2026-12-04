const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function validGrant(body){
 return body&&Object.keys(body).length===4&&body.action==='grant-pny'&&typeof body.accountId==='string'&&UUID.test(body.accountId)&&typeof body.requestId==='string'&&UUID.test(body.requestId)&&Number.isSafeInteger(body.amount)&&body.amount>=1&&body.amount<=100000
}
export async function grantCredits(store,actorId,body){
 if(!validGrant(body)||typeof actorId!=='string'||!UUID.test(actorId))return {status:400,error:'Invalid PNY grant.'}
 const id=body.accountId.toLowerCase(),requestId=body.requestId.toLowerCase(),action={game:'owner-grant',actorId:actorId.toLowerCase(),amount:body.amount}
 if(!await store.accountExists(id))return {status:404,error:'Member not found.'}
 for(let i=0;i<3;i++){
  const current=await store.get(id)
  const prior=await store.find(id,requestId)
  if(prior){
   if(prior.action.game!==action.game||prior.action.actorId!==action.actorId||prior.action.amount!==action.amount)return {status:409,error:'Request ID already used.'}
   return {status:200,replayed:true,result:prior.result}
  }
  const balance=current.state.balance+action.amount
  if(!Number.isSafeInteger(balance))return {status:422,error:'Balance limit.'}
  const result={granted:action.amount,balance}
  const state={...current.state,balance,history:[{game:'Owner grant',time:Date.now(),wager:0,payout:action.amount,balance},...current.state.history].slice(0,30)}
  const committed=await store.commit(id,current.version,requestId,action,result,state)
  if(committed)return {status:200,result}
 }
 return {status:409,error:'Wallet changed. Retry the same grant request.'}
}
