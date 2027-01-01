import { mediaDiagnostic, mediaStage } from '../../lib/afterhours-media-diagnostics.js'
import { currentAccount, sameOrigin } from '../../lib/auth-db.js'
import { isOwner } from '../../lib/penny-owner.js'
import { canManageCreators } from '../../lib/creator-admin.js'
import { validArea, validAccountId } from '../../lib/afterhours-access.js'
import { validCollectionLabel } from '../../src/afterhours/mediaCollections.js'
import { decodeVideoThumbnail } from '../../lib/video-thumbnail.js'
import { decodeRelayBytes } from '../../lib/afterhours-upload-bytes.js'
import { finishPrivateUpload, startPrivateUpload, privateMediaByName, validMediaSize, validMediaType, privateMediaAvailable, privateUploadProvider, privateStorageProvider, privateUploadLimit, saveVideoThumbnail } from '../../lib/afterhours-media.js'
import { issueUploadToken, ownerFromUploadToken, revokeOwnerUploadTokens } from '../../lib/afterhours-agent-token.js'

function bodyOf(req) {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) return req.body
  if (typeof req.body !== 'string' || !req.body.trim()) return null
  try { return JSON.parse(req.body) } catch { return null }
}

function validName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 180
    && !name.includes('/') && !name.includes('\\')
    && !/[\u0000-\u001f\u007f]/.test(name)
}

