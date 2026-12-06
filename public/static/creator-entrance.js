// One-shot creator entrance. No storage, audio, looping, or access changes.
export function playCreatorEntrance(name, src) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
  if (document.querySelector('[data-creator-entrance]')) return Promise.resolve();
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.dataset.creatorEntrance = '';
    dialog.setAttribute('aria-label', name + ' entrance');
    dialog.style.cssText = 'position:fixed;inset:0;margin:0;padding:0;border:0;width:100%;height:100%;max-width:none;max-height:none;background:#000;overflow:hidden;color:white;box-sizing:border-box';
    const tap = document.createElement('button');
    tap.type = 'button';
    tap.setAttribute('aria-label', 'Skip ' + name + ' entrance');
    tap.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;padding:0;border:0;background:#000;cursor:pointer';
    const video = document.createElement('video');
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.disablePictureInPicture = true;
    video.setAttribute('disablepictureinpicture','');
    video.setAttribute('aria-hidden','true');
    video.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain;pointer-events:none';
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.textContent = 'Skip intro';
    skip.style.cssText = 'position:absolute;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));min-height:44px;padding:10px 16px;border:1px solid #e7b0df;border-radius:12px;background:#24152de8;color:white;font:inherit;cursor:pointer';
    let finished = false, stallTimer, deadline;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(stallTimer); clearTimeout(deadline);
      video.pause(); video.removeAttribute('src'); video.load();
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve();
    };
    const armStall = () => { clearTimeout(stallTimer); stallTimer = setTimeout(finish, 4000); };
    tap.addEventListener('click', finish);
    skip.addEventListener('click', finish);
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish(); });
    dialog.addEventListener('close', finish);
    video.addEventListener('ended', finish);
    video.addEventListener('error', finish);
    video.addEventListener('waiting', armStall);
    video.addEventListener('playing', () => clearTimeout(stallTimer));
    tap.append(video); dialog.append(tap, skip); document.body.append(dialog);
    try {
      dialog.showModal();
      skip.focus();
      armStall();
      deadline = setTimeout(finish, 15000);
      video.src = src;
      const attempt = video.play();
      attempt?.catch(finish);
    } catch { finish(); }
  });
}
