// Coachbuilder's toolkit: solids described as distance functions, skinned, cut into panels, thinned, shaded in the corners and packed.
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { MeshoptSimplifier as S, MeshoptEncoder as E } from 'meshoptimizer'
await S.ready; await E.ready
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
/** Smooth curve through [t, v] points, tabulated for speed. Flat beyond its ends. */
export function curve(pts, n = 512) {
  const T = pts.map((p) => p[0]), V = pts.map((p) => p[1]), m = V.map((_, i) => { if (!i || i === V.length - 1) { const a = i ? i - 1 : 0; return (V[a + 1] - V[a]) / (T[a + 1] - T[a]) } const a = (V[i] - V[i - 1]) / (T[i] - T[i - 1]), b = (V[i + 1] - V[i]) / (T[i + 1] - T[i]); return a * b <= 0 ? 0 : (2 * a * b) / (a + b) })
  const lo = T[0], hi = T.at(-1), tab = new Float64Array(n + 2); for (let k = 0; k <= n; k++) { const t = lo + ((hi - lo) * k) / n; let i = 0; while (i < T.length - 2 && t > T[i + 1]) i++; const h = T[i + 1] - T[i], u = (t - T[i]) / h, u2 = u * u, u3 = u2 * u; tab[k] = (2 * u3 - 3 * u2 + 1) * V[i] + (u3 - 2 * u2 + u) * h * m[i] + (3 * u2 - 2 * u3) * V[i + 1] + (u3 - u2) * h * m[i + 1] } tab[n + 1] = tab[n]
  return (t) => { const x = ((t - lo) / (hi - lo)) * n; if (x <= 0) return tab[0]; if (x >= n) return tab[n]; const i = x | 0; return tab[i] + (tab[i + 1] - tab[i]) * (x - i) }
}
// ---------- distance helpers ----------
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
export const smax = (a, b, k) => -smin(-a, -b, k)
/** Both a and b, with a true round of radius r where they meet. */
export const rmax = (a, b, r) => { const u = a + r, v = b + r; return u > 0 && v > 0 ? Math.hypot(u, v) - r : Math.max(a, b) }
export const rmin = (a, b, r) => -rmax(-a, -b, r)
export const rbox = (x, y, z, hx, hy, hz, r) => { const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r, c = Math.abs(z) - hz + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r }
export const capsule = (x, y, z, a, b, ra, rb = ra) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - lerp(ra, rb, t) }
/** Signed distance to a polygon with rounded corners: poly(points, r) -> (a, b) => distance. */
export function poly(pts, r = 0) {
  let P = pts; if (P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0) < 0) P = [...P].reverse()
  if (r) { const n = P.length, L = P.map((p, i) => { const q = P[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); return { x: p[0] - (dy / l) * r, y: p[1] + (dx / l) * r, dx: dx / l, dy: dy / l } }); P = L.map((b, i) => { const a = L[(i + n - 1) % n], c = a.dx * b.dy - a.dy * b.dx; if (Math.abs(c) < 0.02) return [b.x, b.y]; const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / c; return [a.x + a.dx * t, a.y + a.dy * t] }) }
  const n = P.length
  return (x, y) => { let d = 1e9, s = 1; for (let i = 0, j = n - 1; i < n; j = i++) { const ex = P[j][0] - P[i][0], ey = P[j][1] - P[i][1], wx = x - P[i][0], wy = y - P[i][1], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey)), bx = wx - ex * t, by = wy - ey * t; d = Math.min(d, bx * bx + by * by); const c1 = y >= P[i][1], c2 = y < P[j][1], c3 = ex * wy > ey * wx; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s } return s * Math.sqrt(d) - r }
}
/** Points along a smooth open line, for polygons with curved sides. */
export const arc = (pts, n = 8) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], 0)), false, 'centripetal'); return c.getPoints(n * (pts.length - 1)).map((p) => [p.x, p.y]) }

