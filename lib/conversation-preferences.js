// Only the signed-in participant's settings may be changed.
export const preferenceDefaults = Object.freeze({nickname:'',favorite:false,archived:false,muted:false,restricted:false})
export function normalizeConversationPreferences(value) {
 if (!value || typeof value !== 'object' || Array.isArray(value)) return null
 const keys=Object.keys(value)
 if (!keys.length || keys.some(k=>!Object.hasOwn(preferenceDefaults,k))) return null
 const patch={}
 for (const key of keys) {
  if (key==='nickname') {
   if (typeof value[key]!=='string' || value[key].trim().length>80) return null
   patch.nickname=value[key].trim()
  } else {
   if (typeof value[key]!=='boolean') return null
   patch[key]=value[key]
  }
 }
 return patch
}
export function publicConversationPreferences(row) {
 return {nickname:row?.nickname||'',favorite:row?.favorite===true,archived:row?.archived===true,muted:row?.muted===true,restricted:row?.restricted===true}
}
