import { mediaCatalogFiles } from './media-catalog-files.js'
import { mediaFilesEnabled } from './media-catalog-mode.js'
import { pricesForArea,tombstoneMediaPrice } from './pny-media-prices.js'
import { randomUUID } from 'node:crypto'
import { validThumbnail } from './video-thumbnail.js'
import { mediaStage } from './afterhours-media-diagnostics.js'
import { signedR2MediaUrl, requireOriginalMediaStorage } from './afterhours-r2-ticket.js'
import { r2MediaEnabled, usesR2Media, R2_UPLOAD_LIMIT, signedR2UploadUrl, r2MediaHead, matchesR2Metadata } from './afterhours-r2-upload.js'
import { MEDIA_PAGE_SIZE, MAX_MEDIA_PAGES } from './media-paging.js'
import { mediaStorageConfig, newObjectKey, uploadLimit, requireSafeMusicStorage, newUploadProvider, storageProviderForKey } from './media-storage-routing.js'
import { databaseSql, partyDatabaseUrl } from './database-sql.js'
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { sanitizeAttachmentName } from './comms-storage.js'
import { validCollectionLabel } from '../src/afterhours/mediaCollections.js'
import { ensureAfterHoursSchema, validAccountId, validArea } from './afterhours-access.js'

const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'audio/mpeg'])
let schemaPromise
const storageClients = new Map()

function sqlClient() {
  if (!partyDatabaseUrl()) {
    const error = new Error('Database is not configured.')
    error.code = 'DATABASE_NOT_CONFIGURED'
    throw error
  }
  return databaseSql(partyDatabaseUrl())
}

function storage(key) {
  requireOriginalMediaStorage(key)
  const {provider,bucket,clientOptions}=mediaStorageConfig(key)
  if (!storageClients.has(provider)) storageClients.set(provider,new S3Client(clientOptions))
  return {client:storageClients.get(provider),bucket}
}

export function validMediaType(value) {
  return typeof value === 'string' && TYPES.has(value.toLowerCase()) ? value.toLowerCase() : ''
}

export const privateUploadProvider = () => r2MediaEnabled() ? 'r2' : newUploadProvider()
export const privateStorageProvider = key => usesR2Media(key) ? 'r2' : storageProviderForKey(key)
export const privateUploadLimit = () => r2MediaEnabled() ? R2_UPLOAD_LIMIT : uploadLimit()
export function validMediaSize(value) {
  return Number.isSafeInteger(value) && value >= 1 && value <= privateUploadLimit()
}
const privateKey = args => r2MediaEnabled() ? 'afterhours-v2/'+args.area+'/'+args.id : newObjectKey(args)
const requireUploadStorage = type => { if(!r2MediaEnabled())requireSafeMusicStorage(type) }

export async function privateMediaAvailable(row) {
  if(!row)return false
  if(!usesR2Media(row.storage_key))return true
  const head=await r2MediaHead(row)
  if(!head)return false
  if(!matchesR2Metadata(row,head))throw new Error('Existing object metadata does not match catalog.')
  return true
}

export async function ensureMediaSchema() {
  if(mediaFilesEnabled())return
  await ensureAfterHoursSchema()
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const sql = sqlClient()
      await sql`
        CREATE TABLE IF NOT EXISTS wildcard_afterhours_media (
          id uuid PRIMARY KEY,
          area varchar(16) NOT NULL CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn')),
          storage_key text NOT NULL UNIQUE,
          display_name varchar(180) NOT NULL,
          content_type varchar(80) NOT NULL,
          byte_size bigint NOT NULL,
          uploaded_by uuid NOT NULL REFERENCES wildcard_accounts(id),
          state varchar(12) NOT NULL DEFAULT 'pending'
            CHECK (state IN ('pending','ready')),
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `
      await sql`
        ALTER TABLE wildcard_afterhours_media
        ADD COLUMN IF NOT EXISTS thumbnail_webp bytea,
        ADD COLUMN IF NOT EXISTS collection_override varchar(48),
        ADD COLUMN IF NOT EXISTS pny_price integer NOT NULL DEFAULT 0 CHECK (pny_price >= 0 AND pny_price <= 1000000)
      `
      await sql`
        CREATE INDEX IF NOT EXISTS wildcard_afterhours_media_area_idx
        ON wildcard_afterhours_media (area, state, created_at DESC)
      `
    })().catch(error => { schemaPromise = null; throw error })
  }
  return schemaPromise
}

