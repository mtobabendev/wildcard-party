import { isMigratedKey, signedR2MediaUrl } from './afterhours-r2-ticket.js'

export const R2_UPLOAD_LIMIT = 50_000_000
const TYPES = new Set(['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','audio/mpeg'])
const encoder = new TextEncoder()
const validSecret = s => typeof s==='string' && /^[0-9a-f]{64}$/i.test(s)
const unhex = s => Uint8Array.from(s.match(/../g),b=>parseInt(b,16))
const hex = b => Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('')
const validSize = n => Number.isSafeInteger(n) && n>0 && n<=R2_UPLOAD_LIMIT
const message = (key,type,size,expires) => encoder.encode(JSON.stringify(['wildcard-r2-put-v1',key,type,size,expires]))
async function hmac(secret,usage){
  return crypto.subtle.importKey('raw',unhex(secret),{name:'HMAC',hash:'SHA-256'},false,[usage])
}
export function r2MediaEnabled(env=process.env){return Boolean(env.PARTY_R2_MEDIA_URL||env.PARTY_R2_MEDIA_SECRET)}
export function usesR2Media(key,env=process.env){return r2MediaEnabled(env)&&isMigratedKey(key)}
export async function signedR2UploadUrl(row,env=process.env,now=Math.floor(Date.now()/1000)){
  // Reuse the read signer for strict origin, key and secret validation.
  const read=await signedR2MediaUrl(row,env,now)
  const size=Number(row.byte_size),type=row.content_type,key=row.storage_key
  if(!read||!validSize(size))throw Object.assign(new Error('Private R2 upload is not configured.'),{code:'STORAGE_NOT_CONFIGURED'})
  const expires=now+900
  const sig=hex(await crypto.subtle.sign('HMAC',await hmac(env.PARTY_R2_MEDIA_SECRET,'sign'),message(key,type,size,expires)))
  const url=new URL(read);url.pathname='/upload'
  url.search=new URLSearchParams({key,type,size:String(size),expires:String(expires),sig}).toString()
  return url.href
}
export async function verifyR2UploadTicket(url,secret,now=Math.floor(Date.now()/1000)){
  if(!validSecret(secret)||url.pathname!=='/upload')return null
  const q=url.searchParams
  if([...q.keys()].length!==5||!['key','type','size','expires','sig'].every(k=>q.getAll(k).length===1))return null
  const key=q.get('key'),type=q.get('type'),size=Number(q.get('size')),expires=Number(q.get('expires')),sig=q.get('sig')
  if(!isMigratedKey(key)||!TYPES.has(type)||!validSize(size)||String(size)!==q.get('size')||
     !Number.isSafeInteger(expires)||String(expires)!==q.get('expires')||expires<=now||expires>now+930||! /^[0-9a-f]{64}$/.test(sig))return null
  const ok=await crypto.subtle.verify('HMAC',await hmac(secret,'verify'),unhex(sig),message(key,type,size,expires))
  return ok?{key,type,size}:null
}
export async function r2MediaHead(row,env=process.env,fetcher=fetch){
  const url=await signedR2MediaUrl(row,env)
  if(!url)throw new Error('R2 media route unavailable.')
  const res=await fetcher(url,{method:'HEAD',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
  if(res.status===404)return null
  if(!res.ok)throw new Error('R2 media verification unavailable.')
  return {ContentLength:Number(res.headers.get('content-length')),ContentType:res.headers.get('content-type')}
}
export function matchesR2Metadata(row,head){
  return Boolean(head && Number(head.ContentLength)===Number(row.byte_size) &&
    String(head.ContentType||'').toLowerCase()===row.content_type)
}
