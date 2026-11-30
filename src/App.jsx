import LinkedText from './profiles/LinkedText.jsx'
import {threadComments} from './profiles/discovery-model.js'
import OwnerControlLink from './profiles/OwnerControlLink.jsx'
import {StillMediaContext,useStillMedia,initialStillMedia} from './components/party-media-policy.jsx'
import ReportButton from './profiles/ReportButton.jsx'
import { POLL } from './comms/poll-policy.js'
import { PostEngagement } from './profiles/PostEngagement.jsx'
import PennyThoughtBubble from './components/PennyThoughtBubble.jsx'
import PennyPixelAvatar from './components/PennyPixelAvatar.jsx'
import PennyActiveAvatar from './components/PennyActiveAvatar.jsx'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'

const navItems = [
  { id: 'feed', label: 'FEED', icon: '♠' },
  { id: 'profile', label: 'PROFILE', icon: '♟' },
  { id: 'wards', label: 'WARDS', icon: '◇' },
  { id: 'comms', label: 'COMMS', icon: '✉' },
  { id: 'rooms', label: 'ROOMS', icon: '◉' },
]

const CommsPanel = lazy(() => import('./comms/CommsPanel.jsx'))
const AccountSettings=lazy(()=>import('./profiles/AccountSettings.jsx'))
const PartyEvents=lazy(()=>import('./profiles/PartyEvents.jsx'))
const PartySearch=lazy(()=>import('./profiles/PartySearch.jsx'))
const PartyPhotos=lazy(()=>import('./profiles/PartyPhotos.jsx'))
const PartyWards=lazy(()=>import('./profiles/PartyWards.jsx'))
const NotificationInbox=lazy(()=>import('./profiles/NotificationInbox.jsx'))
const RestrictedFeed=lazy(()=>import('./profiles/RestrictedFeed.jsx'))
const PartyProfiles=lazy(()=>import('./profiles/PartyProfiles.jsx'))
const PartyControl=lazy(()=>import('./profiles/PartyControl.jsx'))
function DeferredSection({children}){return <Suspense fallback={<section className="panel feed-state" role="status">Opening section…</section>}>{children}</Suspense>}

function pennySmsHref() {
  const appleMobile = typeof navigator !== 'undefined' && (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
  const body = encodeURIComponent('Hi Penny! I found you through WildCard Party and wanted to say hello.')
  return 'sms:+14029150789' + (appleMobile ? '&' : '?') + 'body=' + body
}


function SmartVideo({
  src,
  poster = '',
  className = '',
  priority = false,
  deferMs = 0,
  decorative = false,
  label = 'Animated media',
}) {
  const stillMedia=useStillMedia()
  const shellRef = useRef(null)
  const videoRef = useRef(null)
  const [mediaAllowed, setMediaAllowed] = useState(false)
  const [shouldLoad, setShouldLoad] = useState(false)

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const watchLike = window.matchMedia('(max-width: 480px) and (max-height: 480px)')

    const syncMediaPolicy = () => {
      const saveData = Boolean(navigator.connection?.saveData)
      setMediaAllowed(!stillMedia && !document.hidden && !reducedMotion.matches && !watchLike.matches && !saveData)
    }

    syncMediaPolicy()
    document.addEventListener('visibilitychange',syncMediaPolicy)
    navigator.connection?.addEventListener?.('change',syncMediaPolicy)
    reducedMotion.addEventListener?.('change', syncMediaPolicy)
    watchLike.addEventListener?.('change', syncMediaPolicy)

    return () => {
      document.removeEventListener('visibilitychange',syncMediaPolicy)
      navigator.connection?.removeEventListener?.('change',syncMediaPolicy)
      reducedMotion.removeEventListener?.('change', syncMediaPolicy)
      watchLike.removeEventListener?.('change', syncMediaPolicy)
    }
  }, [stillMedia])

  useEffect(() => {
    if (!mediaAllowed || stillMedia) {
      setShouldLoad(false)
      return undefined
    }

    if (priority) {
      setShouldLoad(true)
      return undefined
    }

    const node = shellRef.current
    if (!node) return undefined

    if(typeof IntersectionObserver==='undefined')return undefined
    let timer
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        timer = window.setTimeout(() => setShouldLoad(true), deferMs)
        observer.disconnect()
      },
      { rootMargin: '24px 0px', threshold: 0.12 },
    )

    observer.observe(node)

    return () => {
      observer.disconnect()
      if (timer) window.clearTimeout(timer)
    }
  }, [deferMs, mediaAllowed, priority,stillMedia])

  useEffect(() => {
    if (!shouldLoad || !mediaAllowed) return undefined

    const node = shellRef.current
    const video = videoRef.current
    if (!node || !video || typeof IntersectionObserver==='undefined') return undefined

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          video.play().catch(() => {})
        } else {
          video.pause()
        }
      },
      { threshold: 0.05 },
    )

    observer.observe(node)
    return () => {observer.disconnect();video.pause()}
  }, [mediaAllowed, shouldLoad])

  return (
    <div ref={shellRef} className={`smart-video-shell ${className}`}>
      {!stillMedia && mediaAllowed && shouldLoad ? (
        <video
          ref={videoRef}
          autoPlay
          muted
          loop
          playsInline
          poster={poster}
          preload={priority ? 'metadata' : 'none'}
          disablePictureInPicture
          disableRemotePlayback
          aria-hidden={decorative ? 'true' : undefined}
          aria-label={decorative ? undefined : label}
        >
          <source src={src} type="video/webm" />
        </video>
      ) : poster ? (
        <video
          muted
          playsInline
          preload="none"
          poster={poster}
          disablePictureInPicture
          disableRemotePlayback
          aria-hidden={decorative ? 'true' : undefined}
          aria-label={decorative ? undefined : label}
        />
      ) : (
        <span className="video-fallback" aria-hidden="true">♠</span>
      )}
    </div>
  )
}

const PENNY_SESSION_KEY = 'wildcard-party:penny-session-v1'
const SOCIAL_OWNER_KEY = 'wildcard-party:social-owner-v1'

function getSocialOwnerToken() {
  try {
    const existing = window.localStorage.getItem(SOCIAL_OWNER_KEY)
    if (existing && existing.length >= 32) return existing

    const bytes = new Uint8Array(32)
    window.crypto.getRandomValues(bytes)
    const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
    window.localStorage.setItem(SOCIAL_OWNER_KEY, token)
    return token
  } catch {
    return ''
  }
}

function relativeTime(value) {
  const stamp = new Date(value).getTime()
  if (!Number.isFinite(stamp)) return 'NOW'

  const seconds = Math.max(0, Math.floor((Date.now() - stamp) / 1000))
  if (seconds < 60) return 'NOW'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  return `${days}d`
}

function persistentPostFromApi(post) {
  return {
    id: post.id,
    accountId: post.accountId || null,
    author: post.authorName,
    handle: post.authorHandle,
    time: relativeTime(post.createdAt),
    sigil: post.accountId ? (post.authorName?.trim()?.[0]?.toUpperCase() || '♠') : 'G',
    badge: post.accountId ? 'PARTY MEMBER' : 'GUEST OPERATIVE',
    text: post.body,
    tags: ['PERSISTED', 'PARTY'],
    reactions: post.reactionCount || 0,
    myReaction: post.myReaction || null,
    saved: Boolean(post.saved),
    comments: post.commentCount ?? 0,
    persisted: true,
    owned: Boolean(post.owned),
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
  }
}