export async function startPrivateUpload({ ownerId, area, name, type, size, newVersion = false }) {
  const actor = validAccountId(ownerId)
  const requested = validArea(area)
  const mime = validMediaType(type)
  if (!actor || !requested || !mime || !validMediaSize(size)) return null
  await mediaStage('storage-config',()=>requireUploadStorage(mime))
  await mediaStage('catalog-schema',()=>ensureMediaSchema())
  const safeName = sanitizeAttachmentName(name)
  if(r2MediaEnabled() && !newVersion){
    const existing=await mediaStage('catalog-check',()=>privateMediaByName(requested,safeName,{includePrice:false}))
    if(existing && usesR2Media(existing.storage_key)){
      // Restore a missing original in place; never overwrite a present object.
      if(await mediaStage('storage-verify',()=>privateMediaAvailable(existing)))return null
      if(existing.content_type!==mime || Number(existing.byte_size)!==size)return null
      // A shared original can only be restored from its verified backup.
      if(mediaFilesEnabled()&&(await mediaCatalogFiles().read()).filter(r=>r.storage_key===existing.storage_key).length>1)throw Error('Shared original missing; restore the verified backup.')
      const uploadUrl=await mediaStage('storage-sign',()=>signedR2UploadUrl(existing))
      return {id:existing.id,uploadUrl,expiresIn:900,contentType:mime}
    }
  }
  const id = randomUUID()
  const key = privateKey({area:requested,id,name:safeName})
  let uploadUrl
  if(usesR2Media(key)){
    uploadUrl=await mediaStage('storage-sign',()=>signedR2UploadUrl({storage_key:key,content_type:mime,byte_size:size}))
  }else{
    const { client, bucket } = await mediaStage('storage-config',()=>storage(key))
    uploadUrl = await mediaStage('storage-sign',()=>getSignedUrl(client,
      new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: mime }),
      { expiresIn: 900, signableHeaders: new Set(['content-type']) }))
  }

  if(mediaFilesEnabled()){
    if(!usesR2Media(key))throw Error('File catalog requires private R2 storage.')
    const row={id,area:requested,storage_key:key,display_name:safeName,content_type:mime,byte_size:size,uploaded_by:actor,state:'pending',created_at:new Date().toISOString(),collection_override:null,has_thumbnail:false}
    if(!await mediaStage('catalog-reserve',()=>mediaCatalogFiles().reserve(row)))return null
    return {id,uploadUrl,expiresIn:900,contentType:mime}
  }
  const sql = sqlClient()
  await mediaStage('catalog-reserve',()=>sql`
    INSERT INTO wildcard_afterhours_media
      (id, area, storage_key, display_name, content_type, byte_size, uploaded_by)
    VALUES
      (${id}::uuid, ${requested}, ${key}, ${safeName}, ${mime}, ${size}, ${actor}::uuid)
  `)
  return { id, uploadUrl, expiresIn: 900, contentType: mime }
}

export async function finishPrivateUpload(ownerId, mediaId) {
  const actor = validAccountId(ownerId)
  const id = validAccountId(mediaId)
  if (!actor || !id) return false
  await mediaStage('catalog-schema',()=>ensureMediaSchema())
  const sql = mediaFilesEnabled()?null:sqlClient()
  const candidate=mediaFilesEnabled()?await mediaStage('catalog-pending',()=>mediaCatalogFiles().find(id)):null
  const [row] = mediaFilesEnabled()?[candidate&&((candidate.state==='pending'&&candidate.uploaded_by===actor)||(candidate.state==='ready'&&usesR2Media(candidate.storage_key)))?candidate:null]:await mediaStage('catalog-pending',()=>sql`
    SELECT id, storage_key, content_type, byte_size, state
    FROM wildcard_afterhours_media
    WHERE id = ${id}::uuid AND ((uploaded_by = ${actor}::uuid AND state = 'pending')
      OR (state = 'ready' AND ${r2MediaEnabled()} AND storage_key LIKE 'afterhours-v2/%'))
    LIMIT 1
  `)
  if (!row) return false
  let head
  if(usesR2Media(row.storage_key)){
    head=await mediaStage('storage-verify',()=>r2MediaHead(row))
    if(!head)return false
  }else{
    const { client, bucket } = await mediaStage('storage-config',()=>storage(row.storage_key))
    head = await mediaStage('storage-verify',()=>client.send(new HeadObjectCommand({ Bucket: bucket, Key: row.storage_key })))
  }
  if (Number(head.ContentLength) !== Number(row.byte_size) ||
      String(head.ContentType || '').toLowerCase() !== row.content_type) {
    return false
  }
  if(row.state==='ready')return usesR2Media(row.storage_key)
  if(mediaFilesEnabled())return mediaStage('catalog-finalize',()=>mediaCatalogFiles().finish(id,actor))
  const updated = await mediaStage('catalog-finalize',()=>sql`
    UPDATE wildcard_afterhours_media SET state = 'ready'
    WHERE id = ${id}::uuid AND uploaded_by = ${actor}::uuid AND state = 'pending'
    RETURNING id
  `)
  return updated.length === 1
}

