import { useEffect, useRef, useState } from 'react'
import ViewportClip from '../components/ViewportClip.jsx'
import { groupPrivateMedia, linkedMediaViewer, validCollectionLabel } from './mediaCollections.js'
import { fetchPrivateMediaPages } from './privateMediaPages.js'
import './MemberArea.css'

const AREAS = ['penny', 'kandy', 'ashley', 'lucy', 'erica', 'beth', 'jenna', 'annie', 'ling', 'jenn']
const VIEWS = ['galleries', 'reels', 'music']
const PNY_HUB = 'https://www.wildcarddev.com/pennycoin/'
const COLLECTION = '/?app=pny-collection'
const locked = item => item?.pnyPrice > 0 && item.unlocked !== true
const priceLabel = amount => Number(amount).toLocaleString() + ' PNY'
async function unlockRequest(body) {
  const response = await fetch('/api/afterhours/unlocks', {
    credentials: 'same-origin', cache: 'no-store',
    ...(body ? { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) } : {}),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Unlock service unavailable.')
  return result
}
function PriceControl({ items, busy, onPrice }) {
  const [amount, setAmount] = useState('')
  const current = items.reduce((sum,item) => sum + (item.pnyPrice || 0), 0)
  const n = Number(amount)
  return <form className="vault__price-form" onSubmit={event => {
    event.preventDefault()
    if (amount !== '' && Number.isSafeInteger(n) && n >= 0 && n <= 1000000 && (n === 0 || n >= items.length)) onPrice(items,n)
  }}>
    <label>{items.length === 1 ? 'Item price' : 'Set gallery total'} <input type="number" inputMode="numeric" min="0" max="1000000" step="1" value={amount} placeholder={String(current)} onChange={e=>setAmount(e.target.value)} disabled={busy} /></label>
    <button type="submit" disabled={busy || amount === '' || !Number.isSafeInteger(n) || n < 0 || n > 1000000 || (n > 0 && n < items.length)}>Save PNY price</button>
    <small>0 = free to approved members.</small>
  </form>
}
function LockedMedia({item}) {
  return <span className="vault__locked"><span aria-hidden="true">♠</span><strong>Locked {item.type.startsWith('video/') ? 'video' : 'photo'}</strong><span>{priceLabel(item.pnyPrice)}</span></span>
}
// Recording ID -> approved image ID; filled as Kandy supplies artwork.
const KANDY_COVERS = Object.freeze({})
function KandyCover({ track, media }) {
  const art = media.find(item => item.id === KANDY_COVERS[track.id] && item.type.startsWith('image/'))
  return <span className="vault__song-cover" data-cover-for={track.id}>{art ? <img src={mediaSrc(art.id)} alt="" loading="lazy" decoding="async" /> : <span aria-hidden="true">♫<small>Cover art pending</small></span>}</span>
}
// Page assets remain available by filename, but are not vault content.
const PENNY_FRIEND_ASSETS = new Set(["KandyOnlyFans2.jpg","mia-slides.webp","brooke-slides.webp","aisha-moon-slides.webp","angel-jessy-slides.webp","lacie-heart-slides.webp","snow-bird-slides.webp","evemarie-slides.webp","karley-stokes-slides.webp"])

function mediaSrc(id) {
  return '/api/afterhours/media?id=' + encodeURIComponent(id)
}

function initialView() {
  const view = new URLSearchParams(window.location.search).get('view')
  return VIEWS.includes(view) ? view : 'galleries'
}

function MoveMediaControl({ current, galleries, moving, onMove }) {
  const [choice, setChoice] = useState('')
  const [newName, setNewName] = useState('')
  const destination = choice === 'new' ? newName.trim() : choice.startsWith('existing:') ? choice.slice(9) : ''
  return <form onSubmit={event => {
    event.preventDefault()
    if (validCollectionLabel(destination) && destination !== current.collection && !moving) onMove(destination)
  }} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '8px 12px' }}>
    <label>Move to gallery{' '}
      <select aria-label="Move to gallery" value={choice} disabled={moving} onChange={event => setChoice(event.target.value)}>
        <option value="">Choose gallery</option>
        {galleries.filter(name => name !== current.collection && validCollectionLabel(name)).map(name =>
          <option key={name} value={'existing:' + name}>{name}</option>)}
        <option value="new">+ New gallery</option>
      </select>
    </label>
    {choice === 'new' && <input aria-label="New gallery name" placeholder="New gallery name" value={newName}
      maxLength={48} disabled={moving} onChange={event => setNewName(event.target.value)} />}
    <button type="submit" disabled={moving || !validCollectionLabel(destination) || destination === current.collection}>
      {moving ? 'Moving…' : 'Move'}
    </button>
    {choice === 'new' && newName.trim() && !validCollectionLabel(destination) &&
      <small>Use letters, numbers, spaces, hyphens or underscores (1–48 characters).</small>}
  </form>
}

