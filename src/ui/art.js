// Menu artwork: hand-written SVG, so it is sharp at any size and costs no downloads. Gradients live
// once in the page (`installArt`) and are shared by every picture.
const stops = (...s) => s.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')
const down = (id, ...s) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops(...s)}</linearGradient>`
const DEFS = [
  down('g-gold', [0, '#ffe88a'], [0.5, '#ffb91f'], [1, '#c26a06']),
  down('g-goldd', [0, '#f5a60f'], [1, '#9a4d04']),
  down('g-steel', [0, '#ffffff'], [0.42, '#c3c9d3'], [0.5, '#7b8391'], [0.62, '#dfe4ec'], [1, '#8d95a4']),
  down('g-white', [0, '#ffffff'], [1, '#c9d0de']),
  down('g-red', [0, '#ff4a45'], [1, '#a30a12']),
  down('g-blue', [0, '#4a8dff'], [1, '#0b2f9e']),
  down('g-dark', [0, '#4a4f5e'], [1, '#14161d']),
  down('g-wood', [0, '#b9703a'], [1, '#6a3414']),
  down('g-sack', [0, '#a8683a'], [1, '#5c2f14']),
].join('')
export function installArt() {
  document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${DEFS}</defs></svg>`)
}
const svg = (w, h, body, cls = '') => `<svg class="${cls}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${body}</svg>`
const K = 'stroke="#1a0f04" stroke-width="2.5" stroke-linejoin="round"'

// --- Flat button icons (48 x 48, coloured by the button) ---
const flat = (body) => svg(48, 48, `<g fill="currentColor">${body}</g>`)
export const ICONS = {
  glove: flat('<path d="M17 6c9-5 22-1 24 9 1 7-1 12-5 16l-3 4-17-6c-1-3-1-5-3-7C8 19 9 10 17 6z"/><path d="M9 17c4-1 8 1 9 5s-1 7-4 8c-5 1-9-2-9-6 0-3 1-6 4-7z" opacity=".85"/><path d="M13 32l19 7-2 6-19-7z" opacity=".7"/>'),
  trophy: flat('<path d="M13 5h22v5h8c0 9-4 14-10 16-2 3-4 5-6 6v5h6v6H15v-6h6v-5c-2-1-4-3-6-6C9 24 5 19 5 10h8zm0 9H9c1 3 2 5 4 7zm22 0v7c2-2 3-4 4-7z"/>'),
  career: flat('<path d="M17 7h14l3 3v5h9v11H28v-3h-8v3H5V15h9v-5zm1 4v4h12v-4z"/><path d="M5 29h15v3h8v-3h15v12H5z" opacity=".85"/>'),
  fighter: flat('<path d="M19 6l5-3 5 3v8l-5 4-5-4z"/><path d="M11 18l9-1 4 4 4-4 9 1 6 9-4 9-7-3v10H16V33l-7 3-4-9z"/><path d="M16 26l8 3 8-3-1 6-7 2-7-2z" opacity=".35" fill="#000"/>'),
  target: flat('<path d="M22 6a19 19 0 1 0 20 20h-6A13 13 0 1 1 22 12z"/><path d="M22 17a8 8 0 1 0 9 9l-8 1z"/><path d="M27 21l9-9V6l6-4v6h6l-5 6h-5l-9 9z"/>'),
  gym: flat('<path d="M4 17h5v14H4zM10 11h7v26h-7zM18 21h12v6H18zM31 11h7v26h-7zM39 17h5v14h-5z"/>'),
  learn: flat('<path d="M24 12c-5-5-12-6-20-6v30c8 0 15 1 20 6 5-5 12-6 20-6V6c-8 0-15 1-20 6z"/><path d="M22.500 13h3v27h-3z" fill="#000" opacity=".4"/>'),
  bolt: flat('<path d="M28 2L8 27h12l-4 19 24-28H27z"/>'),
  people: flat('<circle cx="24" cy="14" r="8"/><circle cx="9" cy="19" r="5.500"/><circle cx="39" cy="19" r="5.500"/><path d="M11 42V34c0-7 5-10 13-10s13 3 13 10v8z"/><path d="M1 38v-5c0-5 3-7 8-7-2 3-2 7-2 12zM47 38v-5c0-5-3-7-8-7 2 3 2 7 2 12z" opacity=".85"/>'),
  friends: flat('<path d="M4 13c4-6 14-5 17 1l1 10-7 8-11-6c-3-4-3-9 0-13z"/><path d="M44 13c-4-6-14-5-17 1l-1 10 7 8 11-6c3-4 3-9 0-13z"/><path d="M5 29l9 5-3 7-9-5zM43 29l-9 5 3 7 9-5z" opacity=".75"/>'),
  plane: flat('<path d="M3 24L45 5l-9 37-13-9-7 9-1-14z"/><path d="M15 28L39 10 23 33z" fill="#000" opacity=".35"/>'),
  eye: flat('<path d="M24 10C13 10 5 18 2 24c3 6 11 14 22 14s19-8 22-14c-3-6-11-14-22-14zm0 23a9 9 0 1 1 0-18 9 9 0 0 1 0 18z"/><circle cx="24" cy="24" r="5"/>'),
  bot: flat('<path d="M22 3h4v7h12v26H10V10h12zM4 18h4v11H4zM40 18h4v11h-4zM16 39h16v6H16z"/><path d="M16 18h6v6h-6zM26 18h6v6h-6zM17 29h14v3H17z" fill="#000" opacity=".6"/>'),
  back: flat('<path d="M22 8L5 24l17 16v-10h21V18H22z"/>'),
  go: flat('<path d="M7 7h11l13 17-13 17H7l13-17zM24 7h10l13 17-13 17H24l13-17z"/>'),
  arrow: flat('<path d="M14 6h11l13 18-13 18H14l13-18z"/>'),
  lock: flat('<path d="M12 21v-7a12 12 0 0 1 24 0v7h4v23H8V21zm6 0h12v-7a6 6 0 0 0-12 0z"/><path d="M22 29h4v8h-4z" fill="#000" opacity=".7"/>'),
}
// A plain face for players without a picture.
export const FACE = svg(48, 48, '<path d="M0 0h48v48H0z" fill="#39435c"/><path d="M12 48V40h24v8z" fill="#c9141c"/><path d="M13 14h22v25H13z" fill="#e3ad84"/><path d="M12 9h24v9H12z" fill="#3a2416"/><path d="M18 24h4v4h-4zM27 24h4v4h-4zM19 33h11v2H19z" fill="#17110d"/>')

