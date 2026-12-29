export const VIP_AREAS=Object.freeze(['penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'])
export const VIP_REACTIONS=Object.freeze(['❤️','💖','😍','😂','😮','😢','👏','🔥','🍆','🤯'])
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const vipId=value=>typeof value==='string'&&uuid.test(value)?value.toLowerCase():null
export const vipArea=value=>VIP_AREAS.includes(value)?value:null
export const vipName=area=>area[0].toUpperCase()+area.slice(1)
const clean=(v,max)=>typeof v==='string'&&v.trim().length<=max?v.trim():null
export function normalizeVipAction(raw){
 if(!raw||!vipArea(raw.area))return null
 const {area,action}=raw
 const base={area,action}
 if(['join','leave'].includes(action))return base
 if(action==='mute')return typeof raw.muted==='boolean'?{...base,muted:raw.muted}:null
 if(action==='seen'){
  if(!Array.isArray(raw.ids)||!raw.ids.length||raw.ids.length>30||!raw.ids.every(vipId))return null
  return {...base,ids:[...new Set(raw.ids.map(vipId))]}
 }
 const id=vipId(raw.id)
 if(!id)return null
 if(action==='delete')return {...base,id}
 if(action==='react')return VIP_REACTIONS.includes(raw.emoji)&&typeof raw.active==='boolean'?{...base,id,emoji:raw.emoji,active:raw.active}:null
 if(action==='vote')return Number.isInteger(raw.option)&&raw.option>=0&&raw.option<5?{...base,id,option:raw.option}:null
 if(action==='reply'){
  const text=clean(raw.text,500),replyId=vipId(raw.replyId)
  return text&&replyId?{...base,id,text,replyId}:null
 }
 if(action==='publish'){
  const text=clean(raw.text,3000),media=raw.media??[],poll=raw.poll??[]
  if(text===null||!Array.isArray(media)||media.length>8||!media.every(vipId)||!Array.isArray(poll)||poll.length===1||poll.length>5||!poll.every(v=>clean(v,80)))return null
  const choices=poll.map(v=>v.trim())
  if(new Set(choices).size!==choices.length||(!text&&!media.length&&!poll.length)||(!text&&poll.length)||typeof raw.replies!=='boolean')return null
  if(raw.live!==undefined&&typeof raw.live!=='boolean')return null
  return {...base,id,text,media:[...new Set(media.map(vipId))],poll:choices,replies:raw.replies,live:raw.live===true}
 }
 return null
}