// ---------- skins ----------
export class Mesh {
  constructor(p = [], n = [], i = []) { this.p = p; this.n = n; this.i = i }
  get tris() { return this.i.length / 3 }
  clone() { return new Mesh(this.p.slice(), this.n.slice(), this.i.slice()) }
  each(f) { const { p, n } = this; for (let k = 0; k < p.length; k += 3) f(p[k], p[k + 1], p[k + 2], n[k], n[k + 1], n[k + 2], k); return this }
  offset(d) { const g = typeof d === 'function' ? d : () => d, m = this.clone(); m.each((x, y, z, a, b, c, k) => { const e = g(x, y, z, a, b, c); m.p[k] += a * e; m.p[k + 1] += b * e; m.p[k + 2] += c * e }); return m }
  flip() { const m = this.clone(); for (let k = 0; k < m.n.length; k++) m.n[k] = -m.n[k]; for (let k = 0; k < m.i.length; k += 3) [m.i[k], m.i[k + 1]] = [m.i[k + 1], m.i[k]]; return m }
  move(x = 0, y = 0, z = 0) { const m = this.clone(); for (let k = 0; k < m.p.length; k += 3) { m.p[k] += x; m.p[k + 1] += y; m.p[k + 2] += z } return m }
  apply(M) { const m = this.clone(), v = new THREE.Vector3(), N = new THREE.Matrix3().getNormalMatrix(M); for (let k = 0; k < m.p.length; k += 3) { v.fromArray(m.p, k).applyMatrix4(M).toArray(m.p, k); v.fromArray(m.n, k).applyMatrix3(N).normalize().toArray(m.n, k) } if (M.determinant() < 0) for (let k = 0; k < m.i.length; k += 3) [m.i[k], m.i[k + 1]] = [m.i[k + 1], m.i[k]]; return m }
  mirror() { return this.apply(new THREE.Matrix4().makeScale(-1, 1, 1)) }
  rot(x = 0, y = 0, z = 0) { return this.apply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z, 'YXZ'))) }
  scale(x, y = x, z = x) { return this.apply(new THREE.Matrix4().makeScale(x, y, z)) }
  /** [inside, outside] of f(x, y, z, nx, ny, nz) < 0, cut cleanly along f = 0. */
  split(f) {
    const { p, n, i } = this, c = p.length / 3, v = new Float64Array(c); for (let k = 0; k < c; k++) { const q = k * 3, e = f(p[q], p[q + 1], p[q + 2], n[q], n[q + 1], n[q + 2]); v[k] = Math.abs(e) < 2e-5 ? 2e-5 : e }
    const out = [new Mesh(), new Mesh()], map = [new Map(), new Map()], cut = [new Map(), new Map()]
    const at = (s, k) => { let r = map[s].get(k); if (r === undefined) { r = out[s].p.length / 3; map[s].set(k, r); for (let a = 0; a < 3; a++) { out[s].p.push(p[k * 3 + a]); out[s].n.push(n[k * 3 + a]) } } return r }
    const mid = (s, a, b) => { if (a > b) [a, b] = [b, a]; const key = a * 4194304 + b; let r = cut[s].get(key); if (r === undefined) { r = out[s].p.length / 3; cut[s].set(key, r); const t = v[a] / (v[a] - v[b]); let l = 0; const N = [0, 0, 0]; for (let q = 0; q < 3; q++) { out[s].p.push(lerp(p[a * 3 + q], p[b * 3 + q], t)); N[q] = lerp(n[a * 3 + q], n[b * 3 + q], t); l += N[q] * N[q] } l = Math.sqrt(l) || 1; out[s].n.push(N[0] / l, N[1] / l, N[2] / l) } return r }
    for (let k = 0; k < i.length; k += 3) {
      const t = [i[k], i[k + 1], i[k + 2]], s = t.map((e) => (v[e] < 0 ? 0 : 1)), m = s[0] + s[1] + s[2]
      if (m === 0 || m === 3) { const o = m ? 1 : 0; out[o].i.push(at(o, t[0]), at(o, t[1]), at(o, t[2])); continue }
      const lone = m === 1 ? s.indexOf(1) : s.indexOf(0), a = t[lone], b = t[(lone + 1) % 3], c2 = t[(lone + 2) % 3], L = s[lone], O = 1 - L
      out[L].i.push(at(L, a), mid(L, a, b), mid(L, a, c2)); const x = mid(O, a, b), y = mid(O, a, c2), B = at(O, b), C = at(O, c2); out[O].i.push(x, B, C, x, C, y)
    }
    return out
  }
  /** Quarter every triangle within reach of a detail: near(x, y, z) < its own size. Shared edges stay straight, so nothing opens up. */
  refine(near, levels = 1) {
    let m = this.clone(); for (let l = 0; l < levels; l++) { const { p, n, i } = m, o = [], mid = new Map(), at = (a, b) => { const k = a < b ? a * 4194304 + b : b * 4194304 + a; let r = mid.get(k); if (r === undefined) { r = p.length / 3; mid.set(k, r); let L = 0; const N = [0, 0, 0]; for (let q = 0; q < 3; q++) { p.push((p[a * 3 + q] + p[b * 3 + q]) / 2); N[q] = n[a * 3 + q] + n[b * 3 + q]; L += N[q] ** 2 } L = Math.sqrt(L) || 1; n.push(N[0] / L, N[1] / L, N[2] / L) } return r }
      const hit = new Uint8Array(i.length / 3), S2 = new Set(); for (let k = 0; k < i.length; k += 3) { const [a, b, c] = [i[k] * 3, i[k + 1] * 3, i[k + 2] * 3], s = Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]) * 1.1; if (near((p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3, n[a], n[a + 1], n[a + 2]) < s) { hit[k / 3] = 1; for (const [u, v] of [[0, 1], [1, 2], [2, 0]]) { const x = i[k + u], y = i[k + v]; S2.add(x < y ? x * 4194304 + y : y * 4194304 + x) } } }
      const has = (x, y) => S2.has(x < y ? x * 4194304 + y : y * 4194304 + x)
      for (let k = 0; k < i.length; k += 3) { const t = [i[k], i[k + 1], i[k + 2]], e = [has(t[0], t[1]), has(t[1], t[2]), has(t[2], t[0])], c = e[0] + e[1] + e[2]
        if (!c) o.push(...t); else if (c === 3) { const a = at(t[0], t[1]), b = at(t[1], t[2]), d = at(t[2], t[0]); o.push(t[0], a, d, a, t[1], b, d, b, t[2], a, b, d) }
        else if (c === 1) { const q = e.indexOf(true), A = t[q], B = t[(q + 1) % 3], C = t[(q + 2) % 3], M2 = at(A, B); o.push(A, M2, C, M2, B, C) } else { const q = e.indexOf(false), A = t[q], B = t[(q + 1) % 3], C = t[(q + 2) % 3], u = at(B, C), v = at(C, A); o.push(C, v, u, A, B, u, A, u, v) } }
      m = new Mesh(p, n, o) } return m }
  /** Edges used by one triangle only, as [a, b] in the order the surface runs. */
  rim() { const e = new Map(), w = this.weldMap(), { i } = this, key = (a, b) => a * 16777216 + b; for (let k = 0; k < i.length; k += 3) for (let q = 0; q < 3; q++) e.set(key(w[i[k + q]], w[i[k + (q + 1) % 3]]), [i[k + q], i[k + (q + 1) % 3]]); const o = []; for (const [k, v] of e) { const a = Math.floor(k / 16777216), b = k % 16777216; if (a !== b && !e.has(key(b, a))) o.push(v) } return o }
  weldMap() { if (this.w && this.wn === this.p.length) return this.w; const m = new Map(), c = this.p.length / 3, w = new Int32Array(c); for (let k = 0; k < c; k++) { const s = `${Math.round(this.p[k * 3] * 1e5)},${Math.round(this.p[k * 3 + 1] * 1e5)},${Math.round(this.p[k * 3 + 2] * 1e5)}`; let r = m.get(s); if (r === undefined) m.set(s, (r = k)); w[k] = r } this.w = w; this.wn = this.p.length; return w }
  /** A wall from every open edge along to(x, y, z, n) -> [dx, dy, dz]; keep(x, y, z) picks which edges. */
  walls(to, keep = () => true, twoSided = false) {
    const o = new Mesh(), g = typeof to === 'function' ? to : () => to, { p, n } = this, w = this.weldMap(), E = [], at = new Map()
    for (const [a, b] of this.rim()) { const A = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2]], B = [p[b * 3], p[b * 3 + 1], p[b * 3 + 2]]; if (!keep((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2)) continue
      const da = g(...A, n.slice(a * 3, a * 3 + 3)), db = g(...B, n.slice(b * 3, b * 3 + 3)), u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]; let N = [u[1] * da[2] - u[2] * da[1], u[2] * da[0] - u[0] * da[2], u[0] * da[1] - u[1] * da[0]]; const l = Math.hypot(...N); if (l < 1e-12) continue; N = N.map((e) => -e / l)
      const e = { a: w[a], b: w[b], A, B, da, db, N, l }; E.push(e); for (const k of [e.a, e.b]) (at.get(k) ?? at.set(k, []).get(k)).push(e) }
    const seen = new Map(), put = (k, P, d, N, s) => { let S2 = [0, 0, 0]; for (const e of at.get(k)) if (e.N[0] * N[0] + e.N[1] * N[1] + e.N[2] * N[2] > 0.75) for (let q = 0; q < 3; q++) S2[q] += e.N[q] * e.l; const L = Math.hypot(...S2) || 1; S2 = S2.map((v) => (s * v) / L); const id = `${k}|${s}|${S2.map((v) => Math.round(v * 60)).join()}`; let r = seen.get(id); if (r === undefined) { r = o.p.length / 3; seen.set(id, r); o.p.push(...P, P[0] + d[0], P[1] + d[1], P[2] + d[2]); o.n.push(...S2, ...S2) } return r }
    for (const e of E) { const x = put(e.a, e.A, e.da, e.N, 1), y = put(e.b, e.B, e.db, e.N, 1); o.i.push(x, x + 1, y, y, x + 1, y + 1); if (twoSided) { const x2 = put(e.a, e.A, e.da, e.N, -1), y2 = put(e.b, e.B, e.db, e.N, -1); o.i.push(x2, y2, x2 + 1, y2, y2 + 1, x2 + 1) } }
    return o
  }
  static join(list) { const o = new Mesh(); for (const m of list.flat(9)) { if (!m) continue; const k = o.p.length / 3; for (const v of m.p) o.p.push(v); for (const v of m.n) o.n.push(v); for (const v of m.i) o.i.push(v + k) } return o }
  /** Smooth normals from the triangles, keeping edges sharper than angle. */
  crease(angle = 0.6) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setIndex(this.i); return fromGeo(g, angle) }
}
export function fromGeo(g, crease = 0) {
  if (crease) { // split vertices where faces turn sharply
    const q = g.index ? g.toNonIndexed() : g, P = q.attributes.position.array, c = P.length / 9, F = [], at = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), key = (k) => `${Math.round(P[k] * 2e4)},${Math.round(P[k + 1] * 2e4)},${Math.round(P[k + 2] * 2e4)}`
    for (let t = 0; t < c; t++) { a.fromArray(P, t * 9); b.fromArray(P, t * 9 + 3).sub(a); d.fromArray(P, t * 9 + 6).sub(a); F.push(new THREE.Vector3().crossVectors(b, d)); for (let k = 0; k < 3; k++) { const s = key(t * 9 + k * 3); (at.get(s) ?? at.set(s, []).get(s)).push(t) } }
    const U = F.map((f) => f.clone().normalize()), N = [], co = Math.cos(crease), idx = [], p = [], seen = new Map()
    for (let t = 0; t < c; t++) { if (F[t].lengthSq() < 1e-18) continue; for (let k = 0; k < 3; k++) { const s = key(t * 9 + k * 3); a.set(0, 0, 0); for (const o of at.get(s)) if (U[o].dot(U[t]) > co) a.add(F[o]); a.normalize(); const id = `${s}|${Math.round(a.x * 200)},${Math.round(a.y * 200)},${Math.round(a.z * 200)}`; let r = seen.get(id); if (r === undefined) { r = p.length / 3; seen.set(id, r); p.push(P[t * 9 + k * 3], P[t * 9 + k * 3 + 1], P[t * 9 + k * 3 + 2]); N.push(a.x, a.y, a.z) } idx.push(r) } }
    return new Mesh(p, N, idx)
  }
  const n = g.attributes.position.count; return new Mesh([...g.attributes.position.array], [...g.attributes.normal.array], g.index ? [...g.index.array] : Array.from({ length: n }, (_, k) => k))
}
/** Skins the solid f < 0 inside the box lo..hi with cells of size h; each point sits exactly on the surface, with its true normal. */
export function skin(f, lo, hi, h, { iso = 0, eps = 0.0025 } = {}) {
  const n = lo.map((v, a) => Math.ceil((hi[a] - v) / h) + 1), [X, Y, Z] = n, D = new Float32Array(X * Y * Z), B = 4, r = h * B * 0.9
  for (let k = 0; k < Z; k += B) for (let j = 0; j < Y; j += B) for (let i = 0; i < X; i += B) {
    const c = f(lo[0] + (i + 1.5) * h, lo[1] + (j + 1.5) * h, lo[2] + (k + 1.5) * h) - iso, far = Math.abs(c) > r * 1.9
    for (let c3 = k; c3 < Math.min(Z, k + B); c3++) for (let b = j; b < Math.min(Y, j + B); b++) for (let a = i; a < Math.min(X, i + B); a++) D[a + X * (b + Y * c3)] = far ? c : f(lo[0] + a * h, lo[1] + b * h, lo[2] + c3 * h) - iso
  }
  const V = new Int32Array(D.length).fill(-1), p = [], q = []
  const E12 = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], d = new Float64Array(8)
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    let m = 0; const b = i + X * (j + Y * k); for (let c = 0; c < 8; c++) { d[c] = D[b + (c & 1) + X * (((c >> 1) & 1) + Y * (c >> 2))]; if (d[c] < 0) m |= 1 << c } if (!m || m === 255) continue
    let x = 0, y = 0, z = 0, w = 0; for (const [a, c] of E12) { if (((m >> a) & 1) === ((m >> c) & 1)) continue; const t = d[a] / (d[a] - d[c]); x += (a & 1) + ((c & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((c >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((c >> 2) - (a >> 2)) * t; w++ }
    V[b] = p.length / 3; p.push(lo[0] + (i + x / w) * h, lo[1] + (j + y / w) * h, lo[2] + (k + z / w) * h)
  }
  const at = (i, j, k) => V[i + X * (j + Y * k)], val = (i, j, k) => D[i + X * (j + Y * k)]
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) { const s = val(i, j, k) < 0
    if (s !== val(i + 1, j, k) < 0) { const Q = [at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k)]; q.push(s ? Q : Q.reverse()) }
    if (s !== val(i, j + 1, k) < 0) { const Q = [at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1)]; q.push(s ? Q : Q.reverse()) }
    if (s !== val(i, j, k + 1) < 0) { const Q = [at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k)]; q.push(s ? Q : Q.reverse()) } }
  const N = new Array(p.length), G = (x, y, z, e) => [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]
  for (let c = 0; c < p.length; c += 3) {
    const o = [p[c], p[c + 1], p[c + 2]]; for (let t = 0; t < 3; t++) { const v = f(p[c], p[c + 1], p[c + 2]) - iso; if (Math.abs(v) < 1e-6) break; const g = G(p[c], p[c + 1], p[c + 2], 0.001), l2 = (g[0] ** 2 + g[1] ** 2 + g[2] ** 2) / 4e-6 || 1; for (let a = 0; a < 3; a++) p[c + a] -= (v * g[a]) / 0.002 / l2 }
    if (Math.hypot(p[c] - o[0], p[c + 1] - o[1], p[c + 2] - o[2]) > h * 1.2) for (let a = 0; a < 3; a++) p[c + a] = o[a]
    const g = G(p[c], p[c + 1], p[c + 2], eps), l = Math.hypot(...g) || 1; for (let a = 0; a < 3; a++) N[c + a] = g[a] / l
  }
  const i = []; const dd = (a, b) => (p[a * 3] - p[b * 3]) ** 2 + (p[a * 3 + 1] - p[b * 3 + 1]) ** 2 + (p[a * 3 + 2] - p[b * 3 + 2]) ** 2
  for (const [a, b, c, e] of q) { if (a < 0 || b < 0 || c < 0 || e < 0) continue; if (dd(a, c) <= dd(b, e)) i.push(a, b, c, a, c, e); else i.push(a, b, e, b, c, e) }
  return new Mesh(p, N, i)
}
// ---------- ready-made shapes ----------
const G = THREE
export const boxM = (w, h, d, r = 0, seg = 2) => { if (!r) return fromGeo(new G.BoxGeometry(w, h, d)); const k = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4), g = new G.BoxGeometry(1, 1, 1, seg * 2 + 1, seg * 2 + 1, seg * 2 + 1).toNonIndexed(), P = g.attributes.position, N = new Float32Array(P.count * 3), H = [w / 2 - k, h / 2 - k, d / 2 - k], v = new G.Vector3(), c = new G.Vector3()
  const map = (t) => { const s = Math.round((t + 0.5) * (seg * 2 + 1)); return s <= seg ? -1 + (s / seg) * 1 : 1 - ((seg * 2 + 1 - s) / seg) * 1 } // -1..0 left round, 0..1 right round
  for (let i = 0; i < P.count; i++) { const e = [P.getX(i), P.getY(i), P.getZ(i)], s = e.map((t) => Math.round((t + 0.5) * (seg * 2 + 1))), core = s.map((q) => (q <= seg ? -1 : 1)); v.set(...s.map((q, a) => (q <= seg ? -(seg - q) / seg : (q - seg - 1) / seg))); const m = Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) || 1; v.set(Math.tan((v.x * Math.PI) / 4), Math.tan((v.y * Math.PI) / 4), Math.tan((v.z * Math.PI) / 4)).normalize(); c.set(core[0] * H[0], core[1] * H[1], core[2] * H[2]); P.setXYZ(i, c.x + v.x * k, c.y + v.y * k, c.z + v.z * k); v.toArray(N, i * 3) }
  g.setAttribute('normal', new G.BufferAttribute(N, 3)); const o = fromGeo(g), w2 = new Mesh(), seen = new Map(); for (const i of o.i) { const s = [...o.p.slice(i * 3, i * 3 + 3), ...o.n.slice(i * 3, i * 3 + 3)].map((e) => Math.round(e * 1e5)).join(); let r2 = seen.get(s); if (r2 === undefined) { r2 = w2.p.length / 3; seen.set(s, r2); w2.p.push(...o.p.slice(i * 3, i * 3 + 3)); w2.n.push(...o.n.slice(i * 3, i * 3 + 3)) } w2.i.push(r2) }
  const j = []; for (let t = 0; t < w2.i.length; t += 3) { const [a, b, e] = w2.i.slice(t, t + 3); const A = w2.p.slice(a * 3, a * 3 + 3), B = w2.p.slice(b * 3, b * 3 + 3), C = w2.p.slice(e * 3, e * 3 + 3), u = B.map((q, z) => q - A[z]), y = C.map((q, z) => q - A[z]); if (Math.hypot(u[1] * y[2] - u[2] * y[1], u[2] * y[0] - u[0] * y[2], u[0] * y[1] - u[1] * y[0]) > 1e-9) j.push(a, b, e) } w2.i = j; return w2 }
