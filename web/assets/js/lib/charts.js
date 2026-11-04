// Bar chart with hover tooltip and a table view (accessible). Single series, one accent colour.
import { esc } from './dom.js?v=20261104-googlecancel1';
import { enter } from './motion.js?v=20261104-googlecancel1';

export function barChart(el, data, { fmt = (v) => String(v), label = 'Value', height = 240, color = 'var(--accent)', ticksEvery = 5, width = 720, signal } = {}) {
  const W = width, H = height, pl = 8, pr = 8, pt = 14, pb = 28;
  const max = Math.max(1, ...data.map((d) => d.value));
  const nice = (() => { const p = 10 ** Math.floor(Math.log10(max)); const n = max / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; })();
  const bw = (W - pl - pr) / data.length;
  const y = (v) => pt + (H - pt - pb) * (1 - v / nice);
  const grid = [0, 0.5, 1].map((t) => `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(nice * t)}" y2="${y(nice * t)}"/>`).join('');
  const bars = data.map((d, i) => { const x = pl + i * bw + bw * 0.18; const w = bw * 0.64; const top = y(d.value); const h = Math.max(d.value ? 3 : 0, H - pb - top);
    return `<rect class="bar" data-i="${i}" x="${x.toFixed(1)}" y="${(H - pb - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(4, w / 2)}" fill="${color}"/><rect class="hit" data-i="${i}" x="${(pl + i * bw).toFixed(1)}" y="${pt}" width="${bw.toFixed(1)}" height="${H - pt - pb}" fill="transparent"/>`; }).join('');
  const xl = data.map((d, i) => (i % ticksEvery === 0 || i === data.length - 1 ? `<text x="${(pl + i * bw + bw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(d.label)}</text>` : '')).join('');
  const total = data.reduce((a, d) => a + d.value, 0);
  el.innerHTML = `<div class="row spread" style="margin-bottom:12px"><span class="small muted">${esc(label)} · total <b style="color:var(--text)">${esc(fmt(total))}</b></span><button class="btn btn-ghost btn-sm" data-view>View as table</button></div>
    <div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)} by day, total ${esc(fmt(total))}">${grid}${bars}${xl}</svg><div class="tip" hidden></div></div>
    <div class="table-wrap" hidden><table class="table"><thead><tr><th>Day</th><th class="num">${esc(label)}</th></tr></thead><tbody>${data.map((d) => `<tr><td>${esc(d.full || d.label)}</td><td class="num">${esc(fmt(d.value))}</td></tr>`).join('')}</tbody></table></div>`;
  const tip = el.querySelector('.tip'); const chart = el.querySelector('.chart'); const svg = chart.querySelector('svg');
  const show = (i) => { const d = data[i]; const r = svg.querySelector(`.bar[data-i="${i}"]`).getBoundingClientRect(); const c = chart.getBoundingClientRect();
    tip.hidden = false; tip.innerHTML = `${esc(fmt(d.value))}<span>${esc(d.full || d.label)}</span>`; tip.style.left = `${r.left - c.left + r.width / 2}px`; tip.style.top = `${r.top - c.top}px`;
    svg.querySelectorAll('.bar').forEach((b) => { b.style.opacity = b.dataset.i == i ? 1 : 0.55; }); };
  svg.addEventListener('pointermove', (e) => { const h = e.target.closest('.hit'); if (h) show(+h.dataset.i); });
  svg.addEventListener('pointerleave', () => { tip.hidden = true; svg.querySelectorAll('.bar').forEach((b) => { b.style.opacity = 1; }); });
  const fit = () => { const w = svg.getBoundingClientRect().width; if (w > 0) svg.querySelectorAll('text').forEach((t) => { t.style.fontSize = `${(14.5 * W / w).toFixed(2)}px`; }); };
  fit();
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(fit); observer.observe(svg);
    signal?.addEventListener('abort', () => observer.disconnect(), { once: true });
  } else {
    addEventListener('resize', fit);
    signal?.addEventListener('abort', () => removeEventListener('resize', fit), { once: true });
  }
  const tbl = el.querySelector('.table-wrap'); const btn = el.querySelector('[data-view]');
  btn.addEventListener('click', () => { const t = tbl.hidden; tbl.hidden = !t; chart.hidden = t; btn.textContent = t ? 'View as chart' : 'View as table'; enter(t ? tbl : chart); });
}
