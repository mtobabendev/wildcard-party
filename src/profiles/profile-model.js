// Identity is derived from the signed-in account, never a display-name match.
export function memberTimeline(posts, accountId) {
  if (!accountId || !Array.isArray(posts)) return []
  return posts.filter(post => post.persisted && post.accountId === accountId)
}
export function profileInitial(displayName) {
  return Array.from((displayName || '').trim())[0]?.toUpperCase() || '♠'
}
