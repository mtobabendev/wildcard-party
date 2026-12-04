import {createContext,useContext} from 'react'
export const StillMediaContext=createContext(false)
export const useStillMedia=()=>useContext(StillMediaContext)
export function initialStillMedia(win=globalThis.window){
 if(!win)return false;
 try{
  const mode=new URL(win.location.href).searchParams.get('performance');
  if(mode==='cinematic')return false;
  if(mode==='balanced'||mode==='lightweight')return true;
 }catch{}
 try{
  const saved=win.localStorage.getItem('wildcard-party:still-media');
  if(saved==='1'||saved==='0')return saved==='1';
 }catch{}
 const nav=win.navigator||{};
 const agent=(nav.userAgent||'')+' '+(nav.platform||'');
 return Boolean(win.matchMedia?.('(max-width: 480px) and (max-height: 480px)').matches||
  nav.connection?.saveData||['slow-2g','2g','3g'].includes(nav.connection?.effectiveType)||
  /\bAFT[A-Z0-9]+\b|\bFire\s?TV\b/i.test(agent)||
  (/linux/i.test(agent)&&/arm|aarch64/i.test(agent)&&!/android/i.test(agent))||
  (Number.isFinite(nav.deviceMemory)&&nav.deviceMemory<=4)||
  (Number.isFinite(nav.hardwareConcurrency)&&nav.hardwareConcurrency<=4));
}
