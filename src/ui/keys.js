// How every control is drawn and named, for keyboard and touch. Used by the tutorial and by the
// "Learn" panel, so both always say the same. The keys themselves are in fight/controls.js.
const mouse = (right) => `<svg class="mouse" viewBox="0 0 30 42" role="img" aria-label="${right ? 'Right' : 'Left'} mouse button"><rect x="2" y="2" width="26" height="38" rx="13" fill="#14161d" stroke="#fff" stroke-width="2.5"/><path d="${right ? 'M15 3.5a11.5 11.5 0 0 1 11.5 11.5v3H15z' : 'M15 3.5A11.5 11.5 0 0 0 3.5 15v3H15z'}" fill="#f6c445"/><path d="M15 3v15M3 18h24" stroke="#fff" stroke-width="2"/></svg>`
const key = (k) => `<kbd>${k}</kbd>`
const or = '<i>or</i>'
const tap = (name, cls) => `<span class="tapkey ${cls}">${name}</span>`

export const CONTROLS = {
  move: { name: 'Move', keys: key('A') + key('D') + key('W') + key('S'), touch: tap('STICK', 'round'), text: 'D and A: forward and back. W and S: around.', touchText: 'Left thumb.' },
  jab: { name: 'Jab', keys: mouse(false) + or + key('J'), touch: tap('JAB', 'red'), text: 'Fast and safe. Starts combos.' },
  cross: { name: 'Cross', keys: mouse(true) + or + key('K'), touch: tap('CROSS', 'orange'), text: 'Harder. Follow a jab with it.' },
  leg: { name: 'Leg kick', keys: key('Q'), touch: tap('LEG KICK', 'dark'), text: 'Slows them down.' },
  body: { name: 'Body kick', keys: key('E'), touch: tap('BODY KICK', 'dark'), text: 'Goes under a high guard.' },
  head: { name: 'Head kick', keys: key('SPACE'), touch: tap('HEAD KICK', 'dark'), text: 'Slow but huge. Best after a cross.' },
  guardHead: { name: 'Block head', keys: key('SHIFT'), touch: tap('BLOCK', 'blue'), text: 'Hold it.' },
  guardBody: { name: 'Block body', keys: key('C'), touch: tap('BLOCK ↓', 'blue'), text: 'Hold it.', touchText: 'Hold BLOCK and slide down.' },
}
export const touching = () => document.body.classList.contains('touch-ui')
export const cap = (id) => CONTROLS[id][touching() ? 'touch' : 'keys']
export const says = (id) => (touching() && CONTROLS[id].touchText) || CONTROLS[id].text
