// Fit the app to the part of the screen you can actually see.
// On phones the on-screen keyboard covers the bottom of the page; without this the
// composer and newest messages end up behind it (iOS also scrolls the whole page up).
export function trackViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  let frame = 0;
  const sync = () => {
    frame = 0;
    if (Math.abs(vv.scale - 1) > 0.01) return; // pinch-zoomed: leave the layout alone
    root.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
    if (window.scrollY || vv.offsetTop) window.scrollTo(0, 0);
  };
  const queue = () => { if (!frame) frame = requestAnimationFrame(sync); };
  vv.addEventListener('resize', queue);
  vv.addEventListener('scroll', queue);
  sync();
}
