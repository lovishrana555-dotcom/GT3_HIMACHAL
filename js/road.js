// The mountain road: its line, its height, and every bump in it. No rendering in here.
// s = metres along the road, l = metres to the right of the centre line. +x east, +z south (downhill, towards the river).
import { noise, fbm, ridged, rng, clamp, smooth, lerp } from './noise.js'

const POINTS = [
  [0, 230], [-90, 236], [-180, 222], [-240, 190], [-238, 158], [-190, 150], [-100, 146], [-62, 126], [-92, 102], [-185, 98],
  [-236, 72], [-190, 46], [-100, 42], [-60, 18], [-94, -8], [-190, -14], [-250, -52], [-222, -108], [-140, -142], [-48, -160],
  [40, -148], [120, -172], [206, -150], [248, -92], [200, -58], [112, -56], [74, -30], [110, -4], [196, 0], [240, 28],
  [200, 54], [112, 56], [76, 80], [110, 106], [190, 112], [246, 140], [214, 188], [110, 216],
]
export const HALF = 3.75         // half the tarred width
export const RIVER_Y = 1.0       // shallow enough to drive through
export const MEADOW = { x: 5, z: -262, rx: 118, rz: 50, y: 139 }
export const LAKE = { x: 22, z: -270, rx: 58, rz: 25, y: 138.45 }
export const riverZ = (x) => 288 + 20 * Math.sin(x / 95) + 8 * Math.sin(x / 41 + 1)
export const gorgeX = (z) => 8 + 9 * Math.sin(z / 58)

// Terraced fields: centre x, z, half sizes
const TERRACES = [[-140, 190, 62, 20], [70, 352, 150, 34], [158, 160, 48, 15], [-150, 72, 50, 14], [156, 82, 48, 13]]
export const terrace = (x, z) => { let m = 0; for (const [a, b, c, d] of TERRACES) m = Math.max(m, 1 - smooth(0.75, 1.1, Math.hypot((x - a) / c, (z - b) / d))); return m }

// A pocket of cold desert on the far bank, sheltered from the rain by the wall behind it, as at Hunder in Nubra
export const DUNES = { x: -205, z: 386, rx: 136, rz: 58 }
export const inDunes = (x, z) => 1 - smooth(0.84, 1.06, Math.hypot((x - DUNES.x) / DUNES.rx, (z - DUNES.z) / DUNES.rz))
function dune(x, z) { // long ridges: a gentle side facing the wind, a steeper one behind the crest
  const p = (x * 0.93 + z * 0.36) / 43 + 0.62 * noise(x / 47 + 3, z / 47) + 0.16 * noise(x / 17, z / 17 + 5), f = p - Math.floor(p), ridge = f < 0.66 ? smooth(0, 0.66, f) : 1 - smooth(0.66, 1, f)
  return 4.7 + 0.03 * (z - 330) + ridge * 6.6 * (0.6 + 0.4 * noise(x / 58 + 9, z / 52)) * inDunes(x, z) + 1.5 * noise(x / 70, z / 60 + 2)
}
export const inLake = (x, z) => Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) + 0.07 * noise(x / 13, z / 13)
/** The mountain before anyone cut a road into it. */
/** How deep the stream has cut: a shallow dip inside the race circuit, a ravine below it. */
export const gorge = (x, z) => (z < -86 ? 0 : (4 * smooth(-86, -56, z) + 6 * smooth(92, 135, z)) * Math.exp(-(((x - gorgeX(z)) / 8.5) ** 2)))
export function wild(x, z) {
  const d = riverZ(x) - z
  let h
  if (d > 0) h = 0.55 + 3.4 * smooth(11, 25, d) + 0.25 * Math.max(0, d - 22) + 0.45 * Math.max(0, d - 465)
  else h = 0.55 + 3 * smooth(11, 22, -d) + 0.62 * Math.max(0, -d - 18)
  const far = clamp(Math.abs(d) / 160)
  h += far * (fbm(x / 130, z / 130, 4) * 26 + (1 - Math.abs(noise(x / 60 + 4, z / 190))) * 9 - 5) + smooth(16, 40, Math.abs(d)) * (fbm(x / 22, z / 22, 3) * 2.6 + fbm(x / 7, z / 7, 2) * 0.5) + 0.3 * noise(x / 6, z / 6)
  h += smooth(60, 200, -d) * (ridged(x / 120, z / 120, 4) * 46 - 10) // crags on the far bank
  if (d > 0) h -= gorge(x, z) * smooth(0, 26, d)
  const t = terrace(x, z)
  if (t > 0) { const q = h / 2.6, f = q - Math.floor(q); h = lerp(h, (Math.floor(q) + smooth(0.72, 1, f)) * 2.6, t) }
  const m = Math.hypot((x - MEADOW.x) / MEADOW.rx, (z - MEADOW.z) / MEADOW.rz) + 0.1 * noise(x / 30, z / 30)
  if (m < 1.4) h = lerp(MEADOW.y + 1.1 * fbm(x / 26, z / 26, 3) + 5 * smooth(0.55, 1.2, m) * (z < MEADOW.z ? 1 : 0), h, smooth(0.86, 1.36, m))
  const k = inLake(x, z)
  if (k < 1.25) h = lerp(LAKE.y - 0.72, Math.max(h, LAKE.y + 0.25), smooth(0.72, 1.12, k))
  const u = Math.hypot((x - DUNES.x) / DUNES.rx, (z - DUNES.z) / DUNES.rz) + 0.05 * noise(x / 30 + 4, z / 30)
  if (u < 1.75) h = lerp(dune(x, z), h, smooth(0.95, 1.75, u) * smooth(22, 40, -d))
  return Math.max(h, 0.1)
}

