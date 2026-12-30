import { verifyR2ReadTicket } from '../../lib/afterhours-r2-ticket.js'
import { verifyR2UploadTicket } from '../../lib/afterhours-r2-upload.js'
import { creatorLayoutRoute } from '../../lib/creator-layout-files.js'

const ORIGINS = new Set(['https://wildcarddev.com','https://www.wildcarddev.com','https://party.wildcarddev.com'])
function headersFor(request) {
  const h=new Headers({
    'Cache-Control':'private, no-store',
    'Referrer-Policy':'no-referrer',
    'X-Content-Type-Options':'nosniff',
    'X-Robots-Tag':'noindex, nofollow',
    'Accept-Ranges':'bytes',
    'Vary':'Origin'
  })
  const origin=request.headers.get('Origin')
  if(ORIGINS.has(origin))h.set('Access-Control-Allow-Origin',origin)
  return h
}
// Reject multi-ranges and invalid ranges. Explicit bounds keep responses correct
// for mobile browsers, seeking, and suffix range requests.
export function parseByteRange(value,size) {
  const m=/^bytes=(\d*)-(\d*)$/.exec(value)
  if(!m || (!m[1]&&!m[2]) || !Number.isSafeInteger(size) || size<1)return null
  let start,end
  if(!m[1]){
    const suffix=Number(m[2])
    if(!Number.isSafeInteger(suffix)||suffix<1)return null
    start=Math.max(0,size-suffix);end=size-1
  }else{
    start=Number(m[1]);end=m[2]?Number(m[2]):size-1
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||end<start)return null
    end=Math.min(end,size-1)
  }
  return {start,end,length:end-start+1}
}
export default {
  async fetch(request,env) {
    const headers=headersFor(request)
    const url=new URL(request.url)
    if(url.pathname==='/creator-layout')return creatorLayoutRoute(request,env)
    if(url.pathname==='/upload'){
      const origin=request.headers.get('Origin')
      if(origin&&!ORIGINS.has(origin))return new Response(null,{status:403,headers})
      if(request.method==='OPTIONS'){
        if(!ORIGINS.has(origin)||request.headers.get('Access-Control-Request-Method')!=='PUT')return new Response(null,{status:403,headers})
        headers.set('Access-Control-Allow-Methods','PUT, OPTIONS')
        headers.set('Access-Control-Allow-Headers','Content-Type')
        return new Response(null,{status:204,headers})
      }
      if(request.method!=='PUT')return new Response(null,{status:405,headers})
      try{
        const ticket=await verifyR2UploadTicket(url,env.PARTY_R2_MEDIA_SECRET)
        if(!ticket)return new Response(null,{status:403,headers})
        if(request.headers.get('Content-Type')!==ticket.type || request.headers.get('Content-Length')!==String(ticket.size) || !request.body)
          return new Response(null,{status:400,headers})
        // Native conditional creation: a replay or concurrent request cannot replace a ready object.
        const object=await env.PRIVATE_MEDIA.put(ticket.key,request.body,{
          onlyIf:new Headers({'If-None-Match':'*'}),
          httpMetadata:{contentType:ticket.type,cacheControl:'private, no-store'}
        })
        if(!object)return new Response(null,{status:409,headers})
        if(object.size!==ticket.size)return new Response(null,{status:503,headers})
        return new Response(null,{status:201,headers})
      }catch{return new Response(null,{status:503,headers})}
    }
    if(!['GET','HEAD'].includes(request.method)) {
      headers.set('Allow','GET, HEAD')
      return new Response(null,{status:405,headers})
    }
    try {
      const ticket=await verifyR2ReadTicket(new URL(request.url),env.PARTY_R2_MEDIA_SECRET)
      if(!ticket)return new Response(null,{status:403,headers})
      const {key,type}=ticket
      let object,range
      const rangeHeader=request.headers.get('Range')
      if(request.method==='HEAD'||rangeHeader){
        const meta=await env.PRIVATE_MEDIA.head(key)
        if(!meta)return new Response(null,{status:404,headers})
        if(request.method==='HEAD'){
          headers.set('Content-Type',meta.httpMetadata?.contentType || 'application/octet-stream')
          headers.set('Content-Length',String(meta.size))
          return new Response(null,{status:200,headers})
        }
        range=parseByteRange(rangeHeader,meta.size)
        if(!range){
          headers.set('Content-Range','bytes */'+meta.size)
          return new Response(null,{status:416,headers})
        }
        object=await env.PRIVATE_MEDIA.get(key,{range:{offset:range.start,length:range.length}})
        if(!object)return new Response(null,{status:404,headers})
        headers.set('Content-Range','bytes '+range.start+'-'+range.end+'/'+meta.size)
        headers.set('Content-Length',String(range.length))
      }else{
        object=await env.PRIVATE_MEDIA.get(key)
        if(!object)return new Response(null,{status:404,headers})
        headers.set('Content-Length',String(object.size))
      }
      headers.set('Content-Type',type)
      headers.set('Content-Disposition','inline')
      return new Response(object.body,{status:range?206:200,headers})
    }catch {
      // Never log signed URLs or disclose the private key, storage names or provider errors.
      return new Response(null,{status:503,headers})
    }
  }
}

