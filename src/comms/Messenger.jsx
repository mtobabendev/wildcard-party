import { useEffect, useRef, useState } from 'react'
import CommsPanel from './CommsPanel.jsx'
import PennyCore from './PennyCore.jsx'
import {creatorInboxArea} from '../../lib/creator-inbox-model.js'
import {allowsCreatorInboxRoute} from './messenger-bridge.js'
import './messenger.css'
import VipChannels,{useVipDirectory} from '../vip/VipChannels.jsx'

async function request(path, options = {}) {
  const response = await fetch(path, { ...options, credentials: 'same-origin', cache: 'no-store' })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || 'Messenger request failed.')
  return payload
}

export default function Messenger({ embedded = false, onStatus } = {}) {
  const [account, setAccount] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [handle, setHandle] = useState('')
  const [password, setPassword] = useState('')
  const [unread, setUnread] = useState(0)
  const params=new URLSearchParams(window.location.search)
  const [view, setView] = useState(!embedded&&params.get('view')==='vip'?'vip':'comms')
  const [vipUnread,setVipUnread]=useState(0)
  const vipDirectory=useVipDirectory(Boolean(account)&&view!=='vip')
  const channelUnread=view==='vip'?vipUnread:vipDirectory.filter(c=>!c.muted).reduce((sum,c)=>sum+c.unread,0)
  const totalUnread=unread+channelUnread
  useEffect(()=>{if(account)onStatus?.(totalUnread,true)},[account,totalUnread])
  const [creatorAdminAccount, setCreatorAdminAccount] = useState(null)
  const formRef = useRef(null)
  const requestedCreator=allowsCreatorInboxRoute(embedded,params.get('parent'),window.location.origin)?creatorInboxArea(params.get('creator')):''

  useEffect(() => {
    const previousTitle = document.title
    document.title = 'WildCard Messenger'
    const controller = new AbortController()
    request('/api/auth/me', { signal: controller.signal })
      .then(payload => { if (!controller.signal.aborted) { setAccount(payload.account || null); if (!payload.account) onStatus?.(0, false) } })
      .catch(err => { if (!controller.signal.aborted) setError(err.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => { controller.abort(); document.title = previousTitle }
  }, [])

  useEffect(() => {
    if (!account?.id) return undefined
    const controller = new AbortController()
    request('/api/afterhours/access?area=penny', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted && result.creatorAdmin === true) setCreatorAdminAccount(account.id) })
      .catch(() => {})
    return () => { controller.abort(); setCreatorAdminAccount(null) }
  }, [account?.id])

  async function signIn(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const login = request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handle, password }),
      })
      const payload = window.WildCardLoader?.track
        ? await window.WildCardLoader.track(login, { label: 'Signing in to WildCard Messenger…' })
        : await login
      if (!payload.account?.id) throw new Error('Account was not returned.')
      setAccount(payload.account)
      onStatus?.(0, true)
      setPassword('')
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  async function signOut() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await request('/api/auth/logout', { method: 'POST' })
      setAccount(null)
      setUnread(0)
      setVipUnread(0)
      onStatus?.(0, false)
      setView('comms')
      setPassword('')
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  return (
    <main className={embedded ? "messenger-app messenger-app--embedded" : "messenger-app"}>
      <header className="messenger-bar">
        <div><span className="messenger-brand">♠ WILDCARD MESSENGER</span>
          <small>PRIVATE COMMS{account && totalUnread > 0 ? ' · ' + totalUnread + ' unread' : ''}</small></div>
        <nav aria-label="Messenger navigation">
          {!embedded && <a href="/">Party</a>}
          {!embedded && <a href="https://www.wildcarddev.com/">WildCard DEV</a>}
          {account && <>
            <button type="button" aria-pressed={view === 'comms'} onClick={() => setView('comms')}>Messages</button>
            <button type="button" aria-pressed={view==='vip'} onClick={()=>setView('vip')}>VIP channels{channelUnread>0?' · '+channelUnread:''}</button>
            {!embedded && <button type="button" aria-pressed={view === 'penny'} onClick={() => setView('penny')}>Penny Core</button>}
            {creatorAdminAccount === account.id && <a href="/?app=afterhours-admin" target={embedded ? "_blank" : undefined} rel={embedded ? "noopener noreferrer" : undefined}>Creator Manager</a>}
            <button type="button" disabled={busy} onClick={signOut}>Sign out</button>
          </>}
        </nav>
      </header>
      {error && <p className="messenger-error" role="alert">{error}</p>}
      {loading ? <p role="status">Checking your WildCard session…</p> : !account ? (
        <form className="messenger-login panel" ref={formRef} onSubmit={signIn}>
          <h1>Sign in to Messenger</h1>
          <p>Use your existing WildCard Party account.</p>
          <label>Handle<input required autoComplete="username" value={handle} onChange={e => setHandle(e.target.value)} /></label>
          <label>Password<input required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
          <button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <a href="https://party.wildcarddev.com/" target={embedded ? "_blank" : undefined} rel="noopener noreferrer">Create an account in WildCard Party</a>
        </form>
      ) : view === 'vip' ? (
        <VipChannels key={account.id} initialArea={embedded?null:params.get('area')} onUnread={setVipUnread} />
      ) : view === 'penny' ? (
        <PennyCore key={account.id} />
      ) : (
        <CommsPanel key={account.id} account={account} accountLoading={false}
          onRequireSignIn={() => { setAccount(null); setUnread(0); onStatus?.(0, false) }}
          allowCalls={!embedded} requestedCreator={requestedCreator} onUnreadCountChange={count => { setUnread(count) }} />
      )}
    </main>
  )
}


