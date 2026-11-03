const PLANS = [
  { name: 'Starter', m: 0, y: 0, f: ['1 project', 'Community support', '1 GB storage'] },
  { name: 'Pro', m: 12, y: 9, hot: true, f: ['Unlimited projects', 'Priority support', '50 GB storage', 'Custom domain'] },
  { name: 'Business', m: 39, y: 31, f: ['Team seats', 'SSO', '500 GB storage', 'Audit log'] },
];
let period = 'm';
const root = document.getElementById('plans');
root.innerHTML = PLANS.map((p, i) => '<article class="plan' + (p.hot ? ' hot' : '') + '">' + (p.hot ? '<span class="badge">Most popular</span>' : '') +
  '<h2>' + p.name + '</h2><div class="amt">$<span data-i="' + i + '">' + p.m + '</span><small>/mo</small></div><ul>' + p.f.map((x) => '<li>' + x + '</li>').join('') + '</ul><button>' + (p.m ? 'Choose ' + p.name : 'Start free') + '</button></article>').join('');
const shown = PLANS.map((p) => p.m);
function tween(i, to) {
  const from = shown[i], t0 = performance.now(), el = root.querySelector('[data-i="' + i + '"]');
  (function step(now) { const k = Math.min(1, (now - t0) / 450), e = 1 - Math.pow(1 - k, 3); shown[i] = Math.round(from + (to - from) * e); el.textContent = shown[i]; if (k < 1) requestAnimationFrame(step); })(t0);
}
document.querySelector('.switch').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; period = b.dataset.p;
  document.querySelectorAll('.switch button').forEach((x) => x.classList.toggle('on', x === b));
  PLANS.forEach((p, i) => tween(i, p[period]));
});