// --- Pictures ---
const COIN = (x, y, r) => `<g transform="translate(${x} ${y}) scale(${r / 20})"><circle r="20" cy="2.500" fill="#8a4604" ${K}/><circle r="20" fill="url(#g-gold)" ${K}/><circle r="14.500" fill="none" stroke="#b86a08" stroke-width="2.200"/><text y="8.500" text-anchor="middle" font-family="Montserrat,Arial" font-weight="900" font-size="24" fill="#8a4604">$</text></g>`
export const coin = svg(48, 48, COIN(24, 23, 20))
const flatCoin = (x, y) => `<g transform="translate(${x} ${y})"><path d="M-27 0v9a27 11 0 0 0 54 0V0z" fill="url(#g-goldd)" ${K}/><ellipse rx="27" ry="11" fill="url(#g-gold)" ${K}/><ellipse rx="19" ry="6.500" fill="none" stroke="#c27a0c" stroke-width="2"/></g>`
const stack = (n) => svg(120, 120, Array.from({ length: n }, (_, i) => flatCoin(60 + (i % 2 ? 2 : -2), 98 - i * 13)).join('') + '<path d="M38 46v44" stroke="#fff" stroke-width="4" opacity=".35" stroke-linecap="round"/>')
const pile = svg(140, 120, [[26, 104], [58, 108], [90, 108], [116, 103], [42, 90], [74, 92], [102, 88], [58, 74], [88, 73], [73, 57]].map(([x, y]) => flatCoin(x, y - 4)).join('') + COIN(72, 34, 18) + COIN(28, 70, 13) + COIN(118, 66, 13))
const sack = svg(120, 120, `<path d="M44 36C20 52 8 76 14 98c4 14 88 14 92 0 6-22-6-46-30-62z" fill="url(#g-sack)" ${K}/><path d="M40 12c10 6 30 6 42 0l-8 24H46z" fill="url(#g-sack)" ${K}/><path d="M42 32h36v8H42z" fill="#d9a35a" ${K}/><text x="60" y="88" text-anchor="middle" font-family="Montserrat,Arial" font-weight="900" font-size="44" fill="url(#g-gold)" stroke="#3a1c08" stroke-width="2">$</text>` + COIN(24, 104, 12) + COIN(50, 109, 10) + COIN(98, 103, 13))
const chest = (body, band, lid, lock) => svg(120, 110, `<path d="M12 48h96v50l-8 6H20l-8-6z" fill="${body}" ${K}/><path d="M12 48l8-26c1-4 4-6 8-6h64c4 0 7 2 8 6l8 26z" fill="${lid}" ${K}/><path d="M22 17l-9 31v52l8 4V50l9-34zM98 17l9 31v52l-8 4V50l-9-34z" fill="${band}" ${K}/><path d="M10 45h100v10H10z" fill="${band}" ${K}/>${lock}<path d="M34 23h52" stroke="#fff" stroke-width="4" opacity=".28" stroke-linecap="round"/>`)
const LOCK = `<path d="M50 46h20v24l-10 7-10-7z" fill="url(#g-red)" ${K}/><path d="M57 54h6v11h-6z" fill="#1a0f04"/>`
const BELT = `<path d="M38 40h44l8 16-8 18H38l-8-18z" fill="url(#g-gold)" ${K}/><circle cx="60" cy="57" r="11" fill="url(#g-red)" ${K}/><path d="M56 51l5-2" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/>`
const FIST = `<circle cx="60" cy="58" r="15" fill="url(#g-steel)" ${K}/><path d="M51 53h18v9l-4 5H55l-4-4z" fill="#22304f"/>`
export const ART = {
  stack: stack(4), tall: stack(6), pile, sack,
  crate: chest('url(#g-wood)', 'url(#g-steel)', 'url(#g-wood)', LOCK),
  blueCrate: chest('url(#g-blue)', 'url(#g-steel)', 'url(#g-blue)', FIST),
  champ: chest('url(#g-dark)', 'url(#g-gold)', 'url(#g-dark)', BELT),
  crown: svg(64, 52, `<path d="M6 16l13 12L32 6l13 22 13-12-6 30H12z" fill="url(#g-gold)" ${K}/><path d="M11 40h42l-1 8H12z" fill="url(#g-goldd)" ${K}/><circle cx="32" cy="33" r="4.500" fill="url(#g-red)" ${K}/><circle cx="19" cy="35" r="3" fill="url(#g-red)"/><circle cx="45" cy="35" r="3" fill="url(#g-red)"/><circle cx="6" cy="14" r="4" fill="url(#g-gold)" ${K}/><circle cx="32" cy="6" r="4.500" fill="url(#g-gold)" ${K}/><circle cx="58" cy="14" r="4" fill="url(#g-gold)" ${K}/>`),
  gift: svg(64, 64, `<path d="M8 30h48v28H8z" fill="url(#g-blue)" ${K}/><path d="M4 20h56v12H4z" fill="url(#g-blue)" ${K}/><path d="M26 20h12v38H26z" fill="url(#g-gold)" ${K}/><path d="M32 20C20 20 12 14 16 8s14 0 16 12zM32 20c12 0 20-6 16-12s-14 0-16 12z" fill="url(#g-gold)" ${K}/>`),
  calendar: svg(64, 64, `<path d="M7 12h50v46H7z" fill="url(#g-white)" ${K}/><path d="M7 12h50v14H7z" fill="url(#g-red)" ${K}/><path d="M17 6h6v12h-6zM41 6h6v12h-6z" fill="url(#g-steel)" ${K}/><path d="M20 41l9 9 17-18" fill="none" stroke="#1ea84a" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"/>`),
}

