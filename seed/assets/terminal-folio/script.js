const screen = document.getElementById('screen');
const OUT = {
  about: ['<span class="k">Baraka Mwakyusa</span> · full stack developer', 'I build APIs, dashboards and small tools.', 'Currently: building a payments dashboard.'],
  projects: ['1. <span class="k">pesa-sync</span>   mobile money reconciliation', '2. <span class="k">duka-pos</span>    offline-first point of sale', '3. <span class="k">safari-api</span>  public data for park trails'],
  stack: ['<span class="k">languages</span>  JavaScript, TypeScript, Go, SQL', '<span class="k">frontend</span>   React, Svelte, Tailwind', '<span class="k">backend</span>    Node, Postgres, Redis, Docker'],
  contact: ['email   <span class="k">baraka@example.dev</span>', 'github  <span class="k">github.com/baraka</span>', '<span class="d">sample contact information</span>'],
};
let busy = false;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function add(html) { const d = document.createElement('div'); d.className = 'line'; d.innerHTML = html; screen.appendChild(d); screen.scrollTop = screen.scrollHeight; return d; }
async function run(cmd) {
  if (busy) return; busy = true;
  const row = add('<span class="prompt">$</span> <span class="cmd"></span><span class="cursor"></span>');
  const target = row.querySelector('.cmd');
  for (const ch of cmd) { target.textContent += ch; await wait(45); }
  row.querySelector('.cursor').remove();
  for (const l of OUT[cmd]) { await wait(180); add(l); }
  add('');
  busy = false;
}
document.getElementById('chips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) run(b.dataset.cmd); });
(async () => { add('<span class="d">Welcome. Type a command or tap a chip below.</span>'); await wait(500); await run('about'); await wait(700); await run('projects'); })();
