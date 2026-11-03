// Prof: one round gold head and two straight white capsule eyes, at every size.
// Each eye has the same geometry and anchor; expressions use parallel gazes,
// explicit closed-eye capsules and small effects around the face, not skewed eyes.
let n = 0;

const ALIAS = { happy: 'neutral', oh: 'surprised' };
export const EMOTIONS = [
  'neutral', 'joy', 'sad', 'angry', 'surprised', 'sleepy', 'bored', 'squint', 'wink-l', 'wink-r', 'look-l', 'look-r', 'look-u', 'look-d',
  'shy', 'love', 'sparkle', 'no', 'yes', 'tickle', 'think', 'confused', 'dizzy', 'sleep',
];
export const normalizeMood = (m) => { const v = ALIAS[m] || m; return EMOTIONS.includes(v) ? v : 'neutral'; };

const HEART = 'M0 8.5C-12 -1 -10.5 -10 -4.4 -10C-1.6 -10 0 -8 0 -6.4C0 -8 1.6 -10 4.4 -10C10.5 -10 12 -1 0 8.5Z';
const STAR = 'M0 -11C1 -4 4 -1 11 0C4 1 1 4 0 11C-1 4 -4 1 -11 0C-4 -1 -1 -4 0 -11Z';
const SPIRAL = 'M0 0a1.6 1.6 0 1 1 3.2 0a3.6 3.6 0 1 1 -7.2 0a5.6 5.6 0 1 1 11.2 0a7.6 7.6 0 1 1 -15.2 0';

// Closed and half-closed eyes are separately drawn round-ended shapes. They
// are not non-uniformly scaled versions of the open eye (which deforms corners).
const eye = (side, x) => `<g transform="translate(${x} 50)"><g class="eye ${side}"><g class="gz"><g class="sh"><g class="bl">
      <rect class="pill" x="-6" y="-11" width="12" height="22" rx="6"/>
      <rect class="half-eye" x="-6" y="-7" width="12" height="14" rx="6"/>
      <rect class="slit-eye" x="-7" y="-2" width="14" height="4" rx="2"/>
    </g></g></g></g></g>`;

/** The drawing. `mark` crops the view to the ball; `shadow` adds a ground shadow. */
export function mascotSVG({ size = 120, mood = 'neutral', cls = 'mascot', shadow = false, mark = false, label = 'Prof, the Professor UI robot', idp } = {}) {
  const id = idp || `m${++n}`; const e = normalizeMood(mood);
  const box = mark ? '6 6 108 108' : '0 0 120 120';
  const dims = mark ? '' : ` width="${size}" height="${size}"`;
  const a11y = mark ? 'aria-hidden="true"' : `role="img" aria-label="${label}"`;
  return `<svg class="${cls}${mark ? ' mark' : ''}" viewBox="${box}"${dims} ${a11y} data-live data-base="${e}" data-e="${e}">
  <defs><radialGradient id="${id}g" cx=".46" cy=".6" r=".62"><stop offset="0" stop-color="#e9a92e"/><stop offset=".55" stop-color="#f1bd4c"/><stop offset="1" stop-color="#ffe6a2"/></radialGradient></defs>
  ${shadow ? '<ellipse class="m-shadow" cx="60" cy="113" rx="30" ry="5"/>' : ''}
  <g class="m-float"><g class="m-body">
    <circle class="m-rim" cx="61" cy="60" r="46.5"/><circle class="m-rim2" cx="59.5" cy="58.5" r="45.5"/>
    <circle cx="60" cy="58" r="42" fill="url(#${id}g)"/>
    <ellipse class="cheek" cx="43" cy="68" rx="5.4" ry="3.2"/><ellipse class="cheek" cx="77" cy="68" rx="5.4" ry="3.2"/>
    <rect class="brow" x="42" y="32" width="12" height="3" rx="1.5"/><rect class="brow" x="66" y="32" width="12" height="3" rx="1.5"/>
    <circle class="tear" cx="42" cy="67" r="2.5"/><circle class="tear" cx="78" cy="67" r="2.5"/>
    ${eye('l', 48)}${eye('r', 72)}
  </g></g>
  <g class="m-fx" aria-hidden="true">
    <g transform="translate(94 26) scale(.7)"><path class="fx-heart h1" d="${HEART}"/></g><g transform="translate(20 34) scale(.55)"><path class="fx-heart h2" d="${HEART}"/></g>
    <g transform="translate(98 22) scale(.7)"><path class="fx-star s1" d="${STAR}"/></g><g transform="translate(18 28) scale(.6)"><path class="fx-star s2" d="${STAR}"/></g><g transform="translate(104 64) scale(.45)"><path class="fx-star s3" d="${STAR}"/></g>
    <g transform="translate(18 27) scale(.8)"><path class="fx-dizzy" d="${SPIRAL}"/></g>
    <path class="fx-check" d="M91 25l4 4 8-9"/>
    <text class="fx-z z1" x="88" y="30">z</text><text class="fx-z z2" x="97" y="20">z</text><text class="fx-z z3" x="107" y="9">Z</text>
    <text class="fx-q" x="92" y="26">?</text>
    <circle class="fx-dot d1" cx="80" cy="18" r="2.8"/><circle class="fx-dot d2" cx="90" cy="18" r="2.8"/><circle class="fx-dot d3" cx="100" cy="18" r="2.8"/>
  </g>
</svg>`;
}

export function mascot({ size = 120, mood = 'neutral', cls = 'mascot', shadow = false } = {}) { return mascotSVG({ size, mood, cls, shadow }); }
export const mark = (idp = 'mk') => mascotSVG({ mood: 'neutral', cls: 'mascot', mark: true, idp });
