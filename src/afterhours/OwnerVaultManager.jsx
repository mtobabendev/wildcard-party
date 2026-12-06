import { useEffect, useState } from 'react'
import { describePrivateMedia, validCollectionLabel } from './mediaCollections.js'
import { fetchPrivateMediaPages } from './privateMediaPages.js'

export default function OwnerVaultManager({ area, revision, busy, api, onChanged }) {
  const [open, setOpen] = useState(false)
  const [catalog, setCatalog] = useState(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [filter, setFilter] = useState('')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [preview, setPreview] = useState('')
  const [destination, setDestination] = useState('')
  const [pending, setPending] = useState(false)
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    setCatalog(null)
    setSelected('')
    setError('')
    if (!open) return
    const controller = new AbortController()
    fetchPrivateMediaPages(area, { signal: controller.signal })
      .then(items => { if (!controller.signal.aborted) setCatalog(items.map(describePrivateMedia)) })
      .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Catalog unavailable.') })
    return () => controller.abort()
  }, [area, open, revision, refresh])
  useEffect(() => {
    setFilter('')
    setQuery('')
    setDestination('')
    setMessage('')
  }, [area])
  const items = catalog || []
  const collections = [...new Set(items.map(item => item.collection))].sort()
  const matches = items.filter(item => (!filter || item.collection === filter) &&
    item.name.toLowerCase().includes(query.trim().toLowerCase()))
  const current = matches.find(item => item.id === selected)
  const locked = busy || pending
  const previewSrc = current && preview === current.id ? '/api/afterhours/media?id=' + encodeURIComponent(current.id) : null
  async function change(action, collection) {
    if (!current || locked || !catalog) return
    if (action === 'move' && (!validCollectionLabel(collection) || collection === current.collection)) return
    if (action === 'remove' && !window.confirm('Remove ' + current.displayName + ' from the private catalog? Existing links to this item may stop working.')) return
    setPending(true)
    setError('')
    setMessage('')
    try {
      const result = await api({ action, area, id: current.id, name: current.name, ...(action === 'move' ? { collection } : {}) })
      if (result.ok !== true) throw new Error('Change not confirmed.')
      setSelected('')
      setPreview('')
      setDestination('')
      setMessage(action === 'remove' ? 'Catalog entry removed.' : 'Moved to ' + collection + '.')
      onChanged()
    } catch (err) {
      setError(err.message || 'Change failed.')
    } finally { setPending(false) }
  }
  const control = { width: '100%', minWidth: 0, boxSizing: 'border-box', minHeight: 44 }
  return <section aria-label="Manage uploaded private media" style={{ marginTop: 20, borderTop: '1px solid #99688f', paddingTop: 12 }}>
    <h3>Manage uploaded media</h3>
    <button type="button" disabled={locked} aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {open ? 'Hide media manager' : 'Manage existing media'}
    </button>
    {open && <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
      <p>Choose the exact clip to preview, move or remove. To replace a clip safely, upload and verify the new file first. Duplicate filenames are skipped.</p>
      <button type="button" disabled={locked} onClick={() => setRefresh(value => value + 1)}>Refresh catalog</button>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {!catalog && !error && <p role="status">Loading private catalog...</p>}
      {catalog && <>
        <label>Collection
          <select aria-label="Filter existing collection" style={control} value={filter} disabled={locked} onChange={event => { setFilter(event.target.value); setSelected('') }}>
            <option value="">All collections</option>
            {collections.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>Search filename
          <input style={control} value={query} disabled={locked} onChange={event => { setQuery(event.target.value); setSelected('') }} />
        </label>
        <label>Existing file ({matches.length})
          <select aria-label="Existing private file" style={control} value={selected} disabled={locked} onChange={event => { setSelected(event.target.value); setDestination('') }}>
            <option value="">Select a file</option>
            {matches.map(item => <option key={item.id} value={item.id}>{item.collection} / {item.displayName}</option>)}
          </select>
        </label>
        {current && <div style={{ display: 'grid', gap: 8, overflowWrap: 'anywhere' }}>
          <strong>{current.displayName}</strong>
          <small>{current.collection} · {current.type}</small>
          <button type="button" aria-expanded={Boolean(previewSrc)} onClick={() => setPreview(previewSrc ? '' : current.id)}>{previewSrc ? 'Close preview' : 'Preview exact file'}</button>
          {previewSrc && (current.type.startsWith('video/') ? <video key={current.id} src={previewSrc} controls playsInline preload="none" style={{maxWidth:'100%',maxHeight:'50vh'}} /> : current.type.startsWith('audio/') ? <audio key={current.id} src={previewSrc} controls preload="none" style={{maxWidth:'100%'}} /> : current.type.startsWith('image/') ? <img key={current.id} src={previewSrc} alt={current.displayName} style={{maxWidth:'100%',maxHeight:'50vh',objectFit:'contain'}} /> : null)}
          <label>Move to collection
            <input style={control} value={destination} maxLength={48} disabled={locked} onChange={event => setDestination(event.target.value)} placeholder="e.g. Archived Originals" />
          </label>
          <button type="button" disabled={locked || !validCollectionLabel(destination.trim()) || destination.trim() === current.collection} onClick={() => change('move', destination.trim())}>Move file</button>
          <button type="button" disabled={locked} onClick={() => change('remove')}>Remove from catalog</button>
          <small>Moving changes its collection; removing unpublishes the catalog entry. Neither action deletes the underlying storage object.</small>
        </div>}
      </>}
    </div>}
  </section>
}
