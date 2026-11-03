const fine = matchMedia('(pointer: fine)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (fine && !calm) {
  const cur = document.getElementById('cur'); let x = 0, y = 0, tx = 0, ty = 0;
  addEventListener('pointermove', (e) => { tx = e.clientX; ty = e.clientY; });
  (function loop() { x += (tx - x) * 0.2; y += (ty - y) * 0.2; cur.style.transform = 'translate(' + x + 'px,' + y + 'px)'; requestAnimationFrame(loop); })();
  document.querySelectorAll('.mag').forEach((el) => {
    const inner = el.firstElementChild;
    el.addEventListener('pointerenter', () => cur.classList.add('big'));
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      el.style.transform = 'translate(' + dx * 0.35 + 'px,' + dy * 0.35 + 'px)'; inner.style.transform = 'translate(' + dx * 0.18 + 'px,' + dy * 0.18 + 'px)';
    });
    el.addEventListener('pointerleave', () => { cur.classList.remove('big'); el.style.transform = ''; inner.style.transform = ''; });
  });
}
