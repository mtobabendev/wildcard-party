export const THEMES=['spade','flame','moon','circuit']
export const DETAIL_FIELDS={tagline:120,pronouns:40,location:80,occupation:100,interests:300,website:300}
export const emptyDetails=()=>({theme:'spade',tagline:'',pronouns:'',location:'',occupation:'',interests:'',website:'',featuredPhoto:null})
export function safeWebsite(value){
 if(typeof value!=='string'||value.length>300)return null
 if(!value.trim())return ''
 if(/[\x00-\x20\x7f]/.test(value.trim())||!/^https:\/\//i.test(value.trim()))return null
 try{const u=new URL(value.trim());return u.protocol==='https:'&&u.hostname&&!u.username&&!u.password&&u.href.length<=300?u.href:null}catch{return null}
}
export function normalizeDetails(v){
 if(!v||!THEMES.includes(v.theme))return null
 const result=emptyDetails();result.theme=v.theme
 for(const [k,max] of Object.entries(DETAIL_FIELDS)){
  if(typeof v[k]!=='string'||v[k].trim().length>max||v[k].includes('\0'))return null
  result[k]=v[k].trim()
 }
 const website=safeWebsite(result.website)
 if(website===null)return null
 result.website=website
 if(v.featuredPhoto!==null&&(typeof v.featuredPhoto!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.featuredPhoto)))return null
 result.featuredPhoto=v.featuredPhoto?.toLowerCase()||null
 return result
}