// The Owner browser can relay small files through this same-origin service.
// Never overwrite a ready object or reuse an outstanding signed PUT key.
export async function relayPrivateUpload({ ownerId, area, name, type, bytes }) {
  const actor = validAccountId(ownerId)
  const requested = validArea(area)
  const mime = validMediaType(type)
  if (!actor || !requested || !mime || !Buffer.isBuffer(bytes) ||
      bytes.length < 1 || bytes.length > 2 * 1024 * 1024 ||
      sanitizeAttachmentName(name) !== name) return false
  await mediaStage('storage-config',()=>requireUploadStorage(mime))
  await mediaStage('catalog-schema',()=>ensureMediaSchema())
  const existing=await mediaStage('catalog-check',()=>privateMediaByName(requested,name,{includePrice:false}))
  if (existing && await mediaStage('storage-verify',()=>privateMediaAvailable(existing))) return true
  if(r2MediaEnabled()){
    const ticket=await startPrivateUpload({ownerId:actor,area:requested,name,type:mime,size:bytes.length})
    if(!ticket)return false
    const response=await mediaStage('storage-write',()=>fetch(ticket.uploadUrl,{method:'PUT',headers:{'Content-Type':mime},body:bytes,redirect:'error',signal:AbortSignal.timeout(45000)}))
    await response.body?.cancel()
    if(!response.ok && response.status!==409)return false
    return finishPrivateUpload(actor,ticket.id)
  }
  if(mediaFilesEnabled())throw Error('File catalog requires private R2 storage.')
  const sql=sqlClient()
  // Use a fresh object key for the relay, so an older signed PUT can never
  // replace an object finalized through the relay.
  const id = randomUUID()
  const key = newObjectKey({area:requested,id,name})
  const { client, bucket } = await mediaStage('storage-config',()=>storage(key))
  await mediaStage('catalog-reserve',()=>sql`
    INSERT INTO wildcard_afterhours_media
      (id, area, storage_key, display_name, content_type, byte_size, uploaded_by)
    VALUES (${id}::uuid, ${requested}, ${key}, ${name}, ${mime}, ${bytes.length}, ${actor}::uuid)
  `)
  await mediaStage('storage-write',()=>client.send(new PutObjectCommand({
    Bucket: bucket, Key: key, ContentType: mime, Body: bytes, ContentLength: bytes.length,
  })))
  return finishPrivateUpload(actor, id)
}