export function createMediaAdminHandler({authenticate=currentAccount,ownerCheck=isOwner,managerCheck=canManageCreators,paired=ownerFromUploadToken,linker=null}={}){
 return async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'POST only.' })
  }
  // A browser cannot call cross-origin. The paired local uploader sends
  // Authorization and no Origin; no login cookies or storage secrets leak.
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Origin check failed.' })
  let stage='session', authorized=false
  try {
    const browserAccount = await authenticate(req)
    const ownerBrowser = ownerCheck(browserAccount, process.env)
    const managerBrowser = ownerBrowser || Boolean(req.headers.origin && await managerCheck(browserAccount))
    const pairedAccount = managerBrowser ? null : await paired(req)
    if (!managerBrowser && !pairedAccount) {
      return res.status(browserAccount ? 403 : 401).json({
        error: browserAccount ? 'Owner only.' : 'Login or workstation pairing required.'
      })
    }
    authorized=true
    const body = bodyOf(req)
    if (!body || typeof body.action !== 'string') {
      return res.status(400).json({ error: 'Invalid JSON.' })
    }

    stage=body.action
    // Pairing and revocation always require the existing browser Owner
    // login. Scoped bearer credentials can NEVER mint more credentials.
    if (body.action === 'pair' || body.action === 'revoke-pairings') {
      if (!browserAccount) return res.status(401).json({ error: 'Login required.' })
      if (!ownerBrowser) return res.status(403).json({ error: 'Owner only.' })
      if (!req.headers.origin) return res.status(403).json({ error: 'Owner browser origin required.' })
      if (body.action === 'pair') {
        const pairing = await issueUploadToken(browserAccount.id)
        return res.status(201).json({ pairing })
      }
      const revoked = await revokeOwnerUploadTokens(browserAccount.id)
      return res.status(200).json({ revoked })
    }

    // Owner only: verify and consolidate identical private originals. No object deletion.
    if(body.action==='compact-candidates'||body.action==='compact-verify'){
      if(!ownerBrowser||!req.headers.origin)return res.status(403).json({error:'Owner browser required.'})
      const {mediaFilesEnabled}=await import('../../lib/media-catalog-mode.js')
      if(!mediaFilesEnabled())return res.status(409).json({error:'Private JSON catalog required.'})
      const {mediaCatalogFiles}=await import('../../lib/media-catalog-files.js')
      const {duplicateCandidates,identicalPrivateObjects}=await import('../../lib/private-media-compaction.js')
      const catalog=mediaCatalogFiles()
      if(body.action==='compact-candidates')return res.status(200).json({candidates:duplicateCandidates(await catalog.read())})
      if(!validAccountId(body.keepId)||!validAccountId(body.dropId)||body.keepId===body.dropId)
        return res.status(400).json({error:'Invalid duplicate pair.'})
      const compacted=await catalog.consolidate(body.keepId,body.dropId,identicalPrivateObjects)
      return res.status(200).json({compacted})
    }

    // Existing Owner UI still uses its cookie. Automated local uploads
    // use a narrowly scoped 90-day credential valid ONLY in this API.
    const account = managerBrowser ? browserAccount : pairedAccount
    if (!managerBrowser && !ownerCheck(account, process.env)) return res.status(403).json({ error: 'Owner only.' })

    // Reusing an original grants destination-area access; only the Owner can do this.
    // Creator admins and upload-only pairings cannot expand private media access.
    if (body.action === 'link-existing') {
      if (!ownerBrowser || !req.headers.origin) return res.status(403).json({ error: 'Owner browser required.' })
      const area=validArea(body.area),targetArea=validArea(body.targetArea)
      if(!area||!targetArea||area===targetArea||!validAccountId(body.id)||!validName(body.name))
        return res.status(400).json({error:'Invalid source or destination.'})
      const linkPrivateMedia = linker || (await import('../../lib/afterhours-media.js')).linkPrivateMedia
      const link=await linkPrivateMedia({area,targetArea,id:body.id,name:body.name,actor:browserAccount.id})
      return link?res.status(link.reused?200:201).json({ok:true,...link,area:targetArea}):
        res.status(409).json({error:'Private file unavailable, priced, or a destination filename already exists.'})
    }

    // Gallery moves require the Owner browser, never a workstation upload token.
    if (body.action === 'move') {
      if (!managerBrowser || !req.headers.origin) return res.status(403).json({ error: 'Owner browser required.' })
      const area = validArea(body.area)
      if (!area || !validAccountId(body.id) || !validName(body.name) || !validCollectionLabel(body.collection)) {
        return res.status(400).json({ error: 'Invalid media or gallery name.' })
      }
      const { movePrivateMedia } = await import('../../lib/afterhours-media.js')
      const moved = await movePrivateMedia({ area, id: body.id, name: body.name, collection: body.collection })
      return moved ? res.status(200).json({ ok: true, collection: body.collection }) : res.status(404).json({ error: 'Media not found.' })
    }

    // Removal is restricted to an authenticated Owner browser, not upload tokens.
    if (body.action === 'remove') {
      if (!managerBrowser || !req.headers.origin) return res.status(403).json({ error: 'Owner browser required.' })
      const area = validArea(body.area)
      if (!area || !validName(body.name) || typeof body.id !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id)) {
        return res.status(400).json({ error: 'Invalid removal target.' })
      }
      const { removePrivateMedia } = await import('../../lib/afterhours-media.js')
      const removed = await removePrivateMedia({ area, id: body.id, name: body.name })
      return removed ? res.status(200).json({ ok: true }) : res.status(404).json({ error: 'Media not found.' })
    }

    if (body.action === 'thumbnail') {
      // Browser sessions require same origin; paired tokens retain upload-only scope.
      if (managerBrowser && !req.headers.origin) return res.status(403).json({error:'Owner browser origin required.'})
      const bytes=decodeVideoThumbnail(body.base64,body.byteSize)
      if(!validArea(body.area)||!validAccountId(body.id)||!bytes)return res.status(400).json({error:'Invalid video thumbnail.'})
      const saved=await saveVideoThumbnail({area:body.area,id:body.id,bytes,pairedOwnerId:managerBrowser?null:account.id})
      return saved?res.status(200).json({ok:true}):res.status(409).json({error:'Video not found, not owned by uploader, or thumbnail already present.'})
    }
    if (body.action === 'check') {
      const area = validArea(body.area)
      if (!area || (body.name != null && !validName(body.name))) {
        return res.status(400).json({ error: 'Invalid media metadata.' })
      }
      const existing = body.name ? await mediaStage('catalog-check',()=>privateMediaByName(area, body.name,{includePrice:false})) : null
      const exists=await mediaStage('storage-verify',()=>privateMediaAvailable(existing))
      return res.status(200).json({
        ok: true, area, exists, type: existing?.content_type || null,
        ...(exists?{id:existing.id,byteSize:Number(existing.byte_size),hasThumbnail:existing.has_thumbnail===true}:{}),
        uploadProvider: privateUploadProvider(), maxBytes: privateUploadLimit(),
        storageProvider: existing ? privateStorageProvider(existing.storage_key) : null,
        restore: existing && !exists ? {type:existing.content_type,size:Number(existing.byte_size)} : null
      })
    }
    if (body.action === 'relay') {
      if (!managerBrowser || !req.headers.origin) return res.status(403).json({ error: 'Owner browser required.' })
      const area = validArea(body.area)
      const contentType = validMediaType(body.contentType)
      const bytes = decodeRelayBytes(body.base64, body.byteSize)
      if (!area || !contentType || !validName(body.name) || !bytes) {
        return res.status(400).json({ error: 'Invalid small-file upload.' })
      }
      const { relayPrivateUpload } = await import('../../lib/afterhours-media.js')
      const done = await relayPrivateUpload({ ownerId: account.id, area, name: body.name, type: contentType, bytes })
      return done ? res.status(200).json({ ok: true }) : res.status(409).json({ error: 'Upload not verified.' })
    }
    if (body.action === 'start') {
      const area = validArea(body.area)
      const contentType = validMediaType(body.contentType)
      if (!area || !contentType || !validMediaSize(body.byteSize) ||
          !validName(body.name)) {
        return res.status(400).json({ error: 'Invalid media metadata or file exceeds the configured '+Math.floor(privateUploadLimit()/1000000)+' MB limit.' })
      }
      const upload = await startPrivateUpload({
        ownerId: account.id, area, name: body.name,
        type: contentType, size: body.byteSize, newVersion: body.newVersion === true,
      })
      if(!upload)return res.status(409).json({error:'Existing file differs from the saved media record or is already present. Use the original file or a new filename.'})
      return res.status(201).json({ upload })
    }
    if (body.action === 'finish') {
      const done = await finishPrivateUpload(account.id, body.id)
      return done
        ? res.status(200).json({ ok: true })
        : res.status(409).json({ error: 'Upload not found or not verified.' })
    }
    return res.status(400).json({ error: 'Unknown media action.' })
  } catch (error) {
    const diagnostic=mediaDiagnostic(error,stage)
    console.error('after hours private upload failed',diagnostic.stage,diagnostic.reason)
    return res.status(503).json(authorized?diagnostic:{error:'Private media session service unavailable.'})
  }
}
}
export default createMediaAdminHandler()