// ---------- centre line, one sample per metre ----------
function catmull(p0, p1, p2, p3, t) { const f = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])] }
const raw = []
POINTS.forEach((_, i) => { const P = (k) => POINTS[(i + k + POINTS.length) % POINTS.length]; for (let k = 0; k < 60; k++) raw.push(catmull(P(-1), P(0), P(1), P(2), k / 60)) })
const cum = [0]; raw.forEach((p, i) => { const q = raw[(i + 1) % raw.length]; cum.push(cum[i] + Math.hypot(q[0] - p[0], q[1] - p[1])) })
export const N = Math.round(cum[raw.length])
export const LENGTH = N
export const line = []
for (let i = 0, k = 0; i < N; i++) { const d = (i / N) * cum[raw.length]; while (cum[k + 1] < d) k++; const f = (d - cum[k]) / (cum[k + 1] - cum[k]), a = raw[k], b = raw[(k + 1) % raw.length]; line.push({ x: lerp(a[0], b[0], f), z: lerp(a[1], b[1], f) }) }
const blur = (a, r, passes) => { for (let p = 0; p < passes; p++) { let s = 0; const o = new Array(N); for (let i = -r; i <= r; i++) s += a[(i + N) % N]; for (let i = 0; i < N; i++) { o[i] = s / (2 * r + 1); s += a[(i + r + 1) % N] - a[(i - r + N) % N] } a = o } return a }
{
  const X = blur(line.map((p) => p.x), 3, 2), Z = blur(line.map((p) => p.z), 3, 2)
  line.forEach((p, i) => { p.x = X[i]; p.z = Z[i] })
  line.forEach((p, i) => { const a = line[(i + 1) % N], b = line[(i - 1 + N) % N], l = Math.hypot(a.x - b.x, a.z - b.z); p.tx = (a.x - b.x) / l; p.tz = (a.z - b.z) / l; p.nx = -p.tz; p.nz = p.tx })
  const Y = blur(line.map((p) => { const g = Math.exp(-(((p.x - gorgeX(p.z)) / 11) ** 2)); return wild(p.x, p.z) + (p.z > -100 ? 9 * g : 0) }), 30, 4)
  const MAXG = 0.135 // steepest climb allowed
  for (let k = 0; k < 5000; k++) for (let j = 0; j < N; j++) { const i = k % 2 ? N - 1 - j : j, n = (i + 1) % N, e = Y[n] - Y[i], o = Math.abs(e) - MAXG; if (o > 0) { const m = (Math.sign(e) * o) / 2; Y[i] += m; Y[n] -= m } }
  const curve = blur(line.map((p, i) => { const a = line[(i + 3) % N], b = line[(i - 3 + N) % N]; return Math.atan2(b.tx * a.tz - b.tz * a.tx, b.tx * a.tx + b.tz * a.tz) / 6 }), 6, 2)
  line.forEach((p, i) => { p.y = Y[i] + 0.6; p.k = curve[i]; p.bank = clamp(-curve[i] * 1.1, -0.07, 0.07) })
}
export const wrap = (s) => ((s % N) + N) % N
export function at(s, l = 0) {
  s = wrap(s); const i = Math.floor(s), f = s - i, a = line[i], b = line[(i + 1) % N], L = (k) => lerp(a[k], b[k], f)
  const nx = L('nx'), nz = L('nz'), tx = L('tx'), tz = L('tz'), bank = L('bank')
  return { x: L('x') + nx * l, z: L('z') + nz * l, y: L('y') + bank * l, tx, tz, nx, nz, bank, k: L('k') }
}
// Quick lookup of the nearest point on the road
const CELL = 24, grid = new Map(), key = (a, b) => a * 4096 + b
line.forEach((p, i) => { const k = key(Math.floor(p.x / CELL) + 512, Math.floor(p.z / CELL) + 512); (grid.get(k) ?? grid.set(k, []).get(k)).push(i) })
function around(x, z, r, f) { const n = Math.ceil(r / CELL), a = Math.floor(x / CELL) + 512, b = Math.floor(z / CELL) + 512; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const c = grid.get(key(a + i, b + j)); if (c) for (const k of c) f(k) } }
/** -> { i, d, s, l } or null when further than r metres away */
export function nearest(x, z, r = 48) {
  let best = -1, bd = r * r
  around(x, z, r, (i) => { const p = line[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i } })
  if (best < 0) return null
  const p = line[best], dx = x - p.x, dz = z - p.z
  return { i: best, d: Math.sqrt(bd), s: wrap(best + dx * p.tx + dz * p.tz), l: dx * p.nx + dz * p.nz }
}

