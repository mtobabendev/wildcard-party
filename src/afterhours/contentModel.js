import { BUILTIN_POSTS, builtinPostIds } from './builtinPosts.js'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const validPnyPrice = value => Number.isSafeInteger(value) && value >= 0 && value <= 1000000
export const emptyOrbitCards = () => Array(8).fill(null)
export const emptyContent = () => ({ bannerId: null, coverVideoId: null, avatarId: null, profileVideoId: null, orbitCards: emptyOrbitCards(), posts: [], postOverrides: {} })
import {magazineSlots,magazineStaff,magazineLinkLimit,extraImageLimit,magazineHref} from './magazineLayout.js'
export {magazineSlots,magazineStaff,magazineLinkLimit,extraImageLimit,magazineHref}
export const emptyMagazine=()=>({published:false,pages:{}})
const imageRef=id=>id===null||(typeof id==='string'&&UUID.test(id))
const imageRefs=(v,max)=>Array.isArray(v)&&v.length<=max&&v.every(imageRef)
export function normalizeMagazine(value){
 if(!value||typeof value.published!=='boolean'||!value.pages||typeof value.pages!=='object'||Array.isArray(value.pages))return null
 const pages={},allowed=new Set(magazineSlots.map(([i])=>String(i)))
 for(const [key,page] of Object.entries(value.pages)){
  if(!allowed.has(key)||!page||typeof page!=='object'||Array.isArray(page))return null
  const {title='',author='',body='',imageId=null,link='',images}=page
  if(![[title,120],[author,120],[body,10000],[link,2048]].every(([v,n])=>typeof v==='string'&&v.length<=n))return null
  if(!imageRef(imageId)||(link&&!magazineHref(link)))return null
  if(images!==undefined&&!imageRefs(images,extraImageLimit(key)))return null
  pages[key]={title,author,body,imageId,link,...(images!==undefined?{images:[...images]}:{})}
 }
 const result={published:value.published,pages}
 if(value.links!==undefined){
  if(!Array.isArray(value.links)||value.links.length>magazineLinkLimit)return null
  const links=[]
  for(const item of value.links){
   if(item===null){links.push(null);continue}
   if(!item||typeof item.label!=='string'||item.label.length>120||typeof item.url!=='string'||!magazineHref(item.url))return null
   links.push({label:item.label,url:item.url})
  }
  result.links=links
 }
 if(value.staff!==undefined){
  const staff=value.staff
  if(!staff||!imageRefs(staff.avatars,magazineStaff.length)||!imageRefs(staff.photos,4))return null
  result.staff={avatars:[...staff.avatars],photos:[...staff.photos]}
 }
 return result
}
export function magazineImageRefs(m){
 return [...Object.values(m?.pages??{}).flatMap(p=>[p.imageId,...(p.images??[])]),...(m?.staff?.avatars??[]),...(m?.staff?.photos??[])].filter(Boolean)
}
export function normalizeContent(value, area) {
  if (!value || typeof value !== 'object' || !Array.isArray(value.posts) || value.posts.length > 30) return null
  const id = x => typeof x === 'string' && UUID.test(x)
  const text = (x,max) => typeof x === 'string' && x.length <= max
  if (value.bannerId !== null && !id(value.bannerId)) return null
  const coverVideoId = value.coverVideoId ?? null
  const avatarId = value.avatarId ?? null
  if ([coverVideoId,avatarId].some(x=>x!==null&&!id(x))) return null
  const profileVideoId = value.profileVideoId ?? null
  if (profileVideoId !== null && !id(profileVideoId)) return null
  const orbitCards = value.orbitCards === undefined ? emptyOrbitCards() : value.orbitCards
  if (!Array.isArray(orbitCards) || orbitCards.length !== 8 || !orbitCards.every(x => x === null || x === 'blank' || id(x))) return null
  const seen = new Set()
  const posts = []
  for (const p of value.posts) {
    if (!p || !id(p.id) || seen.has(p.id) || !text(p.title,120) || !p.title.trim() || !text(p.body,3000) ||
        (p.mediaId !== null && !id(p.mediaId)) || !text(p.link,300) ||
        (p.link && !/^\/(?!\/)[a-zA-Z0-9/_-]+$/.test(p.link))) return null
    if(p.pnyPrice!==undefined&&!validPnyPrice(p.pnyPrice))return null
    seen.add(p.id)
    posts.push({id:p.id,title:p.title.trim(),body:p.body,mediaId:p.mediaId,link:p.link,...(p.pnyPrice!==undefined?{pnyPrice:p.pnyPrice}:{})})
  }
  const raw=value.postOverrides ?? {}
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
  const allowed=new Set(area?builtinPostIds(area):Object.keys(BUILTIN_POSTS).flatMap(builtinPostIds))
  const postOverrides={}
  for(const [key,entry] of Object.entries(raw)){
    if(!allowed.has(key)||!entry||typeof entry!=='object'||Array.isArray(entry))return null
    if(Object.keys(entry).some(k=>!['title','body','mediaMode','mediaId','hidden','link'].includes(k)))return null
    const clean={}
    if(Object.hasOwn(entry,'title')){if(!text(entry.title,120)||!entry.title.trim())return null;clean.title=entry.title.trim()}
    if(Object.hasOwn(entry,'body')){if(!text(entry.body,3000))return null;clean.body=entry.body}
    if(Object.hasOwn(entry,'hidden')){if(typeof entry.hidden!=='boolean')return null;clean.hidden=entry.hidden}
    if(Object.hasOwn(entry,'link')){if(!text(entry.link,300)||(entry.link&&!/^\/(?!\/)[a-zA-Z0-9/_-]+$/.test(entry.link)))return null;clean.link=entry.link}
    if(Object.hasOwn(entry,'mediaMode')){
      if(!['original','replace','none'].includes(entry.mediaMode))return null
      if(entry.mediaMode==='replace'&&!id(entry.mediaId))return null
      if(entry.mediaMode!=='replace'&&entry.mediaId!=null)return null
      clean.mediaMode=entry.mediaMode;clean.mediaId=entry.mediaMode==='replace'?entry.mediaId:null
    }else if(Object.hasOwn(entry,'mediaId'))return null
    if(Object.keys(clean).length)postOverrides[key]=clean
  }
  const magazine=value.magazine===undefined?undefined:normalizeMagazine(value.magazine)
  if(value.magazine!==undefined&&(!magazine||(area&&area!=='penny')))return null
  return {bannerId:value.bannerId,coverVideoId,avatarId,profileVideoId,orbitCards:[...orbitCards],posts,postOverrides,...(magazine?{magazine}:{})}
}
export function contentMediaValid(content, media, {allowAudio=false}={}) {
  const items = new Map(media.map(item => [item.id,item.type]))
  return (!content.bannerId || Boolean(items.get(content.bannerId)?.startsWith('image/'))) &&
    (!content.coverVideoId || ['video/mp4', 'video/webm'].includes(items.get(content.coverVideoId))) &&
    (!content.avatarId || /^(image\/|video\/(mp4|webm)$)/.test(items.get(content.avatarId)||'')) &&
    (!content.profileVideoId || ['video/mp4', 'video/webm'].includes(items.get(content.profileVideoId))) &&
    (content.orbitCards ?? emptyOrbitCards()).every(id => id === null || id === 'blank' || Boolean(items.get(id)?.startsWith('image/'))) &&
    content.posts.every(p => !p.mediaId || /^(image|video)\//.test(items.get(p.mediaId) || '') || (allowAudio && items.get(p.mediaId)==='audio/mpeg')) &&
    content.posts.every(p=>(!p.posterId||Boolean(items.get(p.posterId)?.startsWith('image/')))&&(p.galleryIds??[]).every(id=>Boolean(items.get(id)?.startsWith('image/')))) &&
    magazineImageRefs(content.magazine).every(id=>Boolean(items.get(id)?.startsWith('image/'))) &&
    Object.values(content.postOverrides ?? {}).every(p=>p.mediaMode!=='replace'||/^(image|video)\//.test(items.get(p.mediaId)||''))
}
