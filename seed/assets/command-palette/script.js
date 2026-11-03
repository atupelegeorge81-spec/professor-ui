const COMMANDS = [
  ['Go to', 'Dashboard', '▦', 'G D'], ['Go to', 'Projects', '❏', 'G P'], ['Go to', 'Settings', '⚙', 'G S'],
  ['Create', 'New project', '＋', 'N'], ['Create', 'Invite a teammate', '☺', 'I'], ['Create', 'New API key', '⚿', ''],
  ['Account', 'Switch theme', '◐', 'T'], ['Account', 'Sign out', '⎋', ''],
];
const ov = document.getElementById('ov'), input = document.getElementById('in'), list = document.getElementById('list'), last = document.getElementById('last');
let shown = [], sel = 0;
function score(q, s) { // subsequence match, returns indexes or null
  const idx = []; let i = 0; const l = s.toLowerCase();
  for (const ch of q.toLowerCase()) { const j = l.indexOf(ch, i); if (j < 0) return null; idx.push(j); i = j + 1; }
  return idx;
}
function hl(s, idx) { return [...s].map((c, i) => (idx.includes(i) ? '<mark>' + c + '</mark>' : c)).join(''); }
function render() {
  const q = input.value.trim();
  shown = COMMANDS.map((c) => ({ c, m: q ? score(q, c[1]) : [] })).filter((x) => x.m);
  sel = Math.min(sel, Math.max(0, shown.length - 1));
  let g = '';
  list.innerHTML = shown.length ? shown.map((x, i) => {
    const head = x.c[0] !== g ? '<li class="grp" role="presentation">' + (g = x.c[0]) + '</li>' : '';
    return head + '<li class="it" role="option" data-i="' + i + '" aria-selected="' + (i === sel) + '"><span class="ic">' + x.c[2] + '</span>' + hl(x.c[1], x.m) + '<small>' + x.c[3] + '</small></li>';
  }).join('') : '<li class="grp">No results</li>';
}
function open() { ov.hidden = false; input.value = ''; sel = 0; render(); input.focus(); }
function close() { ov.hidden = true; }
function run() { const x = shown[sel]; if (!x) return; last.textContent = 'Ran: ' + x.c[1]; close(); }
document.getElementById('open').addEventListener('click', open);
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ov.hidden ? open() : close(); }
  if (ov.hidden) return;
  if (e.key === 'Escape') close();
  if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(shown.length - 1, sel + 1); render(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); render(); }
  if (e.key === 'Enter') run();
});
input.addEventListener('input', () => { sel = 0; render(); });
list.addEventListener('click', (e) => { const li = e.target.closest('.it'); if (li) { sel = +li.dataset.i; run(); } });
ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
