import {randomUUID} from 'node:crypto'
import {validAccountId,validArea} from './afterhours-access.js'
import {normalizeRtcSignal} from './rtc-signaling.js'

export const LIVE_LEASE_MS=25000
export const MAX_LIVE_VIEWERS=4
export const MAX_LIVE_CHAT=30
export const LIVE_REACTIONS=['❤️','🔥','👏','🤯']
const statusError=(status,error)=>({status,error})
export function freshLiveState(){return {peers:[],chat:[]}}
function activePeers(state,now){return (state?.peers||[]).filter(peer=>peer.expiresAt>now)}
export function liveStatus(row,now=Date.now()){
  return {area:row.area,live:row.expiresAt>now,viewers:row.expiresAt>now?activePeers(row.state,now).length:0}
}
export function liveSnapshot(row,accountId,peerId,now=Date.now()){
  const peers=activePeers(row.state,now),host=row.hostId===accountId
  const peer=peers.find(p=>p.id===peerId&&p.accountId===accountId)
  if(row.expiresAt<=now||(!host&&!peer))return null
  return {roomId:row.id,area:row.area,version:row.version,role:host?'host':'viewer',viewers:peers.length,chat:row.state.chat,
    ...(host?{peers:peers.map(p=>({id:p.id,signal:p.answer||null}))}:{peerId:peer.id,signal:peer.offer||null})}
}
export function normalizeLiveAction(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!validArea(raw.area))return null
  const action=raw.action,area=raw.area,roomId=validAccountId(raw.roomId)
  if(!roomId||!['start','join','pulse','chat','leave','end'].includes(action))return null
  const peerId=raw.peerId==null?null:validAccountId(raw.peerId)
  if(raw.peerId!=null&&!peerId||['join','leave'].includes(action)&&!peerId)return null
  if(['start','end'].includes(action)&&peerId)return null
  if(action==='pulse'){
    if(!Array.isArray(raw.signals)||raw.signals.length>MAX_LIVE_VIEWERS)return null
    const role=peerId?'callee':'caller',ids=new Set(),signals=[]
    if(peerId&&raw.signals.length>1)return null
    for(const entry of raw.signals){
      const id=validAccountId(entry?.id),signal=normalizeRtcSignal(entry?.signal,role)
      if(!id||ids.has(id)||!signal||peerId&&id!==peerId)return null
      ids.add(id);signals.push({id,signal})
    }
    return {action,area,roomId,peerId,signals}
  }
  if(action==='chat'){
    const text=typeof raw.text==='string'?raw.text.trim():''
    if(!text||text.length>280||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(text))return null
    return {action,area,roomId,peerId,text}
  }
  return {action,area,roomId,peerId}
}
// The room store executes each state transition with a version compare-and-swap.
export function transitionLive(row,action,account,now=Date.now()){
  if(!row||row.id!==action.roomId||row.area!==action.area||row.expiresAt<=now)return statusError(404,'Broadcast is not live.')
  const host=row.hostId===account.id
  const state={peers:activePeers(row.state,now).map(p=>({...p})),chat:[...(row.state?.chat||[])]}
  let expiresAt=row.expiresAt
  if(action.action==='join'){
    if(host)return statusError(409,'The host cannot join as a viewer.')
    const own=state.peers.find(p=>p.accountId===account.id)
    if(own?.id===action.peerId){own.expiresAt=now+LIVE_LEASE_MS}
    else{
      if(state.peers.some(p=>p.id===action.peerId))return statusError(409,'Viewer session already exists.')
      if(!own&&state.peers.length>=MAX_LIVE_VIEWERS)return statusError(409,'Broadcast is full. Try again shortly.')
      state.peers=state.peers.filter(p=>p.accountId!==account.id)
      state.peers.push({id:action.peerId,accountId:account.id,expiresAt:now+LIVE_LEASE_MS,offer:null,answer:null})
    }
  }else{
    const peer=state.peers.find(p=>p.id===action.peerId&&p.accountId===account.id)
    if(host&&action.peerId||!host&&!peer)return statusError(403,'Viewer session is not available.')
    if(action.action==='end'){
      if(!host)return statusError(403,'Only the broadcast host can end it.')
      return {ended:true}
    }
    if(action.action==='leave'){
      if(host)return statusError(403,'Use End Live to close the broadcast.')
      state.peers=state.peers.filter(p=>p.id!==peer.id)
      return {state,expiresAt,left:true}
    }
    if(action.action==='pulse'){
      if(host){
        expiresAt=now+LIVE_LEASE_MS
        for(const entry of action.signals){
          const target=state.peers.find(p=>p.id===entry.id)
          if(target)target.offer=entry.signal
        }
      }else{
        peer.expiresAt=now+LIVE_LEASE_MS
        if(action.signals.length)peer.answer=action.signals[0].signal
      }
    }else if(action.action==='chat'){
      const last=[...state.chat].reverse().find(message=>message.authorId===account.id)
      if(last&&last.at+1000>now)return statusError(429,'Please wait before sending another message.')
      state.chat.push({id:randomUUID(),authorId:account.id,author:host?'Host':String(account.displayName||account.handle||'Member').slice(0,60),
        text:action.text,at:now})
      state.chat=state.chat.slice(-MAX_LIVE_CHAT)
    }else return statusError(400,'Invalid broadcast action.')
  }
  return {state,expiresAt}
}
export function safeLiveSnapshot(row,accountId,peerId,now){
  const snapshot=liveSnapshot(row,accountId,peerId,now)
  if(!snapshot)return null
  return {...snapshot,chat:snapshot.chat.map(({authorId,...message})=>message)}
}
