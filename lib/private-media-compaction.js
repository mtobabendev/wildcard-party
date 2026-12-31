import { createHash } from 'node:crypto'
import { isMigratedKey, signedR2MediaUrl } from './afterhours-r2-ticket.js'

export function duplicateCandidates(rows){
 const groups=new Map(),keys=new Set()
 const ordered=[...rows].sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||a.id.localeCompare(b.id))
 for(const row of ordered){
  if(row.state!=='ready'||!isMigratedKey(row.storage_key)||keys.has(row.storage_key))continue
  keys.add(row.storage_key)
  const key=row.content_type+':'+row.byte_size
  const group=groups.get(key)||[]
  group.push(row);groups.set(key,group)
 }
 return [...groups.values()].flatMap(g=>g.slice(1).map(row=>({keepId:g[0].id,dropId:row.id,byteSize:row.byte_size}))).sort((a,b)=>b.byteSize-a.byteSize)
}
async function hash(row,fetcher,sign){
 const url=await sign(row)
 if(!url)throw Error('Private object unavailable.')
 const response=await fetcher(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)})
 if(!response.ok||!response.body||Number(response.headers.get('Content-Length'))!==row.byte_size||
    response.headers.get('Content-Type')!==row.content_type)throw Error('Private object metadata mismatch.')
 const reader=response.body.getReader(),digest=createHash('sha256')
 let size=0
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   size+=value.byteLength
   if(size>row.byte_size)throw Error('Private object exceeds catalog size.')
   digest.update(value)
  }
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 if(size!==row.byte_size)throw Error('Private object length mismatch.')
 return digest.digest('hex')
}
export async function identicalPrivateObjects(a,b,{fetcher=fetch,sign=signedR2MediaUrl}={}){
 if(a.state!=='ready'||b.state!=='ready'||a.content_type!==b.content_type||a.byte_size!==b.byte_size||
    !isMigratedKey(a.storage_key)||!isMigratedKey(b.storage_key))return false
 const [left,right]=await Promise.all([hash(a,fetcher,sign),hash(b,fetcher,sign)])
 return left===right
}
