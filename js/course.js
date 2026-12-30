// The race tracks you can see: tar, kerbs and stand on the valley circuit, flags and cloth on the dune rally.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import * as Q from './road.js'
import * as T from './textures.js'
import { box, cyl, paint } from './street.js'
import { shade, verge } from './scenery.js'
import { heightAt } from './land.js'
import { rngLong, noise, clamp, smooth } from './noise.js'

const strip = (g) => { const o = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(o.attributes)) if (!['position', 'normal', 'color'].includes(a)) o.deleteAttribute(a); return o }
const loops = (t, laps) => ({ ...t, laps, surf: t.sand ? (s, l) => { const p = t.at(s, l); return heightAt(p.x, p.z) } : (s, l) => t.at(s, l).y + (Math.abs(l) > t.half ? 0 : 0.004 * noise(s * 0.7, l)) })
/** Everything you can race on, all read the same way: s metres round, l metres to the right. */
export const COURSES = [
  loops(Q.CIRCUIT, 3), loops(Q.RALLY, 3),
  { id: 'pass', name: 'Himachal Loop', sub: 'The whole mountain road, closed to traffic', half: Q.HALF, laps: 1, N: Q.N, line: Q.line, start: Q.wrap(Q.START + 25), wrap: Q.wrap, at: Q.at, nearest: Q.nearest, surf: Q.surfaceY },
]

