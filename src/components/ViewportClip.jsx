import { useEffect, useRef, useState } from 'react'

// Uses the same playback budget and visibility controller as Stripagram.
export default function ViewportClip({ src, active = true, interactive = false, ...props }) {
  const ref = useRef(null)
  const [paused, setPaused] = useState(() => interactive && (window.matchMedia('(prefers-reduced-motion: reduce), (max-width: 480px) and (max-height: 480px)').matches || !!navigator.connection?.saveData))
  const toggle = () => setPaused(value => !value)
  useEffect(() => {
    if (!interactive) return undefined
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const changed = event => { if (event.matches) setPaused(true) }
    motion.addEventListener?.('change', changed)
    return () => motion.removeEventListener?.('change', changed)
  }, [interactive])
  useEffect(() => {
    if (!active || paused || !ref.current) return undefined
    return window.WildCardDecorativeMedia?.register(ref.current, src, { interactive })
  }, [active, paused, src, interactive])
  return <video {...props} ref={ref} muted loop playsInline controls={false} preload="none"
    {...(interactive ? {role:'button', tabIndex:0, 'aria-label':(paused?'Resume ':'Pause ')+props['aria-label'],
      onClick:toggle, onKeyDown:event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();toggle()}}} : {})} />
}
