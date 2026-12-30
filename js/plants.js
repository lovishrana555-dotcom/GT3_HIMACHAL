// Plants grown branch by branch from photographs of real sprigs and bark.
// Leaves: EZ-Tree by Daniel Greenheck (MIT). Bark: ambientCG (CC0).
import * as THREE from 'three'
import { rngLong, lerp, clamp, smooth } from './noise.js'

export const photo = {}
const FILES = { pine: 1, oak: 1, ash: 1, aspen: 1, bark: 2, 'bark-pine': 2, 'bark-pale': 2, 'bark-n': 3, grass: 2, soil: 2 } // 1 cut-out, 2 tiling, 3 tiling data
export const loadPlants = () => { const L = new THREE.TextureLoader(); return Promise.all(Object.entries(FILES).map(async ([n, k]) => { const t = (photo[n] = await L.loadAsync(`./assets/nature/${n}.webp`)); t.colorSpace = k === 3 ? THREE.NoColorSpace : THREE.SRGBColorSpace; if (k > 1) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8 })) }

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), TAU = Math.PI * 2
class Leaves { // sprig cards; each keeps its own tilt but shares the soft light of the whole crown
  constructor(mid) { this.p = []; this.n = []; this.u = []; this.c = []; this.mid = mid }
  add(at, dir, face, size, shade, bend = 0, wide = 1) {
    const y = dir.clone().normalize(), x = V().crossVectors(y, face).normalize(), z = V().crossVectors(x, y), segs = bend ? 2 : 1, q = []
    for (let i = 0; i <= segs; i++) { const t = i / segs, c = at.clone().addScaledVector(y, size * t).addScaledVector(UP, -bend * size * t * t); for (const s of [-0.5, 0.5]) q.push([c.clone().addScaledVector(x, s * size * wide), s + 0.5, t]) }
    for (let i = 0; i < segs; i++) for (const k of [0, 1, 3, 0, 3, 2]) { const [v, u, t] = q[i * 2 + k], r = v.clone().sub(this.mid(v)).normalize(), n = r.lerp(z.y < 0 ? z.clone().negate() : z, 0.32).normalize(), a = shade * (0.8 + 0.28 * t); this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z); this.u.push(u, t); this.c.push(a, a, a) }
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); return g }
}
class Wood {
  constructor() { this.p = []; this.n = []; this.u = []; this.i = [] }
  /** A tapering limb through points: [Vector3, radius]. */
  limb(pts, sides, tile = 1.7) {
    const o = this.p.length / 3; let len = 0
    pts.forEach(([c, r], k) => { const a = pts[Math.max(0, k - 1)][0], b = pts[Math.min(pts.length - 1, k + 1)][0], d = b.clone().sub(a).normalize(), x = V().crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize(), z = V().crossVectors(x, d); if (k) len += c.distanceTo(pts[k - 1][0]); const around = Math.max(1, Math.round((pts[0][1] * TAU) / tile * 1.6))
      for (let s = 0; s <= sides; s++) { const t = (s / sides) * TAU, n = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(z, Math.sin(t)); this.p.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r); this.n.push(n.x, n.y, n.z); this.u.push((s / sides) * around, len / tile) } })
    for (let k = 0; k < pts.length - 1; k++) for (let s = 0; s < sides; s++) { const a = o + k * (sides + 1) + s, b = a + sides + 1; this.i.push(a, a + 1, b, b, a + 1, b + 1) }
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setIndex(this.i); return g }
}
const trunk = (w, h, r, sway, R, sides = 9, top = 0.03) => { const n = 9, ph = R() * 6, at = (y) => V(Math.sin(y * 0.42 + ph) * sway - Math.sin(ph) * sway, y, Math.cos(y * 0.36 + ph * 1.7) * sway - Math.cos(ph * 1.7) * sway); w.limb(Array.from({ length: n }, (_, i) => { const y = -0.5 + (h + 0.5) * Math.pow(i / (n - 1), 1.35); return [at(Math.max(0, y)).setY(y), lerp(r, top, Math.pow(clamp(y / h), 0.85)) * (1 + 0.75 * Math.exp(-Math.max(0, y + 0.25) * 3.2))] }), sides); return at }

