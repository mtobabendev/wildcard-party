import { useEffect, useState } from 'react'
import OwnerMedia from './OwnerMedia.jsx'

const AREAS = ['penny', 'kandy', 'ashley', 'lucy', 'erica', 'beth', 'jenna', 'annie', 'ling', 'jenn']
const styles = {
  page: { minHeight: '100dvh', background: '#110b1c', color: '#fbeaf5', padding: 'clamp(16px, 5vw, 48px)', font: '16px/1.6 system-ui,sans-serif' },
  panel: { maxWidth: 920, margin: '16px auto', padding: 20, border: '1px solid #99688f', borderRadius: 16, background: '#22152c' },
  input: { background: '#120b1d', color: 'white', border: '1px solid #906981', borderRadius: 8, padding: 10, minWidth: 0 },
  button: { color: '#13071b', background: '#ffb8e4', border: 0, borderRadius: 8, padding: '9px 14px', cursor: 'pointer' },
}

async function request(method, body, query = '') {
  const response = await fetch('/api/afterhours/admin' + query, {
    method, credentials: 'same-origin', cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(data.error || 'Operation failed.')
    error.status = response.status
    throw error
  }
  return data
}

export default function OwnerAccess() {
  const [members, setMembers] = useState([])
  const [search, setSearch] = useState('')
  const [form, setForm] = useState({ handle: '', displayName: '', password: '', email: '' })
  const [reset, setReset] = useState({ id: '', password: '' })
  const [grant, setGrant] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [denied, setDenied] = useState(false)
  const [authorized, setAuthorized] = useState(false)
  const [owner, setOwner] = useState(false)
  const [creatorAdminId, setCreatorAdminId] = useState(null)

  async function refresh(query = search) {
    try {
      const data = await request('GET', null, '?q=' + encodeURIComponent(query))
      setDenied(false)
      setMembers(data.members)
      setOwner(data.owner === true)
      setAuthorized(data.creatorAdmin === true)
      setCreatorAdminId(data.creatorAdminId || null)
    } catch (err) {
      if (err.status === 401 || err.status === 403) { setDenied(true); setAuthorized(false); setOwner(false) }
      setError(err.message)
    }
  }

  useEffect(() => { refresh('') }, [])

  async function perform(body, message) {
    setBusy(true); setError(''); setNotice('')
    try {
      const pending = request('POST', body)
      if (window.WildCardLoader?.track) {
        await window.WildCardLoader.track(pending, { label: 'Updating member access…' })
      } else {
        await pending
      }
      setNotice(message)
      await refresh()
      return true
    } catch (err) {
      setError(err.message)
      return false
    } finally { setBusy(false) }
  }

  async function issuePny(member){
    if(busy||!grant||grant.id!==member.id)return
    const amount=Number(grant.amount)
    if(!Number.isSafeInteger(amount)||amount<1||amount>100000)return
    if(!grant.requestId&&!window.confirm('Grant '+amount+' fictional PNY to @'+member.handle+'?'))return
    const requestId=grant.requestId||crypto.randomUUID()
    setGrant({...grant,requestId})
    setBusy(true);setError('');setNotice('')
    try{
      const data=await request('POST',{action:'grant-pny',accountId:member.id,amount,requestId})
      setNotice('PNY grant recorded for @'+member.handle+'; balance '+data.result.balance+' PNY.')
      setGrant(null)
    }catch(err){setError(err.message+' Retry this same request to avoid duplicate issuance.')}
    finally{setBusy(false)}
  }
  return <main style={styles.page}>
    <header style={{ maxWidth: 920, margin: 'auto' }}>
      <a href="/?app=messenger" style={{ color: '#ffb8e4' }}>← WildCard Messenger</a>
      <h1>♠ After Hours · Owner Gate</h1>
      <p>Creator administrators can manage all profiles and media. Membership and account administration remain Owner-only.</p>
    </header>
    {denied ? <section style={styles.panel}>
      <p role="alert">Sign in to your authorized Messenger account to manage creator content.</p>
      <a href="/?app=messenger" style={{ color: '#ffb8e4' }}>Open Messenger sign-in</a>
    </section> : authorized ? <>
      {error && <p role="alert" style={{ color: '#ffb6ac', maxWidth: 920, margin: 'auto' }}>{error}</p>}
      {notice && <p role="status" style={{ color: '#caff9d', maxWidth: 920, margin: 'auto' }}>{notice}</p>}
      {owner && <section style={styles.panel}>
        <h2>Create a Messenger member</h2>
        <form onSubmit={async event => {
          event.preventDefault()
          if (await perform({ action: 'create', ...form }, 'Member created. Access remains locked until you grant it.')) {
            setForm({ handle: '', displayName: '', password: '', email: '' })
          }
        }} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <input style={styles.input} aria-label="Username" placeholder="username" required value={form.handle} onChange={e => setForm({ ...form, handle: e.target.value })} />
          <input style={styles.input} aria-label="Display name" placeholder="Display name" required value={form.displayName} onChange={e => setForm({ ...form, displayName: e.target.value })} />
          <input style={styles.input} aria-label="Temporary password" type="password" autoComplete="new-password" minLength={10} placeholder="Temporary password" required value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
          <input style={styles.input} aria-label="Email address (optional)" type="email" autoComplete="email" maxLength={254} placeholder="Email (optional)" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
          <button style={styles.button} disabled={busy}>Create member</button>
        </form>
      </section>}
      <p><a style={{color:'#ffb8e4'}} href="/?app=live">Open creator Live studio ↗</a> · <a style={{color:'#ffb8e4'}} href="/?app=messenger&view=vip">Manage VIP channels ↗</a></p>
      <OwnerMedia owner={owner} />
      {owner && <section style={styles.panel}>
        <h2>Member permissions</h2>
        <form onSubmit={e => { e.preventDefault(); refresh() }} style={{ display: 'flex', gap: 8 }}>
          <input style={{ ...styles.input, flex: 1 }} aria-label="Find member" placeholder="Search username or name" value={search} onChange={e => setSearch(e.target.value)} />
          <button type="submit" style={styles.button} disabled={busy}>Find</button>
        </form>
        <p>Showing up to 60 matching accounts. Each switch is independent.</p>
        <p>Creator co-administrator: {creatorAdminId ? 'Assigned · full creator access' : 'Not assigned'}. Select Kandy’s existing verified account below. Only one co-administrator is permitted.</p>
        {creatorAdminId && <button type="button" style={styles.button} disabled={busy} onClick={()=>perform({action:'revoke-creator-admin'},'Creator administrator removed.')}>Revoke creator administrator</button>}
        {members.map(member => <article key={member.id} style={{ padding: '12px 0', borderTop: '1px solid #5b3e61' }}>
          <strong>@{member.handle}</strong> <span>({member.displayName})</span>
          {member.email && <p style={{ margin: '3px 0', color: '#dfc5db', fontSize: 13 }}>Email (unverified): {member.email}</p>}
          <button type="button" style={styles.button} disabled={busy || creatorAdminId === member.id} onClick={()=>{if(window.confirm('Assign full creator content access to @'+member.handle+'? This replaces the current co-administrator.')) perform({action:'assign-creator-admin',accountId:member.id},'Creator administrator assigned.')}}>{creatorAdminId===member.id?'Creator administrator ✓':'Assign creator administrator'}</button>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            {AREAS.map(area => {
              const allowed = member.areas.includes(area)
              return <button type="button" key={area} disabled={busy} style={{ ...styles.button, background: allowed ? '#baff91' : '#e2cada' }}
                aria-label={area + ' access for ' + member.handle + ': ' + (allowed ? 'approved' : 'locked')}
                onClick={() => perform({ action: allowed ? 'revoke' : 'grant', accountId: member.id, area }, (allowed ? 'Revoked ' : 'Granted ') + area + ' access for @' + member.handle)}>
                {area.toUpperCase()} {allowed ? '✓ Approved' : '🔒 Locked'}
              </button>
            })}
            <button type="button" style={styles.button} disabled={busy||!!grant?.requestId} onClick={()=>setGrant({id:member.id,amount:'666',requestId:null})}>Grant fictional PNY</button>
            <button type="button" style={{ ...styles.button, background: '#d0a8d0' }} onClick={() => setReset({ id: member.id, password: '' })}>Reset password</button>
          </div>
          {grant?.id===member.id&&<form onSubmit={e=>{e.preventDefault();void issuePny(member)}} style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:12}}>
            <label>Fictional PNY <input style={styles.input} aria-label={'PNY grant for '+member.handle} type="number" min={1} max={100000} step={1} required value={grant.amount} disabled={busy||!!grant.requestId} onChange={e=>setGrant({...grant,amount:e.target.value})}/></label>
            <button type="submit" style={styles.button} disabled={busy}>{grant.requestId?'Retry same grant':'Confirm grant'}</button>
            <button type="button" style={styles.button} disabled={busy} onClick={()=>{if(!grant.requestId||window.confirm('The previous request may already have succeeded. Check the member ledger before starting another grant. Close this form?'))setGrant(null)}}>Cancel</button>
          </form>}
          {reset.id === member.id && <form onSubmit={async e => {
            e.preventDefault()
            if (await perform({ action: 'reset-password', accountId: member.id, password: reset.password }, 'Password reset; all existing sessions revoked. Share the new password privately.')) setReset({ id: '', password: '' })
          }} style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <input style={styles.input} type="password" aria-label={'New password for ' + member.handle} autoComplete="new-password" minLength={10} required value={reset.password} onChange={e => setReset({ ...reset, password: e.target.value })} placeholder="New temporary password" />
            <button style={styles.button} disabled={busy}>Save new password</button>
            <button type="button" style={styles.button} onClick={() => setReset({ id: '', password: '' })}>Cancel</button>
          </form>}
        </article>)}
      </section>}
    </> : <p role="status" style={styles.panel}>{error || 'Checking creator access…'}</p>}
  </main>
}

