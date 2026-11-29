import {engagementDatabase,setEngagement,validPostId,REACTIONS} from '../lib/post-engagement.js'
import {
  createPost,
  databaseNotConfigured,
  deletePost,
  listPosts,
  normalizeOwnerToken,
  updatePost,
} from '../lib/social-db.js'
import { currentAccount, sameOrigin } from '../lib/auth-db.js'

const WINDOW_MS = 5 * 60 * 1000
const MAX_WRITES = 20
const writeBuckets = new Map()

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim()
  return req.socket?.remoteAddress || 'unknown'
}

function allowWrite(ip) {
  const now = Date.now()
  const floor = now - WINDOW_MS
  const recent = (writeBuckets.get(ip) || []).filter((stamp) => stamp > floor)
  if (recent.length >= MAX_WRITES) {
    writeBuckets.set(ip, recent)
    return false
  }
  recent.push(now)
  writeBuckets.set(ip, recent)
  return true
}

function bodyOf(req) {
  if (req.body && typeof req.body === 'object') return req.body
  if (typeof req.body === 'string' && req.body.trim()) return JSON.parse(req.body)
  return {}
}

function textField(value, max) {
  if (typeof value !== 'string') return ''
  const text = value.trim()
  if (!text || text.length > max) return ''
  return text
}

function ownerFrom(req, body = {}) {
  return normalizeOwnerToken(
    body.ownerToken ||
    req.headers['x-wildcard-owner'] ||
    '',
  )
}

function fail(res, error) {
  if (databaseNotConfigured(error)) {
    return res.status(503).json({ error: 'Social persistence is staged but the database is not connected yet.' })
  }
  console.error('posts api error', error)
  return res.status(500).json({ error: 'The feed database refused that request.' })
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')

  try {
    const account = await currentAccount(req)

    if (req.method === 'GET') {
      const postId=req.query?.post
      const saved=req.query?.saved==='1'
      if(postId!==undefined&&!validPostId(postId))return res.status(400).json({error:'Invalid post link.'})
      if(saved&&!account)return res.status(401).json({error:'Sign in to see saved posts.'})
      const posts = await listPosts({
        postId:postId||null,saved,
        ownerToken: ownerFrom(req),
        accountId: account?.id || '',
      })
      if(postId&&!posts.length)return res.status(404).json({error:'Post unavailable.'})
      return res.status(200).json({ posts })
    }

    if (!['POST', 'PATCH', 'DELETE'].includes(req.method)) {
      res.setHeader('Allow', 'GET, POST, PATCH, DELETE')
      return res.status(405).json({ error: 'Method not allowed.' })
    }

    if (!sameOrigin(req)) {
      return res.status(403).json({ error: 'Origin check failed.' })
    }

    if (!allowWrite(clientIp(req))) {
      return res.status(429).json({ error: 'The feed is moving too fast from this connection. Try again shortly.' })
    }

    const body = bodyOf(req)
    const ownerToken = ownerFrom(req, body)

    if(req.method==='POST'&&body.action!==undefined){
      if(!account)return res.status(401).json({error:'Sign in to react or save posts.'})
      if(!req.headers.origin)return res.status(403).json({error:'Origin required.'})
      if(!validPostId(body.id)||!(body.action==='reaction'&&(body.value===null||REACTIONS.includes(body.value))||body.action==='saved'&&typeof body.value==='boolean'))return res.status(400).json({error:'Invalid engagement.'})
      const changed=await setEngagement(engagementDatabase(),account.id,body.id,body.action,body.value)
      if(!changed)return res.status(404).json({error:'Post unavailable.'})
      const posts=await listPosts({accountId:account.id,postId:body.id})
      if(!posts.length)return res.status(404).json({error:'Post unavailable.'})
      return res.status(200).json({post:posts[0]})
    }
    if (req.method === 'POST') {
      const text = textField(body.body, 2000)
      if ((!ownerToken && !account) || !text) {
        return res.status(400).json({ error: 'A post needs text and a valid owner identity.' })
      }
      const post = await createPost({ ownerToken, account, body: text })
      return res.status(201).json({ post })
    }

    const id = typeof body.id === 'string' ? body.id : ''
    if (!id || (!ownerToken && !account)) {
      return res.status(400).json({ error: 'Post ID and owner identity are required.' })
    }

    if (req.method === 'PATCH') {
      const text = textField(body.body, 2000)
      if (!text) return res.status(400).json({ error: 'Post text is required.' })
      const post = await updatePost({
        id,
        ownerToken,
        accountId: account?.id || '',
        body: text,
      })
      if (!post) return res.status(403).json({ error: 'That post is not owned by this account or browser.' })
      return res.status(200).json({ post })
    }

    const deleted = await deletePost({
      id,
      ownerToken,
      accountId: account?.id || '',
    })
    if (!deleted) return res.status(403).json({ error: 'That post is not owned by this account or browser.' })
    return res.status(200).json({ deleted: true })
  } catch (error) {
    return fail(res, error)
  }
}
