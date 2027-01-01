export const REEL_REACTIONS = ['😂','😮','😍','😢','👏','🔥','🍆','🤯']
const AREAS = new Set(['penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// Only owner-designated public posts in the Strip-A-Gram catalog. Demo fallback IDs stay local.
const PUBLIC_ERICA = new Set(['99bd9a80-8fab-4449-8755-ad336c1c07ac','e5d73665-8585-4ee7-acc1-3b8073a82612','e1fc7255-afd5-4b4e-a7dc-52f3435490b9','ig-C7chci0BxcH'])
const PUBLIC_LING = new Set(['d7cf7e2a-11e0-5521-a06e-cdae8d0855b0', '043d7a05-092b-5fa2-99a2-f0527c7088cd', '3a14407d-5dbc-58af-89a8-ba91325b23a2', '591827f9-12bc-558b-a98b-1d2e93c14cfd', '8505141e-1708-5a48-b05f-4f9129abbc86', '43ca06b8-58c1-58cc-b821-fad552fd872f', '84e4a2a8-bd09-54a3-99f3-6a336abf2b3a', 'e3f35f36-37df-5238-b117-a7aa66713947', 'b28e8132-7750-5ffc-ac4e-60452e1a1681', 'd95c520c-a17f-5bf6-82b2-281e63a1702f'])
export const isPublicStripagramPost = (area,id) => (area==='ling' && PUBLIC_LING.has(id)) || (area==='erica' && PUBLIC_ERICA.has(id)) || (area==='annie' && id==='1e9ed3c9-9707-40d1-92d1-056d3367e28c') || (area==='ashley' && id==='91ec9f6e-b44a-4d61-98bc-25fe28189afd') || (area==='beth' && id==='63e22a6a-2be3-4340-8be1-6efde449e03d') || (area==='jenna' && id==='b6645151-03f4-4b23-85df-13a9553c907f') || (area==='penny' && id==='f5a65dfa-d2b2-4c49-939f-9f2579108a42')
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
