import { POLL } from './poll-policy.js'
import {startVisiblePoll} from './visible-poll.js'
import { Fragment, useEffect, useRef, useState } from 'react'
import './comms.css'
import NativeCall from './NativeCall.jsx'
import ConversationMediaGallery from './ConversationMediaGallery.jsx'
import {conversationMedia,messageAttachments} from './conversation-gallery.js'
import {MAX_MESSAGE_ATTACHMENTS} from '../../lib/comms-attachment-bundle.js'
import ConversationMenu from './ConversationMenu.jsx'
import { filterConversations, conversationTimestamp } from './inbox-model.js'
import {CREATOR_BOTS,creatorInboxArea,creatorInboxTarget} from '../../lib/creator-inbox-model.js'

const MAX_ATTACHMENT_BYTES = 10485760
const ALLOWED_ATTACHMENT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
  'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
])
const ATTACHMENT_ACCEPT = [
  ...ALLOWED_ATTACHMENT_TYPES,
  'audio/*',
  'video/*',
].join(',')

function normalizedAttachmentType(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

function isAllowedAttachmentType(value) {
  const type = normalizedAttachmentType(value)
  return (
    ALLOWED_ATTACHMENT_TYPES.has(type) ||
    type.startsWith('audio/') ||
    type.startsWith('video/')
  )
}

const mediaPlaybackSupport = new Map()

function canPlayAttachmentMedia(attachment) {
  const contentType = normalizedAttachmentType(attachment?.contentType)
  const mediaKind = attachment?.isAudio
    ? 'audio'
    : attachment?.isVideo
      ? 'video'
      : ''

  if (!contentType || !mediaKind || typeof document === 'undefined') return false

  const cacheKey = `${mediaKind}:${contentType}`
  if (mediaPlaybackSupport.has(cacheKey)) {
    return mediaPlaybackSupport.get(cacheKey)
  }

  const media = document.createElement(mediaKind)
  const supported = Boolean(media.canPlayType(contentType))
  mediaPlaybackSupport.set(cacheKey, supported)
  return supported
}

function safeAttachmentName(value) {
  const source = typeof value === 'string' ? value : ''
  const basename = source.split(/[\\/]/).pop() || ''
  const cleaned = basename
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180)

  return cleaned || 'attachment'
}