function LinkMediaControl({area,busy,onLink}){
  const [destination,setDestination]=useState('')
  const [message,setMessage]=useState('')
  const [linked,setLinked]=useState(null)
  return <form onSubmit={async event=>{
    event.preventDefault()
    if(busy||!AREAS.includes(destination)||destination===area)return
    setMessage('');setLinked(null)
    try{
      const result=await onLink(destination)
      setLinked(result)
      setMessage(result.reused?'Already available in '+destination+"'s vault.":'Added to '+destination+"'s vault without copying the file.")
    }catch(error){setMessage(error.message||'Could not link this media.')}
  }} style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:8,padding:'8px 12px'}}>
    <label>Also add to creator{' '}
      <select aria-label="Also add to creator" value={destination} disabled={busy} onChange={e=>{setDestination(e.target.value);setLinked(null);setMessage('')}}>
        <option value="">Choose creator</option>
        {AREAS.filter(name=>name!==area).map(name=><option key={name} value={name}>{name}</option>)}
      </select>
    </label>
    <button type="submit" disabled={busy||!destination}>{busy?'Adding…':'Add existing media'}</button>
    <small>Shares the private original without uploading a second copy.</small>
    {message&&<span role="status">{message}</span>}
    {linked&&<a href={'/afterhours-members.html?area='+encodeURIComponent(linked.area)+'&item='+encodeURIComponent(linked.id)} target="_blank" rel="noopener noreferrer">Open destination</a>}
  </form>
}

