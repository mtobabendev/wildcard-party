import { useEffect, useRef } from 'react'

// Uses the same playback budget and visibility controller as Stripagram.
export default function ViewportClip({ src, active = true, ...props }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!active || !ref.current) return undefined
    return window.WildCardDecorativeMedia?.register(ref.current, src)
  }, [active, src])
  return <video {...props} ref={ref} muted loop playsInline controls={false} preload="none" />
}
