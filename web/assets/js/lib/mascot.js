// "Prof", the Professor UI mascot: a glossy gold ball with a dark bezel and two pill eyes.
// One drawing is used everywhere (big mascot, header logo, footer logo). The eyes are separate shapes so CSS (mascot.css) and
// mascot-life.js can change the emotion: set data-e="..." on the <svg>. Everything is plain SVG, no images, no libraries.
let n = 0;

// Moods used by older code map to the new emotion names.
const ALIAS = { happy: 'neutral', oh: 'surprised' };
export const EMOTIONS = [
  // the common set
  'neutral', 'joy', 'sad', 'angry', 'surprised', 'sleepy', 'bored', 'squint', 'wink-l', 'wink-r', 'look-l', 'look-r', 'look-u', 'look-d',
  // the extra set
  'shy', 'love', 'sparkle', 'no', 'yes', 'tickle', 'think', 'confused', 'dizzy', 'sleep',
];
export const normalizeMood = (m) => { const v = ALIAS[m] || m; return EMOTIONS.includes(v) ? v : 'neutral'; };

const HEART = 'M0 8.5C-12 -1 -10.5 -10 -4.4 -10C-1.6 -10 0 -8 0 -6.4C0 -8 1.6 -10 4.4 -10C10.5 -10 12 -1 0 8.5Z';
const STAR = 'M0 -11C1 -4 4 -1 11 0C4 1 1 4 0 11C-1 4 -4 1 -11 0C-4 -1 -1 -4 0 -11Z';
const SPIRAL = 'M0 0a1.6 1.6 0 1 1 3.2 0a3.6 3.6 0 1 1 -7.2 0a5.6 5.6 0 1 1 11.2 0a7.6 7.6 0 1 1 -15.2 0';

const eye = (side, x, y) => `<g transform="translate(${x} ${y})"><g class="eye ${side}"><g class="gz"><g class="sh"><g class="bl">
      <rect class="pill" x="-6" y="-11" width="12" height="22" rx="6"/>
      <path class="arc" d="M-8 4Q0 -8 8 4"/><path class="shut" d="M-8 -2Q0 8 8 -2"/>
      <path class="heart" d="${HEART}"/><path class="star" d="${STAR}"/><path class="spiral" d="${SPIRAL}"/>
    </g></g></g></g></g>`;

/** The drawing. `mark` crops the view to the ball (for the logo); `shadow` adds a ground shadow (for big mascots standing on a card). */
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
    <ellipse class="cheek" cx="45" cy="66" rx="6.5" ry="3.6"/><ellipse class="cheek" cx="85" cy="62" rx="6.5" ry="3.6"/>
    ${eye('l', 54, 45)}${eye('r', 78, 42)}
  </g></g>
  <g class="m-fx" aria-hidden="true">
    <path class="fx-heart h1" d="${HEART}" transform="translate(94 26) scale(.7)"/><path class="fx-heart h2" d="${HEART}" transform="translate(20 34) scale(.55)"/>
    <path class="fx-star s1" d="${STAR}" transform="translate(98 22) scale(.7)"/><path class="fx-star s2" d="${STAR}" transform="translate(18 28) scale(.6)"/><path class="fx-star s3" d="${STAR}" transform="translate(104 64) scale(.45)"/>
    <text class="fx-z z1" x="88" y="30">z</text><text class="fx-z z2" x="97" y="20">z</text><text class="fx-z z3" x="107" y="9">Z</text>
    <text class="fx-q" x="92" y="26">?</text>
    <circle class="fx-dot d1" cx="80" cy="18" r="2.8"/><circle class="fx-dot d2" cx="90" cy="18" r="2.8"/><circle class="fx-dot d3" cx="100" cy="18" r="2.8"/>
  </g>
</svg>`;
}

export function mascot({ size = 120, mood = 'neutral', cls = 'mascot', shadow = false } = {}) { return mascotSVG({ size, mood, cls, shadow }); }
export const mark = (idp = 'mk') => mascotSVG({ mood: 'neutral', cls: 'mascot', mark: true, idp });
