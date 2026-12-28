// Keep bundles bounded for low-bandwidth devices. Each file retains the existing 10 MiB cap.
export const MAX_MESSAGE_ATTACHMENTS = 8

export function parseAttachmentBundle(body) {
  if (!body || typeof body !== 'object') return null
  if (body.attachments !== undefined && body.attachment != null) return null
  const values = body.attachments !== undefined
    ? body.attachments : body.attachment == null ? [] : [body.attachment]
  if (!Array.isArray(values) || values.length > MAX_MESSAGE_ATTACHMENTS) return null
  const result = []
  const seen = new Set()
  for (const value of values) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const key = typeof value.key === 'string' ? value.key.trim() : ''
    const originalName = typeof value.originalName === 'string' ? value.originalName : ''
    if (!key || key.length > 1024 || !originalName.trim() || seen.has(key)) return null
    seen.add(key)
    result.push({ key, originalName })
  }
  return result
}