/** Cylinder along y. */
export const cylM = (a, b, h, n = 16, cap = true) => fromGeo(new G.CylinderGeometry(a, b, h, n, 1, !cap), 0.7)
export const ballM = (r, n = 12) => fromGeo(new G.SphereGeometry(r, n, Math.ceil(n * 0.7)))
export const torusM = (R, r, a = 32, b = 8, sweep = Math.PI * 2) => fromGeo(new G.TorusGeometry(R, r, b, a, sweep))
export const latheM = (pts, n = 48, crease = 0.5) => fromGeo(new G.LatheGeometry(pts.map((p) => new G.Vector2(...p)), n), crease)
export const tubeM = (pts, r, n = 24, k = 8, closed = false) => fromGeo(new G.TubeGeometry(new G.CatmullRomCurve3(pts.map((p) => new G.Vector3(...p)), closed, 'centripetal'), n, r, k, closed))
/** Flat outline pushed d deep along z with a small bevel. */
export const plateM = (pts, d, bevel = 0, holes = []) => { const s = new G.Shape(pts.map((p) => new G.Vector2(...p))); for (const h of holes) s.holes.push(new G.Path(h.map((p) => new G.Vector2(...p)))); return fromGeo(new G.ExtrudeGeometry(s, { depth: d - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 6 }).translate(0, 0, bevel), 0.6) }