// ---------- dirt tracks: smaller routes that leave the tar and come back to it ----------
const TRACKS = [
  { name: 'River track', p: [[-70, 235], [-78, 252], [-70, 272], [-58, 296], [-30, 322], [30, 338], [96, 334], [138, 312], [150, 290], [146, 262], [128, 238], [112, 217]] },
  { name: 'Village path', p: [[-64, 126], [-44, 128], [-22, 118], [8, 108], [36, 102], [58, 92], [76, 82]] },
  { name: 'Forest path', p: [[-62, 18], [-40, 6], [-16, -14], [12, -26], [44, -36], [74, -31]] },
  { name: 'Lake track', p: [[-142, -142], [-150, -166], [-128, -196], [-92, -222], [-60, -246], [-50, -270], [-28, -300], [22, -306], [76, -296], [96, -262], [84, -232], [92, -204], [118, -172]] },
  { name: 'West ridge', p: [[-238, 70], [-262, 60], [-282, 30], [-284, -6], [-268, -38], [-250, -54]] },
  { name: 'Dune track', p: [[-172, 224], [-184, 242], [-198, 262], [-208, 288], [-206, 314], [-200, 340], [-196, 360]] },
  { name: 'Sand link', p: [[-108, 372], [-92, 354], [-74, 338], [-54, 327], [-30, 322]] },
  { name: 'Village link', p: [[8, 109], [6, 101], [4, 92]] },
]
const TG = new Map()
export const TRAILS = TRACKS.map(({ name, p }, id) => {
  const o = [], pts = [p[0], ...p, p.at(-1)]
  for (let i = 1; i < pts.length - 2; i++) { const n = Math.ceil(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) / 1.5); for (let k = 0; k < n; k++) { const [x, z] = catmull(pts[i - 1], pts[i], pts[i + 1], pts[i + 2], k / n); o.push({ x, z }) } }
  o.forEach((q) => { const r = nearest(q.x, q.z, 12); q.pin = r && r.d < 9; q.y = q.pin ? line[r.i].y - 0.25 : Math.max(wild(q.x, q.z), 0.35); const t = !q.pin && trail(q.x, q.z); if (t && t.d < 2.4) { q.pin = true; q.y = t.y } })
  for (let k = 0; k < 400; k++) for (let i = 1; i < o.length - 1; i++) if (!o[i].pin) o[i].y += ((o[i - 1].y + o[i + 1].y) / 2 - o[i].y) * (k < 60 ? 0.6 : 0)
  for (let k = 0; k < 300; k++) for (let j = 0; j < o.length - 1; j++) { const i = k % 2 ? o.length - 2 - j : j, a = o[i], b = o[i + 1], e = b.y - a.y, f = Math.abs(e) - 0.33; if (f > 0) { const m = Math.sign(e) * f; if (a.pin) b.y -= m; else if (b.pin) a.y += m; else { a.y += m / 2; b.y -= m / 2 } } }
  o.forEach((q) => { q.y = lerp(0.62, q.y, smooth(12, 27, Math.abs(riverZ(q.x) - q.z))) }) // fords stay under water
  o.forEach((q) => { const k = key(Math.floor(q.x / 12) + 512, Math.floor(q.z / 12) + 512); (TG.get(k) ?? TG.set(k, []).get(k)).push(q) })
  return { name, id, pts: o }
})
/** Distance to the nearest dirt track, and its height there. */
export function trail(x, z) {
  let bd = 324, b = null; const a = Math.floor(x / 12) + 512, c = Math.floor(z / 12) + 512
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const q of TG.get(key(a + i, c + j)) ?? []) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; b = q } }
  return b ? { d: Math.sqrt(bd), y: b.y } : null
}
// ---------- race tracks: closed loops of their own, away from the mountain road ----------
function loop({ id, name, sub, half, sand, grade, p, start }) {
  const r = [], c = [0]; p.forEach((_, i) => { const P = (k) => p[(i + k + p.length) % p.length]; for (let k = 0; k < 40; k++) r.push(catmull(P(-1), P(0), P(1), P(2), k / 40)) })
  r.forEach((a, i) => { const b = r[(i + 1) % r.length]; c.push(c[i] + Math.hypot(b[0] - a[0], b[1] - a[1])) })
  const N = Math.round(c.at(-1)), line = [], w = (s) => ((s % N) + N) % N
  const soft = (a, r, n) => { for (; n--;) a = a.map((_, i) => { let t = 0; for (let k = -r; k <= r; k++) t += a[w(i + k)]; return t / (2 * r + 1) }); return a }
  for (let i = 0, k = 0; i < N; i++) { const d = (i / N) * c.at(-1); while (c[k + 1] < d) k++; const f = (d - c[k]) / (c[k + 1] - c[k]), a = r[k], b = r[(k + 1) % r.length]; line.push({ x: lerp(a[0], b[0], f), z: lerp(a[1], b[1], f) }) }
  for (const ax of ['x', 'z']) { const a = soft(line.map((q) => q[ax]), 3, 2); line.forEach((q, i) => { q[ax] = a[i] }) }
  line.forEach((q, i) => { const a = line[w(i + 1)], b = line[w(i - 1)], l = Math.hypot(a.x - b.x, a.z - b.z); q.tx = (a.x - b.x) / l; q.tz = (a.z - b.z) / l; q.nx = -q.tz; q.nz = q.tx })
  const Y = soft(line.map((q) => wild(q.x, q.z) + (sand ? 0 : gorge(q.x, q.z))), sand ? 4 : 30, 4)
  for (let k = 0; k < 3000; k++) for (let j = 0; j < N; j++) { const i = k % 2 ? N - 1 - j : j, n = w(i + 1), e = Y[n] - Y[i], o = Math.abs(e) - grade; if (o > 0) { const m = (Math.sign(e) * o) / 2; Y[i] += m; Y[n] -= m } }
  const smoothY = soft(Y, 5, 2), K = soft(line.map((q, i) => { const a = line[w(i + 3)], b = line[w(i - 3)]; return Math.atan2(b.tx * a.tz - b.tz * a.tx, b.tx * a.tx + b.tz * a.tz) / 6 }), 4, 2)
  line.forEach((q, i) => { q.y = smoothY[i] + (sand ? 0 : 0.25); q.k = K[i]; q.bank = sand ? 0 : clamp(-K[i] * 1.6, -0.07, 0.07) })
  const G = new Map(); line.forEach((q, i) => { const k = key(Math.floor(q.x / 24) + 512, Math.floor(q.z / 24) + 512); (G.get(k) ?? G.set(k, []).get(k)).push(i) })
  return { id, name, sub, half, sand, N, line, start, wrap: w,
    at(s, l = 0) { s = w(s); const i = Math.floor(s), f = s - i, a = line[i], b = line[w(i + 1)], L = (k) => lerp(a[k], b[k], f), nx = L('nx'), nz = L('nz'), bank = L('bank'); return { x: L('x') + nx * l, z: L('z') + nz * l, y: L('y') + bank * l, tx: L('tx'), tz: L('tz'), nx, nz, bank, k: L('k') } },
    /** The closest point of every separate stretch within r. */
    stretches(x, z, r) { const o = [], n = Math.ceil(r / 24), a = Math.floor(x / 24) + 512, b = Math.floor(z / 24) + 512; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const k of G.get(key(a + i, b + j)) ?? []) { const q = line[k], d = Math.hypot(q.x - x, q.z - z); if (d <= r) o.push({ i: k, d }) } o.sort((p, q) => p.d - q.d); const best = []; for (const e of o) if (best.every((g) => Math.min(Math.abs(e.i - g.i), N - Math.abs(e.i - g.i)) > 60)) best.push(e); return best },
    nearest(x, z, r = 24) {
      let best = -1, bd = r * r; const n = Math.ceil(r / 24), a = Math.floor(x / 24) + 512, b = Math.floor(z / 24) + 512
      for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const k of G.get(key(a + i, b + j)) ?? []) { const q = line[k], d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; best = k } }
      if (best < 0) return null; const q = line[best], dx = x - q.x, dz = z - q.z; return { i: best, d: Math.sqrt(bd), s: w(best + dx * q.tx + dz * q.tz), l: dx * q.nx + dz * q.nz }
    } }
}
export const CIRCUIT = loop({ id: 'circuit', name: 'Pahadi Circuit', sub: 'Tar and kerbs in the middle of the mountain', half: 5.5, grade: 0.165, start: 62,
  p: [[-152, -108], [-105, -113], [-55, -113], [-5, -109], [34, -90], [49, -56], [42, -22], [36, 10], [45, 42], [36, 74], [6, 90], [-20, 72], [-25, 44], [-14, 18], [-20, -12], [-44, -38], [-84, -50], [-128, -46], [-166, -56], [-176, -86]] })
