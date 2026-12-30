// The four seasons of the hills. Each is a few numbers that every surface, plant and cloud reads.
import { air } from './atmosphere.js'
import { wx } from './road.js'

//                snow, autumn, lush   showers  drizzle everywhere  flakes instead of drops
export const SEASONS = [
  { id: 'summer', name: 'Summer', hi: 'गर्मी', look: [0, 0, 0], gain: 1, floor: 0, flake: 0 },
  { id: 'monsoon', name: 'Monsoon', hi: 'बरसात', look: [0, 0, 1], gain: 1, floor: 0.45, flake: 0 },
  { id: 'autumn', name: 'Autumn', hi: 'पतझड़', look: [0, 1, 0], gain: 0, floor: 0, flake: 0 },
  { id: 'winter', name: 'Winter', hi: 'सर्दी', look: [1, 0, 0], gain: 1, floor: 0.2, flake: 1 },
]
export const season = {
  now: SEASONS[0],
  set(id, at_once) { this.now = SEASONS.find((s) => s.id === id) ?? SEASONS[0]; if (at_once) this.step(99) },
  next() { this.set(SEASONS[(SEASONS.indexOf(this.now) + 1) % 4].id); return this.now },
  /** One season melts into the next over a few seconds. */
  step(dt) {
    const k = 1 - Math.exp(-dt * 1.7), go = (a, b) => (Math.abs(b - a) < 0.002 ? b : a + (b - a) * k), n = this.now
    for (let i = 0; i < 3; i++) air.season[i] = go(air.season[i], n.look[i])
    wx.gain = air.wx[0] = go(wx.gain, n.gain); wx.floor = air.wx[1] = go(wx.floor, n.floor)
    air.flake[0] = air.season[0] > 0.5 ? 1 : 0
  },
}