// ---------- finishes ----------
const lin = (h) => new THREE.Color(h)
/** kind: 0 plain, 1 body paint, 2 second paint, 3 head lamp glow, 4 tail glow, 5 amber glow, 6 screen glow, 7 cloth */
export const mat = (hex, rough = 0.6, metal = 0, kind = 0) => { const c = lin(hex); return { c: [c.r, c.g, c.b], rough, metal, kind } }
export const M = {
  paint: mat('#ffffff', 0.34, 0.5, 1), paint2: mat('#ffffff', 0.34, 0.5, 2), plastic: mat('#1c1d1f', 0.72), rubber: mat('#111112', 0.88), gap: mat('#050506', 0.95), gloss: mat('#0b0c0e', 0.1, 0.1), chrome: mat('#e3e6e8', 0.1, 1), satin: mat('#b9bdc0', 0.32, 1), gun: mat('#54585c', 0.3, 0.9), steel: mat('#8a8d90', 0.42, 0.9), under: mat('#151515', 0.9), cavity: mat('#0a0a0b', 0.6, 0.2),
  mirror: mat('#cfd8de', 0.04, 1), white: mat('#eef2f4', 0.3), drl: mat('#f4f8ff', 0.25, 0, 3), beam: mat('#f7f4e8', 0.12, 0.1, 3), red: mat('#8f0d12', 0.18, 0, 4), redDark: mat('#4a070b', 0.16, 0), amber: mat('#e07a14', 0.2, 0, 5), plate: mat('#ecebe4', 0.45), screen: mat('#07090c', 0.12, 0, 6),
  cloth: mat('#34353a', 0.95, 0, 7), clothLight: mat('#a99c88', 0.95, 0, 7), leather: mat('#2b2320', 0.55), dash: mat('#212226', 0.78), dashLight: mat('#9b8e7b', 0.8), headliner: mat('#a7a499', 0.96, 0, 7), carpet: mat('#1d1c1c', 1, 0, 7), wood: mat('#4b2d1a', 0.25), stitch: mat('#b8b0a0', 0.9), belt: mat('#1a1a1c', 0.85),
}
/** A vehicle in the making: pieces sorted by what moves (node) and how they are drawn (glass apart from the rest). */
export class Build {
  constructor() { this.parts = [] }
  add(mesh, m, node = 'body', o = {}) { if (Array.isArray(mesh)) mesh = Mesh.join(mesh); if (mesh?.i.length) this.parts.push({ mesh, m, node, glass: false, ...o }); return this }
  glass(mesh, node = 'body', tint = 'window') { return this.add(mesh, { window: mat('#20292c', 0.03, 0), dark: mat('#0d1113', 0.03, 0), lens: mat('#dfe8ee', 0.02, 0), red: mat('#c0161c', 0.04, 0), smoke: mat('#14181b', 0.03, 0) }[tint], node, { glass: true, alpha: { window: 0.42, dark: 0.78, lens: 0.16, red: 0.62, smoke: 0.5 }[tint] }) }
}
/** Fewer triangles, never moving the surface more than err metres. */
export function thin(m, err = 0.0008, { normals = 0.35, lock = false, target = 0 } = {}) {
  if (m.i.length < 60) return m
  const P = new Float32Array(m.p), N = new Float32Array(m.n), I = new Uint32Array(m.i)
  const [r] = S.simplifyWithAttributes(I, P, 3, N, 3, [normals * err * 30, normals * err * 30, normals * err * 30], null, Math.floor(target) * 3, err, ['ErrorAbsolute', ...(lock ? ['LockBorder'] : [])])
  const map = new Map(), o = new Mesh(); for (const k of r) { let q = map.get(k); if (q === undefined) { q = o.p.length / 3; map.set(k, q); o.p.push(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]); o.n.push(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]) } o.i.push(q) } return o
}
/** How much open sky each point sees, 0..1, against everything that is not glass (and the ground). */
export function shadeCorners(parts, { rays = 40, reach = 0.9, ground = true, extra = [] } = {}) {
  const solid = parts.filter((p) => !p.glass), P = [], I = []; for (const { mesh } of [...solid, ...extra]) { const k = P.length / 3; for (const v of mesh.p) P.push(v); for (const v of mesh.i) I.push(v + k) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(I), 1)); const bvh = new MeshBVH(g), ray = new THREE.Ray(), t = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3()
  const dirs = Array.from({ length: rays }, (_, i) => { const u = (i + 0.5) / rays, a = i * 2.399963, r = Math.sqrt(u); return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)] })
  for (const part of parts) { const { mesh } = part, ao = (part.ao = new Float32Array(mesh.p.length / 3)); mesh.each((x, y, z, a, c, d, k) => {
    n.set(a, c, d); t.set(Math.abs(a) > 0.8 ? 0 : 1, Math.abs(a) > 0.8 ? 1 : 0, 0).cross(n).normalize(); b.crossVectors(n, t); let s = 0
    for (const [u, v, w] of dirs) { ray.direction.set(t.x * u + b.x * v + n.x * w, t.y * u + b.y * v + n.y * w, t.z * u + b.z * v + n.z * w); ray.origin.set(x + a * 0.004, y + c * 0.004, z + d * 0.004); const h = bvh.raycastFirst(ray, THREE.DoubleSide); let e = 1; if (h && h.distance < reach && (h.distance > 0.012 || !part.m.kind)) e = Math.pow(h.distance / reach, 0.7) * 0.9; if (ground && ray.direction.y < -0.02) { const q = ray.origin.y / -ray.direction.y; if (q < 1.6) e = Math.min(e, 0.35 + 0.65 * Math.sqrt(q / 1.6)) } s += e }
    const v = s / dirs.length; ao[k / 3] = part.m.kind === 1 || part.m.kind === 2 ? Math.min(1, v / 0.86) : v }) }
  return { bvh }
}
/** Soft shadow the vehicle leaves on the ground around it, as a small picture. */
export function footprint(bvh, w, l, nx = 40, nz = 80, rays = 48) { const o = new Uint8Array(nx * nz), ray = new THREE.Ray(); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let s = 0; for (let k = 0; k < rays; k++) { const u = (k + 0.5) / rays, a = k * 2.399963 + i * 1.7 + j * 2.3, r = Math.sqrt(u); ray.direction.set(r * Math.cos(a), Math.sqrt(1 - u), r * Math.sin(a)); ray.origin.set(((i + 0.5) / nx - 0.5) * w, 0.002, ((j + 0.5) / nz - 0.5) * l); const h = bvh.raycastFirst(ray, THREE.DoubleSide); if (h && h.distance < 1.6) s += 1 - (h.distance / 1.6) ** 1.5 } o[i + nx * j] = Math.round((255 * s) / rays) } return { w, l, nx, nz, d: Buffer.from(o).toString('base64') } }