function readableBytes(value) {
  const bytes = Number(value)
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(bytes >= 10240 ? 0 : 1)} KB`
  return `${(bytes / 1048576).toFixed(bytes >= 10485760 ? 0 : 1)} MB`
}

function dedupeMessages(items) {
  const seen = new Set()
  return items.filter((message) => {
    if (!message?.id || seen.has(message.id)) return false
    seen.add(message.id)
    return true
  })
}

function previewText(message) {
  const body = message?.body?.replace(/\s+/g, ' ').trim()
  if (body) return body
  const attachments = messageAttachments(message)
  if (attachments.length > 1) return `📎 ${attachments.length} attachments`
  if (attachments[0]?.name) return `📎 ${attachments[0].name}`
  return 'No messages yet.'
}

function initials(account) {
  const source = account?.displayName || account?.handle || '?'
  return source.trim().slice(0, 2).toUpperCase()
}

function ConversationAvatar({ account, online = false }) {
  const src = account?.isCreatorAssistant ? '' : account?.isAutomated
    ? '/assets/penny/card-art/PennyFBProfilePic1-poster.webp'
    : account?.id ? '/api/profile?image=avatar&member=' + encodeURIComponent(account.id) : ''
  const [loaded, setLoaded] = useState(false)
  return (
    <span className={'comms-avatar'+(online?' comms-avatar--online':'')+(account?.isAutomated?' comms-avatar--automated':'')} aria-label={account?.isCreatorAssistant?'Automated inbox':online?'Online':undefined}>
      <span className="comms-sigil" aria-hidden="true">
        {initials(account)}
        {src && <img src={src} alt="" loading="lazy" decoding="async"
          className={loaded ? 'comms-avatar-image loaded' : 'comms-avatar-image'}
          onLoad={() => setLoaded(true)} onError={() => setLoaded(false)} />}
      </span>
      {online && <span className="comms-online-dot" aria-hidden="true" />}
    </span>
  )
}

function presenceText(presence) {
  if (presence?.isCreatorAssistant) return 'AUTOMATED INBOX'
  if (presence?.isAutomated) return presence.isOnline ? 'AI AVAILABLE' : 'AI OFFLINE'
  if (presence?.isOnline === true) return 'ONLINE'

  const stamp = new Date(presence?.lastActiveAt || '').getTime()
  if (!Number.isFinite(stamp)) return 'OFFLINE'

  const minutes = Math.max(0, Math.floor((Date.now() - stamp) / 60000))
  if (minutes < 1) return 'ACTIVE <1M AGO'
  if (minutes < 60) return `ACTIVE ${minutes}M AGO`

  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `ACTIVE ${hours}H AGO`

  const days = Math.floor(hours / 24)
  return `ACTIVE ${days}D AGO`
}

function numericUnreadCount(value) {
  const count = Number(value)
  return Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0
}

function displayUnreadCount(value) {
  const count = numericUnreadCount(value)
  return count > 99 ? '99+' : String(count)
}

function compareMessageOrder(left, right) {
  const leftCreatedAt = String(left?.createdAt || '')
  const rightCreatedAt = String(right?.createdAt || '')

  if (leftCreatedAt !== rightCreatedAt) {
    return leftCreatedAt > rightCreatedAt ? 1 : -1
  }

  const leftId = String(left?.id || left?.messageId || '').toLowerCase()
  const rightId = String(right?.id || right?.messageId || '').toLowerCase()

  if (leftId === rightId) return 0
  return leftId > rightId ? 1 : -1
}

export default function CommsPanel({
  account,
  accountLoading = false,
  onRequireSignIn,
  onUnreadCountChange,
  allowCalls = true,
  requestedCreator = '',
}) {
  const [conversations, setConversations] = useState([])
  const [selectedConversation, setSelectedConversation] = useState(null)
  const [messages, setMessages] = useState([])
  const [hasOlder, setHasOlder] = useState(false)
  const [mobilePane, setMobilePane] = useState('list')
  const [conversationBusy, setConversationBusy] = useState(false)
  const [historyBusy, setHistoryBusy] = useState(false)
  const [sendBusy, setSendBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const [inboxStatus, setInboxStatus] = useState('loading')
  const [creatorInboxMissing,setCreatorInboxMissing] = useState('')
  const creatorInboxHandledRef=useRef('')
  const [inboxQuery, setInboxQuery] = useState('')
  const [inboxFilter, setInboxFilter] = useState('all')
  const [composeOpen, setComposeOpen] = useState(false)
  const [searchRan, setSearchRan] = useState(false)
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchBusy, setSearchBusy] = useState(false)
  const [otherReadThrough, setOtherReadThrough] = useState(null)
  const [attachmentFiles, setAttachmentFiles] = useState([])
  const [sendStage, setSendStage] = useState('')
  const [galleryAttachment,setGalleryAttachment]=useState(null)
  const galleryItems=conversationMedia(messages,selectedConversation?.id)
  useEffect(()=>{setGalleryAttachment(null)},[selectedConversation?.id,account?.id])

  const messageViewportRef = useRef(null)
  const historyControllerRef = useRef(null)
  const allControllersRef = useRef(new Set())
  const pollControllersRef = useRef(new Set())
  const messagesRef = useRef([])
  const shouldScrollRef = useRef(false)
  const pendingSendIdsRef = useRef(new Map())
  const selectedConversationRef = useRef(null)
  const mobilePaneRef = useRef('list')
  const readMarkedRef = useRef(new Map())
  const readInFlightRef = useRef(false)
  const pendingReadRef = useRef(null)
  const attachmentInputRef = useRef(null)
  const draftsRef = useRef(new Map())
  const accountSearchRef = useRef(null)

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  useEffect(() => {
    selectedConversationRef.current = selectedConversation
  }, [selectedConversation])

  useEffect(() => {
    mobilePaneRef.current = mobilePane
  }, [mobilePane])

  useEffect(() => {
    const viewport = messageViewportRef.current
    if (!viewport) return undefined

    function handleWheel(event) {
      if (window.innerWidth <= 820 || event.deltaY === 0) return

      const canScrollUp = viewport.scrollTop > 0
      const canScrollDown = (
        viewport.scrollTop + viewport.clientHeight < viewport.scrollHeight - 1
      )

      const shouldCapture = (
        (event.deltaY < 0 && canScrollUp) ||
        (event.deltaY > 0 && canScrollDown)
      )

      if (!shouldCapture) return

      const delta = event.deltaMode === 1
        ? event.deltaY * 16
        : event.deltaMode === 2
          ? event.deltaY * viewport.clientHeight
          : event.deltaY

      event.preventDefault()
      viewport.scrollTop += delta
    }

    viewport.addEventListener('wheel', handleWheel, { passive: false })

    return () => {
      viewport.removeEventListener('wheel', handleWheel)
    }
  }, [selectedConversation?.id])

  useEffect(() => () => {
    historyControllerRef.current?.abort()
    for (const controller of allControllersRef.current) controller.abort()
    allControllersRef.current.clear()
    pollControllersRef.current.clear()
  }, [])

  useEffect(() => {
    setConversations([])
    setSelectedConversation(null)
    setMessages([])
    setHasOlder(false)
    setMobilePane('list')
    setOtherReadThrough(null)
    setInboxStatus('loading')
    setCreatorInboxMissing('')
    creatorInboxHandledRef.current=''
    setInboxQuery('')
    setInboxFilter('all')
    setComposeOpen(false)
    setSearch('')
    setSearchResults([])
    setSearchRan(false)
    setDraft('')
    draftsRef.current.clear()
    setAttachmentFiles([])
    setSendStage('')
    setError('')
    selectedConversationRef.current = null
    mobilePaneRef.current = 'list'
    pendingSendIdsRef.current.clear()
    readMarkedRef.current.clear()
    pendingReadRef.current = null
    onUnreadCountChange?.(0)
  }, [account?.id])

  useEffect(() => {
    if (!shouldScrollRef.current || !messageViewportRef.current) return
    shouldScrollRef.current = false
    messageViewportRef.current.scrollTop = messageViewportRef.current.scrollHeight
  }, [messages])

  async function requestJson(url, options = {}, suppliedController = null) {
    const controller = suppliedController || new AbortController()
    allControllersRef.current.add(controller)

    try {
      const response = await fetch(url, {
        ...options,
        cache: 'no-store',
        signal: controller.signal,
      })
      const payload = await response.json().catch(() => ({}))

      if (!response.ok) {
        const requestError = new Error(payload?.error || 'COMMS request failed.')
        requestError.status = response.status
        throw requestError
      }

      return payload
    } finally {
      allControllersRef.current.delete(controller)
      pollControllersRef.current.delete(controller)
    }
  }

  async function loadConversations({ quiet = false, controller = null, polling = false } = {}) {
    if (!account?.id) return []

    if (!quiet) setConversationBusy(true)

    try {
      const payload = await requestJson('/api/comms/conversations', {}, controller)
      if(controller?.signal.aborted)return []
      const next = Array.isArray(payload.conversations) ? payload.conversations : []
      setConversations(next)
      setInboxStatus('ready')
      onUnreadCountChange?.(
        next.reduce((sum, conversation) => sum + (conversation.preferences?.muted || conversation.preferences?.archived || conversation.preferences?.restricted ? 0 : numericUnreadCount(conversation.unreadCount)), 0),
      )
      setSelectedConversation((current) => {
        if (!current) return current
        return next.find((conversation) => conversation.id === current.id) || current
      })
      return next
    } catch (requestError) {
      if (requestError?.name !== 'AbortError') setInboxStatus(current => current === 'ready' ? current : 'error')
      if (requestError?.name !== 'AbortError' && !quiet) {
        setError(requestError?.message || 'Conversations could not be loaded.')
      }
      if(polling)throw requestError
      return []
    } finally {
      if (!quiet) setConversationBusy(false)
    }
  }

  async function updateConversationPreferences(conversation,preferences) {
    const payload=await requestJson('/api/comms/conversations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'preferences',conversationId:conversation.id,preferences})})
    if (!payload.preferences) throw new Error('Conversation settings were not saved.')
    const update=item=>item.id===conversation.id?{...item,preferences:payload.preferences}:item
    setConversations(current=>current.map(update))
    setSelectedConversation(current=>current?update(current):current)
    if(preferences.archived===true||preferences.restricted===true){
      historyControllerRef.current?.abort()
      selectedConversationRef.current=null
      setSelectedConversation(null);setMessages([]);setHasOlder(false);setMobilePane('list');mobilePaneRef.current='list'
    }
    await loadConversations({quiet:true})
  }

  async function blockConversation(conversation) {
    await requestJson('/api/friends',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'block',targetId:conversation.otherAccount.id})})
    historyControllerRef.current?.abort()
    for(const controller of pollControllersRef.current) controller.abort()
    selectedConversationRef.current=null
    setSelectedConversation(null)
    setMessages([])
    setHasOlder(false)
    setMobilePane('list')
    mobilePaneRef.current='list'
    setConversations(current=>current.filter(item=>item.id!==conversation.id))
    await loadConversations({quiet:true})
  }

  async function flushReadQueue() {
    if (readInFlightRef.current || !pendingReadRef.current) return

    const target = pendingReadRef.current
    pendingReadRef.current = null
    readInFlightRef.current = true

    try {
      const payload = await requestJson('/api/comms/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: target.conversationId,
          messageId: target.message.id,
        }),
      })

      if (payload.readState?.messageId) {
        const existing = readMarkedRef.current.get(target.conversationId)
        if (!existing || compareMessageOrder(payload.readState, existing) > 0) {
          readMarkedRef.current.set(target.conversationId, payload.readState)
        }

        setConversations((current) => current.map((conversation) => (
          conversation.id === target.conversationId
            ? { ...conversation, unreadCount: 0 }
            : conversation
        )))
      }

      if (Number.isFinite(Number(payload.unreadCount))) {
        onUnreadCountChange?.(numericUnreadCount(payload.unreadCount))
      }
    } catch (requestError) {
      if (requestError?.name !== 'AbortError') {
        console.error('COMMS read sync failed', requestError)
      }
    } finally {
      readInFlightRef.current = false
      if (pendingReadRef.current) {
        flushReadQueue()
      }
    }
  }

  function queueConversationRead(conversationId, message) {
    if (
      document.hidden ||
      !conversationId ||
      !message?.id ||
      !message?.createdAt ||
      selectedConversationRef.current?.id !== conversationId ||
      mobilePaneRef.current !== 'chat'
    ) {
      return
    }

    const targetMessage = {
      id: message.id,
      createdAt: message.createdAt,
    }
    const marked = readMarkedRef.current.get(conversationId)

    if (marked && compareMessageOrder(marked, targetMessage) >= 0) return

    const pending = pendingReadRef.current
    if (
      pending?.conversationId === conversationId &&
      compareMessageOrder(pending.message, targetMessage) >= 0
    ) {
      return
    }

    pendingReadRef.current = {
      conversationId,
      message: targetMessage,
    }

    flushReadQueue()
  }

  async function pollMessages(conversationId, controller = null) {
    if (!account?.id || !conversationId) return

    const current = messagesRef.current
    const lastMessage = current[current.length - 1]
    const suffix = lastMessage?.id
      ? `&after=${encodeURIComponent(lastMessage.id)}`
      : ''

    try {
      const payload = await requestJson(
        `/api/comms/messages?conversationId=${encodeURIComponent(conversationId)}${suffix}`,
        {},
        controller,
      )
      if(controller?.signal.aborted||selectedConversationRef.current?.id!==conversationId)return 200
      setOtherReadThrough(payload.otherReadThrough || null)

      const incoming = Array.isArray(payload.messages) ? payload.messages : []
      if (!incoming.length) return 200

      shouldScrollRef.current = true
      setMessages((existing) => dedupeMessages([...existing, ...incoming]))

      if (!document.hidden) {
        queueConversationRead(conversationId, incoming[incoming.length - 1])
      }
      return 200
    } catch (requestError) {
      if (requestError?.name !== 'AbortError') {
        setError(requestError?.message || 'New messages could not be checked.')
      }
      return requestError?.status||0
    }
  }

  useEffect(() => {
    if (!account?.id) return undefined

    return startVisiblePoll(async controller=>{
      pollControllersRef.current.add(controller)
      await loadConversations({quiet:true,controller,polling:true})
      return 200
    },{interval:POLL.conversations})
  }, [account?.id])

  useEffect(()=>{
    if(!account?.id||!selectedConversation?.id)return undefined
    const id=selectedConversation.id
    return startVisiblePoll(async controller=>{
      // Initial history fetch owns the first page; never merge a different chat's messages.
      if(historyControllerRef.current||selectedConversationRef.current?.id!==id)return 200
      pollControllersRef.current.add(controller)
      return await pollMessages(id,controller)
    },{interval:POLL.activeConversation,immediate:false})
  },[account?.id,selectedConversation?.id])

  useEffect(()=>{
    const area=creatorInboxArea(requestedCreator)
    if(!account?.id||!area||inboxStatus!=='ready'||sendBusy||creatorInboxHandledRef.current===account.id+'/'+area)return
    creatorInboxHandledRef.current=account.id+'/'+area
    const target=creatorInboxTarget(conversations,area)
    if(target&&!selectedConversationRef.current)selectConversation(target)
    else if(!target)setCreatorInboxMissing(area)
  },[account?.id,requestedCreator,inboxStatus,conversations,sendBusy])

  async function selectConversation(conversation) {
    if (!conversation?.id || sendBusy) return
    const previousId = selectedConversationRef.current?.id
    if (previousId !== conversation.id) {
      if (previousId) draftsRef.current.set(previousId, { draft, attachmentFiles })
      const saved = draftsRef.current.get(conversation.id)
      setDraft(saved?.draft || '')
      setAttachmentFiles(saved?.attachmentFiles || [])
      if (attachmentInputRef.current) attachmentInputRef.current.value = ''
    }
    setComposeOpen(false)

    historyControllerRef.current?.abort()
    const controller = new AbortController()
    historyControllerRef.current = controller

    setSelectedConversation(conversation)
    selectedConversationRef.current = conversation
    setMobilePane('chat')
    mobilePaneRef.current = 'chat'
    setMessages([])
    setOtherReadThrough(null)
    setHasOlder(false)
    setHistoryBusy(true)
    setError('')
    shouldScrollRef.current = true

    try {
      const payload = await requestJson(
        `/api/comms/messages?conversationId=${encodeURIComponent(conversation.id)}`,
        {},
        controller,
      )
      if(controller.signal.aborted||selectedConversationRef.current?.id!==conversation.id)return
      const initialMessages = dedupeMessages(
        Array.isArray(payload.messages) ? payload.messages : [],
      )
      setMessages(initialMessages)
      setOtherReadThrough(payload.otherReadThrough || null)
      setHasOlder(initialMessages.length === 50)

      const newestMessage = initialMessages[initialMessages.length - 1]
      if (newestMessage && !document.hidden) {
        queueConversationRead(conversation.id, newestMessage)
      }
    } catch (requestError) {
      if (requestError?.name !== 'AbortError') {
        setError(requestError?.message || 'Message history could not be loaded.')
      }
    } finally {
      if (historyControllerRef.current === controller) {
        historyControllerRef.current = null
        setHistoryBusy(false)
      }
    }
  }

  async function loadEarlier() {
    const conversationId = selectedConversation?.id
    const firstMessage = messagesRef.current[0]
    if (!conversationId || !firstMessage?.id || historyBusy) return

    setHistoryBusy(true)
    setError('')
    const viewport = messageViewportRef.current
    const previousHeight = viewport?.scrollHeight || 0

    try {
      const payload = await requestJson(
        `/api/comms/messages?conversationId=${encodeURIComponent(conversationId)}&before=${encodeURIComponent(firstMessage.id)}`,
      )
      const older = Array.isArray(payload.messages) ? payload.messages : []
      setOtherReadThrough(payload.otherReadThrough || null)

      setMessages((current) => dedupeMessages([...older, ...current]))
      setHasOlder(older.length === 50)

      if (viewport && older.length) {
        window.requestAnimationFrame(() => {
          const addedHeight = viewport.scrollHeight - previousHeight
          viewport.scrollTop += addedHeight
        })
      }
    } catch (requestError) {
      if (requestError?.name !== 'AbortError') {
        setError(requestError?.message || 'Earlier messages could not be loaded.')
      }
    } finally {
      setHistoryBusy(false)
    }
  }

  async function discoverAccounts(event) {
    event?.preventDefault()
    const query = search.trim()

    if (query.length < 2) {
      setSearchResults([])
      setError('Enter at least 2 characters to find another account.')
      return
    }

    setSearchBusy(true)
    setSearchRan(false)
    setError('')

    try {
      const payload = await requestJson(
        `/api/comms/accounts?q=${encodeURIComponent(query)}`,
      )
      setSearchResults(Array.isArray(payload.accounts) ? payload.accounts : [])
      setSearchRan(true)
    } catch (requestError) {
      if (requestError?.name !== 'AbortError') {
        setError(requestError?.message || 'Account search failed.')
      }
    } finally {
      setSearchBusy(false)
    }
  }

  async function openConversation(accountResult) {
    if (!accountResult?.id || sendBusy) return

    setConversationBusy(true)
    setError('')

    try {
      const payload = await requestJson('/api/comms/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: accountResult.id }),
      })
      const conversation = payload.conversation

      if (!conversation?.id) {
        throw new Error('The conversation did not return a canonical ID.')
      }

      setConversations((current) => [
        conversation,
        ...current.filter((item) => item.id !== conversation.id),
      ])
      setSearch('')
      setSearchResults([])
      setSearchRan(false)
      setInboxQuery('')
      setInboxFilter('all')
      await selectConversation(conversation)
    } catch (requestError) {
      if (requestError?.name !== 'AbortError') {
        setError(requestError?.message || 'Conversation could not be opened.')
      }
    } finally {
      setConversationBusy(false)
    }
  }

  function fingerprintFile(file) {
    return [safeAttachmentName(file.name), file.type, file.size, file.lastModified]
  }

  function attachmentError(files) {
    if (files.length > MAX_MESSAGE_ATTACHMENTS) return 'Attach up to eight files per message.'
    if (files.some(file => !isAllowedAttachmentType(file.type))) return 'That attachment type is not supported.'
    if (files.some(file => !Number.isSafeInteger(file.size) || file.size < 1 || file.size > MAX_ATTACHMENT_BYTES))
      return 'Attachments must be between 1 byte and 10 MiB.'
    return ''
  }

  function handleAttachmentSelection(event) {
    const selected = Array.from(event.target.files || [])
    event.target.value = ''
    if (!selected.length) return
    const next = [...attachmentFiles]
    const fingerprints = new Set(next.map(file => JSON.stringify(fingerprintFile(file))))
    for (const file of selected) {
      const fingerprint = JSON.stringify(fingerprintFile(file))
      if (!fingerprints.has(fingerprint)) { next.push(file); fingerprints.add(fingerprint) }
    }
    const invalid = attachmentError(next)
    if (invalid) { setError(invalid); return }
    setError('')
    setAttachmentFiles(next)
  }

  function removeAttachment(index) {
    setAttachmentFiles(current => current.filter((_, i) => i !== index))
    if (attachmentInputRef.current) attachmentInputRef.current.value = ''
  }

  async function sendMessage() {
    const conversationId = selectedConversation?.id
    const body = draft.trim()
    const files = attachmentFiles
    if (!conversationId || (!body && !files.length) || sendBusy) return

    const messageLength = Array.from(body).length
    if (messageLength > 4000) {
      setError('Messages are limited to 4000 characters.')
      return
    }

    const invalid = attachmentError(files)
    if (invalid) { setError(invalid); return }

    const pendingKey = JSON.stringify([conversationId, body, files.map(fingerprintFile)])
    let pending = pendingSendIdsRef.current.get(pendingKey)

    if (!pending) {
      pending = {
        clientMessageId: crypto.randomUUID(),
        attachments: [],
      }
      pendingSendIdsRef.current.set(pendingKey, pending)
    }

    setSendBusy(true)
    setSendStage(pending.attachments.length < files.length ? 'uploading' : 'sending')
    setError('')

    try {
      // Sequential uploads avoid competing for bandwidth. Successful uploads are reused on a retry.
      for (let i = pending.attachments.length; i < files.length; i++) {
        const file = files[i]
        const safeName = safeAttachmentName(file.name)
        const authorization = await requestJson('/api/comms/attachment-upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId,
            originalName: safeName,
            contentType: file.type,
            byteSize: file.size,
          }),
        })

        if (!authorization.upload?.url || !authorization.upload?.key) {
          throw new Error('The attachment upload was not authorized correctly.')
        }

        const uploadResponse = await fetch(authorization.upload.url, {
          method: 'PUT',
          headers: {
            'Content-Type': file.type,
          },
          body: file,
        })

        if (!uploadResponse.ok) {
          const uploadError = new Error('Attachment upload failed.')
          uploadError.status = uploadResponse.status
          throw uploadError
        }

        pending.attachments.push({
          key: authorization.upload.key,
          originalName: safeName,
        })
        pendingSendIdsRef.current.set(pendingKey, pending)
      }

      setSendStage('sending')

      const payload = await requestJson('/api/comms/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId,
          clientMessageId: pending.clientMessageId,
          body,
          attachments: pending.attachments,
        }),
      })

      if (!payload.message?.id) {
        throw new Error('The server did not return the saved message.')
      }

      pendingSendIdsRef.current.delete(pendingKey)
      shouldScrollRef.current = true
      setMessages((current) => dedupeMessages([...current, payload.message]))
      setDraft('')
      draftsRef.current.delete(conversationId)
      setAttachmentFiles([])
      if (attachmentInputRef.current) attachmentInputRef.current.value = ''

      if (!document.hidden) {
        queueConversationRead(conversationId, payload.message)
      }

      await loadConversations({ quiet: true })
    } catch (requestError) {
      if (
        requestError?.name !== 'AbortError' &&
        Number.isInteger(requestError?.status) &&
        requestError.status < 500
      ) {
        pendingSendIdsRef.current.delete(pendingKey)
      }

      if (requestError?.name !== 'AbortError') {
        const ambiguous = !requestError?.status || requestError.status >= 500
        setError(
          ambiguous
            ? 'Send status is uncertain. Retry the same message to reuse its canonical send state safely.'
            : requestError?.message || 'Message could not be sent.',
        )
      }
    } finally {
      setSendStage('')
      setSendBusy(false)
    }
  }

  function handleComposerKeyDown(event) {
    if (event.key !== 'Enter' || event.shiftKey) return
    event.preventDefault()
    sendMessage()
  }

  const newestOutgoingMessage = [...messages]
    .reverse()
    .find((message) => message.senderAccountId === account?.id)
  const newestOutgoingRead = Boolean(
    newestOutgoingMessage &&
    otherReadThrough &&
    compareMessageOrder(otherReadThrough, newestOutgoingMessage) >= 0
  )

  if (accountLoading) {
    return (
      <section className="panel comms-panel comms-auth-state" aria-label="COMMS">
        <span className="comms-kicker">COMMS // ACCOUNT CHECK</span>
        <h2>Checking secure identity…</h2>
      </section>
    )
  }

  if (!account) {
    return (
      <section className="panel comms-panel comms-auth-state" aria-label="COMMS">
        <span className="comms-kicker">COMMS // SIGN-IN REQUIRED</span>
        <h2>Direct messages require a WildCard account.</h2>
        <p>COMMS uses the existing account session. No phone number or second identity is required.</p>
        <button type="button" onClick={() => onRequireSignIn?.()}>
          OPEN SIGN IN
        </button>
      </section>
    )
  }

  const visibleConversations = filterConversations(conversations, inboxQuery, inboxFilter)

  return (
    <section
      className={`panel comms-panel comms-inbox comms-pane-${mobilePane}`}
      aria-label="Direct messages"
    >
      {error && (
        <div className="comms-error" role="alert">
          {error}
          <button type="button" onClick={() => setError('')} aria-label="Dismiss COMMS error">×</button>
        </div>
      )}

      <div className="comms-shell">
        <aside className="comms-sidebar" aria-label="Messages inbox">
          <div className="comms-inbox-heading">
            <h2>Messages</h2>
            <a className="comms-community-link" href="https://discord.gg/VSrg3XKceC" target="_blank" rel="noopener noreferrer" aria-label="Open WildCard DEV Discord community in a new tab">Discord ↗</a>
            <button type="button" className="comms-new-chat" aria-label={composeOpen ? 'Close new message' : 'New message'}
              aria-expanded={composeOpen} disabled={sendBusy}
              onClick={() => {
                setComposeOpen(!composeOpen)
                setSearch('')
                setSearchResults([])
                setSearchRan(false)
                if (!composeOpen) requestAnimationFrame(() => accountSearchRef.current?.focus())
              }}>
              {composeOpen ? 'Close' : '+ New message'}
            </button>
          </div>
          {creatorInboxMissing && <p className="comms-empty" role="status">
            No accessible {CREATOR_BOTS[creatorInboxMissing].name} updates conversation. Check Archived or Restricted, or visit <a href={'https://www.wildcarddev.com/'+creatorInboxMissing+'/after-hours'}>{CREATOR_BOTS[creatorInboxMissing].name} After Hours</a> to subscribe.
            <button type="button" onClick={()=>setCreatorInboxMissing('')} aria-label="Dismiss creator inbox notice">×</button>
          </p>}
          {composeOpen && (
            <div className="comms-new-chat-panel">
              <form className="comms-search" onSubmit={discoverAccounts}>
                <label htmlFor="comms-account-search">Find someone to message</label>
                <div>
                  <input ref={accountSearchRef} id="comms-account-search" value={search}
                    onChange={event => { setSearch(event.target.value); setSearchRan(false); setSearchResults([]) }}
                    placeholder="Name or @handle" autoComplete="off" />
                  <button type="submit" disabled={searchBusy || search.trim().length < 2}>
                    {searchBusy ? 'Searching…' : 'Find'}
                  </button>
                </div>
              </form>
              {searchRan && searchResults.length === 0 && <p className="comms-empty" role="status">No accounts found.</p>}
              {searchResults.length > 0 && (
                <div className="comms-search-results" aria-label="Account search results">
                  {searchResults.map(result => (
                    <button type="button" key={result.id} onClick={() => openConversation(result)}
                      disabled={conversationBusy || sendBusy}>
                      <ConversationAvatar key={result.id} account={result} />
                      <span><strong>{result.displayName}</strong><small>@{result.handle}</small></span>
                      <b>Message</b>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="comms-inbox-tools">
            <input type="search" aria-label="Search conversations" placeholder="Search conversations"
              value={inboxQuery} onChange={event => setInboxQuery(event.target.value)} autoComplete="off" />
            <div className="comms-inbox-filters" role="group" aria-label="Filter conversations">
              {[['all', 'All'], ['unread', 'Unread'], ['online', 'Online'], ['favorites', 'Favorites'], ['archived', 'Archived'], ['restricted', 'Restricted']].map(([value, label]) => (
                <button type="button" key={value} aria-pressed={inboxFilter === value}
                  onClick={() => setInboxFilter(value)}>{label}</button>
              ))}
            </div>
          </div>
          <div className="comms-conversation-list" aria-label="Conversations">
            {inboxStatus === 'loading' && <p className="comms-empty" role="status">Loading conversations…</p>}
            {inboxStatus === 'error' && <p className="comms-empty" role="status">Could not load messages. Retrying when connected.</p>}
            {inboxStatus === 'ready' && !conversationBusy && visibleConversations.length === 0 && (
              <p className="comms-empty">{conversations.length === 0 ? 'No messages yet. Start a new message to connect.' : 'No matching conversations.'}</p>
            )}
            {visibleConversations.map(conversation => {
              const unread = numericUnreadCount(conversation.unreadCount)
              const stamp = conversationTimestamp(conversation.latestMessage?.createdAt)
              return (
                <button type="button" key={conversation.id}
                  className={selectedConversation?.id === conversation.id ? 'active' : ''}
                  aria-current={selectedConversation?.id === conversation.id ? 'true' : undefined}
                  disabled={sendBusy} onClick={() => selectConversation(conversation)}>
                  <ConversationAvatar key={conversation.otherAccount?.id} account={conversation.otherAccount}
                    online={conversation.otherPresence?.isOnline === true} />
                  <span className="comms-conversation-copy">
                    <strong>{conversation.preferences?.favorite?'★ ':''}{conversation.preferences?.nickname || conversation.otherAccount?.displayName || 'WildCard account'}{conversation.preferences?.muted?' · Muted':''}</strong>
                    <em className={unread ? 'unread' : ''}>{previewText(conversation.latestMessage)}</em>
                  </span>
                  <span className="comms-conversation-meta">
                    {stamp && <time dateTime={conversation.latestMessage.createdAt}>{stamp}</time>}
                    {unread > 0 && <span className="comms-unread-badge" aria-label={unread + ' unread messages'}>
                      {displayUnreadCount(unread)}
                    </span>}
                  </span>
                </button>
              )
            })}
          </div>
        </aside>

        <section className="comms-chat" aria-label="Selected conversation">
          {selectedConversation ? (
            <>
              <header className="comms-chat-header">
                <button
                  className="comms-back"
                  type="button"
                  onClick={() => {
                    setMobilePane('list')
                    mobilePaneRef.current = 'list'
                  }}
                >
                  ← Inbox
                </button>
                <ConversationAvatar key={selectedConversation.otherAccount?.id} account={selectedConversation.otherAccount}
                  online={selectedConversation.otherPresence?.isOnline === true} />
                <div>
                  <strong>{selectedConversation.preferences?.nickname||selectedConversation.otherAccount?.displayName}</strong>
                  <small>
                    @{selectedConversation.otherAccount?.handle}
                    <span
                      className={`comms-presence${selectedConversation.otherPresence?.isOnline ? ' online' : ''}`}
                    >
                      {presenceText(selectedConversation.otherPresence)}
                    </span>
                  </small>
                </div>
                <ConversationMenu key={selectedConversation.id} conversation={selectedConversation}
                  onPreferences={patch=>updateConversationPreferences(selectedConversation,patch)}
                  onBlock={()=>blockConversation(selectedConversation)} />
              </header>

              {allowCalls && !selectedConversation.otherAccount?.isAutomated && (
                <NativeCall account={account} conversation={selectedConversation} />
              )}

              <div className="comms-history-tools">
                <button type="button" disabled={!galleryItems.length} onClick={()=>setGalleryAttachment(galleryItems[galleryItems.length-1]?.id)}>Photos &amp; clips{galleryItems.length?' ('+galleryItems.length+')':''}</button>
                {hasOlder ? (
                  <button type="button" onClick={loadEarlier} disabled={historyBusy}>
                    {historyBusy ? 'LOADING…' : 'LOAD EARLIER'}
                  </button>
                ) : (
                  <span>START OF LOADED HISTORY</span>
                )}
              </div>

              <div
                className="comms-messages"
                ref={messageViewportRef}
              >
                {historyBusy && messages.length === 0 && (
                  <p className="comms-empty">Loading message history…</p>
                )}

                {!historyBusy && messages.length === 0 && (
                  <p className="comms-empty">No messages yet. Open the line.</p>
                )}

                {messages.map((message) => {
                  const outgoing = message.senderAccountId === account.id
                  const attachments = messageAttachments(message)
                  const attachment = attachments.length === 1 ? attachments[0] : null
                  const attachmentUrl = attachment?.id
                    ? `/api/comms/attachment?id=${encodeURIComponent(attachment.id)}`
                    : ''
                  const isMedia = Boolean(attachment?.isAudio || attachment?.isVideo)
                  const canPlayMedia = isMedia && canPlayAttachmentMedia(attachment)

                  return (
                    <Fragment key={message.id}>
                      <article
                        className={`comms-message ${outgoing ? 'outgoing' : 'incoming'}`}
                      >
                        <time className="comms-message-time" dateTime={message.createdAt}>{conversationTimestamp(message.createdAt)}</time>
                        {message.body && <p>{message.body}</p>}
                        {attachments.length > 1 && (
                          <div className="comms-attachment-bundle" role="region" aria-label={`${attachments.length} message attachments`} tabIndex={0}>
                            {attachments.map(item => {
                              const url = `/api/comms/attachment?id=${encodeURIComponent(item.id)}`
                              return <div key={item.id} className="comms-bundle-item">
                                {item.isImage ? <button type="button" className="comms-image-open" onClick={()=>setGalleryAttachment(item.id)} aria-label={`Open ${item.name} in conversation gallery`}><img className="comms-attachment-image" src={url} alt={item.name} loading="lazy"/></button> : <>
                                  <div className="comms-file-card"><strong>{item.isVideo?'▶':item.isAudio?'♫':'📎'} {item.name}</strong><small>{readableBytes(item.size)}</small></div>
                                  {item.isVideo && canPlayAttachmentMedia(item) && <video className="comms-media-player comms-video-player" controls playsInline preload="none" src={url}/>}
                                  {item.isAudio && canPlayAttachmentMedia(item) && <audio className="comms-media-player" controls preload="none" src={url}/>}
                                  {item.isVideo && <button type="button" className="comms-gallery-open" onClick={()=>setGalleryAttachment(item.id)}>VIEW GALLERY</button>}
                                  <a className="comms-file-download" href={url} download={item.name}>DOWNLOAD</a>
                                </>}
                              </div>
                            })}
                          </div>
                        )}
                        {attachment?.isImage && attachmentUrl && (
                          <button type="button" className="comms-image-open" onClick={()=>setGalleryAttachment(attachment.id)} aria-label="Open photo in conversation gallery">
                            <img className="comms-attachment-image" src={attachmentUrl} alt={attachment.name} loading="lazy" />
                          </button>
                        )}
                        {attachment && !attachment.isImage && (
                          <div className="comms-file-card" aria-label={attachment.name}>
                            <strong>
                              {attachment.isAudio ? '♫' : attachment.isVideo ? '▶' : '📎'} {attachment.name}
                            </strong>
                            <small>
                              {attachment.contentType} • {readableBytes(attachment.size)}
                            </small>
                          </div>
                        )}
                        {outgoing && newestOutgoingRead && message.id === newestOutgoingMessage?.id && (
                          <small className="comms-read-receipt">READ</small>
                        )}
                      </article>

                      {isMedia && attachmentUrl && (
                        <div className={`comms-media-actions${outgoing ? ' outgoing' : ''}`}>
                          {canPlayMedia && attachment.isAudio && (
                            <audio
                              className="comms-media-player comms-audio-player"
                              controls
                              preload="metadata"
                              src={attachmentUrl}
                            />
                          )}
                          {canPlayMedia && attachment.isVideo && (
                            <video
                              className="comms-media-player comms-video-player"
                              controls
                              playsInline
                              preload="metadata"
                              src={attachmentUrl}
                            />
                          )}
                          {attachment.isVideo&&<button type="button" className="comms-gallery-open" onClick={()=>setGalleryAttachment(attachment.id)}>VIEW GALLERY</button>}
                          <a
                            className="comms-file-download"
                            href={attachmentUrl}
                            download={attachment.name}
                          >
                            DOWNLOAD
                          </a>
                        </div>
                      )}

                      {attachment && !attachment.isImage && !isMedia && attachmentUrl && (
                        <a
                          className={`comms-file-download${outgoing ? ' outgoing' : ''}`}
                          href={attachmentUrl}
                        >
                          DOWNLOAD
                        </a>
                      )}
                    </Fragment>
                  )
                })}
              </div>

              {galleryAttachment&&<ConversationMediaGallery items={galleryItems} selected={galleryAttachment} onSelect={setGalleryAttachment} onClose={()=>setGalleryAttachment(null)} canPlay={canPlayAttachmentMedia}/>}
              <div className="comms-composer">
                <label className="comms-visually-hidden" htmlFor="comms-message-draft">Message</label>
                <textarea
                  id="comms-message-draft"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  placeholder={`Message @${selectedConversation.otherAccount?.handle || 'account'}`}
                  rows="2"
                />
                <input
                  ref={attachmentInputRef}
                  className="comms-attachment-input"
                  type="file"
                  multiple
                  accept={ATTACHMENT_ACCEPT}
                  onChange={handleAttachmentSelection}
                />
                <div className="comms-attachment-tools">
                  <button
                    type="button"
                    onClick={() => attachmentInputRef.current?.click()}
                    disabled={sendBusy}
                  >
                    ATTACH
                  </button>
                  {attachmentFiles.length > 0 && (
                    <div className="comms-pending-bundle" aria-label="Selected attachments">
                      {attachmentFiles.map((file,index)=><span className="comms-pending-attachment" key={JSON.stringify(fingerprintFile(file))}>
                        <b>{safeAttachmentName(file.name)}</b>
                        <small>{readableBytes(file.size)}</small>
                        <button type="button" onClick={()=>removeAttachment(index)} aria-label={'Remove '+safeAttachmentName(file.name)} disabled={sendBusy}>REMOVE</button>
                      </span>)}
                    </div>
                  )}
                </div>
                <div>
                  <small>ENTER sends • SHIFT+ENTER adds a line</small>
                  <button
                    type="button"
                    onClick={sendMessage}
                    disabled={sendBusy || (!draft.trim() && !attachmentFiles.length)}
                  >
                    {sendStage === 'uploading'
                      ? 'UPLOADING…'
                      : sendBusy
                        ? 'SENDING…'
                        : 'SEND'}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="comms-no-selection">
              <span aria-hidden="true">✉</span>
              <h3>Select a conversation.</h3>
              <p>Choose a conversation or start a new message.</p>
            </div>
          )}
        </section>
      </div>
    </section>
  )
}

