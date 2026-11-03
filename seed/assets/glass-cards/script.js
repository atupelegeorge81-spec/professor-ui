// Tilt toward the pointer and move the spotlight. Respects reduced motion.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.querySelectorAll('.glass').forEach((card) => {
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    card.style.setProperty('--mx', x * 100 + '%'); card.style.setProperty('--my', y * 100 + '%');
    if (!calm) card.style.transform = 'rotateX(' + (0.5 - y) * 12 + 'deg) rotateY(' + (x - 0.5) * 14 + 'deg) translateZ(8px)';
  });
  card.addEventListener('pointerleave', () => { card.style.transform = ''; });
});
