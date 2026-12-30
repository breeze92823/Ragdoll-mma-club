// How every control is drawn and named, for keyboard and touch. Used by the tutorial, the
// "Learn" panel and the list beside a fight (keyPanel.js), so all always say the same. The keys themselves are in fight/controls.js.
const mouse = (right) => `<svg class="mouse" viewBox="0 0 30 42" role="img" aria-label="${right ? 'Right' : 'Left'} mouse button"><rect x="2" y="2" width="26" height="38" rx="13" fill="#14161d" stroke="#fff" stroke-width="2.5"/><path d="${right ? 'M15 3.5a11.5 11.5 0 0 1 11.5 11.5v3H15z' : 'M15 3.5A11.5 11.5 0 0 0 3.5 15v3H15z'}" fill="#f6c445"/><path d="M15 3v15M3 18h24" stroke="#fff" stroke-width="2"/></svg>`
const key = (k) => `<kbd>${k}</kbd>`
const or = '<i>or</i>'
const tap = (name, cls) => `<span class="tapkey ${cls}">${name}</span>`

export const CONTROLS = {
  move: { name: 'Move', keys: key('A') + key('D') + key('W') + key('S'), touch: tap('STICK', 'round'), text: 'D and A: forward and back. W and S: around.', touchText: 'Left thumb.' },
  jab: { name: 'Jab', keys: mouse(false) + or + key('J'), touch: tap('PUNCH', 'red'), text: 'Fast and safe. Starts combos.' },
  cross: { name: 'Cross', keys: mouse(true) + or + key('K'), touch: tap('PUNCH', 'red') + tap('PUNCH', 'red'), text: 'Harder. Follow a jab with it.', touchText: 'The second tap is the hard one.' },
  leg: { name: 'Leg kick', keys: key('Q'), touch: tap('KICK ↓', 'orange'), text: 'Slows them down.', touchText: 'Swipe down. Slows them down.' },
  body: { name: 'Body kick', keys: key('E'), touch: tap('KICK', 'orange'), text: 'Goes under a high guard.', touchText: 'Just tap. Goes under a high guard.' },
  head: { name: 'Head kick', keys: key('SPACE'), touch: tap('KICK ↑', 'orange'), text: 'Slow but huge. Best after a cross.', touchText: 'Swipe up. Best after two punches.' },
  guardHead: { name: 'Block head', keys: key('SHIFT'), touch: tap('BLOCK', 'blue'), text: 'Hold it.' },
  guardBody: { name: 'Block body', keys: key('C'), touch: tap('BLOCK ↓', 'blue'), text: 'Hold it.', touchText: 'Hold BLOCK and slide down.' },
  dodge: { name: 'Dodge', keys: key('F'), touch: tap('DODGE', 'green'), text: 'Steps where you are moving, or back. Your next hit is a counter.' },
  power: { name: 'Power hit', keys: '<i>hold</i>' + mouse(true) + or + key('K'), touch: '<i>hold</i>' + tap('PUNCH', 'red'), text: 'Hold a cross or a kick, then let go. Breaks a guard.', touchText: 'Hold PUNCH or KICK, then let go. Breaks a guard.' },
  rage: { name: 'Rage strike', keys: key('R'), touch: tap('RAGE!', 'red'), text: 'When the red meter is full. You fill it by fighting.' },
}
export const touching = () => document.body.classList.contains('touch-ui')
export const cap = (id) => CONTROLS[id][touching() ? 'touch' : 'keys']
export const says = (id) => (touching() && CONTROLS[id].touchText) || CONTROLS[id].text