/** Conifers. `near` grows every spray; the far version hangs one larger sprig pair on each branch. */
function conifer(o, near, seed) {
  const R = rngLong(seed), r = () => R() * 2 - 1, H = 10, leaves = new Leaves((v) => V(0, v.y - 0.55 - Math.hypot(v.x, v.z) * 0.3, 0)), wood = new Wood(), at = trunk(wood, H, o.r, o.sway ?? 0.05, R, near ? 10 : 6)
  for (let i = 0; i < o.whorls; i++) {
    const f = i / (o.whorls - 1), y0 = lerp(o.base, H - 0.45, Math.pow(f, 0.94)), n = f > 0.85 ? 4 : o.per, reach = o.spread * o.shape(f)
    for (let k = 0; k < n; k++) {
      const skip = R() < o.gaps, L = Math.max(0.35, reach * (0.72 + R() * 0.42)), az = (k / n) * TAU + i * 2.4 + r() * 0.35, out = V(Math.cos(az), 0, Math.sin(az)), y = y0 + r() * 0.16, rise = lerp(o.rise[0], o.rise[1], f) + r() * 0.08, sag = o.sag * (1 - f * 0.7), root = at(y), twist = R(), q = (t) => root.clone().addScaledVector(out, L * t).add(V(0, L * (rise * t - sag * t * t + (o.lift ?? 0) * t * t * t), 0))
      if (near && skip) { if (f < 0.6) wood.limb([[q(0), 0.045], [q(0.22 + twist * 0.2), 0.012]], 3); continue } if (skip) continue
      if (near) wood.limb([[q(0), 0.028 + L * 0.013], [q(0.5), 0.016 + L * 0.005], [q(0.93), 0.006]], 3)
      const step = (t) => q(Math.min(1, t + 0.06)).sub(q(t - 0.06)).normalize(), across = V(-out.z, 0, out.x), light = (t) => lerp(0.46, 1.14, Math.pow(t, 0.8)) * lerp(0.82, 1.08, f)
      if (near) {
        const m = Math.max(2, Math.round(L * o.sprays)); for (let j = 0; j < m; j++) { const t = lerp(o.bare, 0.92, (j + 0.5) / m), s = j % 2 ? 1 : -1, d = step(t).addScaledVector(across, s * lerp(1.15, 0.6, t)).addScaledVector(UP, o.hang + r() * 0.22), face = V(r() * o.roll, 1, r() * o.roll).normalize(); leaves.add(q(t), d, face, o.sprig * (0.78 + R() * 0.45) * lerp(1.05, 0.8, t) * clamp(0.45 + L * 0.35, 0.5, 1), light(t), o.droop) }
        leaves.add(q(0.84), step(0.9).addScaledVector(UP, o.hang * 0.5), V(r() * o.roll, 1, r() * o.roll).normalize(), o.sprig * clamp(0.5 + L * 0.3, 0.55, 1), light(1), o.droop)
      } else for (const s of [-1, 1]) leaves.add(q(o.bare * 0.8), step(0.5).addScaledVector(across, s * 0.34).addScaledVector(UP, o.hang * 0.6), V(s * 0.25 * across.x + r() * o.roll * 0.6, 1, s * 0.25 * across.z + r() * o.roll * 0.6).normalize(), L * (1.12 - o.bare * 0.6), light(0.72), o.droop * 0.5, 0.95)
    }
  }
  for (let k = 0; k < (near ? 7 : 3); k++) { const a = (k * TAU) / 3 + r() * 0.3, y = H - 0.75 + k * 0.1; leaves.add(at(y), V(Math.cos(a) * 0.32, 1, Math.sin(a) * 0.32), V(Math.sin(a), 0.2, -Math.cos(a)), o.sprig * 0.8, 1.05) }
  return { crown: leaves.build(), trunk: wood.build() }
}
/** Oaks and walnuts: limbs that fork and wander, leaves in clusters at the ends. */
function broad(near, seed) {
  const R = rngLong(seed), r = () => R() * 2 - 1, C = V(0, 5.4, 0), leaves = new Leaves(() => C), wood = new Wood(), at = trunk(wood, 4.2, 0.36, 0.16, R, near ? 10 : 6, 0.2), ends = []
  const grow = (p, d, len, rad, lv) => { const pts = [[p.clone(), rad]]; let c = p.clone(), dir = d.clone(); for (let i = 1; i <= 3; i++) { dir.add(V(r() * 0.28, 0.1 + r() * 0.16, r() * 0.28)).normalize(); c = c.clone().addScaledVector(dir, len / 3); pts.push([c, lerp(rad, rad * 0.45, i / 3)]); if (lv > 1 || i === 3) ends.push([c, dir.clone()]) } if (near || lv < 2) wood.limb(pts, lv === 1 ? 6 : 3); if (lv < 3) for (let k = 0, n = lv === 1 ? 4 : 3; k < n; k++) { const a = pts[1 + (k % 3)][0], t = R() * TAU; grow(a, dir.clone().add(V(Math.cos(t) * 0.95, r() * 0.45 + 0.15, Math.sin(t) * 0.95)).normalize(), len * (0.52 + R() * 0.2), rad * 0.42, lv + 1) } }
  for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + r() * 0.4, y = 2.3 + k * 0.34; grow(at(y), V(Math.cos(a), 0.55 + k * 0.13, Math.sin(a)).normalize(), 2.5 + R() * 0.7, 0.13, 1) }
  grow(at(4.1), V(0.1, 1, 0.05).normalize(), 2.6, 0.17, 1)
  const pick = near ? ends : ends.filter((_, i) => i % 3 === 0)
  for (const [p, d] of pick) for (let k = 0; k < (near ? 2 : 2); k++) { const o = p.clone().sub(C), dir = o.clone().normalize().multiplyScalar(0.7).add(d).add(V(r() * 0.9, r() * 0.6, r() * 0.9)); leaves.add(p.clone().add(V(r() * 0.2, r() * 0.2, r() * 0.2)), dir, V(r(), 0.7 + R(), r()).normalize(), (near ? 1.05 : 1.75) * (0.8 + R() * 0.45), clamp(0.34 + o.length() * 0.24 + (p.y - 4.5) * 0.06, 0.36, 1.2), near ? 0.12 : 0) }
  return { crown: leaves.build(), trunk: wood.build() }
}
/** The slim poplars that line Himalayan villages. */
function poplar(near, seed) {
  const R = rngLong(seed), r = () => R() * 2 - 1, H = 10, leaves = new Leaves((v) => V(0, v.y - 0.25, 0)), wood = new Wood(), at = trunk(wood, H, 0.2, 0.07, R, near ? 9 : 6)
  for (let i = 0; i < 64; i++) { const f = i / 63, y = lerp(1.2, 9.3, f), az = i * 2.4 + r() * 0.3, L = (0.75 + R() * 0.5) * (1.9 * Math.sin(Math.PI * clamp(f * 0.82 + 0.16)) + 0.25), d = V(Math.cos(az) * 0.5, 1, Math.sin(az) * 0.5).normalize(), p = at(y), tip = p.clone().addScaledVector(d, L); if (near) wood.limb([[p, 0.03], [tip, 0.007]], 3); if (!near && i % 2) continue
    for (let k = 0, n = near ? 5 : 2; k < n; k++) { const t = 0.3 + 0.7 * ((k + 0.5) / n), a = R() * TAU; leaves.add(p.clone().addScaledVector(d, L * t), V(Math.cos(az) * 0.5 + Math.cos(a) * 0.55, 0.75 + r() * 0.35, Math.sin(az) * 0.5 + Math.sin(a) * 0.55), V(Math.sin(a), 0.4, -Math.cos(a)).normalize(), (near ? 0.85 : 1.55) * (0.8 + R() * 0.4), lerp(0.55, 1.1, t), near ? 0.1 : 0) } }
  return { crown: leaves.build(), trunk: wood.build() }
}
/** Shrubs: a handful of stems from one root, leafy to the ground. */
export function shrub(seed, { stems = 13, height = 1.25, width = 0.85, size = 0.78, each = 4 } = {}) {
  const R = rngLong(seed), r = () => R() * 2 - 1, leaves = new Leaves(() => V(0, -0.15, 0))
  for (let i = 0; i < stems; i++) { const a = i * 2.4 + r() * 0.4, lean = Math.sqrt((i + 0.4) / stems), h = height * (1 - lean * 0.55) * (0.75 + R() * 0.45), q = (t) => V(Math.cos(a) * width * lean * t, h * (t * 1.25 - 0.25 * t * t), Math.sin(a) * width * lean * t); for (let k = 0; k < each; k++) { const t = (k + 0.4) / each, b = R() * TAU; leaves.add(q(t * 0.86), q(t + 0.1).sub(q(t)).normalize().add(V(Math.cos(b) * 0.8, 0.1 + r() * 0.3, Math.sin(b) * 0.8)), V(r(), 1, r()).normalize(), size * (0.75 + R() * 0.5), lerp(0.42, 1.12, t * 0.75 + lean * 0.25), 0.14) } }
  return leaves.build()
}
export function fern(seed) { const R = rngLong(seed), leaves = new Leaves(() => V(0, -0.4, 0)); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + R() * 0.5, up = 0.5 + R() * 0.75; leaves.add(V(Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04), V(Math.cos(a), up, Math.sin(a)), V(-Math.cos(a) * up, 1, -Math.sin(a) * up).normalize(), 0.62 + R() * 0.3, 0.95, 0.5, 0.8) } return leaves.build() }