export const RALLY = loop({ id: 'rally', name: 'Dune Rally', sub: 'Sand, crests and camels', half: 6, sand: true, grade: 0.2, start: 60,
  p: [[-110, 386], [-124, 356], [-160, 341], [-205, 338], [-248, 343], [-286, 357], [-314, 381], [-306, 409], [-276, 422], [-248, 408], [-222, 397], [-194, 411], [-160, 428], [-126, 416]] })
export const LOOPS = [CIRCUIT, RALLY]
/** Short tarred links between the mountain road and the circuit: straight, evenly sloped, flush at both ends. */
export const SPURS = [[-52, -157, -57, -113], [-61, 18, -21, -10], [75, -31, 48, -54]].map(([ax, az, bx, bz]) => {
  const m = nearest(ax, az, 30), c = CIRCUIT.nearest(bx, bz, 30), A = line[m.i], B = CIRCUIT.line[c.i], L = Math.hypot(B.x - A.x, B.z - A.z), dx = (B.x - A.x) / L, dz = (B.z - A.z) / L
  const a = HALF + 1.2, b = L - CIRCUIT.half - 0.9, side = (p, k) => k * Math.sign(dx * p.nx + dz * p.nz)
  return { x: A.x, z: A.z, dx, dz, L, a, b, s: m.i, cs: c.i, half: 3.4, ya: A.y + A.bank * side(A, a) - 0.12, yb: B.y - B.bank * side(B, CIRCUIT.half) - 0.08 }
})
/** Which link this spot is on: how far along, how far to the side, and the height there. */
export function spur(x, z, pad = 0) { for (const k of SPURS) { const X = x - k.x, Z = z - k.z, t = X * k.dx + Z * k.dz, l = X * -k.dz + Z * k.dx; if (t < k.a - pad || t > k.b + pad || Math.abs(l) > k.half + pad) continue; return { k, t, l, y: lerp(k.ya, k.yb, clamp((t - k.a) / (k.b - k.a))) } } return null }
/** Which race track this spot is on or beside: { track, s, l, d } or null. */
export function onLoop(x, z, pad = 0) { for (const t of LOOPS) { const n = t.nearest(x, z, t.half + pad); if (n) return { track: t, ...n } } return null }

