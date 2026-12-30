// Keyboard, touch stick and gamepad, all reduced to { throttle, steer, brake, boost }.
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'brake', ShiftLeft: 'boost', ShiftRight: 'boost', KeyH: 'horn' }

export class Input {
  constructor(actions) {
    this.held = {}; this.tapped = {} // a quick tap between two frames still counts
    this.keys = new Set() // keys physically down: arrows and WASD can overlap without cancelling each other
    this.last = {} // of two opposite keys the newer one wins, so swapping sides never has a dead moment
    this.stick = null
    this.actions = actions
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.target.type === 'range' && e.code.startsWith('Arrow') && e.target.matches(':focus-visible')) return // reached with Tab, the volume slider keeps its own arrow keys
      const k = KEYS[e.code]
      if (k) {
        if (e.code === 'Space' && e.target.closest?.('button, summary')) return // let Space press a focused button
        e.preventDefault(); if (!this.keys.has(e.code)) { this.keys.add(e.code); this.press(k) } if (!this.held[k]) { this.held[k] = this.tapped[k] = true; if (k === 'horn') actions.horn(true) } return
      }
      if (e.repeat) return
      const run = { KeyR: actions.respawn, KeyM: actions.mute, KeyC: actions.camera, KeyE: actions.inspect, KeyT: actions.time, KeyN: actions.music, KeyY: actions.season, KeyF: actions.door, KeyG: actions.race, KeyJ: actions.join }[e.code]
      if (run) run()
    })
    addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (!k) return; this.keys.delete(e.code); if ([...this.keys].some((c) => KEYS[c] === k)) return; this.held[k] = false; if (k === 'horn') actions.horn(false) })
    addEventListener('blur', () => { this.held = {}; this.keys.clear(); actions.horn(false) })
  }
  press(k) { if (k === 'left' || k === 'right') this.last.x = k; else if (k === 'up' || k === 'down') this.last.y = k }
  bindTouch(pad, knob, buttons) {
    let id = null
    const move = (e) => {
      const r = pad.getBoundingClientRect(), R = r.width / 2
      let x = (e.clientX - r.left - R) / (R * 0.75), y = (e.clientY - r.top - R) / (R * 0.75)
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l }
      this.stick = { x, y, l: Math.min(1, l) }
      knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`
    }
    const end = (e) => { if (e.pointerId !== id) return; id = null; this.stick = null; knob.style.transform = '' }
    pad.addEventListener('pointerdown', (e) => { id = e.pointerId; pad.setPointerCapture(id); move(e) })
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e) })
    pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end)
    for (const b of buttons) {
      const k = b.dataset.hold
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.held[k] = this.tapped[k] = true; if (k === 'horn') this.actions.horn(true) })
      for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => { this.held[k] = false; if (k === 'horn') this.actions.horn(false) })
    }
  }
  /** On foot the same keys mean: walk that way on screen, run (Shift), jump (Space). */
  walk() {
    const h = { ...this.tapped, ...Object.fromEntries(Object.entries(this.held).filter(([, v]) => v)) }, jump = !!this.tapped.brake; this.tapped = {}
    const pick = (a, b, last) => (h[a] && h[b] ? (last === b ? -1 : 1) : (h[a] ? 1 : 0) - (h[b] ? 1 : 0)), o = { x: pick('right', 'left', this.last.x), y: pick('up', 'down', this.last.y), run: !!h.boost, jump }
    const s = this.stick; if (s && s.l > 0.15) { o.x = s.x; o.y = -s.y; o.run ||= s.l > 0.97 }
    const pad = navigator.getGamepads?.().find?.((p) => p?.connected && p.mapping === 'standard'); if (pad) { if (Math.hypot(pad.axes[0], pad.axes[1]) > 0.18) { o.x = pad.axes[0]; o.y = -pad.axes[1] } o.run ||= pad.buttons[7].value > 0.4; o.jump ||= pad.buttons[0].pressed }
    return o
  }
  /** heading: the car's direction; camYaw: the camera's, so the stick means "drive that way on screen". */
  read(heading, camYaw, chase) {
    const h = { ...this.tapped, ...Object.fromEntries(Object.entries(this.held).filter(([, v]) => v)) }; this.tapped = {}
    const pick = (a, b, last) => (h[a] && h[b] ? (last === b ? -1 : 1) : (h[a] ? 1 : 0) - (h[b] ? 1 : 0))
    let throttle = pick('up', 'down', this.last.y), steer = pick('left', 'right', this.last.x), brake = h.brake ? 1 : 0, boost = h.boost ? 1 : 0
    const pad = navigator.getGamepads?.().find?.((p) => p?.connected && p.mapping === 'standard')
    if (pad) {
      const ax = Math.abs(pad.axes[0]) > 0.14 ? pad.axes[0] : 0
      if (ax) steer = -ax
      const go = pad.buttons[7].value - pad.buttons[6].value
      if (Math.abs(go) > 0.05) throttle = go
      if (pad.buttons[0].pressed) boost = 1
      if (pad.buttons[1].pressed) brake = 1
    }
    const s = this.stick
    if (s && s.l > 0.2) {
      if (chase) { steer = -s.x; throttle = s.y < 0.45 ? Math.max(0.3, -s.y) : -1 }
      else {
        const want = Math.atan2(s.x, s.y) + camYaw
        const err = Math.atan2(Math.sin(want - heading), Math.cos(want - heading))
        steer = Math.max(-1, Math.min(1, err * 1.7)); throttle = s.l * (Math.abs(err) > 1.9 ? 0.55 : 1)
      }
    }
    if (h.reverse) throttle = -1
    return { throttle, steer, brake, boost }
  }
}
