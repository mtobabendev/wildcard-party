const AREAS = 'penny|kandy|ashley|lucy|erica|beth|jenna|annie|ling|jenn'
const KEY = new RegExp('^creator-layouts-v1/(afterhours|stripagram)/('+AREAS+')\\.json$')
const CATALOG_KEY = 'media-catalog-v1/catalog.json'
const PREVIEW_KEY = /^media-catalog-v1\/previews\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/i
const limitFor = key => key===CATALOG_KEY ? 8*1024*1024 : PREVIEW_KEY.test(key) ? 256*1024 : KEY.test(key) ? 1024*1024 : 0
const TTL = 60
const enc = new TextEncoder()
const hex = bytes => Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,'0')).join('')
const unhex = value=>Uint8Array.from(value.match(/../g),b=>parseInt(b,16))
const secretValid = secret=>typeof secret==='string'&&/^[0-9a-f]{64}$/i.test(secret)
const etagValid = value=>typeof value==='string'&&/^"[0-9a-fA-F-]{1,128}"$/.test(value)
const signatureValid = value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value)
const fail = ()=>new Error('Private layout file unavailable.')
const digest = async bytes=>hex(await crypto.subtle.digest('SHA-256',bytes))
const keyFor = (surface,area)=>{
  const key=surface==='catalog'&&area==='all'?CATALOG_KEY:surface==='preview'?'media-catalog-v1/previews/'+area+'.json':'creator-layouts-v1/'+surface+'/'+area+'.json'
  if(!limitFor(key))throw fail()
  return key
}
const message = (method,key,condition,hash,expires)=>enc.encode(JSON.stringify(['wildcard-creator-layout-v1',method,key,condition,hash,expires]))
async function hmac(secret,usage){
  if(!secretValid(secret))throw fail()
  return crypto.subtle.importKey('raw',unhex(secret),{name:'HMAC',hash:'SHA-256'},false,[usage])
}
function validRow(row){
  return Boolean(row && Number.isSafeInteger(row.revision)&&row.revision>=0&&row.content&&typeof row.content==='object'&&!Array.isArray(row.content))
}
function encode(row,limit){
  if(!validRow(row))throw fail()
  const bytes=enc.encode(JSON.stringify({revision:row.revision,content:row.content}))
  if(bytes.length>limit)throw fail()
  return bytes
}
function decode(bytes,limit){
  if(bytes.length>limit)throw fail()
  const row=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(bytes))
  if(!validRow(row))throw fail()
  return row
}
function endpoint(env){
  let url
  try{url=new URL(env.PARTY_R2_MEDIA_URL)}catch{throw fail()}
  if(url.protocol!=='https:'||!/^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(url.hostname)||url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!secretValid(env.PARTY_R2_MEDIA_SECRET))throw fail()
  url.pathname='/creator-layout'
  return url
}
// Both sides reuse the existing private media HMAC secret with a separate domain.
async function signRequest(method,key,condition,bytes,env,now){
  const url=endpoint(env),expires=now+TTL
  const hash=bytes?await digest(bytes):''
  url.searchParams.set('key',key)
  const sig=hex(await crypto.subtle.sign('HMAC',await hmac(env.PARTY_R2_MEDIA_SECRET,'sign'),message(method,key,condition,hash,expires)))
  const headers=new Headers({'X-WildCard-Expires':String(expires),'X-WildCard-Signature':sig})
  if(bytes){headers.set('Content-Type','application/json');headers.set(condition==='*'?'If-None-Match':'If-Match',condition)}
  return {url:url.href,headers}
}
async function verify(request,secret,now,bytes){
  const url=new URL(request.url),key=url.searchParams.get('key'),method=request.method
  const expires=Number(request.headers.get('X-WildCard-Expires')),sig=request.headers.get('X-WildCard-Signature')
  const match=request.headers.get('If-Match'), absent=request.headers.get('If-None-Match')
  if(url.pathname!=='/creator-layout'||[...url.searchParams.keys()].length!==1||!limitFor(key??'')||
    !secretValid(secret)||!signatureValid(sig)||!Number.isSafeInteger(expires)||expires<=now||expires>now+TTL+5)return null
  let condition=''
  if(method==='PUT'){
    if((absent==='*'&&!match)===(!absent&&etagValid(match)))return null
    condition=absent??match
  }else if(method!=='GET'||match||absent)return null
  const hash=bytes?await digest(bytes):''
  const ok=await crypto.subtle.verify('HMAC',await hmac(secret,'verify'),unhex(sig),message(method,key,condition,hash,expires))
  return ok?{key,condition}:null
}
export async function creatorLayoutRoute(request,env,now=Math.floor(Date.now()/1000)){
  const headers={'Cache-Control':'private, no-store, no-transform','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}
  const response=(status,body=null,extra={})=>new Response(body,{status,headers:{...headers,...extra}})
  if(!['GET','PUT'].includes(request.method))return response(405)
  // Server-to-server only; never emit CORS headers or accept browser-origin requests.
  if(request.headers.has('Origin'))return response(403)
  try{
    const key=new URL(request.url).searchParams.get('key')??''
    const limit=limitFor(key)
    if(!limit)return response(403)
    let bytes
    if(request.method==='PUT'){
      if(request.headers.get('Content-Type')!=='application/json')return response(400)
      const rawLength=request.headers.get('Content-Length'),length=Number(rawLength)
      if(rawLength===null||!Number.isSafeInteger(length)||length<1||length>limit)return response(400)
      bytes=new Uint8Array(await request.arrayBuffer())
      if(bytes.length!==length)return response(400)
    }
    const ticket=await verify(request,env.PARTY_R2_MEDIA_SECRET,now,bytes)
    if(!ticket)return response(403)
    if(request.method==='GET'){
      const object=await env.PRIVATE_MEDIA.get(ticket.key)
      if(!object)return response(404)
      if(object.size>limit||!etagValid(object.httpEtag))return response(503)
      return response(200,object.body,{'Content-Type':'application/json','Content-Length':String(object.size),'ETag':object.httpEtag,'X-WildCard-Object-ETag':object.httpEtag})
    }
    decode(bytes,limit)
    const conditional=new Headers(ticket.condition==='*'?{'If-None-Match':'*'}:{'If-Match':ticket.condition})
    const written=await env.PRIVATE_MEDIA.put(ticket.key,bytes,{onlyIf:conditional,httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}})
    if(!written)return response(409)
    return response(201)
  }catch{return response(503)}
}
export function creatorLayoutFiles(env=process.env,fetcher=fetch,clock=()=>Math.floor(Date.now()/1000)){
  async function read(surface,area){
    const key=keyFor(surface,area),{url,headers}=await signRequest('GET',key,'',null,env,clock())
    const res=await fetcher(url,{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
    if(res.status===404)return null
    if(!res.ok)throw new Error('Private JSON read HTTP '+res.status+'.')
    // A CDN may remove/weaken the HTTP ETag when compressing a response.
    // Carry the exact R2 conditional-write token in its own response header.
    const etag=res.headers.get('X-WildCard-Object-ETag')??res.headers.get('ETag')
    if(!etagValid(etag))throw new Error('Private JSON read did not contain a strong object ETag.')
    if(Number(res.headers.get('Content-Length'))>limitFor(key))throw new Error('Private JSON read exceeded its size limit.')
    let row
    try{row=decode(new Uint8Array(await res.arrayBuffer()),limitFor(key))}catch{throw new Error('Private JSON read returned an invalid record.')}
    return {row,etag}
  }
  async function write(surface,area,row,condition){
    if(condition!=='*'&&!etagValid(condition))throw fail()
    const key=keyFor(surface,area),bytes=encode(row,limitFor(key)),{url,headers}=await signRequest('PUT',key,condition,bytes,env,clock())
    headers.set('Content-Length',String(bytes.length))
    const res=await fetcher(url,{method:'PUT',headers,body:bytes,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
    if(res.status===409)return false
    if(res.status!==201)throw new Error('Private JSON write HTTP '+res.status+'.')
    return true
  }
  return {
    // A missing file after cutover is an error, never a silent fallback to stale SQL.
    async read(surface,area){const entry=await read(surface,area);if(!entry)throw fail();return entry.row},
    async save(surface,area,revision,content){
      const entry=await read(surface,area)
      if(!entry)throw fail()
      if(entry.row.revision!==revision)return null
      const next={revision:revision+1,content}
      return await write(surface,area,next,entry.etag)?next:null
    },
    // Only an explicit migration operation may create a file; cannot overwrite any prior file.
    async seed(surface,area,row){
      const existing=await read(surface,area)
      if(!existing&&!await write(surface,area,row,'*'))throw fail()
      const confirmed=await read(surface,area)
      if(!confirmed||JSON.stringify(confirmed.row)!==JSON.stringify({revision:row.revision,content:row.content}))throw new Error('Private JSON read-back did not match source revision and content.')
      return confirmed.row
    }
  }
}
