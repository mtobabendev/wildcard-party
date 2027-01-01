/* Party and Stripagram decorative media only. Intentional media and audio controls remain independent. */
(() => {
 'use strict';
// Only decorative autoplay participates. Revoke old grants before starting new ones.
function createDecorativeVideoBudget(initialLimit = Infinity) {
  let limit = initialLimit, serial = 0;
  const entries = new Map();
  function reconcile() {
    const winners = new Set([...entries.values()].filter(e => e.score > 0)
      .sort((a,b) => b.score-a.score || a.order-b.order).slice(0,limit));
    for (const e of entries.values()) if (e.granted && !winners.has(e)) { e.granted=false; e.change(false); }
    for (const e of winners) if (!e.granted) { e.granted=true; e.change(true); }
  }
  return {
    setLimit(value) { limit=value; reconcile(); },
    register(change) {
      const e={score:0,order:serial++,granted:false,change}; entries.set(e.order,e);
      return { update(score) { if (!entries.has(e.order) || e.score===score) return; e.score=score; reconcile(); },
        dispose() { if (!entries.delete(e.order)) return; if(e.granted){e.granted=false;e.change(false);} reconcile(); } };
    },
  };
}
// Decorative autoplay only; constrained profiles release the source and decoder
// whenever a video is no longer visible. Cinematic preserves its playback position.
function bindViewportPlayback(
  video, src, {
    target = video, page = globalThis.document,
    Observer = globalThis.IntersectionObserver, motion, releaseOffscreen = false, fallbackSrc, budget, onPlaybackFailure,
  } = {},
) {
  let visible = !Observer;
  let ratio = visible ? 1 : 0;
  let engaged = false;
  let granted = !budget;
  let lease;
  const interactive = target?.closest?.('button, a') || target;
  let requested = false;
  let disposed = false;
  let currentSource = src;
  const fallbacks = (Array.isArray(fallbackSrc) ? fallbackSrc : [fallbackSrc]).filter(Boolean).filter(value => value !== src);
  let nextFallback = 0;

  function release() {
    if (video.getAttribute('src') !== currentSource) return;
    video.removeAttribute('src');
    video.load();
  }

  function play() {
    try {
      const attempted = currentSource;
      video.play()?.catch(error => {
        if (error?.name === 'NotSupportedError' && attempted === currentSource) onError();
      });
    } catch {
      // An autoplay restriction must not break the surrounding interface.
    }
  }

  function sync() {
    if (disposed) return;
    const shouldPlay = visible && !page.hidden && !motion?.matches && granted;
    if (!shouldPlay) {
      if (requested) video.pause();
      requested = false;
      if (releaseOffscreen) release();
      return;
    }
    if (requested) return;
    requested = true;
    video.muted = true;
    if (video.getAttribute('src') !== currentSource) video.setAttribute('src', currentSource);
    play();
  }

  function onError() {
    if (disposed || !requested || video.getAttribute('src') !== currentSource) return;
    if (nextFallback >= fallbacks.length) { onPlaybackFailure?.(); return; }
    currentSource = fallbacks[nextFallback++];
    video.setAttribute('src', currentSource);
    play();
  }

  function update() {
    if (disposed) return;
    // Explicitly opened media takes precedence over ambient profile circles without increasing the decoder budget.
    const foreground = target?.closest?.('dialog[open]') ? 20 : 0;
    if (lease) lease.update(visible && !page.hidden && !motion?.matches ? foreground + (engaged ? 10 : 0) + Math.max(.15, Math.round(ratio*4)/4) : 0);
    sync();
  }
  if (budget) lease = budget.register(value => { granted=value; sync(); });
  const enter = () => { engaged=true; update(); };
  const leave = () => { engaged=false; update(); };
  if (budget) { interactive?.addEventListener?.('pointerenter',enter); interactive?.addEventListener?.('pointerleave',leave); interactive?.addEventListener?.('focusin',enter); interactive?.addEventListener?.('focusout',leave); }
  const observer = Observer ? new Observer(entries => {
    for (const entry of entries) {
      if (entry.target === target) { ratio = entry.intersectionRatio ?? (entry.isIntersecting ? 1 : 0); visible = entry.isIntersecting && (!releaseOffscreen || ratio >= 0.15); }
    }
    update();
  }, { threshold: budget ? [0, 0.15, 0.25, 0.5, 0.75, 1] : releaseOffscreen ? [0, 0.15] : 0 }) : null;

  page.addEventListener('visibilitychange', update);
  if (fallbacks.length || onPlaybackFailure) video.addEventListener('error', onError);
  if (motion?.addEventListener) motion.addEventListener('change', update);
  else motion?.addListener?.(update);
  observer?.observe(target);
  update();

  return () => {
    disposed = true;
    video.pause();
    if (releaseOffscreen) release();
    lease?.dispose();
    if (budget) { interactive?.removeEventListener?.('pointerenter',enter); interactive?.removeEventListener?.('pointerleave',leave); interactive?.removeEventListener?.('focusin',enter); interactive?.removeEventListener?.('focusout',leave); }
    observer?.disconnect();
    page.removeEventListener('visibilitychange', update);
    if (fallbacks.length || onPlaybackFailure) video.removeEventListener('error', onError);
    if (motion?.removeEventListener) motion.removeEventListener('change', update);
    else motion?.removeListener?.(update);
  };
}


 const entries=new Map();
 const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 const watch=window.matchMedia('(max-width: 480px) and (max-height: 480px)');
 const nav=window.navigator;
 let mode='auto';
 try { mode=new URL(location.href).searchParams.get('performance')||localStorage.getItem('wildcard-performance')||'auto'; } catch {}
 const agent=(nav.userAgent||'')+' '+(nav.platform||'');
 const constrained=nav.connection?.saveData||['slow-2g','2g','3g'].includes(nav.connection?.effectiveType)||
  /\bAFT[A-Z0-9]+\b|\bFire\s?TV\b/i.test(agent)||
  (/linux/i.test(agent)&&/arm|aarch64/i.test(agent)&&!/android/i.test(agent))||
  (Number.isFinite(nav.deviceMemory)&&nav.deviceMemory<=4)||(Number.isFinite(nav.hardwareConcurrency)&&nav.hardwareConcurrency<=4);
 const budget=createDecorativeVideoBudget(mode==='cinematic'?Infinity:mode==='balanced'?2:mode==='lightweight'||constrained?1:Infinity);
 const policy={
  get matches(){return motion.matches||watch.matches||!!nav.connection?.saveData;},
  addEventListener(type,fn){motion.addEventListener?.(type,fn);watch.addEventListener?.(type,fn);nav.connection?.addEventListener?.(type,fn);},
  removeEventListener(type,fn){motion.removeEventListener?.(type,fn);watch.removeEventListener?.(type,fn);nav.connection?.removeEventListener?.(type,fn);}
 };
 // Release and unregister removed cards, including those rebuilt by searches and route changes.
 const cleanup=new MutationObserver(()=>{
  for(const [v,dispose] of entries)if(!v.isConnected){dispose();entries.delete(v);}
 });
 cleanup.observe(document.documentElement,{childList:true,subtree:true});
 window.WildCardDecorativeMedia={
  register(v,src,{interactive=false}={}){
   if(entries.has(v)||!src)return;
   v.controls=false;v.muted=true;v.loop=true;v.playsInline=true;v.disablePictureInPicture=true;v.setAttribute("disablepictureinpicture","");
   v.autoplay=false;v.preload='none';v.dataset.wcdDecorative='true';
   v.removeAttribute('src');
   // No IntersectionObserver means no decorative autoplay; controlled media is unaffected.
   if(!window.IntersectionObserver)return;
   const dispose=bindViewportPlayback(v,src,{budget,motion:interactive?undefined:policy,releaseOffscreen:true});
   entries.set(v,dispose);
   return ()=>{if(entries.get(v)===dispose){entries.delete(v);dispose();}};
  }
 };
})();
