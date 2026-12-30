// The soundtrack: "Pahadi Safar", composed for this game by tools/make-music.py.
// The recording is a circle: any stretch exactly LOOP seconds long joins its own beginning, so it can play for ever.
const URL = './assets/pahadi-safar.mp3', LOOP = 199.68, RUN_IN = 1.5, FULL = 1.55

export class Music {
  constructor(store) {
    this.store = store; this.on = store.get('music', true); this.volume = store.get('volume', 60); this.muted = false
    this.ctx = this.gain = this.src = null; this.state = 'idle'; this.changed = () => {}
  }
  level() { return this.on && !this.muted ? FULL * (this.volume / 100) ** 1.7 : 0 }
  apply(time = 0.25) { if (this.gain) this.gain.gain.setTargetAtTime(this.level(), this.ctx.currentTime, time) }
  /** Call from a click or key press; safe to call again. */
  async play(ctx) {
    this.ctx = ctx
    if (!ctx || !this.on || this.state === 'loading' || this.state === 'playing') return
    this.state = 'loading'; this.changed()
    try {
      const res = await fetch(URL); if (!res.ok) throw new Error('Music: ' + res.status)
      const data = await res.arrayBuffer()
      // 32 kHz is plenty for this music and takes a third less memory
      const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext
      const buffer = await new Promise((ok, no) => { const p = new Off(2, 1, 32000).decodeAudioData(data, ok, no); p?.catch?.(no) })
      this.gain = ctx.createGain(); this.gain.gain.value = 0; this.gain.connect(ctx.destination)
      this.src = ctx.createBufferSource(); this.src.buffer = buffer; this.src.loop = true; this.src.loopStart = RUN_IN; this.src.loopEnd = RUN_IN + LOOP
      this.src.connect(this.gain); this.src.start(0, RUN_IN); this.state = 'playing'; this.apply(1.6) // drifts in gently
    } catch (e) { console.error(e); this.state = 'failed' }
    this.changed()
  }
  toggle(ctx) { this.on = this.state === 'failed' ? true : !this.on; this.store.set('music', this.on); if (this.on) this.play(ctx); this.apply(); this.changed() }
  setVolume(v, ctx) { this.volume = v; this.store.set('volume', v); if (!this.on && v > 0) this.toggle(ctx); this.apply(0.05); this.changed() }
  mute(on) { this.muted = on; this.apply(0.08) }
}
