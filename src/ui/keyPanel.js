import { store } from '../store.js'
import { fightControlsOn } from '../fight/controls.js'
import { CONTROLS } from './keys.js'
import { button, el } from './dom.js'

// The list of keys beside a fight, for keyboard and mouse only: on touch screens the buttons carry
// their own names (ui.css hides this there). H or a click folds it away; that choice is part of the
// profile (`hideKeys`), so the server saves it with the account.
export function createKeyPanel(root) {
  const box = el('div', 'keypanel hidden')
  const list = el('div', 'kp-list', Object.values(CONTROLS).map((c) => `<div><span class="cap">${c.keys}</span><b>${c.name}</b></div>`).join(''))
  const toggle = button('', 'kp-toggle', () => flip())
  // Never takes the focus: Space is a kick, not a click on this button.
  toggle.tabIndex = -1
  toggle.addEventListener('mousedown', (e) => e.preventDefault())
  box.append(list, toggle)
  root.append(box)

  let on = false
  let hide = false
  let wanted = null // chosen here, but not yet saved by the server
  let sending = false
  const draw = () => {
    box.classList.toggle('hidden', !on)
    list.classList.toggle('hidden', hide)
    toggle.firstChild.innerHTML = `<kbd>H</kbd>${hide ? 'Show controls' : 'Hide'}`
    document.body.classList.toggle('keys-on', on && !hide)
  }
  // Without a server the choice waits here and is sent once there is one.
  async function send() {
    if (sending || wanted === null || !store.remote) return
    sending = true
    const value = wanted
    let ok = false
    try {
      ok = (await store.act('hideKeys', { on: value })).ok
    } catch {
      // Tried again with the next profile.
    }
    sending = false
    if (!ok) return
    if (wanted === value) wanted = null
    else send()
  }
  function flip() {
    wanted = hide = !hide
    draw()
    send()
  }
  store.subscribe((p) => {
    if (wanted === null) {
      hide = p.hideKeys
      draw()
    } else send()
  })
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyH' || !on || !fightControlsOn() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || document.body.classList.contains('touch-ui')) return
    flip()
  })
  return {
    show(v) {
      on = v
      draw()
    },
  }
}
