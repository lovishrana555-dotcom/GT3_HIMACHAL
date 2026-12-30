import fs from 'node:fs'
import { buildCar, wheel } from './car.mjs'
import { CARS } from './cars.mjs'
import { shadeCorners, footprint, pack, Mesh, thin, M, THREE, cylM, mat } from './lib.mjs'
import { MeshBVH } from 'three-mesh-bvh'
fs.mkdirSync('./out', { recursive: true })
/** Lighter versions for the distance: drops every face nobody outside can see, thins the rest, and keeps the corner shading. */
const DIRS = Array.from({ length: 90 }, (_, i) => { const y = 1 - (i + 0.5) / 90 * 1.35, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.399963; return new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a)) })
function seen(parts, extra, through) {
  const P = [], I = []; for (const q of [...parts.filter((p) => !(through && p.glass)), ...extra]) { const k = P.length / 3; for (const v of q.mesh.p) P.push(v); for (const v of q.mesh.i) I.push(v + k) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(I), 1)); const bvh = new MeshBVH(g), ray = new THREE.Ray()
  return parts.map((p) => { const { mesh: m } = p, o = new Mesh(m.p, m.n, []); for (let t = 0; t < m.i.length; t += 3) { const [a, b, c] = [m.i[t], m.i[t + 1], m.i[t + 2]], q = (e) => (m.p[a * 3 + e] + m.p[b * 3 + e] + m.p[c * 3 + e]) / 3, nn = [0, 1, 2].map((e) => m.n[a * 3 + e] + m.n[b * 3 + e] + m.n[c * 3 + e]); let ok = false
    for (const d of DIRS) { if (d.x * nn[0] + d.y * nn[1] + d.z * nn[2] <= 0) continue; ray.origin.set(q(0) + d.x * 0.006, q(1) + d.y * 0.006, q(2) + d.z * 0.006); ray.direction.copy(d); if (!bvh.raycastFirst(ray, THREE.DoubleSide)) { ok = true; break } } if (ok) o.i.push(a, b, c) }
    return { ...p, mesh: o } }).filter((p) => p.mesh.i.length)
}
const area = (m) => { let s = 0; const v = (i) => new THREE.Vector3(m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]); for (let t = 0; t < m.i.length; t += 3) { const a = v(m.i[t]); s += v(m.i[t + 1]).sub(a).cross(v(m.i[t + 2]).sub(a)).length() / 2 } return s }
const carry = (from, to) => { const k = new Map(); from.mesh.each((x, y, z, a, b, c, q) => k.set(x + ',' + y + ',' + z, from.ao?.[q / 3] ?? 1)); const ao = new Float32Array(to.p.length / 3); to.each((x, y, z, a, b, c, q) => { ao[q / 3] = k.get(x + ',' + y + ',' + z) ?? 1 }); return ao }
function lighter(parts, err, small, normals = 0.12) { return parts.map((p) => { const mesh = thin(p.mesh, err, { normals }); return { ...p, mesh, ao: carry(p, mesh) } }).filter((p) => p.mesh.i.length && area(p.mesh) > small) }
export function bake(id, fast = process.argv.includes('--fast')) {
  const s = CARS[id], t0 = Date.now(), b = s.make ? s.make() : buildCar(s), t1 = Date.now()
  const w = s.wheel ? wheel(s.wheel) : [], extra = []; if (s.wheel) for (const [x, z] of b.wheels ?? [[1, 0], [-1, 0], [1, 1], [-1, 1]].map(([x, r]) => [x * s.track, r ? b.spec.zr : b.spec.zf])) for (const p of w) extra.push({ mesh: (x < 0 ? p.mesh.rot(0, Math.PI, 0) : p.mesh).move(x, s.R, z) })
  const st = b.steer, parts = b.parts.map((p) => p); const steer = parts.filter((p) => p.node === 'steer'); for (const p of steer) { p.keep = p.mesh; p.mesh = p.mesh.rot(st.tilt, 0, 0).move(...st.at) }
  const { bvh } = shadeCorners(parts, { rays: fast ? 12 : 48, extra }); for (const p of steer) p.mesh = p.keep
  if (w.length) shadeCorners(w, { rays: fast ? 12 : 32, ground: false, reach: 0.4 })
  const flat = parts.map((p) => (p.node === 'steer' ? { ...p, mesh: p.mesh.rot(st.tilt, 0, 0).move(...st.at) } : p)).map((p) => ({ ...p, node: 'body' })), rolling = extra.map((e, i) => ({ ...w[i % (w.length || 1)], mesh: e.mesh, node: 'body' }))
  const mid = lighter(seen(flat, rolling, true), 0.0095, 0.005, 0.1), midW = lighter(w, 0.012, 0.0006, 0.03)
  const spots = b.wheels ?? [[1, 0], [-1, 0], [1, 1], [-1, 1]].map(([x, r]) => [x * s.track, r ? b.spec.zr : b.spec.zf]), W = s.wheel, disc = spots.flatMap(([x, z]) => [{ mesh: cylM(W.R, W.R, W.w, 14).rot(0, 0, Math.PI / 2).move(x, W.R, z), m: M.rubber, node: 'body' }, { mesh: cylM(W.rim * 0.92, W.rim * 0.92, W.w + 0.02, 10).rot(0, 0, Math.PI / 2).move(x, W.R, z), m: mat(W.face ?? '#b9bcbe', 0.4, 0.5), node: 'body' }])
  for (const d of disc) d.ao = new Float32Array(d.mesh.p.length / 3).fill(0.6)
  const far = [...lighter(seen(flat, rolling, false), 0.045, 0.03, 0.03), ...disc].map((p) => (p.glass ? { ...p, glass: false, m: { ...M.gloss, c: [0.012, 0.016, 0.02], rough: 0.08, metal: 0.1, kind: 0 } } : p))
  const tri = (l) => l.reduce((a, p) => a + p.mesh.tris, 0), out = { id, name: s.name, kind: s.kind, spec: { ...b.spec, face: undefined }, steer: b.steer, cluster: b.cluster, plates: b.plates, wheels: b.wheels, panels: b.panels, hinge: b.hinge, seat: b.seat, floor: b.floor, pedal: b.pedal, open: b.open, heavy: s.heavy, foot: footprint(bvh, 3, Math.ceil((b.spec.ZF - (b.rear ?? b.spec.ZR)) + 1), 32, 72, fast ? 16 : 48), parts: pack(parts), wheel: pack(w) }, info = Object.fromEntries(Object.entries(out).filter(([k]) => !['parts', 'wheel'].includes(k))), lite = { ...info, mid: pack(mid), midW: pack(midW), far: pack(far) }; fs.writeFileSync(`./out/${id}.lite.json`, JSON.stringify(lite)); console.log('   mid', tri(mid), 'wheel', tri(midW), 'far', tri(far), 'KB', (JSON.stringify(lite).length / 1024) | 0)
  const js = JSON.stringify(out); fs.writeFileSync(`./out/${id}.json`, js); console.log(id, 'tris', tri(parts), 'wheel', tri(w), 'KB', (js.length / 1024) | 0, 'build', t1 - t0, 'ms, all', Date.now() - t0)
  if (process.argv.includes('--why')) { const g = {}; for (const p of parts) { const k = p.node + ' ' + (p.glass ? 'glass' : Object.keys(p.m).length && JSON.stringify([p.m.c.map((v) => +v.toFixed(2)), p.m.rough, p.m.kind])); g[k] = (g[k] ?? 0) + p.mesh.tris } console.log(Object.entries(g).sort((a, b2) => b2[1] - a[1]).slice(0, 16)) }
  return out
}
const want = process.argv.slice(2).filter((a) => !a.startsWith('--')); for (const id of want[0] === 'all' ? Object.keys(CARS) : want.filter(() => true).slice(0) ) { try { bake(id) } catch (e) { console.log(id, 'FAILED', e.stack.split('\n').slice(0, 4).join(' | ')) } }
if (0) for (const id of process.argv.slice(2).filter((a) => !a.startsWith('--'))) bake(id)