// The club's own mark: an eight-sided cage with a glove, over brushed steel letters.
const oct = (r, cx, cy) => Array.from({ length: 8 }, (_, i) => `${(cx + Math.cos((i + 0.5) * 0.7854) * r).toFixed(1)},${(cy + Math.sin((i + 0.5) * 0.7854) * r).toFixed(1)}`).join(' ')
export const LOGO = svg(620, 300, `
  <path d="M60 246l52-58 420-34 76 6-44 24 30 8-62 26 18 10-110 22-190 12-150 18 30-18-90 10 40-22z" fill="url(#g-red)"/>
  <path d="M36 262l84-34-26 30zM560 190l54-18-36 30z" fill="#e4141d"/>
  <g transform="translate(310 52) rotate(-6)"><polygon points="${oct(46, 0, 0)}" fill="#0b0c11" stroke="#ff2a30" stroke-width="7"/><g transform="translate(-27 -25) scale(1.12)" fill="#ff2a30"><path d="M17 6c9-5 22-1 24 9 1 7-1 12-5 16l-3 4-17-6c-1-3-1-5-3-7C8 19 9 10 17 6z"/><path d="M9 17c4-1 8 1 9 5s-1 7-4 8c-5 1-9-2-9-6 0-3 1-6 4-7z"/><path d="M13 33l18 7-2 5-18-7z"/></g></g>
  <g transform="rotate(-4 310 160)" font-family="Montserrat,Arial" font-weight="900" font-style="italic" text-anchor="middle" paint-order="stroke" stroke="#08090d" stroke-linejoin="round">
    <text x="306" y="176" font-size="118" textLength="520" lengthAdjust="spacingAndGlyphs" stroke-width="16" fill="url(#g-steel)">RAGDOLL</text>
    <text x="316" y="244" font-size="66" textLength="380" lengthAdjust="spacingAndGlyphs" stroke-width="11" fill="url(#g-white)">MMA CLUB</text>
  </g>`, 'logo')
