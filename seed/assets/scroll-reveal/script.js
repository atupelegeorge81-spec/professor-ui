const io = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (!e.isIntersecting) return; e.target.classList.add('in'); io.unobserve(e.target);
  const n = e.target.querySelector && e.target.querySelector('[data-count]'); if (n) count(n);
}), { threshold: 0.2 });
document.querySelectorAll('[data-r]').forEach((el) => io.observe(el));
document.querySelectorAll('[data-stagger]').forEach((g) => [...g.children].forEach((c, i) => { c.style.setProperty('--d', i * 0.09 + 's'); io.observe(c); }));
function count(el) {
  const to = +el.dataset.count, t0 = performance.now();
  (function step(now) { const k = Math.min(1, (now - t0) / 1400); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))).toLocaleString(); if (k < 1) requestAnimationFrame(step); })(t0);
}
const bar = document.getElementById('bar');
addEventListener('scroll', () => { const h = document.documentElement; bar.style.width = (h.scrollTop / (h.scrollHeight - h.clientHeight || 1)) * 100 + '%'; }, { passive: true });
