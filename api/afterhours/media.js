import { currentAccount, databaseNotConfigured } from '../../lib/auth-db.js'
import { canManageCreators } from '../../lib/creator-admin.js'
import { validAccountId, validArea } from '../../lib/afterhours-access.js'
import {hasCreatorAccess} from '../../lib/creator-subscriptions.js'
import { listPrivateMedia, privateMediaDownload, privateMediaByName, signedPrivateMediaUrl, readVideoThumbnail } from '../../lib/afterhours-media.js'
import { hasContentUnlock, ownedContent } from '../../lib/pny-content.js'
import { parseMediaPage, nextMediaPage } from '../../lib/media-paging.js'

export function createMediaHandler({authenticate=currentAccount,manages=canManageCreators,granted=hasCreatorAccess,unlocked=hasContentUnlock,download=privateMediaDownload,thumbnail=readVideoThumbnail,sign=signedPrivateMediaUrl}={}){
 return async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'GET only.' })
  }
  const mediaId = req.query?.id
  const still=req.query?.thumbnail
  if(still!==undefined&&(still!=='1'||!validAccountId(mediaId)))return res.status(400).json({error:'Invalid thumbnail request.'})
  const name = req.query?.name
  const area = validArea(req.query?.area)
  const page = parseMediaPage(req.query?.page)
  if (page === null || (req.query?.page != null && (mediaId != null || name != null))) {
    return res.status(400).json({ error: 'Invalid media page.' })
  }
  if ((mediaId != null && (name != null || !validAccountId(mediaId))) ||
      (name != null && (!area || typeof name !== 'string' || name.length < 1 || name.length > 180)) ||
      (mediaId == null && !area)) {
    return res.status(400).json({ error: 'Invalid media request.' })
  }

  try {
    const account = await authenticate(req)
    if (!account) return res.status(401).json({ error: 'Messenger login required.' })

    const manager = await manages(account, process.env)
    if (mediaId) {
      const item = await download(mediaId)
      if (!item) return res.status(404).json({ error: 'Media not found.' })
      const allowed = manager || await granted(account.id, item.area)
      if (!allowed || (item.pny_price > 0 && !manager && !await unlocked(account.id,item.id))) return res.status(404).json({ error: 'Media not found.' })
      if(still==='1'){
        const bytes=await thumbnail(item.id)
        if(!bytes)return res.status(404).json({error:'Thumbnail not found.'})
        res.setHeader('Content-Type','image/webp')
        res.setHeader('Content-Length',String(bytes.length))
        res.statusCode=200
        return res.end(bytes)
      }
      res.statusCode = 302
      res.setHeader('Location', await sign(item))
      return res.end()
    }

    const allowed = manager || await granted(account.id, area)
    if (!allowed) return res.status(403).json({ error: 'Owner approval required.' })
    if (name != null) {
      const item = await privateMediaByName(area, name)
      if (!item || (item.pny_price > 0 && !manager && !await unlocked(account.id,item.id))) return res.status(404).json({ error: 'Media not found.' })
      res.statusCode = 302
      res.setHeader('Location', await sign(item))
      return res.end()
    }
    let media = await listPrivateMedia(area, page)
    if (media.some(item=>item.pnyPrice>0)) {
      const owned = manager ? null : await ownedContent(account.id)
      media = media.map(item=>item.pnyPrice>0?{...item,unlocked:manager || owned.has(item.id)}:item)
    }
    return res.status(200).json({ area, media, nextPage: nextMediaPage(page, media.length) })
  } catch (error) {
    if (databaseNotConfigured(error) || error?.code === 'STORAGE_NOT_CONFIGURED') {
      return res.status(503).json({ error: 'Private media service unavailable.' })
    }
    console.error('after hours media access failed', error)
    return res.status(503).json({ error: 'Private media service unavailable.' })
  }
}
}
export default createMediaHandler()