const words = (g, t, x, y, size, color, max) => { g.font = `800 ${size}px ${T.FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(t, x, y, max) }
const checks = (g, x, y, w, h, n) => { const c = w / n; for (let j = 0; j * c < h; j++) for (let i = 0; i < n; i++) { g.fillStyle = (i + j) % 2 ? '#111' : '#f4f1e8'; g.fillRect(x + i * c, y + j * c, c + 1, c + 1) } }

export function buildCourses(R, physics, scene) {
  const rand = rngLong(404), C = Q.CIRCUIT, S = Q.RALLY, paintM = shade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide })), heaps = new Map(), o = new THREE.Object3D()
  /** Stand parts beside a track: +x is the driver's right, +z faces a driver coming towards it. */
  const stand = (t, s, l, geos, turn = 0) => { const p = t.at(s, l); o.position.set(p.x, heightAt(p.x, p.z) - 0.04, p.z); o.rotation.y = Math.atan2(-p.tx, -p.tz) + turn; o.updateMatrix(); const k = t.id + Math.floor(t.wrap(s) / 110); for (const g of [geos].flat(9)) (heaps.get(k) ?? heaps.set(k, []).get(k)).push(strip(g).applyMatrix4(o.matrix)); return { x: p.x, y: o.position.y, z: p.z, r: o.rotation.y } }
  const solid = (p, d) => physics.createCollider(d.setTranslation(p.x, p.y + (d.lift ?? 0.5), p.z).setRotation({ x: 0, y: Math.sin(p.r / 2), z: 0, w: Math.cos(p.r / 2) }).setFriction(0.1))
  const sheet = (w, h, res, draw) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: T.canvas(Math.round(w * res), Math.round(h * res), draw), roughness: 0.7, side: THREE.DoubleSide }))
  const hang = (t, s, l, y, m, turn = 0) => { const p = t.at(s, l); m.position.set(p.x, y, p.z); m.rotation.y = Math.atan2(-p.tx, -p.tz) + turn; m.castShadow = true; scene.add(m) }

  // ---------- tar ----------
  {
    const L = [-8.9, -7.4, -6.3, -5.5, -2.75, 0, 2.75, 5.5, 6.3, 7.4, 8.9], W = L.length, asphalt = T.canvas(512, 512, (g, w, h) => { g.fillStyle = '#4b4b4d'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { const v = 58 + rand() * 40; g.fillStyle = `rgba(${v},${v},${v + 2},.5)`; g.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2) } for (const x of [0.24, 0.31, 0.62, 0.7]) { const q = g.createLinearGradient((x - 0.05) * w, 0, (x + 0.05) * w, 0); q.addColorStop(0, 'rgba(18,18,20,0)'); q.addColorStop(0.5, 'rgba(18,18,20,.3)'); q.addColorStop(1, 'rgba(18,18,20,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h) } }, { repeat: true })
    const mat = verge(new THREE.MeshStandardMaterial({ map: asphalt, vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }))
    const allP = [], allI = []
    for (let a = 0; a < C.N; a += 80) {
      const n = Math.min(80, C.N - a), p = [], uv = [], col = [], id = []
      for (let r = 0; r <= n; r++) L.forEach((l, c) => {
        const q = C.at(a + r, l), e = Math.abs(l); let y = q.y; if (e > 6.4) { const g = heightAt(q.x, q.z); y = e > 8 ? g - 0.14 : Math.max(y - 0.04, g + 0.03) }
        p.push(q.x, y, q.z); uv.push(0.5 + l / 11.4, (a + r) / 8); const d = e > 6.4 ? [1.75, 1.35, 0.92] : e > 6 ? [1.5, 1.2, 0.9] : [1, 1, 1], v = 1 + 0.12 * noise((a + r) * 0.3, l); col.push(...d.map((x) => x * v)); if (r < n && c < W - 1) { const k = r * W + c; id.push(k, k + W, k + 1, k + 1, k + W, k + W + 1) } })
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(id); g.computeVertexNormals()
      if (g.attributes.normal.getY(W * 3 + 5) < 0) { for (let i = 0; i < id.length; i += 3) [id[i], id[i + 1]] = [id[i + 1], id[i]]; g.setIndex(id); g.computeVertexNormals() }
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m); const base = allP.length / 3; for (const v of p) allP.push(v); for (const i of id) allI.push(i + base)
    }
    physics.createCollider(R.ColliderDesc.trimesh(new Float32Array(allP), new Uint32Array(allI), R.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(0.5))
  }
  /** Flat paint laid on a track: from s to s + ds, from l to l + dl. */
  const lay = (t, s, ds, l, dl, color, lift = 0.02) => { const n = Math.max(1, Math.ceil(ds / 1.5)), P = []; for (let i = 0; i < n; i++) { const q = [[s + (ds * i) / n, l], [s + (ds * (i + 1)) / n, l], [s + (ds * i) / n, l + dl], [s + (ds * (i + 1)) / n, l + dl]].map(([a, b]) => { const p = t.at(a, b); return [p.x, p.y + lift, p.z] }); P.push(...q[0], ...q[2], ...q[1], ...q[1], ...q[2], ...q[3]) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); const N = g.attributes.normal; for (let i = 0; i < N.count; i++) N.setXYZ(i, 0, 1, 0); return paint(g, color) }
  {
    const flat = []
    for (const side of [-1, 1]) for (let s = 0; s < C.N; s += 2) { // kerbs where the road bends, a white line everywhere
      flat.push(lay(C, s, 2.05, side * 5.32 - 0.07, 0.14, '#e9e6dc')); const k = Math.max(...[-10, 0, 10].map((d) => Math.abs(C.at(s + d).k))); if (k > 0.014) flat.push(lay(C, s, 2, side * 5.95 - 0.42, 0.84, (s / 2) % 2 ? '#c5251d' : '#ece8dc', 0.035)) }
    for (let j = 0; j < 3; j++) for (let i = 0; i < 16; i++) flat.push(lay(C, C.start + j * 0.55, 0.55, -5.4 + i * 0.675, 0.675, (i + j) % 2 ? '#141414' : '#f2efe6', 0.028))
    for (let i = 0; i < 8; i++) { const s = C.start - 7 - i * 5.5, l = i % 2 ? 2.4 : -2.4; flat.push(lay(C, s + 2.4, 0.14, l - 1.15, 2.3, '#ece8dc'), lay(C, s + 1, 1.5, l - 1.15, 0.12, '#ece8dc'), lay(C, s + 1, 1.5, l + 1.03, 0.12, '#ece8dc')) }
    const m = new THREE.Mesh(mergeGeometries(flat.map(strip)), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })); m.receiveShadow = true; scene.add(m)
    const pass = COURSES[2], line = []; for (let j = 0; j < 2; j++) for (let i = 0; i < 14; i++) { const p = []; const g = lay({ at: (s, l) => ({ ...Q.at(s, l), y: Q.surfaceY(s, l) }) }, pass.start + j * 0.5, 0.5, -3.6 + i * 0.514, 0.514, (i + j) % 2 ? '#141414' : '#f2efe6', 0.02); line.push(g) }
    const lm = new THREE.Mesh(mergeGeometries(line.map(strip)), m.material); lm.receiveShadow = true; scene.add(lm)
  }

  // ---------- tarred links to the mountain road, with a board at each turning ----------
  const joins = (s, l = 0) => { const p = C.at(s, l); return Q.SPURS.some((k) => Math.hypot(p.x - (k.x + k.dx * k.b), p.z - (k.z + k.dz * k.b)) < 9) || (Q.trail(p.x, p.z)?.d ?? 99) < 4.5 }
  {
    const P = [], UV = [], white = [], quad = (k, t0, t1, a, b, lift, out, uv) => { const v = [[t0, a], [t1, a], [t0, b], [t1, b]].map(([t, l]) => { const x = k.x + k.dx * t - k.dz * l, z = k.z + k.dz * t + k.dx * l; return [x, heightAt(x, z) + lift, z, 0.5 + l / 8, t / 8] }); for (const i of [0, 2, 1, 1, 2, 3]) { out.push(...v[i].slice(0, 3)); uv?.push(v[i][3], v[i][4]) } }
    for (const k of Q.SPURS) for (let t = k.a - 0.8; t < k.b + 0.6; t += 0.75) { const e = Math.min(t + 0.76, k.b + 0.6); for (let l = -3; l < 3; l += 0.75) quad(k, t, e, l, l + 0.75, 0.05, P, UV); for (const l of [-2.95, 2.83]) quad(k, t, e, l, l + 0.12, 0.065, white) }
    const geo = (p, uv) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); return g }, bias = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide }
    const tar = T.canvas(256, 256, (g, w, h) => { g.fillStyle = '#4b4b4d'; g.fillRect(0, 0, w, h); for (let i = 0; i < 3000; i++) { const v = 58 + rand() * 40; g.fillStyle = `rgba(${v},${v},${v + 2},.5)`; g.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2) } }, { repeat: true })
    for (const m of [new THREE.Mesh(geo(P, UV), new THREE.MeshStandardMaterial({ map: tar, roughness: 0.92, ...bias })), new THREE.Mesh(geo(white), new THREE.MeshStandardMaterial({ color: '#e9e6dc', roughness: 0.8, ...bias, polygonOffsetFactor: -4 }))]) { m.receiveShadow = true; scene.add(m) }
    const board = (g, w, h) => { g.fillStyle = '#c5251d'; g.fillRect(0, 0, w, h); checks(g, 0, 0, w, h * 0.2, 16); checks(g, 0, h * 0.8, w, h * 0.2, 16); words(g, 'रेस सर्किट', w / 2, h * 0.38, h * 0.24, '#f3c119', w * 0.9); words(g, 'RACE CIRCUIT', w / 2, h * 0.63, h * 0.23, '#fdfcf6', w * 0.9) }
    for (const k of Q.SPURS) for (const f of [-1, 1]) { // two boards at each turning, one for each way you may come along the road
      const t = 8.6, l = f * 5.6, x = k.x + k.dx * t - k.dz * l, z = k.z + k.dz * t + k.dx * l, y = heightAt(x, z), q = Q.nearest(x, z, 40), road = Q.line[q.i], to = Math.sign(road.tx * -k.dz + road.tz * k.dx) * f, r = Math.atan2(road.tx * to - k.dx * 0.55, road.tz * to - k.dz * 0.55), m = sheet(3.4, 1.7, 90, board)
      m.position.set(x, y + 2.35, z); m.rotation.y = r; m.castShadow = true; scene.add(m); o.position.set(x, y - 0.1, z); o.rotation.y = r; o.updateMatrix(); (heaps.get('signs') ?? heaps.set('signs', []).get('signs')).push(...[-1.4, 1.4].map((a) => strip(box(0.1, 3.3, 0.1, '#5b5852', a, 1.6, -0.06)).applyMatrix4(o.matrix))); for (const a of [-1.4, 1.4]) physics.createCollider(R.ColliderDesc.cylinder(1.6, 0.08).setTranslation(x + Math.cos(r) * a, y + 1.5, z - Math.sin(r) * a).setFriction(0.1))
    }
  }

  // ---------- start gate, stand, tyres and boards ----------
  {
    const s0 = C.start, y0 = C.at(s0).y
    for (const k of [-1, 1]) solid(stand(C, s0, k * 7.2, [box(0.34, 5.6, 0.34, '#2a2c30', 0, 2.8, 0), box(0.9, 0.5, 0.9, '#d9d5c9', 0, 0.25, 0), [0, 1, 2, 3].map((i) => box(0.36, 0.5, 0.36, i % 2 ? '#f2efe6' : '#c5251d', 0, 0.8 + i * 0.5, 0))]), Object.assign(R.ColliderDesc.cylinder(2.8, 0.45), { lift: 2.8 }))
    hang(C, s0, 0, y0 + 5.05, new THREE.Mesh(paint(new THREE.BoxGeometry(14.7, 1.5, 0.3), '#1d1f23'), paintM))
    const banner = () => sheet(14.2, 1.3, 80, (g, w, h) => { g.fillStyle = '#0a6a3c'; g.fillRect(0, 0, w, h); checks(g, 0, 0, h * 0.8, h, 4); checks(g, w - h * 0.8, 0, h * 0.8, h, 4); words(g, 'पहाड़ी सर्किट', w * 0.3, h * 0.55, h * 0.56, '#f3c119', w * 0.32); words(g, 'PAHADI CIRCUIT', w * 0.66, h * 0.55, h * 0.56, '#fdfcf6', w * 0.42) })
    { const p = C.at(s0 - 0.17), b = banner(); hang(C, s0 - 0.17, 0, y0 + 5.05, b); const c = banner(); hang(C, s0 + 0.17, 0, y0 + 5.05, c, Math.PI) }
    // a small stand on the straight, with a crowd in woollens
    const crowd = [], W = ['#b8471f', '#1f5c7a', '#6a7f2c', '#7a2f5c', '#c08a1e', '#a3323a', '#e7dfcc', '#4a4f8a'], pick = () => W[Math.floor(rand() * W.length)]
    for (let r = 0; r < 4; r++) { crowd.push(box(22, 0.5 + r * 0.5, 0.95, r % 2 ? '#8f8a7e' : '#a29c8e', 0, 0.25 + r * 0.25, -r * 0.95)); for (let i = 0; i < 20; i++) if (rand() < 0.72) { const x = -10.4 + i * 1.09 + rand() * 0.2, y = 0.5 + r * 0.5, z = -r * 0.95, c = pick(); crowd.push(box(0.44, 0.55, 0.3, c, x, y + 0.42, z - 0.1), box(0.4, 0.2, 0.5, '#2c3a52', x, y + 0.12, z + 0.1), paint(new THREE.IcosahedronGeometry(0.13, 1).translate(x, y + 0.83, z - 0.08), '#a9714c'), cyl(0.12, 0.135, 0.1, 8, rand() < 0.5 ? '#8d8a84' : pick(), x, y + 0.94, z - 0.09)) } }
    for (const x of [-10.8, -3.6, 3.6, 10.8]) crowd.push(box(0.12, 4.6, 0.12, '#5b5852', x, 2.3, -3.6)); crowd.push(box(23, 0.1, 4.6, '#a8412f', 0, 4.65, -1.7, 0, 0.09))
    solid(stand(C, s0 - 14, -13.5, crowd, Math.PI / 2), Object.assign(R.ColliderDesc.cuboid(11, 1.2, 2).setSensor(false), { lift: 1.2 }))
    // tyre walls on the outside of every bend
    const tyre = (x, y, z, c) => paint(new THREE.TorusGeometry(0.3, 0.13, 5, 10).rotateX(Math.PI / 2).translate(x, y, z), c)
    for (let s = 0; s < C.N; s += 3.2) { const k = C.at(s).k; if (Math.abs(k) < 0.02 || joins(s, -Math.sign(k) * 11.6) || joins(s)) continue; const l = -Math.sign(k) * 11.6, c = Math.floor(s / 3.2) % 2 ? '#c5251d' : '#e4e0d4'; solid(stand(C, s, l, [-0.45, 0.45].map((z) => [0, 1, 2].map((i) => tyre(0, 0.13 + i * 0.25, z, i === 1 ? c : '#1c1b1a')))), Object.assign(R.ColliderDesc.cylinder(0.5, 0.62), { lift: 0.45 })) }
    // boards for firms that don't exist
    const ads = [['देवदार टायर', 'DEODAR TYRES', '#1f4f7a', '#fdfcf6'], ['पहाड़ी चाय', 'PAHADI CHAI', '#b8471f', '#fdf0cf'], ['बुरांश सोडा', 'BURANSH SODA', '#a3225a', '#fdfcf6'], ['धौलाधार ऊन', 'DHAULADHAR WOOL', '#e9c24a', '#1a1a17']]
    ;[[14, 10.2], [34, 10.2], [54, 10.2], [118, -11], [214, -11], [300, 11], [388, -11.4], [470, -11.4], [566, -11]].forEach(([ds, l], i) => { const s = s0 - 40 + ds, a = ads[i % 4], y = heightAt(C.at(s, l).x, C.at(s, l).z), side = l > 0 ? 1 : -1, m = sheet(4.6, 1.1, 90, (g, w, h) => { g.fillStyle = a[2]; g.fillRect(0, 0, w, h); words(g, a[0], w / 2, h * 0.36, h * 0.44, a[3], w * 0.9); words(g, a[1], w / 2, h * 0.77, h * 0.24, a[3], w * 0.9) }); if (Math.abs(C.at(s).k) > 0.012 || joins(s, l) || joins(s)) return; hang(C, s, l, y + 0.85, m, -side * Math.PI / 2); solid(stand(C, s, l, [-2, 2].map((z) => box(0.09, 1.3, 0.09, '#5b5852', side * 0.08, 0.65, z))), Object.assign(R.ColliderDesc.cuboid(0.12, 0.7, 2.3), { lift: 0.7 })) })
  }

  // ---------- dune rally: bamboo and cloth ----------
  {
    const flag = (c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 2.5, 0, 0, 1.75, 0, 0.95, 2.1, 0.12], 3)); g.computeVertexNormals(); return [cyl(0.03, 0.04, 2.6, 6, '#c9a35c', 0, 1.3, 0), paint(g, c)] }
    for (let s = 0; s < S.N; s += 15) for (const k of [-1, 1]) stand(S, s, k * (S.half + 1), flag(k < 0 ? '#e2541b' : '#1f6fae'), k < 0 ? Math.PI : 0)
    for (const k of [-1, 1]) solid(stand(S, S.start, k * 8, [-0.35, 0.35].map((z) => cyl(0.07, 0.09, 5.4, 8, '#c9a35c', 0, 2.7, z)).concat([0.9, 1.8, 2.7, 3.6].map((y) => box(0.06, 0.06, 0.8, '#8f6b34', 0, y, 0)))), Object.assign(R.ColliderDesc.cylinder(2.7, 0.4), { lift: 2.7 }))
    const y = S.at(S.start).y + 4.7; for (const f of [0, Math.PI]) hang(S, S.start + (f ? 0.03 : -0.03), 0, y, sheet(15.8, 1.25, 70, (g, w, h) => { g.fillStyle = '#c4551c'; g.fillRect(0, 0, w, h); g.fillStyle = '#7a2a12'; for (let i = 0; i < 40; i++) { g.beginPath(); g.moveTo((i / 40) * w, h); g.lineTo(((i + 0.5) / 40) * w, h * 0.8); g.lineTo(((i + 1) / 40) * w, h); g.fill() } words(g, 'रेत रैली', w * 0.27, h * 0.44, h * 0.56, '#fdf0cf', w * 0.3); words(g, 'DUNE RALLY', w * 0.67, h * 0.44, h * 0.56, '#fdf0cf', w * 0.42) }), f)
    for (let s = 8; s < S.N; s += 24) { const k = S.at(s).k; if (Math.abs(k) < 0.022) continue; const l = -Math.sign(k) * (S.half + 4), p = S.at(s - 6, l), m = sheet(1.7, 0.9, 90, (g, w, h) => { g.fillStyle = '#f3c119'; g.fillRect(0, 0, w, h); g.fillStyle = '#16140f'; for (let i = 0; i < 3; i++) { const x = w * (0.2 + i * 0.27), d = Math.sign(k) * h * 0.26; g.beginPath(); g.moveTo(x - d, h * 0.15); g.lineTo(x + d * 0.4, h * 0.15); g.lineTo(x + d * 1.4, h * 0.5); g.lineTo(x + d * 0.4, h * 0.85); g.lineTo(x - d, h * 0.85); g.lineTo(x, h * 0.5); g.fill() } }); hang(S, s - 6, l, heightAt(p.x, p.z) + 1.25, m); stand(S, s - 6, l, [-0.7, 0.7].map((x) => box(0.07, 1.3, 0.05, '#8f6b34', x, 0.65, -0.05))) }
  }
  for (const l of heaps.values()) { const m = new THREE.Mesh(mergeGeometries(l), paintM); m.castShadow = m.receiveShadow = true; scene.add(m) }

  // ---------- the next gate, shown only while you race ----------
  const glow = new THREE.MeshBasicMaterial({ color: '#ffd02e', transparent: true, opacity: 0.8, fog: false, depthWrite: false }), gate = new THREE.Group(), posts = [-1, 1].map((k) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 4, 8).translate(0, 2, 0), glow); gate.add(m); return m }), arrow = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1, 4).rotateX(Math.PI), glow); gate.add(arrow); gate.visible = false; scene.add(gate)
  return {
    gate(course, s, t) { gate.visible = !!course; if (!course) return; const p = course.at(s), a = Math.atan2(p.tx, p.tz); gate.position.set(p.x, course.surf(s, 0), p.z); gate.rotation.y = a; posts.forEach((m, i) => { m.position.x = (i ? 1 : -1) * (course.half + 0.4); m.position.y = course.surf(s, -m.position.x) - gate.position.y - 0.3 }); arrow.position.y = 4.6 + Math.sin(t * 4) * 0.25; arrow.rotation.y = t * 2 },
  }
}
