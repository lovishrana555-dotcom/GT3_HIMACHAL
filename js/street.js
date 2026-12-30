// The road itself and everything people have put beside it.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import * as Q from './road.js'
import * as T from './textures.js'
import { roadMesh } from './roadmesh.js'
import { heightAt, slopeAt } from './land.js'
import { shade, verge, BUMP } from './scenery.js'
import { RAIN_GLSL, rainUniforms } from './weather.js'
import { rng, clamp, smooth } from './noise.js'

const yawQ = (a) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) })
export const paint = (geo, color) => { const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g }
const put = (g, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) => g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z)
export const box = (w, h, d, c, ...p) => paint(put(new THREE.BoxGeometry(w, h, d), ...p), c)
export const cyl = (a, b, h, n, c, ...p) => paint(put(new THREE.CylinderGeometry(a, b, h, n), ...p), c)
const tiled = (w, h, d, size, ...p) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), P = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; for (let i = 0; i < P.count; i++) { const ax = Math.abs(n.getX(i)) > 0.5, ay = Math.abs(n.getY(i)) > 0.5; u.setXY(i, (ax ? P.getZ(i) : P.getX(i)) / size, (ay ? P.getZ(i) : P.getY(i)) / size) } return paint(put(g, ...p), '#fff') }
/** Gable roof along x: width w, depth d, rise h, slightly thick. */
const gable = (w, d, h, size, y, z = 0) => { const a = Math.atan2(h, d / 2), s = Math.hypot(h, d / 2) + 0.35; return [-1, 1].map((k) => tiled(w, 0.12, s, size, 0, y + h / 2 - 0.06, z + (k * d) / 4 + k * 0.08, 0, k * a)) }

