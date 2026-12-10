import { createHmac } from 'node:crypto'

// Bounded, idempotent snapshots: descriptions and candidates can arrive independently.
export function normalizeRtcSignal(value, role) {
  if (!value || typeof value !== 'object' || !['caller','callee'].includes(role)) return null
  const description = value.description
  if (description != null && (description.type !== (role === 'caller' ? 'offer' : 'answer') ||
      typeof description.sdp !== 'string' || !description.sdp.startsWith('v=0') || description.sdp.length > 65536)) return null
  if (!Array.isArray(value.candidates) || value.candidates.length > 128 || typeof value.complete !== 'boolean') return null
  const candidates = []
  for (const c of value.candidates) {
    if (!c || typeof c.candidate !== 'string' || !c.candidate.startsWith('candidate:') || c.candidate.length > 2048 ||
        (c.sdpMid != null && (typeof c.sdpMid !== 'string' || c.sdpMid.length > 128)) ||
        (c.sdpMLineIndex != null && (!Number.isInteger(c.sdpMLineIndex) || c.sdpMLineIndex < 0 || c.sdpMLineIndex > 32)) ||
        (c.usernameFragment != null && (typeof c.usernameFragment !== 'string' || c.usernameFragment.length > 256))) return null
    candidates.push({candidate:c.candidate,sdpMid:c.sdpMid??null,sdpMLineIndex:c.sdpMLineIndex??null,usernameFragment:c.usernameFragment??null})
  }
  return { description: description ? {type:description.type,sdp:description.sdp} : null, candidates, complete:value.complete }
}

export function rtcConfiguration(accountId, env=process.env, now=Date.now()) {
  if (env.RTC_LAN_ONLY === '1') return {iceServers:[],iceTransportPolicy:'all'}
  const iceServers = [{urls:'stun:stun.cloudflare.com:3478'}]
  const urls=(env.RTC_TURN_URLS||'').split(',').map(s=>s.trim()).filter(Boolean)
  const secret=env.RTC_TURN_SECRET
  if (secret && urls.length && urls.every(url=>/^turns?:[^\s]+$/.test(url))) {
    // coturn REST API temporary credentials; never send the shared secret.
    const username = Math.floor(now/1000+3600)+':'+accountId
    iceServers.push({urls,username,credential:createHmac('sha1',secret).update(username).digest('base64')})
  }
  return {iceServers,iceTransportPolicy:'all'}
}
