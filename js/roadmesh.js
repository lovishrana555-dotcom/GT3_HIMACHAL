// Turns the road model into triangles. The same triangles are drawn and driven on, so what you see is what you feel.
import { N, HALF, at, bump, holeAt, kindAt, POTHOLES, BREAKERS, onBridge, wrap } from './road.js'
import { noise, clamp, smooth, lerp } from './noise.js'
import { buildHeights, heightAt } from './land.js'

const LANES = []
for (let i = -11; i <= 11; i++) LANES.push((i / 11) * HALF)
// The shoulder leaves the tar level, eases onto the real ground, then slips beneath it: no lip, no wall.
const SIDE = [4.15, 5, 6, 7.2, 8.4]
const L = [...SIDE.map((v) => -v).reverse(), ...LANES, ...SIDE]

function rows() {
  const need = new Uint8Array(Math.ceil(N / 0.25))
  const mark = (s, r) => { for (let d = -r; d <= r; d += 0.25) need[Math.floor(wrap(s + d) / 0.25)] = 1 }
  POTHOLES.forEach((p) => mark(p.s, p.r * p.long + 0.4)); BREAKERS.forEach((b) => mark(b.s, b.w + 0.3))
  const out = []; let gap = 9
  for (let i = 0; i < need.length; i++) if (need[i] || ++gap >= 5) { out.push(i * 0.25); gap = 0 }
  return out
}
/** -> chunks of { position, index, uv, color, kind } */
export function roadMesh() {
  buildHeights()
  const S = rows(), chunks = []
  const kindOf = (s) => (onBridge(s) ? 'bridge' : kindAt(s))
  let a = 0
  while (a < S.length) {
    let b = a; const kind = kindOf(S[a])
    while (b < S.length && kindOf(S[b]) === kind && S[b] - S[a] < 110) b++
    const list = S.slice(a, b); list.push(b < S.length ? S[b] : N) // share the last row with the next chunk
    const w = L.length, position = new Float32Array(list.length * w * 3), uv = new Float32Array(list.length * w * 2), color = new Float32Array(list.length * w * 3), index = new Uint32Array((list.length - 1) * (w - 1) * 6)
    let k = 0
    list.forEach((s, r) => L.forEach((l0, c) => {
      const br = kind === 'bridge', out = Math.abs(l0) - HALF, side = Math.max(0, SIDE.findIndex((v) => Math.abs(Math.abs(l0) - v) < 1e-6)), beyond = out > 0.01
      let l = l0, drop = 0
      if (br && beyond) { l = Math.sign(l0) * (HALF + 0.35); drop = side ? 0.7 : 0 }
      const p = at(s, l), i = r * w + c
      let y = p.y + bump(s, l) - drop
      if (beyond && !br) { const land = heightAt(p.x, p.z), near = !onBridge(s - 2) && !onBridge(s + 2); y = !near ? Math.min(y, y - side * 0.12) : side < 2 ? Math.max(y, land - 0.02) : side === 2 ? lerp(y, land + 0.03, 0.6) : side === 3 ? land + 0.025 : land - 0.16 }
      position.set([p.x, y, p.z], i * 3)
      uv.set([0.5 + l / (2 * HALF + 1), s / 12], i * 2)
      // Dust creeps in from the edges; shoulders are bare earth, holes are dark
      const edge = smooth(HALF - 0.7 + 0.5 * noise(s * 0.35, Math.sign(l) * 9), HALF + 0.1, Math.abs(l)), h = holeAt(s, l).v, n = 1 + 0.12 * noise(s * 0.2, l * 0.4)
      const base = br ? [1, 1, 1] : [1 + edge * 0.55, 1 + edge * 0.22, 1 - edge * 0.12].map((v) => v * n * (1 - 0.35 * h))
      color.set(base.map((v) => clamp(v, 0, 2)), i * 3)
      if (r < list.length - 1 && c < w - 1) { index.set([i, i + 1, i + w, i + 1, i + w + 1, i + w], k); k += 6 }
    }))
    chunks.push({ position, uv, color, index, kind, s: S[a] })
    a = b
  }
  return chunks
}