export async function listPrivateMedia(area, page = 0,{includePrice=true}={}) {
  const requested = validArea(area)
  if (!requested) return []
  if (!Number.isSafeInteger(page) || page < 0 || page >= MAX_MEDIA_PAGES) throw new RangeError('Invalid media page.')
  await ensureMediaSchema()
  const sql = mediaFilesEnabled()?null:sqlClient()
  const prices=mediaFilesEnabled()&&includePrice?await pricesForArea(requested):{}
  const rows = mediaFilesEnabled()?(await mediaCatalogFiles().ready(requested)).filter(r=>prices[r.id]!==-1).slice(page*MEDIA_PAGE_SIZE,(page+1)*MEDIA_PAGE_SIZE).map(r=>({...r,pny_price:Math.max(0,prices[r.id]||0)})):await sql`
    SELECT id, display_name, content_type, byte_size, collection_override, pny_price, thumbnail_webp IS NOT NULL AS has_thumbnail
    FROM wildcard_afterhours_media
    WHERE area = ${requested} AND state = 'ready'
    ORDER BY created_at DESC, id DESC
    LIMIT ${MEDIA_PAGE_SIZE} OFFSET ${page * MEDIA_PAGE_SIZE}
  `
  return rows.map(row => ({
    id: row.id, name: row.display_name,
    type: row.content_type, size: Number(row.byte_size), collection: row.collection_override,
    ...(row.pny_price > 0 ? { pnyPrice: row.pny_price } : {}),
    ...(row.has_thumbnail ? { hasThumbnail: true } : {}),
  }))
}

// Editor and content-validation operations need all existing media IDs,
// not merely the first catalog page. Keep database reads in bounded batches.
export async function listAllPrivateMedia(area, getPage = listPrivateMedia,options={}) {
  const results = []
  const seen = new Set()
  for (let page = 0; page < MAX_MEDIA_PAGES; page++) {
    const media = await getPage(area, page,options)
    for (const item of media) {
      if (!seen.has(item.id)) { seen.add(item.id); results.push(item) }
    }
    if (media.length < MEDIA_PAGE_SIZE) return results
  }
  throw new RangeError('Media catalog exceeds the supported page limit.')
}

export async function privateMediaDownload(mediaId) {
  const id = validAccountId(mediaId)
  if (!id) return null
  await ensureMediaSchema()
  if(mediaFilesEnabled()){
    const row=await mediaCatalogFiles().find(id)
    if(row?.state!=='ready')return null
    const prices=await pricesForArea(row.area)
    if(prices[id]===-1)return null
    return {...row,pny_price:prices[id]||0}
  }
  const sql = sqlClient()
  const [row] = await sql`
    SELECT id, area, storage_key, display_name, content_type, byte_size, pny_price, thumbnail_webp IS NOT NULL AS has_thumbnail
    FROM wildcard_afterhours_media
    WHERE id = ${id}::uuid AND state = 'ready' LIMIT 1
  `
  if (!row) return null
  return row
}

export async function privateMediaByName(area, name,{includePrice=true}={}) {
  const requested = validArea(area)
  if (!requested || typeof name !== 'string' || name.length > 180 ||
      name.includes('/') || name.includes('\\') ||
      sanitizeAttachmentName(name) !== name) return null
  await ensureMediaSchema()
  if(mediaFilesEnabled()){
    const row=await mediaCatalogFiles().byName(requested,name)
    if(!row||!includePrice)return row
    const prices=await pricesForArea(requested)
    if(prices[row.id]===-1)return null
    return {...row,pny_price:prices[row.id]||0}
  }
  const sql = sqlClient()
  const [row] = await sql`
    SELECT id, area, storage_key, display_name, content_type, byte_size, pny_price, thumbnail_webp IS NOT NULL AS has_thumbnail
    FROM wildcard_afterhours_media
    WHERE area = ${requested} AND display_name = ${name} AND state = 'ready'
    ORDER BY created_at DESC
    LIMIT 1
  `
  return row || null
}

// A paired uploader can only attach a still to its own uploaded file. Creator
// managers may backfill existing catalog videos through their browser session.
export async function saveVideoThumbnail({area,id,bytes,pairedOwnerId=null}){
 const requested=validArea(area),mediaId=validAccountId(id)
 if(!requested||!mediaId||!validThumbnail(bytes)||(pairedOwnerId!==null&&!validAccountId(pairedOwnerId)))return false
 await ensureMediaSchema()
 if(mediaFilesEnabled())return mediaCatalogFiles().savePreview({area:requested,id:mediaId,bytes,pairedOwnerId})
 const sql=sqlClient()
 const rows=await sql`UPDATE wildcard_afterhours_media
  SET thumbnail_webp=decode(${bytes.toString('base64')},'base64')
  WHERE id=${mediaId}::uuid AND area=${requested} AND state='ready'
    AND content_type IN ('video/mp4','video/webm')
    AND (${pairedOwnerId}::uuid IS NULL OR uploaded_by=${pairedOwnerId}::uuid)
    AND thumbnail_webp IS NULL
  RETURNING id`
 return rows.length===1
}
export async function readVideoThumbnail(id){
 const mediaId=validAccountId(id)
 if(!mediaId)return null
 await ensureMediaSchema()
 if(mediaFilesEnabled())return mediaCatalogFiles().preview(mediaId)
 const sql=sqlClient()
 const [row]=await sql`SELECT encode(thumbnail_webp,'base64') AS thumbnail FROM wildcard_afterhours_media
  WHERE id=${mediaId}::uuid AND state='ready' AND content_type IN ('video/mp4','video/webm') AND thumbnail_webp IS NOT NULL`
 return row?Buffer.from(row.thumbnail,'base64'):null
}

