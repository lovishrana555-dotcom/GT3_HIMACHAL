// Every sound effect is synthesised live; the music is in music.js.
const GEARS = [0, 8, 14, 20, 27, 40] // top speed of each gear, m/s
export function gearAt(v) { let g = 1; while (g < 5 && v > GEARS[g]) g++; return g }
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.last = 0 }
  start() {
    if (this.ctx) return void this.ctx.resume()
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    const c = (this.ctx = new AC())
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.7
    const comp = c.createDynamicsCompressor(); this.out.connect(comp).connect(c.destination)
    const n = c.sampleRate, buf = (this.noise = c.createBuffer(1, n, n)), d = buf.getChannelData(0)
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
    // Flat six, heard from inside a quiet cabin: a low, rounded hum that never buzzes, with enough body for small speakers.
    this.eng = c.createGain(); this.eng.gain.value = 0
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 0.5
    this.osc = [[1, 'triangle', 0.5], [0.5, 'sine', 0.3], [1.502, 'triangle', 0.24], [2.005, 'sine', 0.34], [3.01, 'sine', 0.15]].map(([m, type, g]) => {
      const o = c.createOscillator(), a = c.createGain(); o.type = type; a.gain.value = g; o.connect(a).connect(this.lp); o.start(); return { o, m }
    })
    this.lp.connect(this.eng).connect(this.out)
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(b).connect(g).connect(this.out); s.start(); return g }
    this.skid = loop('bandpass', 950, 5); this.wind = loop('lowpass', 420, 0.5); this.rough = loop('bandpass', 260, 0.7); this.stream = loop('bandpass', 900, 0.35); this.shower = loop('lowpass', 620, 0.3)
  }
  mute(on) { this.muted = on; if (this.ctx) this.out.gain.setTargetAtTime(on ? 0 : 0.7, this.ctx.currentTime, 0.05) }
  /** voice: [idle Hz, extra Hz flat out, loudness, how muffled], so a truck rumbles and an auto putters. */
  engine(speed, throttle, slip, grounded, voice = [56, 96, 1, 1]) {
    if (!this.ctx) return
    const t = this.ctx.currentTime, v = Math.abs(speed), gears = GEARS, g = gearAt(v)
    const low = gears[g - 1] * 0.55, rpm = Math.min(1, 0.16 + 0.84 * Math.max(0, (v - low) / (gears[g] - low)) + (grounded ? 0 : 0.2 * Math.abs(throttle)))
    const [f0, f1, loud, open] = voice, f = f0 + rpm * f1
    for (const { o, m } of this.osc) o.frequency.setTargetAtTime(f * m, t, 0.1)
    this.lp.frequency.setTargetAtTime((280 + rpm * 380 + Math.abs(throttle) * 240) * open, t, 0.1)
    this.eng.gain.setTargetAtTime((0.027 + rpm * 0.018 + Math.abs(throttle) * 0.022) * loud, t, 0.1) // clear, but always under the music
    this.skid.gain.setTargetAtTime(grounded ? Math.min(0.28, Math.max(0, slip - 2.5) * 0.05) : 0, t, 0.05)
    this.wind.gain.setTargetAtTime(Math.min(0.08, v * 0.0022), t, 0.1)
  }
  /** Pause everything while the page is hidden. */
  sleep(on) { if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume() }
  silence() { if (this.ctx) for (const g of [this.eng, this.skid, this.wind, this.rough]) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1) }
  tone(f, dur, type = 'triangle', vol = 0.3, delay = 0, to = f) {
    if (!this.ctx) return
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain()
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur)
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(this.out); o.start(t); o.stop(t + dur)
  }
  burst(freq, dur, vol, q = 1) {
    if (!this.ctx) return
    const t = this.ctx.currentTime, s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(), g = this.ctx.createGain()
    s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = freq; b.Q.value = q
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(b).connect(g).connect(this.out); s.start(t, Math.random() * 0.5, dur)
  }
  knock(kind, force) {
    const now = performance.now(); if (!this.ctx || now - this.last < 28) return
    this.last = now
    const v = Math.min(0.55, force * 0.05), r = 0.85 + Math.random() * 0.3
    if (kind === 'pin') { this.tone(620 * r, 0.12, 'triangle', v, 0, 420 * r); this.burst(1800, 0.05, v * 0.6) }
    else if (kind === 'wood') { this.tone(190 * r, 0.14, 'triangle', v, 0, 110 * r); this.burst(700, 0.07, v) }
    else if (kind === 'brick') { this.burst(480 * r, 0.12, v * 1.5, 0.8); this.tone(120 * r, 0.1, 'sine', v, 0, 70) }
    else if (kind === 'metal') { this.burst(1300 * r, 0.2, v, 3); this.tone(150 * r, 0.2, 'square', v * 0.3, 0, 80) }
    else if (kind === 'ball') this.tone(160 * r, 0.2, 'sine', v * 1.4, 0, 70)
    else this.burst(320 * r, 0.09, v * 1.2, 0.7)
  }
  horn(on) {
    if (!this.ctx) return
    if (on && !this.h) { const g = this.ctx.createGain(); g.gain.value = 0.1; g.connect(this.out); this.h = [415, 523].map((f) => { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(g); o.start(); return o }) }
    else if (!on && this.h) { this.h.forEach((o) => o.stop()); this.h = null }
  }
  /** Suspension thump, deeper and louder with speed. */
  thump(force, wet) { const v = Math.min(0.7, 0.14 + force * 0.028); this.tone(88, 0.2, 'sine', v, 0, 40); this.burst(210, 0.1, v * 1.1, 0.8); this.burst(1500, 0.05, v * 0.25, 2); if (wet) this.burst(900, 0.35, v * 0.25, 0.4) }
  gravelly(v) { if (this.ctx) this.rough.gain.setTargetAtTime(v, this.ctx.currentTime, 0.08) }
  toot(kind, vol = 1) {
    const v = Math.max(0.02, vol) * 0.09
    if (kind === 'truck') [[330, 0], [440, 0.16], [554, 0.32], [440, 0.48], [554, 0.64]].forEach(([f, d]) => this.tone(f, 0.17, 'sawtooth', v, d)) // musical pressure horn
    else if (kind === 'auto') [0, 0.14].forEach((d) => this.tone(620, 0.1, 'square', v * 0.7, d))
    else [0, 0.22].forEach((d) => { this.tone(420, 0.16, 'sawtooth', v * 0.7, d); this.tone(505, 0.16, 'sawtooth', v * 0.6, d) })
  }
  bleat(vol = 1) { const v = Math.max(0.05, vol) * 0.12, f = 380 + Math.random() * 120; for (let i = 0; i < 5; i++) this.tone(f + (i % 2) * 26, 0.09, 'sawtooth', v, i * 0.075, f - 20) }
  bark(vol = 1) { const v = Math.max(0.05, vol) * 0.2; for (const d of [0, 0.24]) { this.tone(310, 0.1, 'sawtooth', v, d, 170) } this.burst(700, 0.09, v, 1.2) }
  /** One footstep: soft on earth, a slap on tar, a slosh in water. */
  foot(kind, run) { const v = run ? 0.075 : 0.045; if (kind === 'water') this.burst(620, 0.16, v * 1.1, 0.5); else { this.burst(kind === 'tar' ? 900 : 420, 0.05, v, 0.9); this.tone(95, 0.05, 'sine', v * 0.9, 0, 60) } }
  /** The latch letting go, and the door shutting: a dull thud, heavier for a truck. */
  latch() { this.burst(1500, 0.03, 0.07, 2.5); this.burst(420, 0.06, 0.1, 1); this.tone(210, 0.05, 'sine', 0.07, 0.03, 150) }
  door(big = false) { this.burst(big ? 180 : 240, 0.12, 0.22, 0.8); this.tone(big ? 88 : 116, 0.14, 'sine', 0.22, 0.01, 58); this.burst(1200, 0.03, 0.05, 2) }
  chirp() { const f = 2300 + Math.random() * 1500; for (let i = 0; i < 2 + Math.random() * 4; i++) this.tone(f * (1 + Math.random() * 0.12), 0.07, 'sine', 0.018, i * 0.11, f * 1.25) }
  river(v) { if (this.ctx) this.stream.gain.setTargetAtTime(v, this.ctx.currentTime, 0.3) }
  /** Rain on the roof: low and soft, never a hiss. */
  rain(v) { if (this.ctx) this.shower.gain.setTargetAtTime(v * 0.022, this.ctx.currentTime, 0.5) }
  grumble(vol = 1) { const v = Math.max(0.05, vol) * 0.1; this.tone(92, 0.7, 'triangle', v, 0, 70); this.tone(140, 0.5, 'triangle', v * 0.6, 0.25, 84) }
  moo(vol = 1) { const v = Math.max(0.05, vol) * 0.2; this.tone(125, 0.5, 'sawtooth', v * 0.6, 0, 165); this.tone(165, 0.8, 'sawtooth', v, 0.35, 105) }
  cup() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.25, i * 0.07)) }
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.45, 'triangle', 0.25, i * 0.1)) }
  beep(hi) { this.tone(hi ? 990 : 660, 0.16, 'square', 0.1) }
  puddle(v) { this.burst(520, 0.45, Math.min(0.09, 0.03 + v * 0.003), 0.4) }
  splash() { this.burst(600, 0.6, 0.15, 0.4) }
}