export function natural(x, z) {
  const h = wild(x, z), t = trail(x, z)
  if (!t) return h
  const e = Math.max(0, t.d - 2.6), most = 0.4 * e + 0.05 * Math.max(0, e - 5) ** 2, side = clamp(h, t.y - most, t.y + most)
  const rut = 0.07 * Math.exp(-(((t.d - 0.85) / 0.3) ** 2))
  return lerp(t.y - rut + 0.06 * noise(x / 2.2, z / 2.2), side, smooth(2.4, 13, t.d))
}

// ---------- what the road is like where ----------
export const find = (x, z) => nearest(x, z, 80).i
const BR = find(gorgeX(230), 230)
export const BRIDGE = { s: BR, half: 17 }
export const onBridge = (s) => { const d = Math.abs(((s - BR + N * 1.5) % N) - N / 2); return d < BRIDGE.half }
const PATTERN = [['good', 150], ['worn', 170], ['broken', 80], ['worn', 130], ['good', 110], ['gravel', 60], ['worn', 160], ['broken', 90]]
const TYPES = { good: [0.006, 0], worn: [0.012, 0.13], broken: [0.024, 0.42], gravel: [0.032, 0.3] } // [unevenness, potholes per nine metres]
const kinds = []
for (let i = 0, p = 0, used = 0; i < N; i++) { if (used++ >= PATTERN[p][1]) { p = (p + 1) % PATTERN.length; used = 0 } kinds.push(PATTERN[p][0]) }
export const START = wrap(BR + 70)
for (let i = -22; i < 100; i++) kinds[wrap(BR + i)] = 'good'
export const kindAt = (s) => kinds[Math.floor(wrap(s)) % N]
const rough = blur(kinds.map((k) => TYPES[k][0]), 5, 2)

