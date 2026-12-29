// Shared, runtime-independent signing protocol for authenticated private media reads.
const KEY = /^afterhours-v2\/(penny|kandy|ashley|lucy|erica|beth|jenna|annie|ling|jenn)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TYPES = new Set(['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','audio/mpeg'])
const encoder = new TextEncoder()
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('')
const unhex = value => Uint8Array.from(value.match(/../g), b => parseInt(b,16))
const validSecret = value => typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value)
const validSignature = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
export const isMigratedKey = key => typeof key === 'string' && KEY.test(key)
const ttl = type => /^(video|audio)\//.test(type) ? 900 : 120
const message = (key,type,expires) => encoder.encode(JSON.stringify(['wildcard-r2-read-v1',key,type,expires]))
async function signingKey(secret,usage) {
  return crypto.subtle.importKey('raw',unhex(secret),{name:'HMAC',hash:'SHA-256'},false,[usage])
}
function configError() {
  return Object.assign(new Error('Private R2 delivery is not configured.'),{code:'STORAGE_NOT_CONFIGURED'})
}
// During the read-only cutover, never write new v2 objects to the old bucket.
export function requireOriginalMediaStorage(key,env=process.env) {
  if (typeof key==='string' && key.startsWith('afterhours-v2/') && (env.PARTY_R2_MEDIA_URL || env.PARTY_R2_MEDIA_SECRET)) throw configError()
}
// A missing configuration preserves the existing provider behavior. A partial or
// invalid configuration fails closed, never emits a public object URL.
export async function signedR2MediaUrl(row,env=process.env,now=Math.floor(Date.now()/1000)) {
  const endpoint=env.PARTY_R2_MEDIA_URL, secret=env.PARTY_R2_MEDIA_SECRET
  if (!isMigratedKey(row.storage_key) || (!endpoint && !secret)) return null
  let url
  try { url=new URL(endpoint) } catch { throw configError() }
  if(url.protocol!=='https:' || !/^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(url.hostname) ||
     url.port || url.username || url.password || url.pathname!=='/' || url.search || url.hash ||
     !validSecret(secret) || !TYPES.has(row.content_type)) throw configError()
  const expires=now+ttl(row.content_type)
  const sig=hex(await crypto.subtle.sign('HMAC',await signingKey(secret,'sign'),message(row.storage_key,row.content_type,expires)))
  url.pathname='/media'
  url.search=new URLSearchParams({key:row.storage_key,type:row.content_type,expires:String(expires),sig}).toString()
  return url.href
}
export async function verifyR2ReadTicket(url,secret,now=Math.floor(Date.now()/1000)) {
  if(!validSecret(secret)||url.pathname!=='/media')return null
  const q=url.searchParams
  if([...q.keys()].length!==4 || !['key','type','expires','sig'].every(k=>q.getAll(k).length===1))return null
  const key=q.get('key'),type=q.get('type'),expiresText=q.get('expires'),sig=q.get('sig')
  if(!isMigratedKey(key)||!TYPES.has(type)||!/^\d{1,12}$/.test(expiresText)||!validSignature(sig))return null
  const expires=Number(expiresText)
  if(!Number.isSafeInteger(expires)||expires<=now||expires>now+ttl(type)+30)return null
  const ok=await crypto.subtle.verify('HMAC',await signingKey(secret,'verify'),unhex(sig),message(key,type,expires))
  return ok?{key,type}:null
}