export function buildStreet(R, physics, scene, land) {
  const knock = [], smoke = [], nearTrail = (x, z, r) => (Q.trail(x, z)?.d ?? 99) < r
  const rand = rng(2024)
  const M = {
    paint: shade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 })), window: new THREE.MeshStandardMaterial({ color: '#1c262e', roughness: 0.12, metalness: 0.3, emissive: '#ffb45e', emissiveIntensity: 0 }), lamp: new THREE.MeshStandardMaterial({ color: '#f4efe0', emissive: '#ffca7a', emissiveIntensity: 0 }), metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.65 }),
    stone: shade(new THREE.MeshLambertMaterial({ map: T.stone(), vertexColors: true }), 'stone'), slate: shade(new THREE.MeshStandardMaterial({ map: T.slate(), vertexColors: true, roughness: 0.6 }), 'stone'),
    tinBlue: shade(new THREE.MeshStandardMaterial({ map: T.tin('#3f77a8', 1), vertexColors: true, roughness: 0.5 })), tinRed: new THREE.MeshStandardMaterial({ map: T.tin('#a8412f', 2), vertexColors: true, roughness: 0.5 }), tinGreen: new THREE.MeshStandardMaterial({ map: T.tin('#4a8160', 3), vertexColors: true, roughness: 0.5 }),
  }
  const heaps = new Map()
  const add = (mat, s, geos, obj) => { obj?.updateMatrix(); const k = mat + '|' + Math.floor(Q.wrap(s) / 150); const l = heaps.get(k) ?? heaps.set(k, []).get(k); for (let g of [geos].flat(9)) { g = g.index ? g.toNonIndexed() : g; if (obj) g.applyMatrix4(obj.matrix); if (!g.attributes.color) paint(g, '#fff'); for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) g.deleteAttribute(a); l.push(g) } }
  /** Stand something beside the road: local +x is right, +z faces a driver travelling forwards. */
  const spot = (s, l, y = null, turn = 0) => { const p = Q.at(s, l), o = new THREE.Object3D(); o.position.set(p.x, y ?? (Math.abs(l) < 6.2 ? Q.surfaceY(s, l) - 0.1 : p.y - 0.25), p.z); o.rotation.y = Math.atan2(-p.tx, -p.tz) + turn; return o }
  const solid = (o, hx, hy, hz, dx = 0, dy = hy, dz = 0) => { const v = new THREE.Vector3(dx, dy, dz).applyEuler(o.rotation).add(o.position), q = new THREE.Quaternion().setFromEuler(o.rotation); physics.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(v.x, v.y, v.z).setRotation(q).setFriction(0.3)) }
  const drop = (s, side) => { const a = Q.at(s, 0), b = Q.at(s, side * 14); return a.y - Q.ground(b.x, b.z) }
  const uphill = (s) => (drop(s, 1) < drop(s, -1) ? 1 : -1)

  // ---------- tar, gravel, bridge deck ----------
  {
    const std = (map, o, tarred = true) => verge(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.93, side: THREE.DoubleSide, ...o }), tarred)
    const mats = { good: std(T.asphalt(1, false, 21)), worn: std(T.asphalt(0.4, false, 22)), broken: std(T.asphalt(0, true, 23)), gravel: std(T.gravel(), { roughness: 1 }, false), bridge: std(T.deck(), { roughness: 0.7 }, false) }
    for (const c of roadMesh()) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(c.position, 3)); g.setAttribute('uv', new THREE.BufferAttribute(c.uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(c.color, 3)); g.setIndex(new THREE.BufferAttribute(c.index, 1)); g.computeVertexNormals()
      const n = g.attributes.normal; if (n.getY(12) < 0) { for (let i = 0; i < c.index.length; i += 3) { const t = c.index[i]; c.index[i] = c.index[i + 1]; c.index[i + 1] = t } g.computeVertexNormals() }
      const m = new THREE.Mesh(g, mats[c.kind]); m.receiveShadow = true; scene.add(m)
      physics.createCollider(R.ColliderDesc.trimesh(c.position, c.index, R.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(0.5))
    }
  }
  // Draped decal: a small grid laid over the real surface
  let nala
  const drape = (s0, l0, ls, ll, turn, n, lift) => { const p = [], u = [], x = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const a = (i / n - 0.5) * 2, b = (j / n - 0.5) * 2, s = s0 + a * ls, l = l0 + b * ll, q = Q.at(s, l); p.push(q.x, Q.surfaceY(s, l) + lift, q.z); const c = Math.cos(turn), d = Math.sin(turn); u.push(0.5 + (a * c - b * d) * 0.5, 0.5 + (a * d + b * c) * 0.5); if (i < n && j < n) { const k = j * (n + 1) + i; x.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1) } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(x); g.computeVertexNormals(); const N = g.attributes.normal; if (N.getY(0) < 0) { for (let i = 0; i < x.length; i += 3) [x[i], x[i + 1]] = [x[i + 1], x[i]]; g.setIndex(x); g.computeVertexNormals() } return g }
  const decal = (geos, o) => { const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, ...o })); m.receiveShadow = true; scene.add(m); return m }
  decal(Q.POTHOLES.map((p) => drape(p.s, p.l, p.r * p.long * 1.32, p.r * 1.32, 0, 7, 0.012)), { map: T.hole(), transparent: true, depthWrite: false, roughness: 1 })
  decal(Q.BREAKERS.map((b) => { const g = drape(b.s, 0, b.w * 0.92, Q.HALF, Math.PI / 2, 12, 0.012); return g }), { map: T.zebra(), roughness: 0.8 })
  { // meltwater sheeting across the road
    const t = T.water(), g = drape(Q.NALA, 0, 4.4, 6, 0, 16, 0.05), U = g.attributes.uv, c = new Float32Array(U.count * 4)
    for (let i = 0; i < U.count; i++) { const e = Math.abs(U.getX(i) - 0.5) * 2, f = 1 - smooth(0.45, 1, e + 0.16 * Math.sin(U.getY(i) * 19)); c.set([1, 1, 1, f], i * 4) }
    g.setAttribute('color', new THREE.BufferAttribute(c, 4))
    const m = decal([g], { map: t, vertexColors: true, color: '#c9c6b4', transparent: true, opacity: 0.5, roughness: 0.12, depthWrite: false }); nala = t; m.renderOrder = 1
  }
  { // rainwater standing in some holes
    const geos = Q.POTHOLES.filter((p) => p.wet).map((p) => { const q = Q.at(p.s, p.l), g = new THREE.CircleGeometry(p.r * 0.72, 20).rotateX(-Math.PI / 2); return g.translate(q.x, Q.surfaceY(p.s, p.l) + p.depth * 0.42, q.z) })
    // ...and lying in shallow puddles on the tar and the dirt tracks, thinning out at the edges
    const film = (g, turn) => { const U = g.attributes.uv, c = new Float32Array(U.count * 4); for (let i = 0; i < U.count; i++) { const x = U.getX(i) * 2 - 1, y = U.getY(i) * 2 - 1, a = Math.atan2(y, x), e = Math.hypot(x, y) * (1 + 0.16 * Math.sin(a * 3 + turn) + 0.09 * Math.sin(a * 5 + turn * 2)); c.set([1, 1, 1, 1 - smooth(0.6, 0.86, e)], i * 4) } g.setAttribute('color', new THREE.BufferAttribute(c, 4)); return g }
    const pool = (p) => { const n = 12, P = [], U = [], X = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = p.x + (i / n - 0.5) * 2.4 * p.r, z = p.z + (j / n - 0.5) * 2.4 * p.r; P.push(x, heightAt(x, z) + 0.035, z); U.push(i / n, j / n); if (i < n && j < n) { const k = j * (n + 1) + i; X.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2) } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(X); g.computeVertexNormals(); return g }
    const wet = (color) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.03, metalness: 0.85, envMapIntensity: 1.35, transparent: true, opacity: 0.93, vertexColors: true, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })
      m.onBeforeCompile = (s) => { rainUniforms(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG; float bumpH;' + RAIN_GLSL).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nbumpH = rnRings(vG.xz) * .006 * rnAt(vG.xz) * (1. - smoothstep(10., 34., length(vViewPosition)));\n' + BUMP).replace('#include <opaque_fragment>', 'outgoingLight = mix(vec3(dot(outgoingLight, vec3(.3, .59, .11))), outgoingLight, .3); { float look = 1. - abs(dot(normalize(vViewPosition), normalize(vNormal))); diffuseColor.a *= .45 + .55 * look * look; }\n#include <opaque_fragment>') }
      m.customProgramCacheKey = () => 'puddle'; return m }
    const lay2 = (list, color) => { const m = new THREE.Mesh(mergeGeometries(list), wet(color)); m.receiveShadow = true; m.renderOrder = 2; scene.add(m) }
    for (const g of geos) film(g, 0).attributes.color.array.fill(1)
    lay2(geos, '#8d8476'); lay2(Q.PUDDLES.map((p) => film(drape(p.s, p.l, p.r * p.long, p.r, 0, 12, 0.014), p.turn)), '#93a1ac'); lay2(Q.POOLS.map((p) => film(pool(p), p.turn)), '#94836d')
  }

  const later = []
  // ---------- edges: painted parapets, steel guardrails, or nothing at all ----------
  {
    const blocks = [], posts = [], rails = [], stones = []
    for (const side of [-1, 1]) for (let s = 0; s < Q.N - 3; s += 1) {
      if (Q.onBridge(s) || Math.abs(s - Q.NALA) < 9 || drop(s, side) < 1.9) continue
      { const p = Q.at(s, side * 6.5); if (nearTrail(p.x, p.z, 7.5) || (s % 160 > 118 && Math.abs(Q.at(s).k) < 0.03)) continue } // gaps wherever you might want to leave the tar
      const style = Math.floor(s / 95 + (side > 0 ? 0.5 : 0)) % 3, sharp = Math.abs(Q.at(s).k) > 0.045
      if (style === 0 || sharp) { if (s % 3 === 0) blocks.push([s, side]) } else if (style === 1) { if (s % 3 === 0) rails.push([s, side]) } else if (s % 4 === 0) stones.push([s, side])
    }
    const blockGeo = mergeGeometries([box(0.34, 0.8, 1.9, '#ece8dc', 0, 0.3, 0), box(0.355, 0.42, 0.5, '#23221f', 0, 0.36, -0.55), box(0.355, 0.42, 0.5, '#23221f', 0, 0.36, 0.55), box(0.42, 0.09, 1.98, '#d9d3c4', 0, 0.72, 0)])
    const stoneGeo = mergeGeometries([cyl(0.13, 0.17, 0.75, 7, '#e9e5da', 0, 0.3, 0), cyl(0.133, 0.145, 0.2, 7, '#b3261e', 0, 0.55, 0)])
    const inst = (geo, list, mat, each) => { const by = new Map(); for (const v of list) { const k = Math.floor(v[0] / 150); (by.get(k) ?? by.set(k, []).get(k)).push(v) } for (const l of by.values()) { const m = new THREE.InstancedMesh(geo, mat, l.length); l.forEach((v, i) => { const o = each(...v); o.updateMatrix(); m.setMatrixAt(i, o.matrix) }); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m) } }
    const pitchAt = (s) => Math.atan2(Q.at(s + 1.5).y - Q.at(s - 1.5).y, 3)
    const lay = (s, side, l, tilt) => { const o = spot(s, side * l); o.rotation.order = 'YXZ'; o.rotation.x = pitchAt(s); o.rotation.z = (rand() - 0.5) * tilt; return { o } }
    later.push(() => { pool('parapets', blockGeo.clone().translate(0, -0.34, 0), blocks.map(([s, side]) => lay(s, side, 5.15, 0.05)), () => R.ColliderDesc.cuboid(0.17, 0.44, 0.95).setTranslation(0, -0.02, 0).setDensity(130).setFriction(0.45), 'brick', 0.34)
      pool('markers', stoneGeo.clone().translate(0, -0.3, 0), stones.map(([s, side]) => lay(s, side, 5.1, 0.2)), () => R.ColliderDesc.cylinder(0.37, 0.15).setDensity(110).setFriction(0.45), 'brick', 0.3) })
    const w = new THREE.Shape([[0, 0], [0.05, 0.03], [0.05, 0.1], [0, 0.14], [0, 0.18], [0.05, 0.22], [0.05, 0.29], [0, 0.32], [-0.012, 0.32], [-0.012, 0]].map(([a, b]) => new THREE.Vector2(a, b)))
    const railGeo = mergeGeometries([paint(new THREE.ExtrudeGeometry(w, { depth: 3.12, bevelEnabled: false }).translate(0, 0.48, -1.56), '#b9bdc0'), box(0.1, 0.95, 0.14, '#8d9296', -0.08, 0.34, 0), box(0.02, 0.1, 0.1, '#e0401f', 0.055, 0.64, 0)].map((g) => { for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(a)) g.deleteAttribute(a); return g }))
    later.push(() => pool('rails', railGeo.clone().translate(0, -0.42, 0), rails.map(([s, side]) => { const o = spot(s, side * 5.2, null, side > 0 ? Math.PI : 0); o.rotation.order = 'YXZ'; o.rotation.x = pitchAt(s) * (side > 0 ? -1 : 1); return { o } }), () => R.ColliderDesc.cuboid(0.08, 0.36, 1.5).setDensity(170).setFriction(0.45), 'metal', 0.42, M.metal))
    // No retaining walls: the banks are graded, so the hillside is always a way in
  }

  // ---------- signs ----------
  const board = (g, w, h, bg, edge = '#f6f4ec', r = 26) => { g.fillStyle = '#8d9296'; g.beginPath(); g.roundRect(0, 0, w, h, r); g.fill(); g.fillStyle = edge; g.beginPath(); g.roundRect(5, 5, w - 10, h - 10, r - 4); g.fill(); g.fillStyle = bg; g.beginPath(); g.roundRect(15, 15, w - 30, h - 30, r - 10); g.fill() }
  const text = (g, t, x, y, size, color, weight = 800, align = 'center', max) => { g.font = `${weight} ${size}px ${T.FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(t, x, y, max) }
  function sign(s, l, w, h, y, draw, { face = 1, res = 200, legs = 1 } = {}) {
    const o = spot(s, l, null, face > 0 ? 0 : Math.PI), t = T.canvas(Math.round(w * res), Math.round(h * res), draw)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 0.45, side: THREE.FrontSide }))
    const back = new THREE.Mesh(m.geometry, new THREE.MeshLambertMaterial({ color: '#7c8083', alphaMap: null, map: t, alphaTest: 0.5, side: THREE.BackSide })); back.material.color.set('#8a9094'); back.material.onBeforeCompile = (q) => { q.fragmentShader = q.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a *= texture2D(map, vMapUv).a;') }; back.material.customProgramCacheKey = () => 'signback'
    o.rotation.y += (rand() - 0.5) * 0.16; o.rotation.z = (rand() - 0.5) * 0.05
    m.position.y = back.position.y = y + h / 2; m.position.z = 0.06; back.position.z = 0.05; m.castShadow = true; o.add(m, back); scene.add(o)
    const post = new THREE.Mesh(mergeGeometries((legs === 2 ? [-w * 0.36, w * 0.36] : [0]).map((x) => cyl(0.045, 0.045, y + h * 0.9, 8, '#d8d8d2', x, (y + h * 0.9) / 2, 0).toNonIndexed())), M.paint); post.castShadow = true; o.add(post); o.userData.y = y
    knock.push({ o, w: legs === 2 ? w * 0.45 : 0.1, a: 0, v: 0, to: 0, base: o.quaternion.clone() })
  }
  const tri = (icon) => (g, w, h) => { const p = (k) => { g.beginPath(); g.moveTo(w / 2, k * 1.7); g.lineTo(w - k * 1.5, h * 0.88 - k * 0.85); g.lineTo(k * 1.5, h * 0.88 - k * 0.85); g.closePath() }; g.lineJoin = 'round'; p(8); g.lineWidth = 14; g.strokeStyle = g.fillStyle = '#c4161c'; g.stroke(); g.fill(); p(33); g.fillStyle = '#fbfaf5'; g.fill(); g.strokeStyle = g.fillStyle = '#141414'; g.lineWidth = 13; g.lineCap = 'round'; icon(g, w, h) }
  const ICON = {
    hairpin: (g, w, h) => { g.beginPath(); g.moveTo(w * 0.42, h * 0.76); g.lineTo(w * 0.42, h * 0.5); g.arc(w * 0.51, h * 0.5, w * 0.09, Math.PI, 0); g.lineTo(w * 0.6, h * 0.62); g.stroke(); g.beginPath(); g.moveTo(w * 0.53, h * 0.6); g.lineTo(w * 0.67, h * 0.6); g.lineTo(w * 0.6, h * 0.72); g.fill() },
    hump: (g, w, h) => { g.beginPath(); g.moveTo(w * 0.28, h * 0.73); g.lineTo(w * 0.72, h * 0.73); g.bezierCurveTo(w * 0.62, h * 0.73, w * 0.61, h * 0.56, w * 0.5, h * 0.56); g.bezierCurveTo(w * 0.39, h * 0.56, w * 0.38, h * 0.73, w * 0.28, h * 0.73); g.fill() },
    rocks: (g, w, h) => { g.beginPath(); g.moveTo(w * 0.29, h * 0.76); g.lineTo(w * 0.33, h * 0.5); g.lineTo(w * 0.44, h * 0.6); g.lineTo(w * 0.53, h * 0.76); g.fill(); for (const [x, y, r] of [[0.5, 0.46, 0.035], [0.57, 0.58, 0.045], [0.65, 0.71, 0.05]]) { g.beginPath(); g.arc(w * x, h * y, w * r, 0, 7); g.fill() } },
    rough: (g, w, h) => { g.beginPath(); g.moveTo(w * 0.26, h * 0.73); for (const x of [0.38, 0.62]) { g.quadraticCurveTo(w * (x - 0.03), h * 0.52, w * x, h * 0.54); g.quadraticCurveTo(w * (x + 0.04), h * 0.55, w * (x + 0.12), h * 0.73) } g.closePath(); g.fill() },
    cattle: (g, w, h) => { g.fillRect(w * 0.36, h * 0.54, w * 0.26, h * 0.12); g.fillRect(w * 0.37, h * 0.62, w * 0.035, h * 0.14); g.fillRect(w * 0.57, h * 0.62, w * 0.035, h * 0.14); g.beginPath(); g.ellipse(w * 0.65, h * 0.53, w * 0.055, h * 0.04, 0.5, 0, 7); g.fill() },
  }
  const plate = (hi, en) => (g, w, h) => { board(g, w, h, '#fbfaf5', '#141414', 14); text(g, hi, w / 2, h * 0.34, h * 0.36, '#141414', 800, 'center', w * 0.88); text(g, en, w / 2, h * 0.71, h * 0.27, '#141414', 800, 'center', w * 0.88) }
  const warn = (s, icon, hi, en, face = 1) => { const l = face > 0 ? -5.75 : 5.75; sign(s, l, 1.05, 0.98, 1.75, tri(ICON[icon]), { face }); sign(s, l, 1.15, 0.52, 1.18, plate(hi, en), { face }) }
  const slogan = (s, hi, en, face = 1) => sign(s, face > 0 ? -6.2 : 6.2, 2.9, 1.5, 0.95, (g, w, h) => { board(g, w, h, '#f3c119', '#141414', 18); text(g, hi, w / 2, h * 0.35, h * 0.26, '#141414', 800, 'center', w * 0.86); text(g, en, w / 2, h * 0.68, h * 0.175, '#141414', 800, 'center', w * 0.86) }, { face, legs: 2, res: 170 })
  const direction = (s, rows, face = 1) => sign(s, face > 0 ? -6.3 : 6.3, 3.5, 0.42 + rows.length * 0.56, 1.5, (g, w, h) => { board(g, w, h, '#0a6a3c'); rows.forEach(([hi, en, km], i) => { const y = h * ((i + 0.62) / (rows.length + 0.24)); text(g, hi, w * 0.07, y, 62, '#fff', 800, 'left', w * 0.36); text(g, en, w * 0.45, y, 52, '#fff', 800, 'left', w * 0.34); text(g, km, w * 0.94, y, 60, '#fff', 800, 'right') }) }, { face, legs: 2, res: 170 })
  const speed = (s, n, face = 1) => sign(s, face > 0 ? -5.7 : 5.7, 0.85, 0.85, 1.7, (g, w, h) => { g.fillStyle = '#c4161c'; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 2, 0, 7); g.fill(); g.fillStyle = '#fbfaf5'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.385, 0, 7); g.fill(); text(g, n, w / 2, h * 0.54, h * 0.46, '#141414') }, { face })

  Q.BREAKERS.forEach((b, i) => { warn(b.s - 26, 'hump', 'गति अवरोधक', 'SPEED BREAKER'); if (i % 2) warn(b.s + 26, 'hump', 'गति अवरोधक', 'SPEED BREAKER', -1) })
  // Hairpins: find each one, warn ahead of it and put chevrons round the outside
  const pins = []; for (let i = 0; i < Q.N; i++) { const k = Math.abs(Q.line[i].k); if (k > 0.055 && (!pins.length || i - pins.at(-1).b > 22)) pins.push({ a: i, b: i }); else if (k > 0.055) pins.at(-1).b = i }
  pins.forEach((p, i) => {
    if (i % 2 === 0) warn(p.a - 34, 'hairpin', 'तीखा मोड़', 'SHARP BEND'); else speed(p.a - 38, i % 4 === 1 ? '20' : '30')
    const out = Math.sign(Q.line[Math.round((p.a + p.b) / 2)].k) > 0 ? -1 : 1
    for (let k = 0; k < 3; k++) { const s = p.a + ((k + 0.5) / 3) * (p.b - p.a); sign(s, out * 5.95, 0.75, 0.9, 0.75, (g, w, h) => { board(g, w, h, '#f3c119', '#141414', 12); g.strokeStyle = '#141414'; g.lineWidth = w * 0.2; g.lineJoin = 'miter'; g.beginPath(); const d = -out; g.moveTo(w * (0.5 - d * 0.16), h * 0.14); g.lineTo(w * (0.5 + d * 0.2), h * 0.5); g.lineTo(w * (0.5 - d * 0.16), h * 0.86); g.stroke() }) }
  })
  direction(Q.START + 24, [['मनाली', 'Manali', '42'], ['केलांग', 'Keylong', '118'], ['लेह', 'Leh', '469']])
  direction(Q.find(200, 218) + 0, [['कुल्लू', 'Kullu', '11'], ['मंडी', 'Mandi', '81'], ['शिमला', 'Shimla', '232']], -1)
  slogan(Q.find(-150, 228), 'धीरे चलें, सुरक्षित पहुँचें', 'DRIVE SLOW, REACH SAFE'); slogan(Q.find(-120, 147), 'पहाड़ों को जल्दी नहीं होती', 'THE HILLS ARE IN NO HURRY')
  slogan(Q.find(-150, -10), 'मोड़ पर हॉर्न बजाएँ', 'SOUND HORN AT BENDS'); slogan(Q.find(150, -2), 'गड्ढे असली हैं, जल्दी नहीं', 'THE POTHOLES ARE REAL'); slogan(Q.find(150, 110), 'घर पर कोई इंतज़ार कर रहा है', 'SOMEONE IS WAITING AT HOME')
  sign(Q.find(20, -152), -6.4, 3.6, 1.9, 1, (g, w, h) => { board(g, w, h, '#f3c119', '#141414', 18); text(g, 'देवदार टॉप', w / 2, h * 0.27, h * 0.27, '#141414'); text(g, 'DEODAR TOP', w / 2, h * 0.53, h * 0.2, '#141414'); text(g, 'ऊँचाई 2,840 मीटर  /  9,318 ft', w / 2, h * 0.78, h * 0.14, '#141414', 800, 'center', w * 0.88) }, { legs: 2, res: 150 })
  warn(Q.find(-200, 46), 'rocks', 'पत्थर गिर सकते हैं', 'FALLING ROCKS'); warn(Q.find(170, -56), 'rocks', 'पत्थर गिर सकते हैं', 'FALLING ROCKS'); warn(Q.NALA - 40, 'rough', 'नाला, धीरे चलें', 'WATER CROSSING')
  for (let i = 1, last = 'good'; i < Q.N; i++) { const k = Q.kindAt(i); if (k !== last && (k === 'broken' || k === 'gravel')) warn(i - 16, 'rough', 'सड़क खराब है', 'BAD ROAD AHEAD'); last = k }
  warn(Q.find(-60, 145), 'cattle', 'पशु', 'CATTLE')

  // Kilometre stones, yellow-topped for a national highway
  for (let s = 40, n = 42; s < Q.N; s += 210, n--) {
    const o = spot(s, -5.0), shape = new THREE.Shape(); shape.moveTo(-0.27, 0); shape.lineTo(-0.27, 0.55); shape.absarc(0, 0.55, 0.27, Math.PI, 0, true); shape.lineTo(0.27, 0)
    { const b = new THREE.Mesh(paint(new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false }).translate(0, 0, -0.2), '#eeeade'), M.paint); b.castShadow = true; o.add(b) }
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshLambertMaterial({ map: T.canvas(270, 420, (g, w, h) => { g.fillStyle = '#f2efe4'; g.fillRect(0, 0, w, h); g.fillStyle = '#f0b90f'; g.fillRect(0, 0, w, h * 0.4); text(g, 'NH 3', w / 2, h * 0.24, 74, '#141414'); text(g, 'मनाली', w / 2, h * 0.55, 72, '#141414'); text(g, `${n} km`, w / 2, h * 0.78, 74, '#141414') }) }))
    const uv = m.geometry.attributes.uv, p = m.geometry.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 0.54 + 0.5, p.getY(i) / 0.82)
    m.position.z = 0.012; o.add(m); scene.add(o); knock.push({ o, w: 0.25, a: 0, v: 0, to: 0, base: o.quaternion.clone() })
  }

  // ---------- electricity poles ----------
  {
    let prev = null; const wires = []
    for (let s = 14; s < Q.N; s += 38) {
      if (Q.onBridge(s) || Math.abs(Q.at(s).k) > 0.05) { prev = null; continue }
      const side = uphill(s), o = spot(s, side * 9.6, null, 0); o.position.y = heightAt(o.position.x, o.position.z) - 0.3
      add('paint', s, [cyl(0.09, 0.15, 8, 8, '#8f8b84', 0, 4, 0), box(1.7, 0.09, 0.09, '#6d6a64', 0, 7.5, 0), [-0.75, 0, 0.75].map((x) => cyl(0.05, 0.06, 0.18, 6, '#e8e4da', x, 7.64, 0)), box(0.06, 0.06, 1.3, '#6d6a64', 0, 6.4, 0.6)], o); if (Math.floor(s / 38) % 2) add('lamp', s, new THREE.SphereGeometry(0.13, 10, 8).translate(0, 6.3, 1.2), o); physics.createCollider(R.ColliderDesc.cylinder(4, 0.13).setTranslation(o.position.x, o.position.y + 4, o.position.z).setFriction(0))
      o.updateMatrixWorld(); const tops = [-0.75, 0, 0.75].map((x) => o.localToWorld(new THREE.Vector3(x, 7.72, 0)))
      if (prev && s - prev.s < 40) tops.forEach((b, i) => { const a = prev.tops[i]; for (let k = 0; k < 8; k++) for (const t of [k / 8, (k + 1) / 8]) wires.push(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 3.2 * t * (1 - t), a.z + (b.z - a.z) * t) })
      prev = { s, tops }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#2b2a2a', transparent: true, opacity: 0.7 })))
  }

  // ---------- Bailey bridge ----------
  {
    const s0 = Q.BRIDGE.s, G = '#6d7f78'
    for (let k = -5; k <= 5; k++) { const s = s0 + k * 3.05, o = spot(s, 0, Q.at(s).y); o.rotation.order = 'YXZ'; o.rotation.x = Math.atan2(Q.at(s + 1.5).y - Q.at(s - 1.5).y, 3)
      const p = []; for (const x of [-4.25, 4.25]) { p.push(box(0.14, 0.14, 3.06, G, x, 0.1, 0), box(0.14, 0.14, 3.06, G, x, 1.95, 0), box(0.12, 1.9, 0.12, G, x, 1, -1.5), box(0.1, 1.9, 0.1, G, x, 1, 0)); for (const d of [-1, 1]) for (const z of [-0.75, 0.75]) p.push(box(0.08, 2.35, 0.08, G, x, 1.02, z, 0, d * Math.sign(z) * 0.68)) }
      p.push(box(9, 0.3, 0.3, '#59665f', 0, -0.35, -1.4), box(8.6, 0.12, 3.05, '#4e4a44', 0, -0.16, 0)); add('metal', s, p, o); for (const x of [-4.25, 4.25]) solid(o, 0.1, 1, 1.53, x, 1) }
    for (const e of [-17.4, 17.4]) { const o = spot(s0 + e, 0, Q.at(s0 + e).y - 8.6); add('stone', s0, tiled(9.6, 8.3, 1.6, 2.4, 0, 4.15, 0), o); const q = spot(s0 + e, 0, Q.at(s0 + e).y); add('paint', s0, [-4.7, 4.7].map((x) => [0, 1, 2, 3].map((i) => box(0.55, 0.36, 0.55, i % 2 ? '#23221f' : '#f0c020', x, 0.18 + i * 0.36, 0))), q) }
    sign(s0 - 27, -5.9, 1.7, 0.95, 1.5, (g, w, h) => { board(g, w, h, '#fbfaf5', '#c4161c', 16); text(g, 'कमज़ोर पुल', w / 2, h * 0.34, h * 0.3, '#141414'); text(g, 'WEAK BRIDGE  10 T', w / 2, h * 0.7, h * 0.2, '#c4161c', 800, 'center', w * 0.86) }, { legs: 2 })
  }

  // ---------- buildings ----------
  const site = (s, l, turn) => { const o = spot(s, l, Q.at(s, Math.sign(l) * 5).y - 0.05, turn); return o }
  const plinth = (o, s, w, d) => { land.mark(o.position.x, o.position.z, Math.max(w, d) * 0.95, Math.max(w, d) * 0.55); add('stone', s, tiled(w, 6, d, 2.4, 0, -2.97, 0), o); solid(o, w / 2, 3, d / 2, 0, -2.97) }
  const face = (l) => (l > 0 ? -Math.PI / 2 : Math.PI / 2) // front towards the road
  const shopSign = (o, w, h, y, z, draw) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: T.canvas(Math.round(w * 150), Math.round(h * 150), draw), roughness: 0.6 })); m.position.set(0, y, z); m.rotation.x = 0.06; o.add(m); scene.add(o) }
  function dhaba(s, l, name, en, tin) {
    const o = site(s, l, face(l)), W = 8.4, D = 5; plinth(o, s, W + 1.6, D + 3.4)
    const wood = '#6b4a32', wall = tin === 'tinBlue' ? '#d8a23a' : '#5fa89d'
    add('paint', s, [box(W, 2.9, 0.18, wall, 0, 1.45, -D / 2), box(0.18, 2.9, D, wall, -W / 2, 1.45, 0), box(0.18, 2.9, D, wall, W / 2, 1.45, 0), box(W * 0.5, 2.9, 0.16, wall, W * 0.25, 1.45, 0.5), box(W * 0.42, 1, 0.7, '#b98a4a', -W * 0.27, 0.5, 1.5), box(W * 0.44, 0.07, 0.85, '#e7e2d4', -W * 0.27, 1.03, 1.5),
      [-W / 2 + 0.1, 0, W / 2 - 0.1].map((x) => box(0.14, 2.7, 0.14, wood, x, 1.35, D / 2 + 1.1)), box(1, 2.05, 0.05, '#3d6f8f', W * 0.2, 1.05, 0.6), box(1.1, 0.8, 0.05, '#2c2a28', W * 0.38, 1.7, 0.6),
      // stove, kettle, jars, gas cylinder
      box(0.8, 0.12, 0.5, '#2f2e2d', -W * 0.36, 1.12, 1.5), cyl(0.15, 0.19, 0.24, 12, '#c9ccd0', -W * 0.36, 1.31, 1.5), cyl(0.02, 0.05, 0.2, 6, '#c9ccd0', -W * 0.36 + 0.2, 1.36, 1.5, 0, 0, -0.9), [0, 1, 2, 3, 4].map((i) => cyl(0.1, 0.1, 0.26, 10, ['#d9822b', '#e8d9a0', '#a63d2a', '#d8c23a', '#8a5a33'][i], -W * 0.24 + i * 0.27, 1.2, 1.55)), cyl(0.17, 0.17, 0.62, 12, '#b5281f', -W * 0.47, 0.31, 2.1),
      // packets hanging in a row
      Array.from({ length: 15 }, (_, i) => box(0.17, 0.27, 0.03, ['#d8302a', '#f0b81c', '#2a7ab8', '#3b9a55', '#e8722a'][i % 5], -W * 0.47 + i * 0.235, 2.25 - (i % 2) * 0.05, 2.3)),
      // plastic chairs and tables
      [[-1.6, 3.2], [2.2, 3.1]].map(([x, z]) => [cyl(0.42, 0.42, 0.05, 14, '#a8542c', x, 0.72, z), cyl(0.04, 0.04, 0.7, 6, '#555', x, 0.36, z), [-1, 1].map((k) => [box(0.42, 0.05, 0.42, '#c8322b', x + k * 0.8, 0.42, z), box(0.05, 0.5, 0.42, '#c8322b', x + k * 1.0, 0.68, z), [-1, 1].map((q) => box(0.04, 0.42, 0.36, '#a92822', x + k * 0.8 + q * 0.18, 0.21, z))])])], o)
    add(tin, s, [tiled(W + 1, 0.06, D + 2.9, 1.2, 0, 3.05, 0.75, 0, 0.09)], o); add('paint', s, [cyl(0.55, 0.6, 1.1, 14, '#1c1c1d', W * 0.33, 3.85, -1.3), cyl(0.2, 0.55, 0.2, 14, '#1c1c1d', W * 0.33, 4.5, -1.3)], o)
    shopSign(o, 5.4, 0.95, 3.15, D / 2 + 1.5, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#b3151c'); q.addColorStop(1, '#8c0f16'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.strokeStyle = '#f5c518'; g.lineWidth = 7; g.strokeRect(7, 7, w - 14, h - 14); text(g, name, w * 0.5, h * 0.4, h * 0.54, '#ffd83a', 800, 'center', w * 0.9); text(g, en, w * 0.5, h * 0.79, h * 0.24, '#fff', 800, 'center', w * 0.9) })
    // Only what you can see is solid: the closed back half, side walls, counter and roof posts. The open front can be driven into.
    solid(o, W / 2, 1.5, 1.54, 0, 1.5, -0.96); solid(o, 0.09, 1.45, D / 2, -W / 2, 1.45); solid(o, 0.09, 1.45, D / 2, W / 2, 1.45); solid(o, W * 0.21, 0.55, 0.42, -W * 0.27, 0.55, 1.5)
    o.updateMatrixWorld(); for (const x of [-W / 2 + 0.1, 0, W / 2 - 0.1]) { const v = o.localToWorld(new THREE.Vector3(x, 1.35, D / 2 + 1.1)); physics.createCollider(R.ColliderDesc.cylinder(1.35, 0.08).setTranslation(v.x, v.y, v.z).setFriction(0)) }
    return o
  }
  function house(s, l, seed, two = true, at = null) { // stone below, painted wood above, slate on top
    const o = at ?? site(s, l, face(l) + (seed - 0.5) * 0.3), W = 7 + seed * 2, D = 5.6, wood = ['#7a5236', '#3f7d83', '#8a5a3a', '#4c7a56'][Math.floor(seed * 4)]
    plinth(o, s, W + 0.8, D + 1.6); add('stone', s, tiled(W, 2.6, D, 2.2, 0, 1.3, 0), o)
    const h = two ? 5 : 2.6, p = []
    if (two) { p.push(box(W + 1.6, 0.16, D + 1.6, '#5a3f2c', 0, 2.65, 0), box(W, 2.3, D, '#e6dcc4', 0, 3.85, 0)); for (let i = 0; i <= 6; i++) p.push(box(0.12, 2.3, 0.12, wood, -W / 2 - 0.6 + (i * (W + 1.2)) / 6, 3.85, D / 2 + 0.7)); p.push(box(W + 1.4, 0.1, 0.1, wood, 0, 3.55, D / 2 + 0.7), box(W + 1.4, 0.1, 0.1, wood, 0, 2.95, D / 2 + 0.7)); for (let i = 0; i < 26; i++) p.push(box(0.05, 0.6, 0.05, wood, -W / 2 - 0.6 + (i * (W + 1.2)) / 25, 3.25, D / 2 + 0.7)) }
    for (const x of [-W * 0.3, W * 0.3]) for (const y of two ? [1.4, 3.95] : [1.4]) p.push(box(1.05, 1.15, 0.06, wood, x, y, D / 2 + 0.02), box(0.05, 0.9, 0.1, wood, x, y, D / 2 + 0.04)), add('window', s, box(0.8, 0.9, 0.08, '#fff', x, y, D / 2 + 0.03), o)
    p.push(box(1.1, 2, 0.08, wood, 0, 1, D / 2 + 0.03))
    add('paint', s, p, o); add('slate', s, gable(W + 2.2, D + 3, 1.9, 1.7, h), o)
    add('paint', s, [-1, 1].map((k) => { const g = new THREE.BufferGeometry(), a = k * (W / 2), q = D / 2; g.setAttribute('position', new THREE.Float32BufferAttribute(k > 0 ? [a, h, q, a, h, -q, a, h + 1.35, 0] : [a, h, -q, a, h, q, a, h + 1.35, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2)); g.computeVertexNormals(); return paint(g, wood) }), o)
    // maize drying on the balcony
    if (two) add('paint', s, Array.from({ length: 7 }, (_, i) => cyl(0.07, 0.03, 0.5, 6, '#e0a526', -W * 0.42 + i * 0.32, 4.5, D / 2 + 0.72)), o)
    add('paint', s, [box(0.5, 1.5, 0.5, '#8a7f70', W * 0.28, h + 1.5, -D * 0.2)], o); if (seed > 0.35) { o.updateMatrixWorld(); smoke.push(o.localToWorld(new THREE.Vector3(W * 0.28, h + 2.4, -D * 0.2))) }
    // firewood stacked against the wall
    add('paint', s, Array.from({ length: 24 }, (_, i) => cyl(0.085, 0.085, 0.7, 7, i % 3 ? '#8d6844' : '#6f4f35', -W / 2 - 0.42, 0.1 + Math.floor(i / 8) * 0.17, -1.6 + (i % 8) * 0.18, 0, 0, Math.PI / 2)), o)
    solid(o, W / 2, h / 2 + 0.6, D / 2)
  }
  function temple(s, l) { // tiered timber-and-stone hill temple
    const o = site(s, l, face(l)); plinth(o, s, 10, 10)
    const bands = []; for (let i = 0; i < 9; i++) (i % 2 ? bands.push(box(4.9, 0.3, 4.9, '#6b4630', 0, 0.75 + i * 0.36, 0)) : add('stone', s, tiled(4.7, 0.42, 4.7, 1.6, 0, 0.75 + i * 0.36, 0), o))
    const tier = (y, w, h) => { const g = new THREE.ConeGeometry(w * 0.707, h, 4, 1, false, Math.PI / 4).toNonIndexed(), u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, (p.getX(i) + p.getZ(i)) / 2.4, p.getY(i) / 1.1); g.computeVertexNormals(); return paint(g.translate(0, y + h / 2, 0), '#fff') }
    add('slate', s, [tier(3.9, 9, 2.6), tier(6.1, 6.2, 2.2), tier(7.9, 3.8, 2.6)], o)
    bands.push(box(8.8, 0.22, 8.8, '#7d4f30', 0, 3.86, 0), box(6, 0.2, 6, '#7d4f30', 0, 6.05, 0), box(3.7, 0.18, 3.7, '#7d4f30', 0, 7.85, 0), box(3.4, 1.2, 3.4, '#5e3c27', 0, 5.6, 0), box(2.3, 1, 2.3, '#5e3c27', 0, 7.5, 0), box(1.5, 2.2, 0.12, '#8f2d1d', 0, 1.65, 2.5), box(1.9, 2.5, 0.08, '#c98a2c', 0, 1.7, 2.46), cyl(0.05, 0.16, 0.5, 10, '#e2b23a', 0, 10.6, 0), new THREE.SphereGeometry(0.17, 12, 8).translate(0, 10.35, 0))
    for (const [x, z] of [[-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6]]) bands.push(box(0.24, 3.4, 0.24, '#6b4630', x, 2.1, z))
    for (let i = 0; i < 4; i++) bands.push(box(2.6, 0.16, 0.4, '#a39c8f', 0, 0.44 - i * 0.14, 3.4 + i * 0.4))
    bands.push(cyl(0.04, 0.04, 6, 6, '#8b6a45', -4.6, 3, 4.4), box(0.02, 0.9, 1.4, '#e2571c', -4.6, 5.4, 5.1), [-0.9, 0.9].map((x) => cyl(0.12, 0.05, 0.22, 10, '#d5a32e', x, 3.1, 3.9)))
    add('paint', s, bands.flat(9).map((g) => (g.attributes.color ? g : paint(g, '#e2b23a'))), o); solid(o, 2.5, 3, 2.5, 0, 3); solid(o, 5, 0.36, 5, 0, 0.0)
  }
  const used = [Q.wrap(Q.START + 38)]
  // Build where the hillside is nearly level with the road, and never on top of a neighbour
  const side = (x, z) => { const s0 = Q.find(x, z); let best = s0, bv = 1e9; for (let d = -55; d <= 55; d += 2) { const s = Q.wrap(s0 + d), k = uphill(s); if (Q.onBridge(s - 14) || Q.onBridge(s + 14) || Math.abs(Q.at(s).k) > 0.03 || used.some((u) => Math.abs(((s - u + Q.N * 1.5) % Q.N) - Q.N / 2) < 15)) continue; const y = Q.at(s).y; let v = Math.abs(d) * 0.02; for (const l of [8, 12, 16]) { const p = Q.at(s, k * l), g = Q.ground(p.x, p.z) - y, n = Q.nearest(p.x, p.z, 60); v += Math.max(0, g) * 1.6 + Math.max(0, -g) * 0.6; if (n.d < l - 1) v += 50 } if (v < bv) { bv = v; best = s } } used.push(best); return [best, uphill(best) * 11.2] }
  const spots = { stall: [Q.wrap(Q.START - 6), 10.6], village: Q.find(150, 109) }
  dhaba(spots.stall[0] + 44, 10.8, 'शर्मा जी का ढाबा', 'SHARMA JI DHABA  •  CHAI  •  PARATHA', 'tinBlue')
  dhaba(...side(150, 108), 'पहाड़ी चाय', 'PAHADI CHAI  •  MAGGI  •  MOMOS', 'tinRed')
  dhaba(...side(-60, -156), 'देवदार टी स्टॉल', 'LAST CHAI BEFORE THE SNOW', 'tinGreen')
  for (const [x, z, k] of [[-40, 234, 1], [-125, 232, 1], [-130, 148, 1], [175, 110, 1], [120, 108, 1], [88, 218, 1], [165, -2, 1], [-150, 44, 1], [60, -154, 1], [-120, -10, 1]]) { const [s, l] = side(x, z, k); if (!Q.onBridge(s)) house(s, l * 1.08, rand(), rand() < 0.8) }
  temple(...(([s, l]) => [s, l * 1.2])(side(-215, -100)))

  // ---------- life away from the tar ----------
  function flat(x, z, w, turn) { const o = new THREE.Object3D(), c = Math.cos(turn), n = Math.sin(turn); let y = -99; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) y = Math.max(y, heightAt(x + (a * c + b * n) * w, z + (b * c - a * n) * w)); o.position.set(x, y + 0.12, z); o.rotation.y = turn; return o }
  /** Nearest fairly level spot to (x, z), clear of roads and tracks. */
  function level(x, z, r = 16) { let best = [x, z], v = 1e9; for (let i = 0; i < 90; i++) { const a = i * 2.4, d = Math.sqrt(i / 90) * r, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if ((Q.nearest(X, Z, 30)?.d ?? 99) < 13 || Q.onLoop(X, Z, 9) || Q.spur(X, Z, 8) || nearTrail(X, Z, 7.5) || Math.abs(X - Q.gorgeX(Z)) < 14) continue; const q = slopeAt(X, Z) * 10 + d * 0.05; if (q < v) { v = q; best = [X, Z] } } return best }
  function extras() {
    const S = 5000 // merged separately from the roadside
    for (const [x, z, a, two] of [[-36, 140, 2.9, 1], [-22, 130, 3.3, 0], [30, 114, 3.6, 1], [48, 106, 3.4, 1], [-34, 336, 0.2, 1], [22, 350, -0.1, 1], [62, 348, 0, 0], [104, 346, -0.4, 1]]) { const [X, Z] = level(x, z); house(S + Math.floor(X / 60) * 150, 0, rand(), !!two, flat(X, Z, 3.6, a)) }
    // haystacks in the terraces
    for (let i = 0; i < 26; i++) { const [cx, cz, w, d] = [[-140, 190, 50, 14], [70, 350, 130, 24], [158, 160, 38, 10], [156, 84, 36, 8]][i % 4], x = cx + (rand() - 0.5) * w * 1.7, z = cz + (rand() - 0.5) * d * 1.7; if ((Q.nearest(x, z, 20)?.d ?? 99) < 10 || nearTrail(x, z, 4)) continue; const o = flat(x, z, 0.8, rand() * 6), k = 0.8 + rand() * 0.5; land.mark(x, z, 2.4, 1.2); add('paint', S, [paint(new THREE.LatheGeometry([[0, 0], [1.05, 0], [1.2, 0.5], [1.1, 1.1], [0.7, 1.75], [0.2, 2.2], [0, 2.3]].map(([a, b]) => new THREE.Vector2(a * k, b * k - 0.15)), 14), i % 3 ? '#b39a55' : '#a48b4a'), cyl(0.03, 0.03, 0.7, 5, '#6b4a32', 0, 2.4 * k, 0)], o) }
    // split-rail fences along the paths
    for (const [id, from, to, off] of [[0, 0.52, 0.72, 3.6], [1, 0.05, 0.3, -3.4], [1, 0.62, 0.86, 3.4], [2, 0.3, 0.5, 3.4]]) { const P = Q.TRAILS[id].pts; let prev = null; for (let i = Math.floor(P.length * from); i < P.length * to; i += 2) { const a = P[i], b = P[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, x = a.x - ((b.z - a.z) / l) * off, z = a.z + ((b.x - a.x) / l) * off, y = heightAt(x, z), q = { x, y, z }; add('paint', S + id * 150, box(0.1, 1.25, 0.1, '#77604a', x, y + 0.45, z, rand())); if (prev) for (const h of [0.45, 0.85]) { const L = Math.hypot(x - prev.x, z - prev.z), g = box(0.06, 0.09, L + 0.2, '#857058', 0, 0, 0); g.rotateX(-Math.atan2(y - prev.y, L)).rotateY(Math.atan2(x - prev.x, z - prev.z)).translate((x + prev.x) / 2, (y + prev.y) / 2 + h, (z + prev.z) / 2); add('paint', S + id * 150, g) } prev = q } }
    // whitewashed chorten beside the lake
    { const o = flat(-46, -262, 2.4, 0.5), W = '#ece7da'; land.mark(-46, -262, 7, 4); add('paint', S + 900, [box(5, 0.5, 5, '#a59c8c', 0, 0.1, 0), box(4, 0.45, 4, W, 0, 0.55, 0), box(3.3, 0.45, 3.3, W, 0, 1, 0), box(2.6, 0.45, 2.6, W, 0, 1.45, 0), box(2.66, 0.14, 2.66, '#a8321f', 0, 1.62, 0), paint(new THREE.LatheGeometry([[0, 0], [1.0, 0], [1.22, 0.5], [1.25, 0.95], [0.95, 1.45], [0.45, 1.65], [0, 1.68]].map(([a, b]) => new THREE.Vector2(a, b)), 24).translate(0, 1.68, 0), W), box(0.75, 0.5, 0.75, W, 0, 3.5, 0), Array.from({ length: 9 }, (_, i) => cyl(0.3 - i * 0.027, 0.33 - i * 0.027, 0.13, 12, '#cf9a2c', 0, 3.85 + i * 0.14, 0)), cyl(0.02, 0.2, 0.4, 10, '#e0b13a', 0, 5.3, 0), box(0.6, 0.75, 0.05, '#a8321f', 0, 2.5, 1.2)], o); solid(o, 2.4, 1.6, 2.4); o.updateMatrixWorld(); for (let k = 0; k < 6; k++) { const a = k * 1.047 + 0.3, x = o.position.x + Math.cos(a) * 11, z = o.position.z + Math.sin(a) * 11; ropes.push([o.localToWorld(new THREE.Vector3(0, 5.1, 0)), new THREE.Vector3(x, heightAt(x, z) + 1, z), 0.35, 20]); add('paint', S + 900, cyl(0.05, 0.06, 1.3, 6, '#7b5c40', x, heightAt(x, z) + 0.5, z)) } }
    // shepherds' camp by the flock
    for (const [x, z, a, c] of [[-84, -254, 0.7, '#d9d0b8'], [-78, -264, 1.5, '#5b7f9c']]) { const o = flat(x, z, 1.6, a); land.mark(x, z, 4.5, 2.4); const g = new THREE.BufferGeometry(), v = [[-1.7, 0, -1.4], [1.7, 0, -1.4], [-1.7, 0, 1.4], [1.7, 0, 1.4], [-1.5, 1.9, 0], [1.5, 1.9, 0]], f = [[0, 4, 5], [0, 5, 1], [2, 5, 4], [2, 3, 5], [0, 2, 4], [1, 5, 3]]; g.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap((i) => v[i]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(f.length * 6).fill(0), 2)); g.computeVertexNormals(); add('paint', S + 900, [paint(g, c), box(0.9, 1.3, 0.04, '#2a2622', 0, 0.62, 1.02, 0, -0.64), [-1.55, 1.55].map((k) => cyl(0.04, 0.04, 2.1, 6, '#6b4a32', k, 1, 0))], o); solid(o, 1.5, 0.8, 1.1) }
    { const x = -76, z = -256, y = heightAt(x, z); land.mark(x, z, 2, 1.4); add('paint', S + 900, [Array.from({ length: 9 }, (_, i) => paint(new THREE.IcosahedronGeometry(0.17, 1).translate(x + Math.cos(i * 0.7) * 0.6, y + 0.08, z + Math.sin(i * 0.7) * 0.6), '#6f675c')), [0, 1, 2].map((i) => cyl(0.06, 0.06, 0.9, 6, '#2f2620', x, y + 0.18, z, i * 1.05, 0, 1.25))]); add('lamp', S + 900, new THREE.IcosahedronGeometry(0.16, 1).translate(x, y + 0.14, z)); smoke.push(new THREE.Vector3(x, y + 0.5, z)) }
    // cairns on the shore
    for (let i = 0; i < 12; i++) { const a = i * 0.55 + 0.4, x = Q.LAKE.x + Math.cos(a) * Q.LAKE.rx * 1.22, z = Q.LAKE.z + Math.sin(a) * Q.LAKE.rz * 1.26; if (nearTrail(x, z, 3)) continue; let y = heightAt(x, z); for (let k = 0; k < 5; k++) { const r = 0.34 - k * 0.055; add('paint', S + 900, paint(new THREE.IcosahedronGeometry(r, 2).scale(1.15, 0.55, 1).rotateY(k * 2).translate(x, y + r * 0.4, z), k % 2 ? '#8f887b' : '#a49b8b')); y += r * 0.95 } }
    // tyre-worn surface of the tracks themselves
    const tex = T.canvas(256, 1024, (g, w, h) => { const r = rng(44); g.fillStyle = '#86705a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { const v = 88 + r() * 70 | 0; g.fillStyle = `rgba(${v + 14},${v - 4},${v - 26},.7)`; const q = 1 + r() * 5; g.fillRect(r() * w, r() * h, q, q) } for (const u of [0.3, 0.7]) { const q = g.createLinearGradient((u - 0.09) * w, 0, (u + 0.09) * w, 0); q.addColorStop(0, 'rgba(70,56,42,0)'); q.addColorStop(0.5, 'rgba(70,56,42,.62)'); q.addColorStop(1, 'rgba(70,56,42,0)'); g.fillStyle = q; g.fillRect((u - 0.09) * w, 0, 0.18 * w, h) } const im = g.getImageData(0, 0, w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = Math.min(x, w - x) / w, n = 0.5 + 0.5 * Math.sin(y * 0.049 + 2 * Math.sin(y * 0.0123 * 2)); im.data[(y * w + x) * 4 + 3] = 255 * smooth(0.02, 0.15 + 0.07 * n, e + (r() - 0.5) * 0.05) * (1 - 0.35 * Math.exp(-(((x / w - 0.5) / 0.09) ** 2))) } g.putImageData(im, 0, 0) }, { repeat: true })
    const geos = Q.TRAILS.map(({ pts }) => { const p = [], u = [], id = []; let v = 0; pts.forEach((q, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l; if (i) v += Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z); for (let k = -3; k <= 3; k++) { const x = q.x + nx * k * 0.92, z = q.z + nz * k * 0.92, r = Q.nearest(x, z, 9); p.push(x, r && r.d < 7 ? Q.surfaceY(r.s, clamp(r.l, -6, 6)) - 0.2 : heightAt(x, z) + 0.045, z); u.push(k / 6 + 0.5, v / 9) } if (i) for (let k = 0; k < 6; k++) { const o = i * 7 + k; id.push(o - 7, o - 6, o, o - 6, o + 1, o) } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(id); g.computeVertexNormals(); if (g.attributes.normal.getY(3) < 0) { for (let i = 0; i < id.length; i += 3) [id[i], id[i + 1]] = [id[i + 1], id[i]]; g.setIndex(id); g.computeVertexNormals() } return g })
    const t = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); t.receiveShadow = true; t.renderOrder = -0.5; scene.add(t)
    // where each track leaves the road
    Q.TRAILS.forEach(({ name, pts }, i) => { const r = Q.nearest(pts[2].x, pts[2].z, 30); if (!r) return; const hi = ['नदी मार्ग', 'गाँव की पगडंडी', 'वन मार्ग', 'झील मार्ग', 'पश्चिम धार', 'रेत के टीले', 'रेत के टीले'][i], l = Math.sign(r.l || 1) * 6.4; sign(r.s - 6, l, 1.9, 0.72, 1.25, (g, w, h) => { board(g, w, h, '#6b4527', '#f0e6cf', 12); text(g, hi, w / 2, h * 0.36, h * 0.36, '#fff3d6', 800, 'center', w * 0.86); text(g, i > 4 ? 'SAND DUNES' : name.toUpperCase(), w / 2, h * 0.71, h * 0.2, '#fff3d6', 800, 'center', w * 0.86) }, { legs: 2 }) })
  }

  const ropes = []
  // ---------- prayer flags ----------
  const time = { value: 0 }
  let flagsLater
  {
    const colors = ['#2f62b5', '#f2f0ea', '#c9312b', '#2f8f4e', '#f0c12a'], geos = []
    const string = (a, b, sag, n) => { for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t), z = a.z + (b.z - a.z) * t; geos.push(paint(new THREE.PlaneGeometry(0.42, 0.5, 3, 3).translate(0, -0.27, 0).rotateY(Math.atan2(-(b.z - a.z), b.x - a.x)).translate(x, y, z), colors[i % 5])) } }
    const cross = (s, h = 6.4) => { const tops = [-6.6, 6.6].map((l) => { const o = spot(s + (l > 0 ? 3 : -3), l); add('paint', s, cyl(0.06, 0.09, h + 0.5, 7, '#7b5c40', 0, h / 2, 0), o); return new THREE.Vector3(o.position.x, o.position.y + h, o.position.z) }); string(tops[0], tops[1], 0.9, 25) }
    for (const d of [-9, 0, 9]) cross(Q.find(12, -152) + d); cross(Q.BRIDGE.s - 20); cross(Q.wrap(Q.BRIDGE.s + 20)); cross(Q.find(155, -164) - 9)
    flagsLater = () => { for (const r of ropes) string(...r)
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); mat.onBeforeCompile = (s) => { s.uniforms.time = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat f = (1. - uv.y); transformed += vec3(.5, .12, .8) * f * .3 * sin(time * 5. + position.x * 1.7 + position.z * 1.3 + f * 2.);').replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>') }
    mat.defines = { USE_UV: '' }
    const m = new THREE.Mesh(mergeGeometries(geos.map((g) => g.index ? g.toNonIndexed() : g)), mat); m.castShadow = true; m.frustumCulled = false; scene.add(m) }
  }

  // ---------- things that move when hit ----------
  const pools = [], MM = new THREE.Matrix4(), PP = new THREE.Vector3(), QQ = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1)
  function pool(name, geo, list, col, sound, lift = 0, mat = M.paint) {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; scene.add(mesh)
    pools.push({ name, mesh, sound, items: list.map((e) => {
      let h, q; if (e.o) { const k = new THREE.Quaternion().setFromEuler(e.o.rotation), u = new THREE.Vector3(0, lift, 0).applyQuaternion(k).add(e.o.position); h = { x: u.x, y: u.y, z: u.z }; q = { x: k.x, y: k.y, z: k.z, w: k.w } } else { const [s, l, y] = e, p = Q.at(s, l); h = { x: p.x, y: Q.surfaceY(s, l) + y, z: p.z }; q = yawQ(rand() * 6.28) }
      const body = physics.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(h.x, h.y, h.z).setRotation(q).setAngularDamping(0.5).setLinearDamping(0.2).setSleeping(true)); for (const c of [col()].flat()) physics.createCollider(c, body)
      return { body, home: { p: h, q }, p0: new THREE.Vector3(h.x, h.y, h.z), p1: new THREE.Vector3(h.x, h.y, h.z), q0: new THREE.Quaternion(q.x, q.y, q.z, q.w), q1: new THREE.Quaternion(q.x, q.y, q.z, q.w), v: 0, settle: 3, drawn: false }
    }) })
  }
  later.forEach((f) => f())
  const works = []; for (let i = 1, last = 'good'; i < Q.N; i++) { const k = Q.kindAt(i); if (k !== last && k === 'gravel') works.push(i); last = k }
  const cone = mergeGeometries([box(0.42, 0.04, 0.42, '#1d1c1c', 0, -0.33, 0), cyl(0.12, 0.17, 0.22, 12, '#e2541b', 0, -0.2, 0), cyl(0.08, 0.12, 0.18, 12, '#f1ede2', 0, 0, 0), cyl(0.03, 0.08, 0.24, 12, '#e2541b', 0, 0.2, 0)])
  const drum = mergeGeometries([cyl(0.29, 0.29, 0.88, 16, '#d8b21f', 0, 0, 0), cyl(0.293, 0.293, 0.2, 16, '#1f1e1d', 0, 0.16, 0), cyl(0.293, 0.293, 0.16, 16, '#1f1e1d', 0, -0.22, 0), cyl(0.27, 0.27, 0.02, 16, '#6b5a22', 0, 0.45, 0)])
  const crate = mergeGeometries([[-1, 1].map((k) => [box(0.6, 0.09, 0.03, '#c39a62', 0, -0.08, k * 0.2), box(0.6, 0.09, 0.03, '#c39a62', 0, 0.06, k * 0.2), box(0.03, 0.26, 0.4, '#b58b55', k * 0.29, 0, 0)]), box(0.56, 0.03, 0.38, '#a87f4b', 0, -0.13, 0), Array.from({ length: 12 }, (_, i) => paint(new THREE.IcosahedronGeometry(0.075, 1).translate(-0.21 + (i % 4) * 0.14, 0.04, -0.12 + Math.floor(i / 4) * 0.12), i % 3 ? '#b9222a' : '#d3483a'))].flat(3))
  pool('cones', cone, works.flatMap((w) => [0, 5, 10, 16, 24, 32, 40, 48].map((d, i) => [w - 2 + d, i % 2 ? 0.25 : -0.1, 0.36])), () => [R.ColliderDesc.cone(0.34, 0.17).setDensity(40), R.ColliderDesc.cuboid(0.21, 0.02, 0.21).setTranslation(0, -0.33, 0).setDensity(90)], 'soft')
  pool('drums', drum, [...works.flatMap((w) => [[w - 5, 1.2], [w - 5, 2.2], [w - 5, 3.2], [w + 56, -1.2], [w + 56, -2.2], [w + 56, -3.2]]), ...[-3.2, 3.2].map((l) => [Q.NALA - 13, l])].map(([s, l]) => [s, l, 0.45]), () => R.ColliderDesc.cylinder(0.45, 0.29).setDensity(110), 'metal')
  { const [a, b] = [Q.find(150, 109) - 14, Q.wrap(Q.START + 34)], put3 = (s, l) => [0, 1, 2, 3, 4, 5].map((i) => [s + (i % 3) * 0.62, l + (i > 4 ? 0.3 : 0), 0.15 + Math.floor(i / 3) * 0.28]); pool('apples', crate, [...put3(a, uphill(a) * 5), ...put3(a + 3, uphill(a) * 5), ...put3(b, 5)], () => R.ColliderDesc.cuboid(0.3, 0.14, 0.21).setDensity(130), 'wood') }
  works.forEach((w) => sign(w - 12, -5.6, 1.5, 1.05, 0.5, (g, W, h) => { board(g, W, h, '#f3c119', '#141414', 14); text(g, 'कार्य प्रगति पर है', W / 2, h * 0.36, h * 0.24, '#141414', 800, 'center', W * 0.86); text(g, 'WORK IN PROGRESS', W / 2, h * 0.7, h * 0.17, '#141414', 800, 'center', W * 0.86) }, { legs: 2 }))
  extras(); flagsLater()
  // Landslide debris spilled over the uphill lane
  { const rockG = new THREE.IcosahedronGeometry(1, 1), s0 = Q.find(-170, 45), k = uphill(s0); for (let i = 0; i < 46; i++) { const f = rand(), l = k * (1.2 + f * 6.2), s = s0 + (rand() - 0.5) * 11 * (0.35 + f * 0.65), r = 0.09 + rand() ** 3 * (0.2 + f * 0.95), p = Q.at(s, l), g = rockG.clone().scale(r * 1.2, r * 0.85, r).rotateY(rand() * 6).translate(p.x, Q.surfaceY(s, clamp(l, -6, 6)) + r * 0.3, p.z); add('paint', s, paint(g, i % 2 ? '#8b8376' : '#a0937f')); if (r > 0.5) physics.createCollider(R.ColliderDesc.ball(r * 0.9).setTranslation(p.x, Q.surfaceY(s, clamp(l, -6, 6)) + r * 0.3, p.z)) } }

  for (const [k, list] of heaps) { const m = new THREE.Mesh(mergeGeometries(list), M[k.split('|')[0]]); m.castShadow = m.receiveShadow = true; scene.add(m) }

  // ---------- cups of chai to collect ----------
  const glass = mergeGeometries([paint(new THREE.LatheGeometry([[0, 0], [0.42, 0], [0.5, 0.9], [0.62, 1.15], [0.56, 1.15], [0.46, 0.9], [0.38, 0.1], [0, 0.1]].map(([a, b]) => new THREE.Vector2(a, b)), 20), '#c2693c'), cyl(0.5, 0.42, 0.75, 18, '#b9854e', 0, 0.55, 0)])
  const chai = [0.045, 0.17, 0.3, 0.47, 0.645, 0.86, [0, 0.36], [0, 0.72], [1, 0.45], [2, 0.5], [3, 0.42], [3, 0.7]].map((f, id) => { let p; if (Array.isArray(f)) { const t = Q.TRAILS[f[0]].pts, q = t[Math.floor(t.length * f[1])]; p = { x: q.x, z: q.z, y: Math.max(heightAt(q.x, q.z), Math.abs(Q.riverZ(q.x) - q.z) < 20 ? Q.RIVER_Y : -9) + 0.1 } } else p = Q.at(Math.round(f * Q.N), id % 2 ? 1.6 : -1.8); const m = new THREE.Mesh(glass, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: '#7a2f0a', emissiveIntensity: 0.5 })); m.scale.setScalar(0.62); m.position.set(p.x, p.y + 0.8, p.z); m.castShadow = true; scene.add(m); return { id, x: p.x, y: p.y + 0.8, z: p.z, mesh: m, found: false, pop: 0 } })

  return {
    pools, chai, works, knock, smoke,
    night(k) { M.window.emissiveIntensity = k * 1.7; M.lamp.emissiveIntensity = k * 6 },
    /** Signs and milestones fold flat when hit, and stand up again once you have gone. */
    bump(dt, car, onHit) { for (const k of knock) { const p = k.o.position, dx = p.x - car.x, dz = p.z - car.z, d = Math.hypot(dx, dz); if (d > 90) { if (k.to && d > 110) { k.to = k.a = k.v = 0; k.o.quaternion.copy(k.base) } continue } if (!k.to && d < 3.2 && Math.abs(p.y - car.y) < 2.5) { const f = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw), s = Math.abs(dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw)); if (Math.abs(f) < 2.35 && s < 1.0 + k.w && Math.abs(car.speed) > 0.8) { k.to = 1; k.ax = new THREE.Vector3(Math.cos(car.yaw), 0, -Math.sin(car.yaw)).multiplyScalar(Math.sign(car.speed)); k.v = 2 + Math.abs(car.speed) * 0.5; onHit(p) } } if (k.to && (k.a < 1.42 || Math.abs(k.v) > 0.05)) { k.v += 7 * dt; k.a += k.v * dt; if (k.a > 1.45) { k.a = 1.45; k.v *= -0.25 } k.o.quaternion.setFromAxisAngle(k.ax, k.a).multiply(k.base) } } },
    capture(onKnock) {
      for (const p of pools) for (const it of p.items) {
        it.p0.copy(it.p1); it.q0.copy(it.q1)
        if (it.body.isSleeping()) { if (it.settle > 0) it.settle--; it.v = 0; continue }
        it.settle = 3; it.drawn = false
        const t = it.body.translation(), v = it.body.linvel(), s = Math.hypot(v.x, v.y, v.z)
        it.p1.copy(t); it.q1.copy(it.body.rotation()); if (Math.abs(s - it.v) > 1.6) onKnock(p.sound, Math.abs(s - it.v), t); it.v = s
        if (t.y < it.home.p.y - 25) { it.body.setTranslation(it.home.p, true); it.body.setRotation(it.home.q, true); it.body.setLinvel({ x: 0, y: 0, z: 0 }, true); it.body.setAngvel({ x: 0, y: 0, z: 0 }, true); it.p0.copy(it.home.p); it.p1.copy(it.home.p) }
      }
    },
    /** Put knocked-over things back once the car is far away. */
    tidy(x, z) { for (const p of pools) for (const it of p.items) if (it.body.isSleeping() && it.p1.distanceToSquared(it.home.p) > 0.3 && Math.hypot(it.p1.x - x, it.p1.z - z) > 120) { it.body.setTranslation(it.home.p, true); it.body.setRotation(it.home.q, true); it.p1.copy(it.home.p); it.p0.copy(it.home.p); it.q1.copy(it.home.q); it.q0.copy(it.home.q); it.body.sleep(); it.settle = 3; it.drawn = false } },
    draw(alpha, t, eye) {
      time.value = t; nala.offset.y = -((t * 0.35) % 1)
      for (const p of pools) { if (!(p.mesh.visible = !eye || p.items.some((it) => (it.p1.x - eye.x) ** 2 + (it.p1.z - eye.z) ** 2 < 32000))) continue; let dirty = false; p.items.forEach((it, i) => { if (it.settle <= 0 && it.drawn) return; it.drawn = it.settle <= 0; p.mesh.setMatrixAt(i, MM.compose(PP.lerpVectors(it.p0, it.p1, alpha), QQ.slerpQuaternions(it.q0, it.q1, alpha), one)); dirty = true }); if (dirty) p.mesh.instanceMatrix.needsUpdate = true }
    },
  }
}
