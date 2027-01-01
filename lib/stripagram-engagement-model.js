export const REEL_REACTIONS = ['😂','😮','😍','😢','👏','🔥','🍆','🤯']
const AREAS = new Set(['penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// Only owner-designated public posts in the Strip-A-Gram catalog. Demo fallback IDs stay local.
const PUBLIC_ERICA = new Set(['99bd9a80-8fab-4449-8755-ad336c1c07ac','e5d73665-8585-4ee7-acc1-3b8073a82612','e1fc7255-afd5-4b4e-a7dc-52f3435490b9','ig-C7chci0BxcH'])
export const isPublicStripagramPost = (area,id) => (area==='erica' && PUBLIC_ERICA.has(id)) || (area==='annie' && id==='1e9ed3c9-9707-40d1-92d1-056d3367e28c') || (area==='ashley' && id==='91ec9f6e-b44a-4d61-98bc-25fe28189afd') || (area==='beth' && id==='63e22a6a-2be3-4340-8be1-6efde449e03d') || (area==='jenna' && id==='b6645151-03f4-4b23-85df-13a9553c907f') || (area==='penny' && id==='f5a65dfa-d2b2-4c49-939f-9f2579108a42')
export function stripagramPostRef(area,id){
 if(!AREAS.has(area)||typeof id!=='string')return null
 if(isPublicStripagramPost(area,id))return {area,id}
 return UUID.test(id)?{area,id:id.toLowerCase()}:null
}
export function engagementAction(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return null
 if(value.action==='reaction'&&(value.value===null||REEL_REACTIONS.includes(value.value)))return {action:'reaction',value:value.value}
 if(value.action==='comment'&&typeof value.body==='string'&&typeof value.clientId==='string'&&UUID.test(value.clientId)){
  const body=value.body.trim();if(body&&Array.from(body).length<=240)return {action:'comment',body,clientId:value.clientId.toLowerCase()}
 }
 if(value.action==='delete'&&typeof value.commentId==='string'&&UUID.test(value.commentId))return {action:'delete',commentId:value.commentId.toLowerCase()}
 return null
}