function loadPennyMessages() {
  try {
    const raw = window.sessionStorage.getItem(PENNY_SESSION_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((message) => (
        (message?.role === 'user' || message?.role === 'assistant') &&
        typeof message?.text === 'string'
      ))
      .slice(-20)
  } catch {
    return []
  }
}

const seedPosts = [
  {
    id: 1,
    author: 'Penny Morningstar',
    handle: '@lilith.root',
    time: 'SYSTEM • 2 min',
    sigil: '♠',
    badge: 'ADMINISTRATOR',
    text: 'Previous management has been reassigned. Welcome to the Party. Try not to touch anything marked experimental unless you brought snacks.',
    tags: ['SYSTEM NOTICE', 'WILDCARD'],
    reactions: 66,
    comments: 6,
  },
  {
    id: 2,
    author: 'WildCard DEV',
    handle: '@wildcarddev',
    time: '14 min',
    sigil: 'W',
    badge: 'HOUSE ACCOUNT',
    text: 'The walls are up. The paint is still glowing. Human posts, rooms, live video and Penny herself come online in deliberate layers from here.',
    tags: ['BUILD LOG', 'PARTY'],
    reactions: 23,
    comments: 3,
  },
]

function App() {
  const [activeNav, setActiveNav] = useState('feed')
  const [stillMedia,setStillMedia]=useState(initialStillMedia)
  function toggleStillMedia(){const next=!stillMedia;setStillMedia(next);try{localStorage.setItem('wildcard-party:still-media',next?'1':'0')}catch{}}
  const [posts, setPosts] = useState(seedPosts)
  const [draft, setDraft] = useState('')
  const [feedBusy, setFeedBusy] = useState(false)
  const [feedLoading, setFeedLoading] = useState(true)
  const [feedError, setFeedError] = useState('')
  const [feedMode, setFeedMode] = useState(()=>new URLSearchParams(window.location.search).has('restricted')?'restricted':new URLSearchParams(window.location.search).has('post')?'shared':'feed')
  const feedModeRef = useRef(feedMode)
  const feedRequestRef = useRef(0)
  const [openComments, setOpenComments] = useState(() => new Set())
  const [commentsByPost, setCommentsByPost] = useState({})
  const [commentDrafts, setCommentDrafts] = useState({})
  const [replyTargets,setReplyTargets]=useState({})
  const [searchPreset,setSearchPreset]=useState(null)
  const [commentBusy, setCommentBusy] = useState(() => new Set())
  const [editingPostId, setEditingPostId] = useState('')
  const [editDraft, setEditDraft] = useState('')
  const ownerTokenRef = useRef('')
  const [account, setAccount] = useState(null)
  const [accountLoading, setAccountLoading] = useState(true)
  const [accountOpen, setAccountOpen] = useState(false)
  const [accountMode, setAccountMode] = useState('login')
  const [accountBusy, setAccountBusy] = useState(false)
  const [accountError, setAccountError] = useState('')
  const [commsUnreadCount, setCommsUnreadCount] = useState(0)
  const [socialUnread,setSocialUnread]=useState(0)
  const [notificationOpen,setNotificationOpen]=useState(false)
  const [friendsJump,setFriendsJump]=useState(0)
  const [friendsDestination,setFriendsDestination]=useState(false)
  const [searchDestination,setSearchDestination]=useState(null)
  useEffect(()=>{setSocialUnread(0);setNotificationOpen(false);setFriendsDestination(false);setSearchDestination(null)},[account?.id])
  const [commsToast, setCommsToast] = useState(false)
  const lastUnreadRef = useRef({ accountId: null, count: 0 })
  const [accountForm, setAccountForm] = useState({
    displayName: '',
    handle: '',
    password: '',
    bio: '',
  })
  const [pennyOpen, setPennyOpen] = useState(false)
  const [pennyDraft, setPennyDraft] = useState('')
  const [pennyMessages, setPennyMessages] = useState(loadPennyMessages)
  const [pennyBusy, setPennyBusy] = useState(false)
  const [pennyError, setPennyError] = useState('')
  const chatAbortRef = useRef(null)
  const chatScrollRef = useRef(null)
  const [notice, setNotice] = useState('Penny has seized the administrator console.')

  const currentTitle = useMemo(
    () => activeNav==='owner'?'OWNER CONTROL':activeNav==='settings'?'ACCOUNT SETTINGS':activeNav==='events'?'EVENTS':activeNav==='search'?'SEARCH':navItems.find((item) => item.id === activeNav)?.label ?? 'FEED',
    [activeNav],
  )

  useEffect(() => {
    ownerTokenRef.current = getSocialOwnerToken()
    Promise.allSettled([
      loadAccount(),
      loadPersistentPosts(ownerTokenRef.current),
    ])
  }, [])

  useEffect(() => {
    const previous = lastUnreadRef.current
    const accountId = account?.id || null
    if (!accountId || previous.accountId !== accountId || commsUnreadCount === 0 || activeNav === 'comms') {
      setCommsToast(false)
    } else if (commsUnreadCount > previous.count && !document.hidden) {
      setCommsToast(true)
    }
    lastUnreadRef.current = { accountId, count: accountId ? commsUnreadCount : 0 }
  }, [account?.id, commsUnreadCount, activeNav])

  useEffect(() => {
    if (!account?.id) {
      setCommsUnreadCount(0)
      return undefined
    }

    if (activeNav === 'comms') return undefined

    let unreadTimer = null
    let unreadController = null

    const clearUnreadPolling = () => {
      if (unreadTimer) window.clearInterval(unreadTimer)
      unreadTimer = null
      unreadController?.abort()
      unreadController = null
    }

    const refreshUnread = async () => {
      if (document.hidden || unreadController) return

      const controller = new AbortController()
      unreadController = controller

      try {
        const response = await fetch('/api/comms/unread?social=1', {
          cache: 'no-store',
          signal: controller.signal,
        })

        if (response.status === 401) {
          setCommsUnreadCount(0)
          return
        }

        if (!response.ok) return

        const payload = await response.json().catch(() => ({}))
        if(Number.isFinite(payload.socialUnreadCount))setSocialUnread(Math.max(0,Math.trunc(payload.socialUnreadCount)))
        const count = Number(payload.unreadCount)
        setCommsUnreadCount(Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0)
      } catch (error) {
        if (error?.name !== 'AbortError') {
          console.error('COMMS unread poll failed', error)
        }
      } finally {
        if (unreadController === controller) {
          unreadController = null
        }
      }
    }

    const startUnreadPolling = () => {
      if (document.hidden || unreadTimer !== null) return
      refreshUnread()
      unreadTimer = window.setInterval(refreshUnread, POLL.unread)
    }

    const restartUnreadPolling = () => {
      clearUnreadPolling()
      if (!document.hidden) startUnreadPolling()
    }

    const handleVisibility = () => {
      if (document.hidden) {
        clearUnreadPolling()
      } else {
        startUnreadPolling()
      }
    }

    const handleRecovery = () => {
      restartUnreadPolling()
    }

    startUnreadPolling()
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', handleRecovery)
    window.addEventListener('pageshow', handleRecovery)
    window.addEventListener('online', handleRecovery)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', handleRecovery)
      window.removeEventListener('pageshow', handleRecovery)
      window.removeEventListener('online', handleRecovery)
      clearUnreadPolling()
    }
  }, [account?.id, activeNav])

  useEffect(() => {
    if (!account?.id) return undefined

    let presenceTimer = null
    let presenceController = null

    const clearPresenceHeartbeat = () => {
      if (presenceTimer) window.clearInterval(presenceTimer)
      presenceTimer = null
      presenceController?.abort()
      presenceController = null
    }

    const sendPresenceHeartbeat = async () => {
      if (document.hidden || presenceController) return

      const controller = new AbortController()
      presenceController = controller

      try {
        await fetch('/api/comms/presence', {
          method: 'POST',
          cache: 'no-store',
          signal: controller.signal,
        })
      } catch (error) {
        if (error?.name !== 'AbortError') {
          console.error('COMMS presence heartbeat failed', error)
        }
      } finally {
        if (presenceController === controller) {
          presenceController = null
        }
      }
    }

    const startPresenceHeartbeat = () => {
      if (document.hidden || presenceTimer !== null) return
      sendPresenceHeartbeat()
      presenceTimer = window.setInterval(sendPresenceHeartbeat, POLL.presence)
    }

    const restartPresenceHeartbeat = () => {
      clearPresenceHeartbeat()
      if (!document.hidden) startPresenceHeartbeat()
    }

    const handleVisibility = () => {
      if (document.hidden) {
        clearPresenceHeartbeat()
      } else {
        restartPresenceHeartbeat()
      }
    }

    const handleRecovery = () => {
      if (!document.hidden) restartPresenceHeartbeat()
    }

    startPresenceHeartbeat()
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', handleRecovery)
    window.addEventListener('pageshow', handleRecovery)
    window.addEventListener('online', handleRecovery)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', handleRecovery)
      window.removeEventListener('pageshow', handleRecovery)
      window.removeEventListener('online', handleRecovery)
      clearPresenceHeartbeat()
    }
  }, [account?.id])

  useEffect(() => {
    if (pennyBusy) return
    try {
      window.sessionStorage.setItem(
        PENNY_SESSION_KEY,
        JSON.stringify(pennyMessages.slice(-20).map(({ id, role, text }) => ({ id, role, text }))),
      )
    } catch {
      // Session storage is optional. Penny still works without it.
    }
  }, [pennyBusy, pennyMessages])

  useEffect(() => {
    if (!pennyOpen || !chatScrollRef.current) return
    chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight
  }, [pennyMessages, pennyOpen])

  useEffect(() => () => {
    chatAbortRef.current?.abort()
  }, [])

  async function socialJson(response) {
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new Error(payload?.error || 'The social layer refused that request.')
    }
    return payload
  }

  async function loadAccount() {
    setAccountLoading(true)

    try {
      const response = await fetch('/api/auth/me')
      const payload = await socialJson(response)
      setAccount(payload.account || null)

      if (payload.account) {
        setAccountForm((current) => ({
          ...current,
          displayName: payload.account.displayName || '',
          handle: payload.account.handle || '',
          bio: payload.account.bio || '',
          password: '',
        }))
      }
    } catch {
      setAccount(null)
    } finally {
      setAccountLoading(false)
    }
  }

  function openAccountPanel(mode = account ? 'profile' : 'login') {
    setPennyOpen(false)
    setAccountError('')
    setAccountMode(mode)
    setAccountOpen(true)

    if (account) {
      setAccountForm({
        displayName: account.displayName || '',
        handle: account.handle || '',
        password: '',
        bio: account.bio || '',
      })
    }
  }

  function updateAccountField(field, value) {
    setAccountForm((current) => ({ ...current, [field]: value }))
  }

  async function submitAccount(event) {
    event.preventDefault()
    if (accountBusy) return

    setAccountBusy(true)
    setAccountError('')

    try {
      const endpoint = accountMode === 'register'
        ? '/api/auth/register'
        : accountMode === 'profile'
          ? '/api/auth/profile'
          : '/api/auth/login'

      const body = accountMode === 'profile'
        ? {
            displayName: accountForm.displayName,
            handle: accountForm.handle,
            bio: accountForm.bio,
            ownerToken: ownerTokenRef.current,
          }
        : accountMode === 'register'
          ? {
              displayName: accountForm.displayName,
              handle: accountForm.handle,
              password: accountForm.password,
              ownerToken: ownerTokenRef.current,
            }
          : {
              handle: accountForm.handle,
              password: accountForm.password,
              ownerToken: ownerTokenRef.current,
            }

      const submitRequest = async () => {
        const response = await fetch(endpoint, {
          method: accountMode === 'profile' ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
        return socialJson(response)
      }
      const loadingLabel = accountMode === 'register'
        ? 'Creating your WildCard DEV account…'
        : accountMode === 'profile'
          ? 'Saving your WildCard profile…'
          : 'Signing in to WildCard DEV…'
      const pending = submitRequest()
      const payload = window.WildCardLoader?.track
        ? await window.WildCardLoader.track(pending, { label: loadingLabel })
        : await pending
      const nextAccount = payload.account

      setAccount(nextAccount)
      setAccountMode('profile')
      setAccountForm({
        displayName: nextAccount.displayName || '',
        handle: nextAccount.handle || '',
        password: '',
        bio: nextAccount.bio || '',
      })

      const claimedCount = (payload.claimed?.posts || 0) + (payload.claimed?.comments || 0)
      setNotice(
        claimedCount > 0
          ? `Identity locked. Claimed ${claimedCount} existing item${claimedCount === 1 ? '' : 's'}.`
          : accountMode === 'profile'
            ? 'Profile updated across your authored content.'
            : `Welcome, @${nextAccount.handle}. Identity online.`,
      )

      await loadPersistentPosts(ownerTokenRef.current)
    } catch (error) {
      setAccountError(error?.message || 'Identity request failed.')
    } finally {
      setAccountBusy(false)
    }
  }

  async function signOut() {
    if (accountBusy) return
    setAccountBusy(true)
    setAccountError('')

    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' })
      await socialJson(response)
      setAccount(null)
      setActiveNav('feed');setNotificationOpen(false)
      feedModeRef.current='feed';setFeedMode('feed');setPosts([]);setCommentsByPost({});setOpenComments(new Set());setReplyTargets({});setCommentDrafts({});setSearchPreset(null)
      setAccountMode('login')
      setAccountForm({ displayName: '', handle: '', password: '', bio: '' })
      setNotice('Signed out. This browser still retains its local Stage 3A ownership token.')
      await loadPersistentPosts(ownerTokenRef.current)
    } catch (error) {
      setAccountError(error?.message || 'Sign out failed.')
    } finally {
      setAccountBusy(false)
    }
  }

  async function loadPersistentPosts(ownerToken = ownerTokenRef.current) {
    const request=++feedRequestRef.current
    const mode=feedModeRef.current
    setFeedLoading(true)
    setFeedError('')
    setPosts([])
    setCommentsByPost({})
    setOpenComments(new Set())
    setReplyTargets({})
    if(['restricted','photos'].includes(mode)){setFeedLoading(false);return}
    try {
      const suffix=mode==='saved'?'?saved=1':mode==='shared'?'?post='+encodeURIComponent(new URLSearchParams(window.location.search).get('post')||''):''
      const response = await fetch('/api/posts'+suffix, {
        headers: ownerToken ? { 'X-WildCard-Owner': ownerToken } : {},
      })
      const payload = await socialJson(response)
      const persistent = (payload.posts || []).map(persistentPostFromApi)
      if(request!==feedRequestRef.current)return
      setPosts(mode==='feed'?[...persistent,...seedPosts]:persistent)
      setNotice('Persistent feed online. Posts now survive refreshes.')
    } catch (error) {
      if(request!==feedRequestRef.current)return
      setFeedError(error?.message || 'Persistent feed unavailable.')
      setPosts(mode==='feed'?seedPosts:[])
    } finally {
      if(request===feedRequestRef.current)setFeedLoading(false)
    }
  }

  async function publishPost() {
    const text = draft.trim()
    if (!text || feedBusy) return

    const ownerToken = ownerTokenRef.current || getSocialOwnerToken()
    ownerTokenRef.current = ownerToken

    if (!ownerToken) {
      setNotice('This browser could not create a local ownership token.')
      return
    }

    setFeedBusy(true)
    setFeedError('')

    try {
      const response = await fetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerToken, body: text }),
      })
      const payload = await socialJson(response)
      setPosts((current) => [persistentPostFromApi(payload.post), ...current])
      setDraft('')
      setNotice('Post persisted. Refresh away.')
    } catch (error) {
      setFeedError(error?.message || 'Post could not be saved.')
      setNotice('The post did not persist.')
    } finally {
      setFeedBusy(false)
    }
  }

  function startEditPost(post) {
    if (!post?.owned) return
    setEditingPostId(post.id)
    setEditDraft(post.text)
  }

  async function savePostEdit(postId) {
    const text = editDraft.trim()
    if (!text || feedBusy) return

    setFeedBusy(true)
    try {
      const response = await fetch('/api/posts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: postId,
          ownerToken: ownerTokenRef.current,
          body: text,
        }),
      })
      const payload = await socialJson(response)
      setPosts((current) => current.map((post) => (
        post.id === postId
          ? { ...post, text: payload.post.body, updatedAt: payload.post.updatedAt }
          : post
      )))
      setEditingPostId('')
      setEditDraft('')
      setNotice('Post updated.')
    } catch (error) {
      setNotice(error?.message || 'Post edit failed.')
    } finally {
      setFeedBusy(false)
    }
  }

  async function removePost(postId) {
    if (!window.confirm('Delete this post and its comments?')) return

    setFeedBusy(true)
    try {
      const response = await fetch('/api/posts', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: postId,
          ownerToken: ownerTokenRef.current,
        }),
      })
      await socialJson(response)
      setPosts((current) => current.filter((post) => post.id !== postId))
      setOpenComments((current) => {
        const next = new Set(current)
        next.delete(postId)
        return next
      })
      setNotice('Post deleted.')
    } catch (error) {
      setNotice(error?.message || 'Post deletion failed.')
    } finally {
      setFeedBusy(false)
    }
  }

  async function toggleComments(post) {
    if (!post.persisted) {
      setNotice('System-post comments stay pinned until account-backed social data arrives.')
      return
    }

    const opening = !openComments.has(post.id)

    setOpenComments((current) => {
      const next = new Set(current)
      opening ? next.add(post.id) : next.delete(post.id)
      return next
    })

    if (!opening || commentsByPost[post.id]) return

    setCommentBusy((current) => new Set(current).add(post.id))

    try {
      const response = await fetch(`/api/comments?postId=${encodeURIComponent(post.id)}`, {
        headers: ownerTokenRef.current
          ? { 'X-WildCard-Owner': ownerTokenRef.current }
          : {},
      })
      const payload = await socialJson(response)
      setCommentsByPost((current) => ({
        ...current,
        [post.id]: payload.comments || [],
      }))
    } catch (error) {
      setNotice(error?.message || 'Comments could not be loaded.')
    } finally {
      setCommentBusy((current) => {
        const next = new Set(current)
        next.delete(post.id)
        return next
      })
    }
  }

  async function submitComment(postId) {
    const text = (commentDrafts[postId] || '').trim()
    if (!text || commentBusy.has(postId)) return

    setCommentBusy((current) => new Set(current).add(postId))

    try {
      const response = await fetch('/api/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId,
          ownerToken: ownerTokenRef.current,
          body: text,parentId:account?replyTargets[postId]?.id||null:null,
        }),
      })
      const payload = await socialJson(response)
      setCommentsByPost((current) => ({
        ...current,
        [postId]: [...(current[postId] || []), payload.comment],
      }))
      setCommentDrafts((current) => ({ ...current, [postId]: '' }))
      setReplyTargets(current=>({...current,[postId]:null}))
      setPosts((current) => current.map((post) => (
        post.id === postId
          ? { ...post, comments: (post.comments || 0) + 1 }
          : post
      )))
      setNotice('Comment persisted.')
    } catch (error) {
      setNotice(error?.message || 'Comment could not be saved.')
    } finally {
      setCommentBusy((current) => {
        const next = new Set(current)
        next.delete(postId)
        return next
      })
    }
  }

  async function removeComment(postId, commentId) {
    try {
      const response = await fetch('/api/comments', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: commentId,
          ownerToken: ownerTokenRef.current,
        }),
      })
      await socialJson(response)
      setCommentsByPost((current) => ({
        ...current,
        [postId]: (current[postId] || []).filter((comment) => comment.id !== commentId).map(c=>c.parentId===commentId?{...c,parentId:null}:c),
      }))
      setPosts((current) => current.map((post) => (
        post.id === postId
          ? { ...post, comments: Math.max(0, (post.comments || 0) - 1) }
          : post
      )))
      setReplyTargets(current=>current[postId]?.id===commentId?{...current,[postId]:null}:current)
      setNotice('Comment deleted.')
    } catch (error) {
      setNotice(error?.message || 'Comment deletion failed.')
    }
  }

  function selectFeedMode(mode) {
    feedModeRef.current=mode
    setFeedMode(mode)
    if(mode!=='shared'){
      const url=new URL(window.location.href)
      url.searchParams.delete('post')
      if(mode!=='restricted')url.searchParams.delete('restricted')
      window.history.replaceState(null,'',url)
    }
    loadPersistentPosts()
  }

  async function changeEngagement(post,action,value) {
    if(!account){openAccountPanel('login');return}
    const request=feedRequestRef.current
    const response=await fetch('/api/posts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:post.id,action,value})})
    const payload=await socialJson(response)
    if(request!==feedRequestRef.current)return
    const updated=persistentPostFromApi(payload.post)
    setPosts(current=>current.flatMap(p=>p.id!==post.id?[p]:feedModeRef.current==='saved'&&!updated.saved?[]:[updated]))
  }

  function openSearchResult(r){
    setFriendsDestination(false)
    setSearchDestination(r)
    if(r.kind==='member'){setActiveNav('profile');setFriendsJump(v=>v+1);return}
    if(r.kind==='ward'){setActiveNav('wards');return}
    const u=new URL(window.location.href);u.searchParams.delete('restricted');u.searchParams.delete('post');u.searchParams.set(r.kind==='restricted'?'restricted':'post',r.id);window.history.replaceState(null,'',u)
    setActiveNav('feed');selectFeedMode(r.kind==='restricted'?'restricted':'shared')
  }
  function openDiscovery(query,type){setSearchPreset({query,type});setSearchDestination(null);setActiveNav('search')}
  function changeSection(id) {
    setSearchPreset(null)
    setSearchDestination(null)
    setFriendsDestination(false)
    setActiveNav(id)
    if(id==='feed')loadPersistentPosts()
    const labels = {
      feed: 'Feed online. The inmates have the timeline.',
      profile: 'Your identity. Your timeline. Your rules.',
      wards: 'Wards online. Find your community.',
      search: 'Search the Party. Your privacy rules still apply.',
      events: 'Events online. Make plans on your own terms.',
      settings: 'Account settings. Your identity, your control.',
      comms: 'Comms online. Account-backed direct messaging is active.',
      rooms: 'Rooms are staged for live sessions and The Spade.',
    }
    setNotice(labels[id])
  }

  function clearPennySession() {
    if (pennyBusy) return
    setPennyMessages([])
    setPennyDraft('')
    setPennyError('')
    try {
      window.sessionStorage.removeItem(PENNY_SESSION_KEY)
    } catch {
      // Nothing else to clean up.
    }
  }

  async function sendPennyMessage(event) {
    event?.preventDefault()

    const text = pennyDraft.trim()
    if (!text || pennyBusy) return

    const stamp = Date.now()
    const userMessage = {
      id: `user-${stamp}`,
      role: 'user',
      text,
    }
    const assistantId = `penny-${stamp}`
    const outgoing = [...pennyMessages, userMessage]
      .slice(-10)
      .map((message) => ({ role: message.role, content: message.text }))

    setPennyDraft('')
    setPennyError('')
    setPennyBusy(true)
    setPennyMessages((current) => [
      ...current,
      userMessage,
      { id: assistantId, role: 'assistant', text: '', pending: true },
    ].slice(-20))

    const controller = new AbortController()
    chatAbortRef.current = controller

    try {
      const response = await fetch('/api/penny', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: outgoing, provider: 'gemini' }),
        signal: controller.signal,
      })

      if (!response.ok) {
        let message = 'Penny\'s line is unavailable right now.'
        try {
          const payload = await response.json()
          if (payload?.error) message = payload.error
        } catch {
          // Keep the friendly fallback above.
        }
        throw new Error(message)
      }

      if (!response.body) {
        throw new Error('Penny connected, but the reply stream never opened.')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let receivedText = ''

      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        const chunk = decoder.decode(value, { stream: true })
        if (!chunk) continue

        receivedText += chunk
        setPennyMessages((current) => current.map((message) => (
          message.id === assistantId
            ? { ...message, text: message.text + chunk }
            : message
        )))
      }

      if (!receivedText.trim()) {
        throw new Error('Penny answered with radio silence. Try that again.')
      }

      setPennyMessages((current) => current.map((message) => (
        message.id === assistantId
          ? { ...message, pending: false }
          : message
      )))
    } catch (error) {
      const interrupted = error?.name === 'AbortError'
      setPennyMessages((current) => current.map((message) => (
        message.id === assistantId
          ? {
              ...message,
              pending: false,
              text: message.text || (interrupted
                ? 'Transmission interrupted.'
                : 'I lost the line before I could answer.'),
            }
          : message
      )))
      if (!interrupted) {
        setPennyError(error?.message || 'Penny\'s line is unavailable right now.')
      }
    } finally {
      if (chatAbortRef.current === controller) {
        chatAbortRef.current = null
      }
      setPennyBusy(false)
    }
  }

  return (
    <StillMediaContext.Provider value={stillMedia}><div className={stillMedia?"app-shell party-still-media":"app-shell"}>
      <header className="topbar">
        <a className="brand" href="#top" aria-label="WildCard Party home">
          <span className="brand-suit">♠</span>
          <span>
            <strong>WILDCARD PARTY</strong>
            <small>PENNY HAS THE KEYS NOW</small>
          </span>
        </a>

        <nav className="main-nav" aria-label="Primary navigation">
          {navItems.map((item) => {
            const showUnread = item.id === 'comms' && commsUnreadCount > 0
            const badgeText = commsUnreadCount > 99 ? '99+' : String(commsUnreadCount)

            return (
              <button
                key={item.id}
                className={(activeNav === item.id ? 'active ' : '') + (showUnread ? 'comms-nav-unread' : '')}
                onClick={() => changeSection(item.id)}
                type="button"
                aria-label={showUnread
                  ? `COMMS, ${commsUnreadCount} unread message${commsUnreadCount === 1 ? '' : 's'}`
                  : item.label}
              >
                <span>{item.icon}</span>
                {item.label}
                {showUnread && (
                  <b className="comms-nav-badge" aria-hidden="true">{badgeText}</b>
                )}
              </button>
            )
          })}
        </nav>

        <div className="top-actions">
          <button type="button" className="party-search-button" aria-label="Search WildCard Party" onClick={()=>changeSection('search')}>⌕</button>
          {account&&<button className="party-notification-bell" type="button" aria-label={'Notifications, '+socialUnread+' unread'} aria-expanded={notificationOpen} onClick={()=>setNotificationOpen(v=>!v)}>🔔{socialUnread>0&&<b>{socialUnread>99?'99+':socialUnread}</b>}</button>}
          <a
            className="donate-link"
            href="https://square.link/u/YnAVr8ht"
            target="_blank"
            rel="noopener noreferrer"
          >
            FUND THE TAKEOVER
          </a>
          <button
            className="account-action"
            type="button"
            onClick={() => openAccountPanel(account ? 'profile' : 'login')}
            aria-label={account ? 'Open profile' : 'Sign in'}
          >
            {accountLoading ? '…' : account ? account.displayName.slice(0, 1).toUpperCase() : 'SIGN IN'}
          </button>
        </div>
      </header>

      {notificationOpen&&account&&<DeferredSection><NotificationInbox key={account.id} onCount={setSocialUnread} onClose={()=>setNotificationOpen(false)} onNavigate={n=>{setNotificationOpen(false);if(n.postId){const url=new URL(window.location.href);url.searchParams.delete('restricted');url.searchParams.set('post',n.postId);window.history.replaceState(null,'',url);setActiveNav('feed');selectFeedMode('shared')}else{setSearchDestination(null);setFriendsDestination(true);setFriendsJump(v=>v+1);setActiveNav('profile')}}}/></DeferredSection>}
      {commsToast && account?.id && commsUnreadCount > 0 && activeNav !== 'comms' && (
        <aside className="comms-notice" aria-label="Unread messages">
          <p role="status">You have {commsUnreadCount} unread message{commsUnreadCount === 1 ? '' : 's'}.</p>
          <button type="button" onClick={() => { setCommsToast(false); changeSection('comms') }}>Open messages</button>
          <button type="button" onClick={() => setCommsToast(false)}>Dismiss</button>
        </aside>
      )}
      <main id="top" className="page-shell">
        {activeNav !== 'profile' && <section className="takeover-banner" aria-label="Penny takeover banner">
          <div className="banner-grid" aria-hidden="true" />
          <div className="banner-scan" aria-hidden="true" />
          <div className="floating-suit suit-one" aria-hidden="true">♠</div>
          <div className="floating-suit suit-two" aria-hidden="true">♠</div>
          <div className="floating-suit suit-three" aria-hidden="true">♦</div>
          <SmartVideo
            src="/assets/penny/card-art/PennyVsFacebook.webm"
            poster="/assets/penny/card-art/PennyVsFacebook-poster.webp"
            className="banner-media"
            priority
            decorative
          />
          <div className="banner-copy">
            <span className="eyebrow">ROOT ACCESS // WILDCARD SOCIAL</span>
            <h1>
              <span className="headline-desktop">Penny did the social network up in WildCard DEV aesthetics.</span>
              <span className="headline-mobile">Penny has the keys now.</span>
            </h1>
            <p>
              Familiar social anatomy. Black glass, hot pink circuitry, playing cards and a resident AI concierge waiting behind the next locked door.
            </p>
            <div className="banner-status-row">
              <span><i /> SYSTEM ONLINE</span>
              <span>BUILD 001</span>
            </div>
          </div>
          <div className="admin-stamp">ADMIN<br />OVERRIDE</div>
        </section>}

        <div className="status-strip" role="status">
          <span>◈ {currentTitle}</span>
          <p>{notice}</p>
          <button type="button" className="party-media-toggle" aria-pressed={stillMedia} title="Toggle still-image mode" onClick={toggleStillMedia}>{stillMedia?"Still images":"Animations"}</button>
        </div>

        <DeferredSection>{activeNav==='settings'?<AccountSettings key={account?.id||'guest'} account={account} onSignIn={()=>openAccountPanel('login')} onBack={()=>changeSection('feed')} onProfile={()=>openAccountPanel('profile')}/>:activeNav==='events'?<PartyEvents key={account?.id||'guest'} account={account} accountLoading={accountLoading} onSignIn={()=>openAccountPanel('login')} onBack={()=>changeSection('feed')}/>:activeNav==='search'?<PartySearch key={(account?.id||'guest')+'-'+(searchPreset?.query||'')} initialQuery={searchPreset?.query||''} initialType={searchPreset?.type||'all'} account={account} accountLoading={accountLoading} onSignIn={()=>openAccountPanel('login')} onOpen={openSearchResult}/>:activeNav==='owner'?<PartyControl key={account?.id||'guest'} account={account} onBack={()=>changeSection('feed')}/>:activeNav === 'profile' ? (
          <PartyProfiles key={account?.id+'-'+friendsJump} initialFriends={friendsDestination} initialMember={searchDestination?.kind==='member'?searchDestination.id:null} account={account} posts={posts}
            accountLoading={accountLoading} feedLoading={feedLoading} feedError={feedError}
            onEdit={() => openAccountPanel('profile')}
            onSignIn={() => openAccountPanel('login')}
            onFeed={() => changeSection('feed')}
            onMessage={() => changeSection('comms')}
            onAskPenny={() => { setAccountOpen(false); setPennyOpen(true) }} />
        ) : <div className="social-grid">
          <aside className="left-rail">
            <section className="panel profile-card">
              <div className="profile-cover" />
              <PennyThoughtBubble provider="gemini" placement="party" />
              <SmartVideo
                src="/assets/penny/card-art/PennyFBProfilePic1.webm"
                poster="/assets/penny/card-art/PennyFBProfilePic1-poster.webp"
                className="profile-avatar-shell"
                deferMs={1200}
                label="Penny profile animation"
              />
              <div className="profile-copy">
                <span className="profile-role">SITE ADMINISTRATOR</span>
                <h2>Penny Morningstar</h2>
                <p>@lilith.root</p>
                <small>Concierge • Operator • Queen of Spades</small>
              </div>
              <div className="profile-contact" aria-label="Penny's contact information">
                <div className="profile-contact-row">
                  <span>Birthday</span>
                  <time dateTime="--10-31">10/31</time>
                </div>
                <details className="profile-contact-phone">
                  <summary className="profile-contact-row">
                    <span>Phone</span>
                    <span className="profile-contact-number">(402) 915-0789</span>
                  </summary>
                  <div className="profile-contact-actions">
                    <a href="tel:+14029150789">Call Penny</a>
                    <a href={pennySmsHref()}>Text Penny</a>
                  </div>
                </details>
                <div className="profile-contact-row">
                  <span>Email</span>
                  <a href="mailto:Penny@WildCardDEV.com?subject=Hello%20Penny&body=Hi%20Penny%2C%0A%0AI%20found%20you%20through%20WildCard%20Party%20and%20wanted%20to%20get%20in%20touch.%0A%0A">Penny@WildCardDEV.com</a>
                </div>
                <div className="profile-contact-row">
                  <span>Website</span>
                  <a href="https://www.wildcarddev.com/">www.wildcarddev.com</a>
                </div>
              </div>
              <div className="profile-stats">
                <div><strong>∞</strong><span>ACCESS</span></div>
                <div><strong>◇</strong><span>WARDS</span></div>
                <div><strong>666</strong><span>VIBES</span></div>
              </div>
            </section>

            <section className="panel quick-links">
              <span className="panel-label">KNOWN LOCATIONS</span>
              <button type="button" onClick={() => changeSection('feed')}><b>♠</b> Main Feed <small>ONLINE</small></button>
              <button type="button" onClick={() => changeSection('profile')}><b>♟</b> Profiles <small>VIEW</small></button>
              <button type="button" onClick={() => changeSection('wards')}><b>◇</b> Wards <small>ONLINE</small></button>
              <button type="button" onClick={()=>changeSection('events')}><b>▦</b> Events <small>ONLINE</small></button>
              <button type="button" onClick={() => changeSection('rooms')}><b>◉</b> The Spade <small>LOCKED</small></button>
              <button type="button" onClick={() => setPennyOpen(true)}><b>✦</b> Ask Penny <small>NEXT</small></button>
            </section>
          </aside>

          <section className="feed-column">
            {activeNav==='feed'&&<nav className="panel party-feed-filters" aria-label="Feed views">
              <button type="button" aria-pressed={feedMode==='feed'} onClick={()=>selectFeedMode('feed')}>Main feed</button>
              <button type="button" aria-pressed={feedMode==='saved'} onClick={()=>account?selectFeedMode('saved'):openAccountPanel('login')}>Saved posts</button>
              <button type="button" aria-pressed={feedMode==='restricted'} onClick={()=>selectFeedMode('restricted')}>🔒 Restricted posts</button>
              <button type="button" aria-pressed={feedMode==='photos'} onClick={()=>selectFeedMode('photos')}>▧ Photos</button>
              <button type="button" onClick={()=>changeSection('events')}>▦ Events</button>
              {feedMode==='shared'&&<span>Shared post</span>}
            </nav>}
            {activeNav==='feed'&&feedMode==='photos'&&<DeferredSection><PartyPhotos key={account?.id||'guest'} account={account} accountLoading={accountLoading} onSignIn={()=>openAccountPanel('login')}/></DeferredSection>}
            {activeNav==='feed'&&feedMode==='restricted'&&<DeferredSection><RestrictedFeed key={account?.id||'guest'} account={account} accountLoading={accountLoading} onSignIn={()=>openAccountPanel('login')}/></DeferredSection>}
            {activeNav === 'feed' && feedMode==='feed' && (
              <section className="panel composer">
              <div className="composer-top">
                <span className="composer-avatar" aria-hidden="true">♠</span>
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="What escaped containment?"
                  rows="2"
                />
              </div>
              <div className="composer-actions">
                <button type="button" onClick={() => setNotice('Live video arrives with the WebRTC layer.')}>◉ LIVE ROOM</button>
                <button type="button" onClick={() => selectFeedMode('photos')}>▧ PHOTOS</button>
                <button
                  className="publish"
                  type="button"
                  onClick={publishPost}
                  disabled={feedBusy || !draft.trim()}
                >
                  {feedBusy ? 'SAVING…' : 'POST TO FEED'}
                </button>
              </div>
              </section>
            )}

            {activeNav === 'comms' && (
              <Suspense fallback={<section className="panel feed-state">Opening secure comms…</section>}>
                <CommsPanel
                  account={account}
                  accountLoading={accountLoading}
                  onRequireSignIn={() => openAccountPanel('login')}
                  onUnreadCountChange={setCommsUnreadCount}
                />
              </Suspense>
            )}

            {activeNav==='wards'&&<DeferredSection><PartyWards key={(account?.id||'guest')+'-'+(searchDestination?.kind==='ward'?searchDestination.id:'all')} initialWard={searchDestination?.kind==='ward'?searchDestination.id:null} account={account} accountLoading={accountLoading} onSignIn={()=>openAccountPanel('login')}/></DeferredSection>}
            {activeNav !== 'feed' && activeNav !== 'comms' && activeNav !== 'wards' && (
              <section className="panel staging-card">
                <span className="panel-label">{currentTitle} // STAGING AREA</span>
                <h2>This wing exists. The machinery comes next.</h2>
                <p>
                  Stage 1 locks the visual system and interaction language before accounts, persistence, messaging, AI and live rooms are allowed into production.
                </p>
                <button type="button" onClick={() => changeSection('feed')}>RETURN TO FEED</button>
              </section>
            )}

            {activeNav === 'feed' && feedLoading && (
              <section className="panel feed-state">Opening the evidence locker…</section>
            )}

            {activeNav === 'feed' && feedError && (
              <section className="panel feed-state feed-state-error">{feedError}</section>
            )}

            {activeNav==='feed'&&!['restricted','photos'].includes(feedMode)&&!feedLoading&&!feedError&&posts.length===0&&<section className="panel feed-state">No posts here yet.</section>}
            {activeNav === 'feed' && !['restricted','photos'].includes(feedMode) && posts.map((post) => (
              <article className="panel post-card" key={post.id}>
                <header className="post-header">
                  <span className="post-avatar" aria-hidden="true">{post.sigil}</span>
                  <div>
                    <div className="author-row">
                      <strong>{post.author}</strong>
                      <span>{post.badge}</span>
                    </div>
                    <p>{post.handle} • {post.time}</p>
                  </div>
                  {post.persisted && post.owned ? (
                    <div className="post-owner-actions">
                      <button type="button" onClick={() => startEditPost(post)}>EDIT</button>
                      <button type="button" onClick={() => removePost(post.id)}>DELETE</button>
                    </div>
                  ) : (
                    account&&post.persisted?<ReportButton kind="post" target={post.id}/>:null
                  )}
                </header>
                {editingPostId === post.id ? (
                  <div className="post-edit">
                    <textarea
                      value={editDraft}
                      onChange={(event) => setEditDraft(event.target.value)}
                      rows="4"
                      maxLength="2000"
                    />
                    <div>
                      <button type="button" onClick={() => {
                        setEditingPostId('')
                        setEditDraft('')
                      }}>
                        CANCEL
                      </button>
                      <button type="button" onClick={() => savePostEdit(post.id)}>
                        SAVE
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="post-copy"><LinkedText value={post.text} onSearch={openDiscovery}/></p>
                )}
                <div className="post-tags">
                  {post.tags.map((tag) => <span key={tag}>{tag}</span>)}
                </div>
                <footer className="post-footer">
                  {post.persisted?<PostEngagement key={post.id+'-'+(account?.id||'guest')} post={post} onChange={changeEngagement} onNotice={setNotice}/>:<span>HOUSE NOTICE</span>}
                  {post.persisted&&<button type="button" onClick={() => toggleComments(post)}>☠ {post.comments} COMMENTS</button>}
                </footer>

                {post.persisted && openComments.has(post.id) && (
                  <section className="comments-panel">
                    {commentBusy.has(post.id) && !commentsByPost[post.id] && (
                      <p className="comments-loading">Opening comments…</p>
                    )}

                    {threadComments(commentsByPost[post.id] || []).map((comment) => (
                      <div className={'comment-row'+(comment.parentId?' comment-reply':'')} key={comment.id}>
                        <span className="comment-avatar" aria-hidden="true">G</span>
                        <div>
                          <div className="comment-meta">
                            <strong>{comment.authorName}</strong>
                            <span>{comment.authorHandle} • {relativeTime(comment.createdAt)}</span>
                            {comment.owned && (
                              <button
                                type="button"
                                onClick={() => removeComment(post.id, comment.id)}
                              >
                                DELETE
                              </button>
                            )}
                          </div>
                          {comment.parentId&&<small className="comment-reply-label">Reply</small>}
                          <p><LinkedText value={comment.body} onSearch={openDiscovery}/></p>
                          {account&&!comment.parentId&&<button type="button" disabled={commentBusy.has(post.id)} onClick={()=>setReplyTargets(current=>({...current,[post.id]:{id:comment.id,name:comment.authorName}}))}>Reply</button>}
                        </div>
                      </div>
                    ))}

                    {replyTargets[post.id]&&<div className="comment-reply-target"><small>Replying to {replyTargets[post.id].name}</small><button type="button" onClick={()=>setReplyTargets(current=>({...current,[post.id]:null}))}>Cancel reply</button></div>}
                    <div className="comment-composer">
                      <input
                        value={commentDrafts[post.id] || ''}
                        onChange={(event) => setCommentDrafts((current) => ({
                          ...current,
                          [post.id]: event.target.value,
                        }))}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault()
                            submitComment(post.id)
                          }
                        }}
                        placeholder="Leave evidence…"
                        maxLength="1000"
                      />
                      <button
                        type="button"
                        disabled={commentBusy.has(post.id) || !(commentDrafts[post.id] || '').trim()}
                        onClick={() => submitComment(post.id)}
                      >
                        POST
                      </button>
                    </div>
                  </section>
                )}
              </article>
            ))}
          </section>

          <aside className="right-rail">
            <section className="panel incident-board">
              <span className="panel-label">INCIDENTS</span>
              <div><b>01</b><p><strong>Penny acquired root.</strong><small>Administration changed hands.</small></p></div>
              <div><b>02</b><p><strong>Penny is live.</strong><small>Concierge AI answering in real time.</small></p></div>
              <div><b>03</b><p><strong>Persistence online.</strong><small>Accounts, posts and comments survive refreshes.</small></p></div>
            </section>

            <section className="panel associates">
              <span className="panel-label">KNOWN ASSOCIATES</span>
              {['Kandy', 'Matt', 'Ashley'].map((name, index) => (
                <div className="associate" key={name}>
                  <span className={'associate-avatar avatar-' + (index + 1)}>{name.slice(0, 1)}</span>
                  <p><strong>{name}</strong><small>PROFILE • STAGED</small></p>
                  <i />
                </div>
              ))}
            </section>

            <section className="panel house-rules">
              <span className="panel-label">HOUSE RULES</span>
              <p>Recognizable controls. Predictable behavior. The weirdness belongs in the world, not in making people fight the interface.</p>
            </section>
          </aside>
        </div>}</DeferredSection>
      </main>

      <button
        className={`penny-dock ${pennyOpen ? 'penny-dock-open' : ''}`}
        type="button"
        onClick={() => {
          setAccountOpen(false)
          setPennyOpen((open) => !open)
        }}
      >
        <span className="dock-sigil" aria-hidden="true">{pennyOpen ? "♠" : (stillMedia ? "♠" : <PennyPixelAvatar />)}</span>
        <span><b>ASK PENNY</b><small>CONCIERGE ONLINE</small></span>
        <i />
      </button>

      {accountOpen && (
        <section className="account-panel" aria-label="WildCard account">
          <header>
            <div>
              <span>{account ? account.displayName.slice(0, 1).toUpperCase() : '♠'}</span>
              <p>
                <strong>{account ? account.displayName : 'WILDCARD IDENTITY'}</strong>
                <small>{account ? `@${account.handle} // ACCOUNT ONLINE` : 'STAGE 3B // ACCOUNTS'}</small>
              </p>
            </div>
            <button type="button" onClick={() => setAccountOpen(false)} aria-label="Close account">×</button>
          </header>

          {!account && (
            <div className="account-tabs">
              <button
                type="button"
                className={accountMode === 'login' ? 'active' : ''}
                onClick={() => {
                  setAccountMode('login')
                  setAccountError('')
                }}
              >
                SIGN IN
              </button>
              <button
                type="button"
                className={accountMode === 'register' ? 'active' : ''}
                onClick={() => {
                  setAccountMode('register')
                  setAccountError('')
                }}
              >
                CREATE ACCOUNT
              </button>
            </div>
          )}

          <form className="account-form" onSubmit={submitAccount}>
            {(accountMode === 'register' || accountMode === 'profile') && (
              <label>
                <span>DISPLAY NAME</span>
                <input
                  value={accountForm.displayName}
                  onChange={(event) => updateAccountField('displayName', event.target.value)}
                  autoComplete="name"
                  maxLength="60"
                  required
                />
              </label>
            )}

            <label>
              <span>HANDLE</span>
              <div className="handle-input">
                <b>@</b>
                <input
                  value={accountForm.handle}
                  onChange={(event) => updateAccountField('handle', event.target.value.toLowerCase())}
                  autoComplete="username"
                  maxLength="24"
                  pattern="[a-z0-9_]{3,24}"
                  required
                />
              </div>
            </label>

            {accountMode !== 'profile' && (
              <label>
                <span>PASSWORD</span>
                <input
                  type="password"
                  value={accountForm.password}
                  onChange={(event) => updateAccountField('password', event.target.value)}
                  autoComplete={accountMode === 'register' ? 'new-password' : 'current-password'}
                  minLength="10"
                  maxLength="128"
                  required
                />
                {accountMode === 'register' && <small>10+ characters. No phone number required.</small>}
              </label>
            )}

            {accountMode === 'profile' && (
              <label>
                <span>BIO</span>
                <textarea
                  value={accountForm.bio}
                  onChange={(event) => updateAccountField('bio', event.target.value)}
                  rows="3"
                  maxLength="280"
                  placeholder="A little evidence for the file…"
                />
              </label>
            )}

            {accountError && <div className="account-error" role="alert">{accountError}</div>}

            <button className="account-primary" type="submit" disabled={accountBusy}>
              {accountBusy
                ? 'WORKING…'
                : accountMode === 'register'
                  ? 'CREATE IDENTITY'
                  : accountMode === 'profile'
                    ? 'SAVE PROFILE'
                    : 'SIGN IN'}
            </button>
          </form>

          {account && (
            <footer className="account-footer">
              <div>
                <strong>@{account.handle}</strong>
                <span>{account.bio || 'Profile online. Bio optional.'}</span>
              </div>
              <button type="button" onClick={()=>{setAccountOpen(false);changeSection('settings')}}>ACCOUNT SETTINGS</button>
              <OwnerControlLink account={account} onOpen={()=>{setAccountOpen(false);setActiveNav('owner')}}/>
              <button type="button" onClick={signOut} disabled={accountBusy}>SIGN OUT</button>
            </footer>
          )}
        </section>
      )}

      {pennyOpen && (
        <section className="penny-panel" aria-label="Ask Penny">
          <header>
            <div>
              <span className="penny-panel-avatar" aria-hidden="true"><PennyActiveAvatar videoSource="https://www.wildcarddev.com/static/PennyShowsTheWay.webm" poster="https://www.wildcarddev.com/static/NursePennyPortrait.jpg" /></span>
              <p><strong>PENNY</strong><small>WILDCARD CONCIERGE // LIVE</small></p>
            </div>
            <div className="penny-header-actions">
              <button
                className="penny-clear"
                type="button"
                onClick={clearPennySession}
                disabled={pennyBusy || pennyMessages.length === 0}
              >
                CLEAR
              </button>
              <button type="button" onClick={() => setPennyOpen(false)} aria-label="Close Penny">×</button>
            </div>
          </header>

          <div className="penny-transcript" ref={chatScrollRef} aria-live="polite">
            {pennyMessages.length === 0 && (
              <div className="penny-message assistant">
                <span>ROOT // PENNY</span>
                <p>Door's open. What do you need?</p>
              </div>
            )}

            {pennyMessages.map((message) => (
              <div
                className={`penny-message ${message.role === 'user' ? 'user' : 'assistant'}`}
                key={message.id}
              >
                <span>{message.role === 'user' ? 'YOU // LOCAL SESSION' : 'ROOT // PENNY'}</span>
                <p>
                  {message.text}
                  {message.pending && <i className="typing-cursor" aria-hidden="true" />}
                </p>
              </div>
            ))}

            {pennyError && (
              <div className="penny-error" role="alert">{pennyError}</div>
            )}
          </div>

          <form className="penny-input" onSubmit={sendPennyMessage}>
            <textarea
              value={pennyDraft}
              onChange={(event) => setPennyDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  sendPennyMessage(event)
                }
              }}
              disabled={pennyBusy}
              placeholder={pennyBusy ? 'Penny is answering…' : 'Ask Penny anything…'}
              rows="1"
              maxLength="2000"
              aria-label="Message Penny"
            />
            <button
              type="submit"
              disabled={pennyBusy || !pennyDraft.trim()}
            >
              {pennyBusy ? 'LIVE' : 'SEND'}
            </button>
          </form>
        </section>
      )}

      <footer className="site-footer">
        <span>♠ WILDCARD PARTY</span>
        <p>Stage 3B identities • Persistent ownership online</p>
        <a href="https://www.wildcarddev.com" target="_blank" rel="noopener noreferrer">WILDCARD DEV</a>
      </footer>
    </div></StillMediaContext.Provider>
  )
}

export default App
