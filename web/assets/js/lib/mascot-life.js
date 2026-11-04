// Makes every Prof (.mascot) alive: blinks, glances, follows the pointer or finger, falls asleep when nobody is around,
// giggles when touched, and reacts to what happens on the site. It only draws attention to the mascots that are on screen,
// stops completely for people who prefer reduced motion (they still see the right face, just without movement), and never
// touches page logic: pages only listen/dispatch plain events.
//
//   window.dispatchEvent(new CustomEvent('prof:mood', { detail: { mood: 'love', ms: 1800 } }))   // from anywhere
//   mood('no') after importing mood from this module (from another module)
import { normalizeMood } from './mascot.js?v=20261104-googlecancel1';

// No website pause control is shown; the device's reduced-motion preference
// still turns off automatic animation and pointer-follow behavior.
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const motionOff = () => RM.matches;
const states = new Map();                 // svg -> state
const LOCKED = new Set(['sleep', 'shy', 'dizzy', 'think', 'love', 'sparkle', 'tickle', 'no', 'yes', 'surprised']); // no pointer-follow / glances while these show
const HOLD = { love: 1900, sparkle: 2400, no: 1000, yes: 1300, tickle: 1500, surprised: 650, confused: 2400, sad: 1200, joy: 1600, 'wink-l': 800, 'wink-r': 800, squint: 900, angry: 1400 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const visible = () => [...states.values()].filter((s) => s.vis && s.svg.isConnected);

// ---------- one mascot ----------
function setGaze(s, x, y) { s.svg.style.setProperty('--gx', x.toFixed(1)); s.svg.style.setProperty('--gy', y.toFixed(1)); s.gx = x; s.gy = y; }
function emote(s, name, ms) {
  const e = normalizeMood(name); clearTimeout(s.hold); s.cur = e; if (e === 'sleep') sleeping = true; s.svg.setAttribute('data-e', e);
  if (LOCKED.has(e) || e.startsWith('look')) setGaze(s, 0, 0);
  const t = ms === undefined ? (e === s.base ? 0 : HOLD[e] || 0) : ms;
  if (t) s.hold = setTimeout(() => emote(s, s.base), t);
}
function blink(s) {
  if (motionOff() || !s.vis) return; const c = s.svg.classList; c.remove('blink'); void s.svg.getBoundingClientRect(); c.add('blink'); setTimeout(() => c.remove('blink'), 200);
}
function idle(s) {
  clearTimeout(s.idleT); if (!s.vis || motionOff()) return;
  s.idleT = setTimeout(() => {
    // Contextual faces such as no-results should not randomly become joyful.
    // The neutral mascots retain their spontaneous idle expressions and gaze.
    const calm = s.vis && s.svg.isConnected && document.visibilityState === 'visible' && s.base === 'neutral' && !LOCKED.has(s.cur) && s.cur === s.base;
    if (!motionOff() && s.vis && s.svg.isConnected && document.visibilityState === 'visible' && s.cur !== 'sleep' && s.cur !== 'shy') {
      blink(s); if (Math.random() < 0.25) setTimeout(() => blink(s), 240);       // sometimes a double blink
      const still = performance.now() - lastMove > 2600; const r = Math.random();
      if (calm && still) {
        if (r < 0.5) { setGaze(s, (Math.random() * 2 - 1) * 9, -4 + Math.random() * 9); setTimeout(() => { if (!motionOff() && s.svg.isConnected && performance.now() - lastMove > 2600 && !LOCKED.has(s.cur)) setGaze(s, 0, 0); }, 800 + Math.random() * 900); }   // look around
        else if (r < 0.64) { s.svg.dataset.tilt = Math.random() < 0.5 ? 'l' : 'r'; setTimeout(() => { delete s.svg.dataset.tilt; }, 1400 + Math.random() * 1000); }                    // tilt the head
        else if (r < 0.72) emote(s, 'wink-' + (Math.random() < 0.5 ? 'l' : 'r'));
        else if (r < 0.79) emote(s, 'squint');
        else if (r < 0.85) emote(s, 'joy');
      }
    }
    idle(s);
  }, 1800 + Math.random() * 2600);
}
function register(svg) {
  if (states.has(svg)) return;
  const base = normalizeMood(svg.dataset.base || svg.dataset.e); const s = { svg, base, cur: base, vis: false, gx: 0, gy: 0 };
  states.set(svg, s); io.observe(svg);
}
const io = 'IntersectionObserver' in window ? new IntersectionObserver((list) => list.forEach((en) => {
  const s = states.get(en.target); if (!s) return; s.vis = en.isIntersecting; en.target.dataset.vis = s.vis ? '1' : '0';
  if (s.vis) idle(s); else clearTimeout(s.idleT);
}), { rootMargin: '80px' }) : {
  // Decorative behavior must not prevent the router starting in older browsers.
  observe(svg) { const s = states.get(svg); if (s) { s.vis = true; svg.dataset.vis = '1'; idle(s); } },
  unobserve() {},
};
let scanQueued = false;
function scan() {
  scanQueued = false; document.querySelectorAll('svg.mascot[data-live]').forEach(register);
  for (const [svg, s] of states) if (!svg.isConnected) { io.unobserve(svg); clearTimeout(s.idleT); clearTimeout(s.hold); states.delete(svg); }
}
const queueScan = () => { if (!scanQueued) { scanQueued = true; requestAnimationFrame(scan); } };

// ---------- public ----------
/** Show an emotion on the mascots that are on screen. ms = how long (omit for the default for that emotion). */
export function mood(name, ms, only) { visible().filter((s) => !only || only(s)).forEach((s) => emote(s, name, ms)); }
/** Go back to each mascot's own resting face, but only where it is currently showing `name`. */
export function release(name) { visible().forEach((s) => { if (s.cur === name) { emote(s, s.base); blink(s); } }); }

// ---------- pointer / finger: eyes follow ----------
let lastMove = -1e9; let raf = 0; let px = 0; let py = 0; let easeT = 0;
function follow() {
  raf = 0; if (motionOff()) return;
  for (const s of visible()) {
    if (LOCKED.has(s.cur) || s.cur.startsWith('look')) continue;
    const r = s.svg.getBoundingClientRect(); const dx = px - (r.left + r.width / 2); const dy = py - (r.top + r.height / 2);
    setGaze(s, 9 * Math.tanh(dx / 240), (dy < 0 ? 6 : 8) * Math.tanh(dy / 240));
  }
  clearTimeout(easeT); easeT = setTimeout(() => visible().forEach((s) => { if (!LOCKED.has(s.cur)) setGaze(s, 0, 0); }), 2600);
}
addEventListener('pointermove', (e) => { if (motionOff()) return; px = e.clientX; py = e.clientY; lastMove = performance.now(); if (!raf) raf = requestAnimationFrame(follow); }, { passive: true });
addEventListener('pointerdown', (e) => { if (motionOff()) return; px = e.clientX; py = e.clientY; lastMove = performance.now(); if (!raf) raf = requestAnimationFrame(follow); }, { passive: true });

// ---------- falls asleep when nobody is around ----------
let sleepT = 0; let sleeping = false; let armedAt = 0; const SLEEP_AFTER = 40000;
function armSleep() {
  clearTimeout(sleepT); if (motionOff()) return; armedAt = performance.now();
  // Keep semantic states, including no-results, visible rather than sleeping.
  sleepT = setTimeout(() => visible().forEach((s) => {
    if (s.base === 'neutral' && (!LOCKED.has(s.cur) || s.cur === 'sleep')) emote(s, 'sleep', 0);
  }), SLEEP_AFTER);
}
function activity() {
  if (motionOff()) return;
  // Also wake mascots that were sleeping off-screen, otherwise they can stay
  // asleep forever when the visitor returns to them later.
  if (sleeping) {
    sleeping = false;
    for (const s of states.values()) if (s.cur === 'sleep' && s.base !== 'sleep') emote(s, s.vis ? 'surprised' : s.base, s.vis ? 650 : 0);
  }
  if (performance.now() - armedAt > 400) armSleep();
}
['pointermove', 'pointerdown', 'keydown', 'scroll', 'touchstart', 'wheel'].forEach((t) => addEventListener(t, activity, { passive: true, capture: true }));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') activity(); });

// ---------- touch the mascot: it giggles ----------
document.addEventListener('pointerdown', (e) => { const svg = e.target.closest && e.target.closest('svg.mascot'); const s = svg && states.get(svg); if (s && s.cur !== 'sleep') emote(s, 'tickle'); }, { passive: true });

// ---------- password: Prof does not look ----------
document.addEventListener('focusin', (e) => {
  const t = e.target; if (!t || t.tagName !== 'INPUT') return;
  if (t.type === 'password') mood('shy', 0);
  else if (!motionOff() && t.closest('.auth-card, form') && !['checkbox', 'radio', 'submit', 'button'].includes(t.type)) visible().forEach((s) => { if (!LOCKED.has(s.cur)) setGaze(s, 1, 7); });
});
document.addEventListener('focusout', (e) => { if (e.target && e.target.type === 'password') release('shy'); });

// ---------- site events ----------
document.addEventListener('saved-change', (e) => { if (e.detail && e.detail.saved) mood('love'); else mood('sad'); });
let thinkT = 0;
document.addEventListener('pui:beforetransition', () => { clearTimeout(thinkT); thinkT = setTimeout(() => mood('think', 0), 350); });   // only if the page is slow
document.addEventListener('pui:navigated', () => { clearTimeout(thinkT); release('think'); queueScan(); });
window.addEventListener('prof:mood', (e) => { const d = e.detail || {}; if (d.mood) { if (d.mood === 'none') release(d.from || 'think'); else mood(d.mood, d.ms); } });

// ---------- visitor motion preference ----------
function applyMotionPreference() {
  if (motionOff()) {
    clearTimeout(sleepT); clearTimeout(easeT);
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    for (const s of states.values()) {
      clearTimeout(s.idleT); s.svg.classList.remove('blink'); delete s.svg.dataset.tilt; setGaze(s, 0, 0);
      if (s.cur === 'sleep' && s.base !== 'sleep') emote(s, s.base, 0);
    }
    sleeping = false;
  } else {
    armSleep(); visible().forEach(idle);
  }
}
if (RM.addEventListener) RM.addEventListener('change', applyMotionPreference);
else if (RM.addListener) RM.addListener(applyMotionPreference);

// ---------- start ----------
new MutationObserver(queueScan).observe(document.documentElement, { childList: true, subtree: true });
scan(); applyMotionPreference();