const cone = (p) => (f) => Math.pow(1 - f, p) + 0.05
/** Every kind twice: grown in full for close by, and lighter for the middle distance. */
export const SPECIES = [
  { name: 'deodar', leaf: 'pine', bark: 'bark', tint: '#aabfa6', r: 0.27, sway: 0.05, make: (n) => conifer({ r: 0.27, whorls: 21, per: 5, base: 1.5, spread: 3.5, shape: (f) => Math.pow(1 - f, 0.82) * (0.8 + 0.2 * smooth(0, 0.22, f)) + 0.06, rise: [0.1, 0.42], sag: 0.34, gaps: 0.1, sprays: 2.7, bare: 0.2, hang: -0.1, roll: 0.36, sprig: 1.12, droop: 0.2 }, n, 21) },
  { name: 'blue pine', leaf: 'pine', bark: 'bark-pine', tint: '#c0d2c6', r: 0.24, sway: 0.07, make: (n) => conifer({ r: 0.24, sway: 0.13, whorls: 14, per: 5, base: 3.1, spread: 2.9, shape: (f) => Math.pow(1 - f, 0.6) * (0.62 + 0.5 * smooth(0, 0.35, f)) + 0.1, rise: [0.12, 0.7], sag: 0.1, lift: 0.2, gaps: 0.16, sprays: 3.3, bare: 0.42, hang: 0.38, roll: 0.95, sprig: 0.98, droop: 0.08 }, n, 34) },
  { name: 'fir', leaf: 'pine', bark: 'bark', tint: '#8aa68e', r: 0.22, sway: 0.04, make: (n) => conifer({ r: 0.22, whorls: 25, per: 5, base: 0.75, spread: 2.15, shape: cone(0.95), rise: [-0.12, 0.3], sag: 0.3, gaps: 0.07, sprays: 3.2, bare: 0.18, hang: -0.32, roll: 0.5, sprig: 0.9, droop: 0.28 }, n, 47) },
  { name: 'oak', leaf: 'oak', bark: 'bark', tint: '#c6cfaa', r: 0.33, sway: 0.09, type: 'leaf', make: (n) => broad(n, 58) },
  { name: 'poplar', leaf: 'aspen', bark: 'bark-pale', tint: '#ffffff', r: 0.17, sway: 0.13, type: 'aspen', make: (n) => poplar(n, 63) },
]