const R = rng(1947)
export const NALA = find(-14, -156)          // where meltwater runs across the road
export const BREAKERS = [[-60, 238], [-215, 204], [-150, 148], [-110, -150], [92, -164], [150, -56], [150, 109], [70, 222]].map(([x, z]) => ({ s: find(x, z), h: 0.085 + R() * 0.03, w: 0.95 }))
const away = (s, list, d) => list.every((o) => Math.abs(((s - o.s + N * 1.5) % N) - N / 2) > d)
export const POTHOLES = []
for (let s = 0; s < N; s += 1) {
  if (R() > TYPES[kinds[s]][1] / 9 || onBridge(s) || Math.abs(s - START) < 14) continue
  const big = R() < 0.3, r = big ? 0.75 + R() * 0.5 : 0.42 + R() * 0.3
  const l = (R() * 2 - 1) * (HALF - 0.6), o = { s: s + R(), l, r, depth: (big ? 0.115 : 0.08) + R() * 0.035, long: 1 + R() * 0.5, turn: R() * 6.28, wet: R() < 0.6, id: POTHOLES.length }
  if (away(o.s, BREAKERS, 3) && POTHOLES.every((p) => Math.abs(p.s - o.s) > p.r + r + 0.5 || Math.abs(p.l - l) > p.r + r + 0.3)) POTHOLES.push(o)
}
// ---------- weather and standing water ----------
export const RAIN = [{ x: -150, z: 95, r: 105 }, { x: 170, z: -125, r: 125 }]
/** The season sets how hard the showers come and how much falls everywhere else. */
export const wx = { gain: 1, floor: 0 }
export const rainAt = (x, z) => Math.max(wx.floor, wx.gain * showerAt(x, z))
export const showerAt = (x, z) => RAIN.reduce((k, r) => Math.max(k, 1 - smooth(r.r - 30, r.r + 10, Math.hypot(x - r.x, z - r.z))), 0)
export const PUDDLES = [] // shallow, so they splash without a jolt
{ const W = rng(77); for (let s = 0; s < N; s += 1) { const a = W(), b = W(), c = W(), d = W(), e = W(), p = at(s, 0), wet = rainAt(p.x, p.z) > 0.5
  if (a > (wet ? 0.085 : 0.017) || onBridge(s) || Math.abs(s - START) < 6 || Math.abs(s - NALA) < 10 || !away(s, BREAKERS, 4)) continue
  const r = 0.65 + b * 0.8, o = { s, l: (c < 0.5 ? -1 : 1) * (0.9 + d * (HALF - 1.3)), r, long: 1.3 + e * 1.5, turn: a * 900 }
  if ([...POTHOLES, ...PUDDLES].every((q) => Math.abs(q.s - s) > q.r * q.long + r * o.long || Math.abs(q.l - o.l) > q.r + r)) PUDDLES.push(o) } }
