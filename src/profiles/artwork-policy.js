export const ARTWORK = Object.freeze({
 avatar: Object.freeze({width:320,height:320,maxBytes:100000}),
 cover: Object.freeze({width:1200,height:400,maxBytes:300000}),
})
export function artworkSpec(kind){return Object.hasOwn(ARTWORK,kind)?ARTWORK[kind]:null}
export function artworkKey(accountId,kind){
 if(typeof accountId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(accountId)||!artworkSpec(kind))throw new Error('Invalid artwork identity')
 return 'party-profiles-v1/'+accountId.toLowerCase()+'/'+kind+'.jpg'
}
