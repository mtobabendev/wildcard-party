// UI-only inbox helpers. The server remains authoritative for unread and presence.
export function filterConversations(conversations, query = '', filter = 'all') {
  const search = query.trim().toLocaleLowerCase().replace(/^@/, '')
  return conversations.filter(conversation => {
    if (filter === 'restricted') { if (!conversation.preferences?.restricted) return false }
    else if (conversation.preferences?.restricted) return false
    if (filter === 'archived') { if (!conversation.preferences?.archived) return false }
    else if (filter !== 'restricted' && conversation.preferences?.archived) return false
    if (filter === 'favorites' && !conversation.preferences?.favorite) return false
    if (filter === 'unread' && !(Number(conversation.unreadCount) > 0)) return false
    if (filter === 'online' && conversation.otherPresence?.isOnline !== true) return false
    return !search || [conversation.preferences?.nickname, conversation.otherAccount?.displayName, conversation.otherAccount?.handle,
      conversation.latestMessage?.body].some(value => String(value || '').toLocaleLowerCase().includes(search))
  })
}

export function conversationTimestamp(value, now = new Date()) {
  const date = new Date(value || '')
  if (!Number.isFinite(date.getTime())) return ''
  if (date.toDateString() === now.toDateString()) {
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
  }
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) }).format(date)
}