// ---------- packing ----------
const UNIT = 1 / 32767 * 8 // metres per step, good for +-8 m
export function pack(parts) { // one buffer per (node, glass)
  const groups = new Map(); for (const p of parts) { const k = p.node + (p.glass ? '|g' : '|o'); (groups.get(k) ?? groups.set(k, []).get(k)).push(p) }
  const out = []; for (const [k, list] of groups) {
    const n = list.reduce((s, p) => s + p.mesh.p.length / 3, 0), T = list.reduce((s, p) => s + p.mesh.i.length, 0), A = new Int16Array(n * 4), B = new Int16Array(n * 4), C = new Uint8Array(n * 4), D = new Uint8Array(n * 4), I = new Uint32Array(T); let v = 0, t = 0
    for (const { mesh, m, ao, alpha } of list) { for (const i of mesh.i) I[t++] = i + v; mesh.each((x, y, z, a, b, c, q) => { A[v * 4] = Math.round(x / UNIT); A[v * 4 + 1] = Math.round(y / UNIT); A[v * 4 + 2] = Math.round(z / UNIT); B[v * 4] = Math.round(a * 32767) & ~15; B[v * 4 + 1] = Math.round(b * 32767) & ~15; B[v * 4 + 2] = Math.round(c * 32767) & ~15; for (let e = 0; e < 3; e++) C[v * 4 + e] = Math.round(Math.sqrt(m.c[e]) * 255); C[v * 4 + 3] = Math.round((alpha ?? 1) * 255); D[v * 4] = Math.round(m.rough * 255); D[v * 4 + 1] = Math.round(m.metal * 255); D[v * 4 + 2] = m.kind * 16; D[v * 4 + 3] = Math.round((ao ? ao[q / 3] : 1) * 255); v++ }) }
    const [remap, u] = E.reorderMesh(I, true, true), mv = (src, w) => { const o = new src.constructor(u * w); for (let i = 0; i < n; i++) if (remap[i] !== 0xffffffff) for (let e = 0; e < w; e++) o[remap[i] * w + e] = src[i * w + e]; return Buffer.from(E.encodeVertexBufferLevel(new Uint8Array(o.buffer), u, w * src.BYTES_PER_ELEMENT, 2, 0)).toString('base64') }
    const [node, g] = k.split('|'); out.push({ node, glass: g === 'g', n: u, t: T, p: mv(A, 4), q: mv(B, 4), c: mv(C, 4), m: mv(D, 4), i: Buffer.from(E.encodeIndexBuffer(new Uint8Array(I.buffer), T, 4)).toString('base64') })
  }
  return out
}
export { THREE, UNIT }
