import { creatorLayoutFiles } from './creator-layout-files.js'
import { validThumbnail } from './video-thumbnail.js'
import { isMigratedKey } from './afterhours-r2-ticket.js'

const AREAS=new Set(['penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'])
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TYPES=new Set(['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','audio/mpeg'])
const validRow=r=>r&&UUID.test(r.id)&&UUID.test(r.uploaded_by)&&AREAS.has(r.area)&&TYPES.has(r.content_type)&&
 ['pending','ready'].includes(r.state)&&typeof r.storage_key==='string'&&r.storage_key.length>0&&
 typeof r.display_name==='string'&&r.display_name.length>0&&r.display_name.length<=180&&
 Number.isSafeInteger(r.byte_size)&&r.byte_size>0&&Number.isFinite(Date.parse(r.created_at))&&
 (r.collection_override===null||typeof r.collection_override==='string')&&typeof r.has_thumbnail==='boolean'&&
 (r.preview_id===undefined||(UUID.test(r.preview_id)&&r.state==='ready'&&r.has_thumbnail&&['video/mp4','video/webm'].includes(r.content_type)))
const canonical=rows=>[...rows].sort((a,b)=>a.id.localeCompare(b.id))
const ordered=rows=>[...rows].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id.localeCompare(a.id))
const sameObject=(a,b)=>a?.state==='ready'&&b?.state==='ready'&&a.content_type===b.content_type&&a.byte_size===b.byte_size&&isMigratedKey(a.storage_key)&&isMigratedKey(b.storage_key)
function records(content){
 if(!Array.isArray(content?.records))throw Error('Invalid private media catalog.')
 const entries=content.records
 if(entries.some(r=>!validRow(r))||new Set(entries.map(r=>r.id)).size!==entries.length)throw Error('Invalid private media catalog records.')
 const objects=new Map()
 for(const row of entries){
  const first=objects.get(row.storage_key)
  if(first&&!sameObject(first,row))throw Error('Conflicting private media object references.')
  objects.set(row.storage_key,row)
 }
 return entries
}
export function mediaCatalogFiles(files=creatorLayoutFiles()){
 const read=async()=>records((await files.read('catalog','all')).content)
 async function change(edit){
  for(let i=0;i<3;i++){
   const {revision,content}=await files.read('catalog','all')
   const rows=records(content).map(r=>({...r}))
   if(!edit(rows))return false
   const next={records:canonical(rows)}
   records(next)
   if(await files.save('catalog','all',revision,next))return true
  }
  throw Error('Concurrent media catalog update; no data was overwritten.')
 }
 const find=async(id)=> (await read()).find(r=>r.id===id)||null
 const readyMatch=(r,{id,area,name})=>r.id===id&&r.area===area&&r.display_name===name&&r.state==='ready'
 const videoMatch=(r,area,id,owner)=>r&&r.id===id&&r.area===area&&r.state==='ready'&&
  ['video/mp4','video/webm'].includes(r.content_type)&&(!owner||r.uploaded_by===owner)
 return {
  read,find,
  async ready(area){return ordered((await read()).filter(r=>r.state==='ready'&&(!area||r.area===area)))},
  async byName(area,name){return ordered((await read()).filter(r=>r.area===area&&r.state==='ready'&&r.display_name===name))[0]||null},
  // Verify the bytes before changing logical references. CAS protects concurrent edits.
  async consolidate(keepId,dropId,verify){
   const before=await read()
   const keep=before.find(r=>r.id===keepId),drop=before.find(r=>r.id===dropId)
   if(!sameObject(keep,drop)||keep.storage_key===drop.storage_key)return false
   if(!await verify(keep,drop))return false
   return change(rows=>{
    const a=rows.find(r=>r.id===keepId),b=rows.find(r=>r.id===dropId)
    if(!sameObject(a,b)||a.storage_key!==keep.storage_key||b.storage_key!==drop.storage_key||
      a.content_type!==keep.content_type||a.byte_size!==keep.byte_size)return false
    for(const row of rows)if(row.storage_key===drop.storage_key)row.storage_key=keep.storage_key
    return true
   })
  },
  // Add a destination-scoped record for an existing verified private object.
  // References share bytes; source permissions and source post IDs stay untouched.
  async link({source,targetArea,id,actor,createdAt}){
   if(!validRow(source)||source.state!=='ready'||!isMigratedKey(source.storage_key)||
      !AREAS.has(targetArea)||source.area===targetArea||!UUID.test(id)||!UUID.test(actor)||
      !Number.isFinite(Date.parse(createdAt)))return null
   let outcome=null
   const committed=await change(rows=>{
    outcome=null
    const current=rows.find(r=>r.id===source.id&&r.area===source.area&&r.display_name===source.display_name&&
     r.state==='ready'&&r.storage_key===source.storage_key&&r.content_type===source.content_type&&r.byte_size===source.byte_size)
    if(!current)return false
    const existing=rows.find(r=>r.area===targetArea&&r.storage_key===current.storage_key&&r.state==='ready')
    if(existing){outcome={id:existing.id,reused:true};return false}
    if(rows.some(r=>r.id===id||(r.area===targetArea&&r.display_name===current.display_name)))return false
    const preview=['video/mp4','video/webm'].includes(current.content_type)&&rows.find(r=>r.storage_key===current.storage_key&&r.state==='ready'&&r.has_thumbnail)
    const row={id,area:targetArea,storage_key:current.storage_key,display_name:current.display_name,
     content_type:current.content_type,byte_size:current.byte_size,uploaded_by:actor,state:'ready',
     created_at:createdAt,collection_override:current.collection_override,has_thumbnail:Boolean(preview)}
    if(preview)row.preview_id=preview.preview_id||preview.id
    rows.push(row)
    outcome={id,reused:false}
    return true
   })
   return committed||outcome?.reused?outcome:null
  },
  async reserve(row){
   return change(rows=>{
    if(rows.some(r=>r.id===row.id||r.storage_key===row.storage_key))return false
    rows.push({...row});return true
   })
  },
  async finish(id,actor){
   return change(rows=>{
    const row=rows.find(r=>r.id===id&&r.uploaded_by===actor&&r.state==='pending')
    if(!row)return false
    row.state='ready';return true
   })
  },
  async move(args){
   return change(rows=>{
    const row=rows.find(r=>readyMatch(r,args));if(!row)return false
    row.collection_override=args.collection;return true
   })
  },
  async remove(args){
   return change(rows=>{
    const index=rows.findIndex(r=>readyMatch(r,args));if(index<0)return false
    rows.splice(index,1);return true
   })
  },
  async preview(id){
   const row=await find(id)
   if(!row||!row.has_thumbnail||!videoMatch(row,row.area,id,null))return null
   const entry=await files.read('preview',row.preview_id||id)
   const raw=Buffer.from(entry.content.webp,'base64')
   if(!validThumbnail(raw))throw Error('Invalid private media preview.')
   return raw
  },
  async savePreview({area,id,bytes,pairedOwnerId=null}){
   if(!validThumbnail(bytes))return false
   const row=await find(id)
   if(!videoMatch(row,area,id,pairedOwnerId)||row.has_thumbnail)return false
   await files.seed('preview',id,{revision:0,content:{webp:bytes.toString('base64')}})
   return change(rows=>{
    const current=rows.find(r=>r.id===id)
    if(!videoMatch(current,area,id,pairedOwnerId)||current.has_thumbnail)return false
    current.has_thumbnail=true
    // Reuse one preview across linked records, even after the source listing is removed.
    for(const sibling of rows)if(sibling.id!==id&&sibling.state==='ready'&&sibling.storage_key===current.storage_key&&!sibling.has_thumbnail){
     sibling.has_thumbnail=true;sibling.preview_id=id
    }
    return true
   })
  },
  async seed(source){
   const rows=source.map(({thumbnail_webp_base64,...row})=>({
    id:row.id,area:row.area,state:row.state,byte_size:Number(row.byte_size),
    created_at:new Date(row.created_at).toISOString(),storage_key:row.storage_key,uploaded_by:row.uploaded_by,
    content_type:row.content_type,display_name:row.display_name,collection_override:row.collection_override,
    has_thumbnail:thumbnail_webp_base64!==null&&thumbnail_webp_base64!==undefined
   }))
   records({records:rows})
   for(const row of source)if(row.thumbnail_webp_base64){
    const bytes=Buffer.from(row.thumbnail_webp_base64,'base64')
    if(!validThumbnail(bytes))throw Error('Source preview failed validation.')
    await files.seed('preview',row.id,{revision:0,content:{webp:bytes.toString('base64')}})
   }
   return files.seed('catalog','all',{revision:0,content:{records:canonical(rows)}})
  }
 }
}
