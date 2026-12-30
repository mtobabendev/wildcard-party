import {CREATOR_BOTS,creatorInboxArea} from './creator-inbox-model.js'

export const RELATIONSHIP_AREAS=Object.freeze(Object.keys(CREATOR_BOTS))
const KEYS=new Set(['following','favorite','closeFriend','mutePosts','muteReels','muteNotifications','restricted'])
export const inboxRelationshipKey=key=>key==='muteNotifications'||key==='restricted'
export function relationshipPatch(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==3)return null
 const {area,key,value:enabled}=value
 return creatorInboxArea(area)&&KEYS.has(key)&&typeof enabled==='boolean'?{area,key,value:enabled}:null
}
export function relationshipState(row={},inbox=null){
 const following=row.following===true
 return {following,favorite:following&&row.favorite===true,closeFriend:following&&row.close_friend===true,
  mutePosts:row.mute_posts===true,muteReels:row.mute_reels===true,inboxAvailable:Boolean(inbox),
  muteNotifications:inbox?.muted===true,restricted:inbox?.restricted===true}
}
