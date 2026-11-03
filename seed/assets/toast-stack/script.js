const stack = document.getElementById('stack');
const KIND = { success: ['✓', '#2fe0b4', 'Saved. Your changes are live.'], error: ['!', '#ff7a8c', 'Something went wrong. Try again.'], info: ['i', '#6aa6ff', 'A new version is available.'], loading: ['', '#ffc24d', 'Uploading your file...'] };
function toast(text, type = 'info', ms = 4000) {
  const [icon, color] = KIND[type] || KIND.info;
  const el = document.createElement('div'); el.className = 'toast'; el.style.setProperty('--c', color); el.style.setProperty('--t', ms + 'ms'); el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = '<span class="dot">' + (type === 'loading' ? '<i class="spin"></i>' : icon) + '</span><p></p><button class="x" aria-label="Dismiss">×</button><span class="line"></span>';
  el.querySelector('p').textContent = text; stack.appendChild(el);
  let timer; const start = () => { timer = setTimeout(close, ms); };
  function close() { clearTimeout(timer); el.classList.add('out'); setTimeout(() => el.remove(), 260); }
  el.addEventListener('mouseenter', () => clearTimeout(timer)); el.addEventListener('mouseleave', start);
  el.querySelector('.x').addEventListener('click', close); start();
  while (stack.children.length > 4) stack.firstElementChild.remove();
  return close;
}
window.toast = toast;
document.querySelector('.row').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) toast(KIND[b.dataset.t][2], b.dataset.t, b.dataset.t === 'loading' ? 6000 : 4000); });
setTimeout(() => toast('Welcome. Try the buttons above.', 'info', 5000), 300);