export const POOLS = [] // the same on the dirt tracks
{ const W = rng(78); for (const t of TRAILS) for (let i = 9; i < t.pts.length - 9; i++) { const p = t.pts[i], a = t.pts[i + 2]; if (Math.abs(a.y - p.y) / Math.hypot(a.x - p.x, a.z - p.z) < 0.09 && W() < 0.16 && POOLS.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 9) && Math.abs(riverZ(p.x) - p.z) > 24) { POOLS.push({ x: p.x + W() - 0.5, z: p.z + W() - 0.5, r: 0.9 + W() * 0.8, turn: W() * 6 }) } } }
export const puddleAt = (s, l) => PUDDLES.some((p) => { const d = (((s - p.s + N * 1.5) % N) - N / 2) / p.long; return d * d + (l - p.l) ** 2 < p.r * p.r * 0.7 })
const bins = Array.from({ length: Math.ceil(N / 4) + 1 }, () => [])
POTHOLES.forEach((p) => { for (let b = Math.floor((p.s - 2) / 4); b <= Math.floor((p.s + 2) / 4); b++) bins[Math.floor(wrap(b * 4) / 4)]?.push(p) })
export function holeAt(s, l) { // 0 outside, up to 1 at the bottom
  let best = null, v = 0
  for (const p of bins[Math.floor(wrap(s) / 4)] ?? []) {
    const ds = (((s - p.s + N * 1.5) % N) - N / 2) / p.long, dl = l - p.l, a = Math.atan2(dl, ds), r = p.r * (1 + 0.13 * Math.sin(a * 3 + p.turn) + 0.08 * Math.sin(a * 5 + p.turn * 2)), e = 1 - smooth(0.55, 1, Math.hypot(ds, dl) / r)
    if (e > v) { v = e; best = p }
  }
  return { v, p: best }
}
/** Height of the actual surface above the ideal road at (s, l). */
export function bump(s, l) {
  s = wrap(s)
  const i = Math.floor(s), a = lerp(rough[i], rough[(i + 1) % N], s - i), bridge = onBridge(s)
  if (bridge) return Math.abs(l) < HALF + 0.4 ? 0.012 * Math.sin(s * 2.4) : 0
  let y = a * (noise(s * 0.42, l * 0.55 + 3) + 0.6 * noise(s * 1.1, l * 1.2 + 30)) + a * 2.4 * noise(s * 0.085, l * 0.16 + 60)
  const { v, p } = holeAt(s, l)
  if (p) y -= p.depth * v
  for (const b of BREAKERS) { const d = Math.abs(((s - b.s + N * 1.5) % N) - N / 2); if (d < b.w) y += b.h * (0.5 + 0.5 * Math.cos((d / b.w) * Math.PI)) * (1 - smooth(HALF - 0.1, HALF + 0.5, Math.abs(l))) }
  const n = Math.abs(((s - NALA + N * 1.5) % N) - N / 2)
  if (n < 7) y -= 0.16 * (1 - smooth(1.5, 7, n))
  const e = Math.abs(l) - HALF
  if (e > 0) y -= 0.05 * smooth(0, 0.35, e) - 0.05 * noise(s * 0.5, l * 0.8) * smooth(0.2, 1, e) + 0.0
  return y
}
export const surfaceY = (s, l) => at(s, l).y + bump(s, l)

