const KPIS = [['Visitors', 48210, '+12.4%', 1], ['Signups', 1284, '+8.1%', 1], ['Revenue', 9640, '+21.7%', 1], ['Churn', 2.4, '-0.6%', 1]];
const PAGES = [['/pricing', 82], ['/docs/start', 64], ['/blog/launch', 47], ['/signup', 31]];
const ROWS = [['Asha Mrema', 'Team', 19, '2026-10-28'], ['Juma Bakari', 'Scale', 79, '2026-10-27'], ['Neema Lyimo', 'Hobby', 0, '2026-10-27'], ['Peter Mushi', 'Team', 19, '2026-10-25'], ['Zawadi Komba', 'Scale', 79, '2026-10-24']];
const fmt = (v, i) => (i === 2 ? '$' + v.toLocaleString() : i === 3 ? v + '%' : v.toLocaleString());
document.getElementById('kpis').innerHTML = KPIS.map((k, i) => '<div class="kpi"><span>' + k[0] + '</span><b>' + fmt(k[1], i) + '</b><em class="' + (i === 3 ? 'up' : 'up') + '">' + k[2] + '</em></div>').join('');
document.getElementById('bars').innerHTML = PAGES.map((p) => '<li>' + p[0] + '<span>' + p[1] + '%</span><div><i style="width:0" data-w="' + p[1] + '"></i></div></li>').join('');
setTimeout(() => document.querySelectorAll('.bars i').forEach((i) => { i.style.width = i.dataset.w + '%'; }), 200);

let sortKey = 'date', dir = -1;
function table() {
  const keys = ['name', 'plan', 'amount', 'date'];
  const rows = ROWS.slice().sort((a, b) => (a[keys.indexOf(sortKey)] > b[keys.indexOf(sortKey)] ? 1 : -1) * dir);
  document.querySelector('#tbl tbody').innerHTML = rows.map((r) => '<tr><td>' + r[0] + '</td><td><span class="pill">' + r[1] + '</span></td><td>$' + r[2] + '</td><td>' + r[3] + '</td></tr>').join('');
}
document.querySelectorAll('th').forEach((th) => th.addEventListener('click', () => { dir = sortKey === th.dataset.k ? -dir : 1; sortKey = th.dataset.k; table(); }));
table();

const cv = document.getElementById('chart'), cx = cv.getContext('2d');
let days = 30, t0 = 0;
function series(n) { const out = []; let v = 40; for (let i = 0; i < n; i++) { v += Math.sin(i * 1.3) * 7 + Math.cos(i * 0.5) * 5 + 2.4; out.push(Math.max(8, v)); } return out; }
function draw(now) {
  const p = Math.min(1, (now - t0) / 900), w = cv.width, h = cv.height, data = series(days), max = Math.max(...data) * 1.15;
  cx.clearRect(0, 0, w, h); cx.strokeStyle = 'rgba(255,255,255,.06)'; cx.lineWidth = 1;
  for (let i = 1; i < 5; i++) { const y = (h / 5) * i; cx.beginPath(); cx.moveTo(0, y); cx.lineTo(w, y); cx.stroke(); }
  const pts = data.map((v, i) => [(i / (days - 1)) * w, h - (v / max) * h * p - 4]);
  const g = cx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(79,140,255,.4)'); g.addColorStop(1, 'rgba(79,140,255,0)');
  cx.beginPath(); pts.forEach((q, i) => (i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1]))); cx.lineTo(w, h); cx.lineTo(0, h); cx.fillStyle = g; cx.fill();
  cx.beginPath(); pts.forEach((q, i) => (i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1]))); cx.strokeStyle = '#4f8cff'; cx.lineWidth = 3; cx.lineJoin = 'round'; cx.stroke();
  if (p < 1) requestAnimationFrame(draw);
}
function go() { t0 = performance.now(); requestAnimationFrame(draw); }
document.getElementById('range').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; document.querySelectorAll('#range button').forEach((x) => x.classList.toggle('on', x === b)); days = +b.dataset.r; go(); });
go();