export async function signedPrivateMediaUrl(row) {
  const restoredUrl = await signedR2MediaUrl(row)
  if (restoredUrl) return restoredUrl
  const { client, bucket } = storage(row.storage_key)
  const command = new GetObjectCommand({
    Bucket: bucket, Key: row.storage_key,
    ResponseContentType: row.content_type,
    ResponseContentDisposition: "inline; filename*=UTF-8''" + encodeURIComponent(row.display_name),
    ResponseCacheControl: 'private, no-store',
  })
  // Video players may request additional byte ranges after playback begins.
  // New requests still require an active Messenger session and area grant.
  const expiresIn = /^(video|audio)\//.test(row.content_type || '') ? 900 : 120
  return getSignedUrl(client, command, { expiresIn })
}

 // Remove the exact catalog record. Retain the private object for recovery;
 // without a ready record the media endpoint cannot issue new signed URLs.
export async function removePrivateMedia({ area, id, name }) {
  const requested = validArea(area)
  const mediaId = validAccountId(id)
  if (!requested || !mediaId || typeof name !== 'string' || !name) return false
  await ensureMediaSchema()
  if(mediaFilesEnabled()){
   const catalog=mediaCatalogFiles(),row=await catalog.find(mediaId)
   if(!row||row.area!==requested||row.display_name!==name||row.state!=='ready')return false
   // Tombstone the wallet price before removing a file listing; no new
   // purchases can commit during removal, and no private original is deleted.
   if(!await tombstoneMediaPrice(requested,mediaId))throw Error('Price ledger unavailable.')
   return catalog.remove({area:requested,id:mediaId,name})
  }
  const sql = sqlClient()
  const rows = await sql`
    DELETE FROM wildcard_afterhours_media
    WHERE id = ${mediaId}::uuid AND area = ${requested}
      AND display_name = ${name} AND state = 'ready'
    RETURNING id
  `
  return rows.length === 1
}

// Owner-authorized reuse of verified, unpriced private media. No bytes are copied.
export async function linkPrivateMedia({area,id,name,targetArea,actor},{filesEnabled=mediaFilesEnabled,download=privateMediaDownload,available=privateMediaAvailable,catalog=mediaCatalogFiles}={}){
 const requested=validArea(area),destination=validArea(targetArea),mediaId=validAccountId(id),owner=validAccountId(actor)
 if(!filesEnabled()||!requested||!destination||requested===destination||!mediaId||!owner||
    typeof name!=='string'||!name)return null
 const source=await download(mediaId)
 if(!source||source.area!==requested||source.display_name!==name||source.pny_price!==0)return null
 if(!await available(source))return null
 return catalog().link({source,targetArea:destination,id:randomUUID(),actor:owner,createdAt:new Date().toISOString()})
}

 // Move only the gallery assignment; existing file names, IDs and object keys stay intact.
export async function movePrivateMedia({ area, id, name, collection }) {
  const requested = validArea(area)
  const mediaId = validAccountId(id)
  if (!requested || !mediaId || typeof name !== 'string' || !name || !validCollectionLabel(collection)) return false
  await ensureMediaSchema()
  if(mediaFilesEnabled())return mediaCatalogFiles().move({area:requested,id:mediaId,name,collection})
  const sql = sqlClient()
  const rows = await sql`
    UPDATE wildcard_afterhours_media
    SET collection_override = ${collection}
    WHERE id = ${mediaId}::uuid AND area = ${requested}
      AND display_name = ${name} AND state = 'ready'
    RETURNING id
  `
  return rows.length === 1
}