export default function MemberArea() {
  const area = new URLSearchParams(window.location.search).get('area') || ''
  const embedded = new URLSearchParams(window.location.search).get('embed') === '1'
  const requestedCollection = new URLSearchParams(window.location.search).get('collection')
  const selectedCollection = validCollectionLabel(requestedCollection) ? requestedCollection : ''
  const requestedItem = new URLSearchParams(window.location.search).get('item')
  const [status, setStatus] = useState('checking')
  const [media, setMedia] = useState([])
  const [view, setView] = useState(initialView)
  const [selectedSongId, setSelectedSongId] = useState('')
  const covers = embedded && area === 'kandy' && new URLSearchParams(window.location.search).get('layout') === 'covers'
  const [musicQuery, setMusicQuery] = useState('')
  const musicRef = useRef(null)
  const [retry, setRetry] = useState(0)
  const [followups,setFollowups]=useState(false)
  const [subBusy,setSubBusy]=useState(false)
  const [subError,setSubError]=useState('')
  async function subscribe(){
    if(subBusy)return
    setSubBusy(true);setSubError('')
    try{
      const r=await fetch('/api/afterhours/access?area='+encodeURIComponent(area),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'subscribe',followups})})
      const data=await r.json();if(!r.ok||!data.allowed)throw Error('Unable to subscribe. Try again.')
      setRetry(n=>n+1)
    }catch(error){setSubError(error.message)}finally{setSubBusy(false)}
  }
  const [viewer, setViewer] = useState(null)
  const [owner, setOwner] = useState(false)
  const [canLink,setCanLink]=useState(false)
  const [linking,setLinking]=useState(false)
  const [removing, setRemoving] = useState(false)
  const [moving, setMoving] = useState(false)
  const [moveMessage, setMoveMessage] = useState('')
  const [wallet, setWallet] = useState(null)
  const [purchaseBusy, setPurchaseBusy] = useState(false)
  const purchaseInFlight = useRef(false)
  const [unlockMessage,setUnlockMessage] = useState('')
  const dialogRef = useRef(null)
  const touchRef = useRef(null)
  const containerRef = useRef(null)

  useEffect(() => {
    if (!AREAS.includes(area)) { setStatus('invalid'); setMedia([]); return undefined }
    let cancelled = false
    const controller = new AbortController()
    async function check() {
      setStatus('checking')
      setMedia([])
      setViewer(null)
      try {
        const access = await fetch('/api/afterhours/access?area=' + area, {
          credentials: 'same-origin', cache: 'no-store',
        })
        const membership = await access.json()
        if (!access.ok || membership.allowed !== true) {
          if (!cancelled) setStatus(access.status === 401 ? 'login' : membership.reason === 'subscription-required' ? 'subscribe' : access.status === 403 ? 'denied' : 'unavailable')
          return
        }
        if (!cancelled) {setOwner(membership.creatorAdmin === true || membership.owner === true);setCanLink(membership.owner===true)}
        const items = await fetchPrivateMediaPages(area, { signal: controller.signal })
        if (!cancelled) {
          const available=items.filter(item => area !== 'penny' || !PENNY_FRIEND_ASSETS.has(item?.name))
          setMedia(available)
          if(requestedItem){
            const linked=linkedMediaViewer(available,requestedItem)
            setViewer(linked)
            if(!linked)setUnlockMessage('This linked item is unavailable.')
          }
          setStatus('approved')
        }
      } catch {
        if (!cancelled) setStatus('unavailable')
      }
    }
    check()
    return () => { cancelled = true; controller.abort() }
  }, [area, retry, requestedItem])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (viewer && !dialog.open) dialog.showModal()
    if (!viewer && dialog.open) dialog.close()
  }, [viewer])

  // The vault remains on Party's authenticated origin, even when displayed inside Penny's page.
  // Only the frame height is shared with the known WildCard site origins; no account or media data.
  useEffect(() => {
    if (!embedded || window.parent === window) return undefined
    const reportHeight = () => {
      const height = Math.ceil(containerRef.current?.getBoundingClientRect().height || 0) + 48
      if (!Number.isFinite(height) || height < 200) return
      const message = { type: 'wildcard:afterhours:height:v1', area, height }
      for (const origin of ['https://wildcarddev.com', 'https://www.wildcarddev.com']) {
        window.parent.postMessage(message, origin)
      }
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reportHeight)
    if (containerRef.current) observer?.observe(containerRef.current)
    const frame = window.requestAnimationFrame(reportHeight)
    window.addEventListener('resize', reportHeight)
    return () => {
      observer?.disconnect()
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', reportHeight)
    }
  }, [area, embedded])

  function applyMediaChanges(update) {
    setMedia(items => items.map(update))
    setViewer(old => old && ({...old, items: old.items.map(update)}))
  }
  async function purchase(items) {
    const requested = items.filter(locked)
    if (!requested.length || requested.length > 100 || purchaseInFlight.current) return
    purchaseInFlight.current = true
    setPurchaseBusy(true)
    setUnlockMessage('')
    try {
      const snapshot = await unlockRequest()
      setWallet(snapshot)
      const owned = new Set(snapshot.owned)
      const pending = requested.filter(item=>!owned.has(item.id))
      applyMediaChanges(item=>owned.has(item.id)?{...item,unlocked:true}:item)
      const cost = pending.reduce((sum,item)=>sum+item.pnyPrice,0)
      if (!cost) { setUnlockMessage('Already in your collection.'); return }
      if (snapshot.balance < cost) { setUnlockMessage('Not enough PNY. Earn more in free games.'); return }
      if (!window.confirm('Unlock '+pending.length+' '+(pending.length===1?'item':'items')+' for '+priceLabel(cost)+'? Your balance will be '+priceLabel(snapshot.balance-cost)+'.')) return
      const result = await unlockRequest({action:'unlock',area,ids:pending.map(item=>item.id),cost,accountId:snapshot.accountId,version:snapshot.version,requestId:crypto.randomUUID()})
      setWallet(result)
      const unlocked = new Set(result.owned)
      applyMediaChanges(item=>unlocked.has(item.id)?{...item,unlocked:true}:item)
      setUnlockMessage('Unlocked. Saved in My Collection.')
    } catch(error) { setUnlockMessage(error.message + ' No additional debit was requested.'); }
    finally { purchaseInFlight.current=false; setPurchaseBusy(false) }
  }
  async function price(items,total) {
    if (!owner || purchaseInFlight.current || !items.length || items.length > 100) return
    if (!window.confirm('Set '+items.length+' '+(items.length===1?'item':'items')+' to a total price of '+priceLabel(total)+'? Existing unlocks stay available.')) return
    purchaseInFlight.current=true
    setPurchaseBusy(true)
    setUnlockMessage('')
    try {
      const result=await unlockRequest({action:'price',area,ids:items.map(item=>item.id),total})
      const prices=new Map(result.items.map(item=>[item.id,item.price]))
      applyMediaChanges(item=>prices.has(item.id)?{...item,pnyPrice:prices.get(item.id),unlocked:true}:item)
      setUnlockMessage('Price saved.')
    } catch(error) { setUnlockMessage(error.message); }
    finally { purchaseInFlight.current=false; setPurchaseBusy(false) }
  }
  function changeView(next) {
    if (!VIEWS.includes(next)) return
    setView(next)
    setViewer(null)
    const url = new URL(window.location.href)
    url.searchParams.set('view', next)
    window.history.replaceState(null, '', url)
  }

  async function removeCurrent() {
    if (!owner || removing || moving || linking || !current) return
    if (!window.confirm('Remove ' + current.displayName + ' from ' + current.collection + '?')) return
    setRemoving(true)
    try {
      const response = await fetch('/api/afterhours/media-admin', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove', area, id: current.id, name: current.name }),
      })
      if (!response.ok) throw new Error('Removal failed')
      setViewer(null)
      setRetry(value => value + 1)
    } catch {
      window.alert('Removal failed. No successful removal was confirmed.')
    } finally {
      setRemoving(false)
    }
  }

  async function moveCurrent(collection) {
    if (!owner || moving || removing || linking || !current || !validCollectionLabel(collection) || collection === current.collection) return
    const item = current
    setMoving(true)
    setMoveMessage('')
    try {
      const response = await fetch('/api/afterhours/media-admin', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'move', area, id: item.id, name: item.name, collection }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || result.ok !== true) throw new Error(result.error || 'Move failed.')
      setMedia(items => items.map(raw => raw.id === item.id ? { ...raw, collection: result.collection } : raw))
      setViewer(null)
      setMoveMessage('Moved to ' + result.collection + '.')
    } catch (error) {
      window.alert(error.message || 'Move failed. Refresh to check the gallery.')
    } finally {
      setMoving(false)
    }
  }

  async function linkCurrent(targetArea){
    if(!canLink||linking||moving||removing||purchaseBusy||!current||current.pnyPrice>0)throw Error('Private media cannot be linked right now.')
    const item=current
    setLinking(true)
    try{
      const response=await fetch('/api/afterhours/media-admin',{method:'POST',credentials:'same-origin',
       headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'link-existing',area,id:item.id,name:item.name,targetArea})})
      const result=await response.json().catch(()=>({}))
      if(!response.ok||result.ok!==true||!result.id||result.area!==targetArea)throw Error(result.error||'Link failed.')
      return result
    }finally{setLinking(false)}
  }

  function navigate(direction) {
    if (moving || removing || linking) return
    setViewer(current => {
      if (!current || current.items.length < 2) return current
      return { ...current, index: (current.index + direction + current.items.length) % current.items.length }
    })
  }

  function startTouch(event) {
    if (event.touches.length !== 1) { touchRef.current = null; return }
    touchRef.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }
  }

  function endTouch(event) {
    const start = touchRef.current
    touchRef.current = null
    if (!start || !event.changedTouches.length) return
    const dx = event.changedTouches[0].clientX - start.x
    const dy = event.changedTouches[0].clientY - start.y
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) navigate(dx < 0 ? 1 : -1)
  }

  const groups = status === 'approved' ? groupPrivateMedia(media, view).filter(group => !selectedCollection || group.name === selectedCollection) : []
  const photos = status === 'approved' ? media.filter(item => item?.type?.startsWith('image/')).length : 0
  const reels = status === 'approved' ? media.filter(item => item?.type?.startsWith('video/')).length : 0
  const musicTracks = status === 'approved' && area === 'kandy' ? groupPrivateMedia(media, 'music').flatMap(group => group.items) : []
  const songs = musicTracks.length
  const visibleTracks = covers ? musicTracks.filter(track => track.title.toLowerCase().includes(musicQuery.trim().toLowerCase())) : musicTracks
  const currentTrackIndex = Math.max(0, musicTracks.findIndex(item => item.id === selectedSongId))
  const currentTrack = musicTracks[currentTrackIndex] || null
  const nextTrack = () => setSelectedSongId(musicTracks[(currentTrackIndex + 1) % musicTracks.length]?.id || '')
  const previousTrack = () => setSelectedSongId(musicTracks[(currentTrackIndex - 1 + musicTracks.length) % musicTracks.length]?.id || '')
  const name = area ? area[0].toUpperCase() + area.slice(1) : 'WildCard'
  const current = viewer?.items?.[viewer.index]
  const galleries = [...new Set(['Private Archive', ...groupPrivateMedia(media, 'galleries').map(group => group.name)])]

  return <main className={embedded ? "vault vault--embedded" : "vault"}>
    <div className="vault__shell" ref={containerRef}>
      {!embedded && <header>
        <p className="vault__breadcrumb">♠ WildCard DEV · Approved Members</p>
        <h1 className="vault__title">{name}'s Private Vault</h1>
        <p className="vault__subtitle">Private galleries and reels for members approved by WildCard DEV.</p>
        {AREAS.includes(area) && <p><a href={'https://www.wildcarddev.com/'+area+'/after-hours'}>← Back to {name} After Hours</a></p>}
      </header>}

      {status !== 'approved' && <div className="vault__status">
        {status === 'checking' && <p role="status">Checking your Messenger membership…</p>}
        {status === 'invalid' && <p>This private area does not exist.</p>}
        {status === 'login' && <p>Sign in to WildCard Messenger before entering.</p>}
        {status === 'denied' && <p>Owner approval is required for this area.</p>}
        {status==='subscribe'&&<><p>Subscribe for free to open {name}'s private collections and receive an automated welcome in Messenger.</p><label><input type="checkbox" checked={followups} onChange={e=>setFollowups(e.target.checked)}/> Optional creator updates (STOP anytime)</label><button type="button" disabled={subBusy} onClick={subscribe}>{subBusy?'Subscribing…':'Subscribe free'}</button>{subError&&<p role="alert">{subError}</p>}</>}
        {status === 'unavailable' && <p>Access could not be verified. This vault remains locked.</p>}
        <a href="/?app=messenger" target="_blank" rel="noopener noreferrer">Open Messenger</a>
        <button type="button" onClick={() => setRetry(value => value + 1)}>Check again</button>
      </div>}

      {status === 'approved' && <>
        {moveMessage && <p role="status">{moveMessage}</p>}
        {view !== 'music' && <div className="vault__pny-bar">
          <strong>{wallet ? priceLabel(wallet.balance) : 'Penny Coin'}</strong>
          <a href={PNY_HUB} target="_top">Earn PNY</a>
          <a href={COLLECTION} target="_top">My Collection</a>
        </div>}
        {unlockMessage && <p role="status" className="vault__unlock-message">{unlockMessage}</p>}
        {selectedCollection && <header><h2>{selectedCollection}</h2><p><a href={'/afterhours-members.html?area=' + encodeURIComponent(area) + '&view=' + view}>← All galleries</a></p></header>}
        {!embedded && <nav className="vault__tabs" aria-label="Private media categories">
          <button type="button" aria-pressed={view === 'galleries'} onClick={() => changeView('galleries')}>
            🖼️ Galleries <span>{photos}</span>
          </button>
          <button type="button" aria-pressed={view === 'reels'} onClick={() => changeView('reels')}>
            ▶ Reels &amp; Videos <span>{reels}</span>
          </button>
          {area === 'kandy' && <button type="button" aria-pressed={view === 'music'} onClick={() => changeView('music')}>
            ♫ Music <span>{songs}</span>
          </button>}
          <button className="vault__refresh" type="button" onClick={() => setRetry(value => value + 1)}>
            ↻ Refresh collection
          </button>
        </nav>}
        {view === 'music' && area === 'kandy' && musicTracks.length > 0 && <section className={covers ? "vault__music vault__music--covers" : "vault__music"} aria-label="Kandy's music">
          <header><h2>♫ Kandy's Music</h2><p>Original songs · WildCard DEV private stream · No Suno required</p></header>
          <div className="vault__music-player">
            <strong>{currentTrack?.title}</strong>
            <audio key={currentTrack?.id} controls ref={musicRef} playsInline autoPlay={covers && !!selectedSongId} preload={covers ? "none" : "metadata"} src={currentTrack ? mediaSrc(currentTrack.id) : undefined} onEnded={nextTrack} aria-label={currentTrack?.title || 'Kandy music player'} />
            <nav aria-label="Music playback"><button type="button" onClick={previousTrack} disabled={musicTracks.length < 2}>← Previous</button><span>{currentTrackIndex + 1} / {musicTracks.length}</span><button type="button" onClick={nextTrack} disabled={musicTracks.length < 2}>Next →</button></nav>
          </div>
          {covers && <label className="vault__music-search">Search songs <input type="search" value={musicQuery} onChange={event => setMusicQuery(event.target.value)} placeholder="Search Kandy’s music" /><small>{visibleTracks.length} of {songs} recordings</small></label>}
          <ol className="vault__music-list">{visibleTracks.map((track, index) => <li key={track.id}>
            <button type="button" aria-current={currentTrack?.id === track.id ? 'true' : undefined} onClick={() => { setSelectedSongId(track.id); if(covers && currentTrack?.id === track.id) musicRef.current?.play().catch(() => {}) }}>
              {covers ? <KandyCover track={track} media={media} /> : <span aria-hidden="true">{currentTrack?.id === track.id ? '♫' : String(index + 1).padStart(2,'0')}</span>}<span>{track.title}</span>
            </button>
          </li>)}</ol>
        </section>}
        {groups.length === 0 && <p className="vault__empty">
          {view === 'galleries'
            ? 'No media is published in this gallery yet. New private gallery uploads appear here automatically.'
            : view === 'music' ? 'No songs uploaded yet. Kandy\'s music will appear here after Owner upload.'
            : 'No videos are published here yet. New private video uploads appear here automatically.'}
        </p>}
        {view !== 'music' && groups.map(group => <section className="vault__collection" key={group.name} aria-label={group.name}>
          <h2>{group.name}</h2>
          <p>{group.items.length} {view === 'galleries' ? 'items' : 'clips'} · Tap to enlarge. Swipe or use arrows to browse.</p>
          {group.items.length <= 100 && group.items.some(locked) && <button className="vault__unlock-button" disabled={purchaseBusy} onClick={()=>purchase(group.items)}>Unlock remaining · {priceLabel(group.items.filter(locked).reduce((sum,item)=>sum+item.pnyPrice,0))}</button>}
          {owner && group.items.length > 1 && group.items.length <= 100 && <PriceControl items={group.items} busy={purchaseBusy} onPrice={price}/>}
          <div className="vault__grid">
            {group.items.map((item, index) => <button className="vault__tile" key={item.id}
              type="button" onClick={() => setViewer({ items: group.items, index })}
              aria-label={'Open ' + (item.type.startsWith('image/') ? 'photo ' : 'video ') + (index + 1) + ' of ' + group.items.length}>
              <span className="vault__image-wrap">
                {locked(item) ? <LockedMedia item={item}/> : item.type.startsWith('image/')
                  ? <img loading="lazy" decoding="async" src={mediaSrc(item.id)} alt="" />
                  : <ViewportClip src={mediaSrc(item.id)} active={!viewer} aria-hidden="true" tabIndex={-1} />}

              </span>
            </button>)}
          </div>
        </section>)}
      </>}
    </div>

    <dialog className="vault__viewer" ref={dialogRef} aria-label="Private media viewer"
      onClose={() => setViewer(null)}
      onClick={event => { if (event.target === event.currentTarget) setViewer(null) }}
      onKeyDown={event => {
        if (['VIDEO', 'INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          navigate(event.key === 'ArrowRight' ? 1 : -1)
        }
      }}>
      {status === 'approved' && current && <div className="vault__viewer-inner">
        <header className="vault__viewer-header">
          <strong>{current.collection}</strong>
          {owner && <button type="button" disabled={removing || moving || linking} onClick={removeCurrent}>{removing ? "Removing…" : "Remove clip"}</button>}
          <button type="button" onClick={() => setViewer(null)} aria-label="Close viewer">✕ Close</button>
        </header>
        {unlockMessage && <p role="status" className="vault__unlock-message">{unlockMessage}</p>}
        {owner && <PriceControl key={'price-'+current.id} items={[current]} busy={purchaseBusy || linking} onPrice={price}/>}
        {owner && <MoveMediaControl key={current.id} current={current} galleries={galleries} moving={moving || removing || linking} onMove={moveCurrent} />}
        {canLink && !(current.pnyPrice>0) && <LinkMediaControl key={'link-'+current.id} area={area} busy={linking||moving||removing||purchaseBusy} onLink={linkCurrent}/>}
        <div className="vault__viewer-stage" onTouchStart={startTouch} onTouchEnd={endTouch}
          onTouchCancel={() => { touchRef.current = null }}>
          {locked(current) ? <div className="vault__locked-stage"><LockedMedia item={current}/>
            <button className="vault__unlock-button" disabled={purchaseBusy} onClick={()=>purchase([current])}>{purchaseBusy?'Checking…':'Unlock · '+priceLabel(current.pnyPrice)}</button>
            {wallet && <small>Balance: {priceLabel(wallet.balance)}</small>}
            <a href={PNY_HUB} target="_top">Earn free PNY</a>
          </div> : current.type.startsWith('video/')
            ? <ViewportClip key={current.id} interactive src={mediaSrc(current.id)} aria-label={'Video ' + (viewer.index + 1)} />
            : <img key={current.id} src={mediaSrc(current.id)} alt={'Photo ' + (viewer.index + 1)} />}
        </div>
        <nav className="vault__viewer-footer" aria-label="Gallery navigation">
          <button type="button" onClick={() => navigate(-1)} disabled={viewer.items.length < 2}>← Previous</button>
          <span>{viewer.index + 1} / {viewer.items.length}</span>
          <button type="button" onClick={() => navigate(1)} disabled={viewer.items.length < 2}>Next →</button>
        </nav>
      </div>}
    </dialog>
  </main>
}
