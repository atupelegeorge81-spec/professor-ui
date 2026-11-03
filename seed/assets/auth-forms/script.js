const f = document.getElementById('f'), h = document.getElementById('h'), go = document.getElementById('go'), meter = document.getElementById('meter'), ok = document.getElementById('ok');
let mode = 'login';
function setMode(m) {
  mode = m; document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === m));
  h.textContent = m === 'login' ? 'Welcome back' : 'Create your account'; go.textContent = m === 'login' ? 'Log in' : 'Create account';
  document.getElementById('nameWrap').hidden = m === 'login'; meter.hidden = m === 'login'; ok.hidden = true;
  f.password.autocomplete = m === 'login' ? 'current-password' : 'new-password';
}
document.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.t); });
const rules = {
  name: (v) => (mode === 'signup' && v.trim().length < 2 ? 'Please type your name.' : ''),
  email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : 'That email does not look right.'),
  password: (v) => (v.length < 8 ? 'Use at least 8 characters.' : ''),
};
function check(name) { const el = f[name], msg = rules[name](el.value), s = el.closest('label').querySelector('small'); el.classList.toggle('bad', !!msg); s.textContent = msg; return !msg; }
['name', 'email', 'password'].forEach((n) => f[n].addEventListener('blur', () => check(n)));
function strength(p) { let s = 0; if (p.length >= 8) s++; if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++; if (/\d/.test(p)) s++; if (/[^A-Za-z0-9]/.test(p) || p.length >= 14) s++; return s; }
f.password.addEventListener('input', () => {
  const s = strength(f.password.value), cols = ['#ff7a8c', '#ffb84d', '#c8e04d', '#2fe0b4'];
  meter.querySelectorAll('i').forEach((i, n) => { i.style.background = n < s ? cols[s - 1] : ''; });
  meter.querySelector('span').textContent = ['', 'Weak', 'Okay', 'Good', 'Strong'][s];
});
document.getElementById('eye').addEventListener('click', (e) => { const show = f.password.type === 'password'; f.password.type = show ? 'text' : 'password'; e.target.textContent = show ? 'Hide' : 'Show'; });
f.addEventListener('submit', (e) => {
  e.preventDefault(); ok.hidden = true;
  const valid = ['name', 'email', 'password'].map(check).every(Boolean); if (!valid) return;
  go.disabled = true; go.textContent = 'Please wait...';
  setTimeout(() => { go.disabled = false; setMode(mode); ok.hidden = false; }, 900); // replace with your API call
});