/** Finished ground: the mountain with the road cut into it.
 *  Near the road the land comes up level with the shoulder and then rises or falls gently, so you can cross the edge anywhere. */
const REACH = 46
function cut(x, z, h) {
  for (const t of LOOPS) {
    if (t.sand) { const n = t.nearest(x, z, 40); if (!n) continue; const p = t.line[n.i], w = t.half, e = Math.max(0, n.d - w - 3); return lerp(p.y, clamp(h, p.y - 0.42 * e, p.y + 0.42 * e), smooth(w - 1, w + 9, n.d)) }
    // tar: every stretch nearby has its say, so the infield slopes evenly from one side to the other
    const w = t.half, hits = t.stretches(x, z, 60); if (!hits.length) continue
    let sum = 0, all = 0, dm = 99
    for (const { i, d } of hits) { const p = t.line[i], l = (x - p.x) * p.nx + (z - p.z) * p.nz, k = (1 - smooth(45, 60, d) + 1e-6) / Math.max(0.05, d - w - 3) ** 1.6; sum += k * (p.y + p.bank * clamp(l, -w - 2, w + 2) - lerp(0.5, 0.05, smooth(w + 1.2, w + 3.4, d))); all += k; dm = Math.min(dm, d) }
    if (dm > 40) continue
    const road = sum / all, e = Math.max(0, dm - w - 3), most = 0.32 * e + 0.013 * Math.max(0, e - 6) ** 2
    return lerp(road, clamp(h, road - most, road + most), smooth(w + 3, w + 18, dm))
  }
  return h
}
export function ground(x, z) {
  const h = natural(x, z), n = nearest(x, z, 30), road = mountain(x, z, h)
  const land = n ? lerp(road, cut(x, z, road), smooth(9, 17, n.d)) : cut(x, z, road), k = spur(x, z, 9)
  if (!k || k.t < k.k.a || k.t > k.k.b) return land
  const c = CIRCUIT.nearest(x, z, 12), free = (n ? smooth(HALF + 1, HALF + 2.6, n.d) : 1) * (c ? smooth(CIRCUIT.half + 0.4, CIRCUIT.half + 2.4, c.d) : 1)
  return lerp(land, lerp(k.y, clamp(land, k.y - 3, k.y + 3), smooth(k.k.half + 1, k.k.half + 9, Math.abs(k.l))), free)
}
function mountain(x, z, h) {
  const hits = []
  around(x, z, REACH, (i) => { const p = line[i], d = Math.hypot(p.x - x, p.z - z); if (d > REACH) return; const b = hits.find((o) => Math.min(Math.abs(o.i - i), N - Math.abs(o.i - i)) < 45); if (!b) hits.push({ i, d }); else if (d < b.d) { b.i = i; b.d = d } })
  if (!hits.length) return h
  let sum = 0, w = 0, dm = 99, near = hits[0]
  for (const o of hits) {
    const p = line[o.i], l = (x - p.x) * p.nx + (z - p.z) * p.nz, k = 1 / (Math.max(0.05, o.d - 8.2) ** 1.12)
    // tucked just under the tar, level with the shoulder beside it
    sum += k * (p.y + p.bank * clamp(l, -6.5, 6.5) - lerp(0.5, 0.13, smooth(5.2, 7.6, o.d))); w += k; if (o.d < dm) { dm = o.d; near = o }
  }
  const road = sum / w
  if (onBridge(near.i)) return Math.min(h, line[near.i].y - 1.6)
  const e = Math.max(0, dm - 8.4), most = 0.36 * e + 0.013 * Math.max(0, e - 6) ** 2 // never steeper than a car can take
  return lerp(road, clamp(h, road - most, road + most), smooth(8.4, h > road ? 24 : 30, dm))
}
