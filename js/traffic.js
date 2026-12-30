// Other road users: trucks, a hill bus, autos and cars with somebody at the wheel, and cows with right of way. Also builds the race cars.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import * as Q from './road.js'
import * as T from './textures.js'
import { box, cyl, paint } from './street.js'
import { shade } from './scenery.js'
import { clamp, lerp, rng } from './noise.js'

const strip = (g) => { const o = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(o.attributes)) if (!['position', 'normal', 'color'].includes(a)) o.deleteAttribute(a); return o }
const rbox = (w, h, d, c, x, y, z, r = 0.1) => paint(new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z), c)
const text = (g, t, x, y, size, color, max) => { g.font = `800 ${size}px ${T.FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(t, x, y, max) }
const panel = (w, h, draw, x, y, z, ry, res = 130) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: T.canvas(Math.round(w * res), Math.round(h * res), draw), roughness: 0.6 })); m.position.set(x, y, z); m.rotation.y = ry; return m }

// ---------- a small kit of parts, shared by every vehicle ----------
const GLASS = '#1d2a33', DARK = '#1b1a19', SEAM = '#55524e', RUBBER = '#26231f', CHROME = '#b9bcbd', AMBER = '#f08a1c', WARM = '#fdf6d8', RED = '#c4161c'
const as = (kind, g) => { g.kind = kind; return g } // glass, head and tail go into their own shiny or glowing meshes
const glass = (w, h, d, ...p) => as('glass', box(w, h, d, GLASS, ...p))
const both = (f) => [f(-1), f(1)]
/** A dark lip over a wheel, on the side at x. */
const arch = (x, z, r, c = RUBBER, t = 0.05) => [paint(new THREE.TorusGeometry(r, t, 5, 12, Math.PI).rotateY(Math.PI / 2).translate(x, r * 0.82, z), c), paint(new THREE.CircleGeometry(r, 14, 0, Math.PI).rotateY((Math.sign(x) * Math.PI) / 2).translate(x + Math.sign(x) * 0.016, r * 0.82, z), '#0f0e0e')]
/** Outline of a door as four thin seams, with its handle. */
const door = (x, y, z, h, d, handleZ = 0.32) => [box(0.012, h, 0.014, SEAM, x, y, z - d / 2), box(0.012, h, 0.014, SEAM, x, y, z + d / 2), box(0.012, 0.014, d, SEAM, x, y - h / 2, z), box(0.05, 0.04, 0.15, DARK, x * 1.01, y + h * 0.26, z - d * handleZ)]
/** Mirror on an arm: s is the side, x the body edge. */
const mirror = (s, x, y, z, w, h, out) => [box(out, 0.035, 0.035, DARK, s * (x + out / 2), y + h * 0.25, z), box(w, h, 0.07, DARK, s * (x + out), y, z), box(w * 0.78, h * 0.82, 0.02, '#8fa4b0', s * (x + out), y, z - 0.04)]

let base, shiny, headMat, rollMat
function materials() {
  if (base) return
  base = shade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05 }))
  shiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.35, envMapIntensity: 1.25 })
  headMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, emissive: '#ffe2a6', emissiveIntensity: 0 })
  rollMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.08 })
}
/** Sorts the parts into one body, one sheet of glass and two sets of lamps. */
function body(parts, ...extra) {
  const o = new THREE.Group(), heap = { body: [], glass: [], head: [], tail: [] }; o.wheels = []
  for (const p of parts.flat(9)) if (p.wheel) o.wheels.push(p.wheel); else heap[p.kind ?? 'body'].push(strip(p))
  o.tail = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: '#ff1a10', emissiveIntensity: 0 })
  for (const [k, mat] of [['body', base], ['glass', shiny], ['head', headMat], ['tail', o.tail]]) if (heap[k].length) { const m = new THREE.Mesh(mergeGeometries(heap[k]), mat); m.castShadow = k === 'body'; m.receiveShadow = true; o.add(m) }
  if (extra.length) o.add(...extra); return o
}
/** One wheel, a metre across the radius; every vehicle's wheels are copies of it, so they can roll. */
function wheelGeo() {
  const across = (a, w, n, c, y = 0, z = 0) => cyl(a, a, w, n, c, 0, y, z, 0, 0, Math.PI / 2), o = [across(1, 0.86, 20, '#171616'), across(0.94, 1, 20, '#201e1d'), across(0.6, 1.03, 14, '#b9b4a6'), across(0.5, 1.045, 14, '#8f8b80'), across(0.22, 1.14, 8, '#b3261e')]
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; o.push(across(0.055, 1.1, 5, '#4b4843', Math.sin(a) * 0.35, Math.cos(a) * 0.35)) }
  for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; o.push(box(0.8, 0.07, 0.1, '#100f0f', 0, Math.sin(a) * 0.985, Math.cos(a) * 0.985, 0, -a)) }
  return mergeGeometries(o.map(strip))
}

const near = (s, t) => ((t - s + Q.N * 1.5) % Q.N) - Q.N / 2 // signed distance from s to t along the road
const FLEET = [['gajraj', 320, 1, 7.5], ['himdhara', 900, -1, 8.6], ['sarathi', 560, 1, 6], ['shikhar', 1250, -1, 10], ['gajraj', 1650, -1, 7], ['chotu', 1480, 1, 9.6], ['dhaula', 2080, 1, 9.4], ['sarathi', 2480, -1, 6], ['kiran', 420, -1, 10], ['parivaar', 120, 1, 9], ['samrat', 760, 1, 10.5], ['musafir', 1050, 1, 9.6], ['kisan', 1900, -1, 8.2], ['bijli', 2300, 1, 10.4], ['aakash', 2700, -1, 10.8], ['kiran', 2560, 1, 9.8]]

/** Everyone else on the road. Drivers keep left, slow for bends, potholes, breakers and cows, go round anything left standing in the lane, and stop if you flag them down. */
export function buildTraffic(R, physics, rides, count = FLEET.length) {
  const rand = rng(61), list = FLEET.slice(0, count).map(([id, s, dir, top]) => { const r = rides.add(id); Object.assign(r, { s, s0: s, dir, top, v: top, l: -1.95 * dir, honk: rand() * 4, stuck: 0, aside: 0, resident: true }); r.onRoad(); return r })
  const F = new THREE.Vector3(), Rr = new THREE.Vector3(), U = new THREE.Vector3(), B = new THREE.Matrix4(); let parked = false
  function pose(c) { // rides on the same bumps as you do
    const f = c.s + c.axle * c.dir, r = c.s - c.axle * c.dir, a = Q.at(f, c.l + c.slide * c.axle), b = Q.at(r, c.l - c.slide * c.axle), w = c.h[0] * 0.8
    const y = (s) => (Q.surfaceY(s, c.l - w) + Q.surfaceY(s, c.l + w)) / 2, ya = y(f), yb = y(r), roll = (Q.surfaceY(c.s, c.l + w) - Q.surfaceY(c.s, c.l - w)) / (2 * w)
    F.set(a.x - b.x, ya - yb, a.z - b.z).normalize(); const m = Q.at(c.s); Rr.set(m.nx, roll, m.nz); if (c.dir > 0) Rr.negate(); U.crossVectors(F, Rr).normalize(); Rr.crossVectors(U, F)
    c.p1.set((a.x + b.x) / 2, (ya + yb) / 2, (a.z + b.z) / 2); c.q1.setFromRotationMatrix(B.makeBasis(Rr, U, F))
  }
  for (const c of list) c.slide = 0
  return {
    list, get parked() { return parked },
    /** The road is closed for a race: everyone waits out of sight, and carries on afterwards. */
    park(on) { if (on === parked) return; parked = on; for (const c of list) { c.body.setEnabled(!on); c.hidden = on } },
    /** Yours now, or simply no longer going anywhere. */
    leave(c) { const i = list.indexOf(c); if (i >= 0) list.splice(i, 1); c.v = 0; c.hailed = false },
    /** Back to work, somewhere you cannot see it happen. */
    move(c, awayFrom) { const i = list.indexOf(c); if (i >= 0) list.splice(i, 1); this.rejoin(c, awayFrom) },
    rejoin(c, awayFrom) { let s = c.s0, best = -1; for (let k = 0; k < 14; k++) { const t = Q.wrap(rand() * Q.N), d = Math.abs(near(awayFrom, t)), free = list.every((o) => Math.abs(near(o.s, t)) > 40 || o.dir !== c.dir); if (free && d > best) { best = d; s = t } } Object.assign(c, { s, l: -1.95 * c.dir, v: c.top * 0.7, slide: 0, stuck: 0, aside: 0, hailed: false, waited: 0 }); c.door(0); c.onRoad(); if (parked) { c.hidden = true; c.body.setEnabled(false) } list.push(c) },
    step(dt, car, blockers, sound) { // car: { s, l, x, y, z, speed, dir }; blockers: { s, l, still }
      if (parked) return
      for (const c of [...list]) {
        c.p0.copy(c.p1); c.q0.copy(c.q1)
        const k = Math.max(Math.abs(Q.at(c.s + c.dir * 8).k), Math.abs(Q.at(c.s).k)); let want = Math.min(c.top, Math.sqrt(3.2 / Math.max(0.004, k)))
        const { v } = Q.holeAt(c.s + c.dir * (c.axle + 2.5), c.l); if (v) want = Math.min(want, 4)
        for (const b of Q.BREAKERS) { const d = near(c.s, b.s) * c.dir; if (d > -c.axle - 1 && d < 9) want = Math.min(want, 2.8) }
        let blocked = false, wall = null; const stopFor = (s, l, room, w) => { const d = near(c.s, s) * c.dir; if (d > 0 && d < room + c.h[2] + 11 && Math.abs(l - c.l) < w) { want = Math.min(want, Math.max(0, (d - c.h[2] - room) * 0.9)); blocked = true; return d } return 0 }
        stopFor(car.s, car.l, 4, c.h[0] + 1.25); const byCar = blocked
        for (const o of list) if (o !== c) { const facing = o.dir !== c.dir; stopFor(o.s, o.l, o.h[2] + (facing ? (o.aside > 0 ? 17 : c.aside > 0 ? 0.8 : 2) : 2), 1.6) } // whoever is out on the wrong side is given room to finish
        for (const o of blockers) { const d = stopFor(o.s, o.l, o.room ?? 2.5, c.h[0] + 0.9); if (d && o.still) wall = o }
        // something is standing in the lane for good: wait for a gap, then go round it
        c.stuck = wall && c.v < 1.2 ? c.stuck + dt : Math.max(0, c.stuck - dt * 2); let lane = -1.95 * c.dir
        if (c.stuck > 0.9 && !c.aside && wall && wall.l * c.dir < 0.6 && list.every((o) => { const d = near(c.s, o.s) * c.dir; return o === c || o.dir === c.dir || d < -9 || d > 62 || (o.v < 0.3 && d > 34) }) && !(Math.abs(near(c.s, car.s)) < 40 && car.l * c.dir > 0 && Math.abs(car.l) < 3.6)) c.aside = 16
        if (c.aside > 0) {
          c.aside = Math.max(0, c.aside - dt); lane = 1.8 * c.dir; const inLane = (o, h) => { const d = near(c.s, o.s) * c.dir; return d > -c.h[2] - h - 3 && d < c.h[2] + h + 9 && o.l * c.dir < 0.6 }, shut = blockers.some((o) => inLane(o, (o.room ?? 7) - 5.5)) || list.some((o) => o !== c && o.dir === c.dir && inLane(o, o.h[2]))
          if (shut) { c.aside = Math.max(c.aside, 0.5); const over = Math.abs(c.l - lane); want = over > 1.3 ? 2 : Math.min(c.top, blocked && over < 0.5 ? want : 5) } else c.aside = 0
        }
        if (c.hailed) want = 0; if (c.held) want = 0
        const move = clamp((lane - c.l) * 1.6, -1, 1) * Math.min(1.7, c.v * 0.62); c.l += move * dt; c.slide += ((c.v > 0.5 ? move / c.v : 0) - c.slide) * Math.min(1, dt * 5); c.blink = c.hailed || c.aside > 0 || c.stuck > 1.5 ? 1 : 0
        c.roll0 = c.roll1; c.roll1 += c.v * dt; c.brake += ((want < c.v - 0.25 || c.v < 0.4 ? 1 : 0) - c.brake) * Math.min(1, dt * 9)
        c.v += clamp(want - c.v, -9 * dt, 2.2 * dt); if (c.v < 0.02 && want === 0) c.v = 0; c.s = Q.wrap(c.s + c.v * c.dir * dt); { const b = -c.dir * (Q.at(c.s + c.dir * c.axle).k * c.spec.base + c.slide * 1.4); c.turn += (clamp(b, -0.5, 0.5) - c.turn) * Math.min(1, dt * 6) }
        c.waited = c.v < 0.3 && !c.hailed && !c.held ? (c.waited ?? 0) + dt : 0; if (c.waited > 22 && Math.hypot(c.p1.x - car.x, c.p1.z - car.z) > 170) { this.move(c, car.s); continue } // hopelessly jammed and out of sight: start again somewhere clear
        const gap = near(c.s, car.s) * c.dir, far = Math.hypot(c.p1.x - car.x, c.p1.z - car.z)
        c.honk -= dt; if (c.honk < 0 && far < 60 && !c.hailed && ((byCar && c.v < 3) || (gap > 0 && gap < 34 && Math.abs(car.l - c.l) < 1.8))) { c.honk = 2.5 + rand() * 4; sound?.toot(c.horn, 1 - far / 70) }
        pose(c); if (c.first) { c.first = false; c.p0.copy(c.p1); c.q0.copy(c.q1); c.body.setTranslation(c.p1, true); c.body.setRotation(c.q1, true) }
        c.body.setNextKinematicTranslation(c.p1); c.body.setNextKinematicRotation(c.q1)
      }
    },
  }
}

// ---------- race cars: a low coupé of nobody's make, one colour and number each ----------
const LIVERY = [['#d6452b', '#f4efe2'], ['#1f63b0', '#f3c119'], ['#e9b91d', '#1b1a19'], ['#2c8a57', '#f4efe2'], ['#7a3fa0', '#f3c119'], ['#e8e6e0', '#d6452b'], ['#e27a1c', '#16324a'], ['#20a3a0', '#f4efe2']]
let rim
export function racer(n) {
  materials()
  const [c, k] = LIVERY[n % LIVERY.length], num = (g, w, h) => { g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, w, h); text(g, String(((n * 17 + 7) % 89) + 10), w / 2, h * 0.55, h * 0.86, '#151515') }
  const o = body([
    rbox(1.8, 0.42, 4.3, c, 0, 0.5, 0, 0.17), rbox(1.62, 0.24, 1.5, c, 0, 0.7, 1.2, 0.11), rbox(1.72, 0.32, 1.7, c, 0, 0.76, -1.15, 0.15), rbox(1.34, 0.42, 1.75, c, 0, 1.03, -0.3, 0.17), box(1.02, 0.05, 1.0, c, 0, 1.235, -0.36),
    glass(1.2, 0.5, 0.05, 0, 1.03, 0.62, 0, -0.88), glass(1.12, 0.6, 0.05, 0, 1.03, -1.22, 0, 1.0), both((s) => [glass(0.04, 0.25, 1.3, s * 0.665, 1.06, -0.3), box(0.05, 0.27, 0.06, c, s * 0.67, 1.06, -0.5), box(0.05, 0.1, 2.0, DARK, s * 0.9, 0.36, 0), door(s * 0.905, 0.6, 0.02, 0.34, 1.1), [1.28, -1.28].map((z) => [arch(s * 0.885, z, 0.37, c, 0.05)]), mirror(s, 0.72, 0.96, 0.52, 0.18, 0.11, 0.17),
      cyl(0.17, 0.17, 0.05, 16, DARK, s * 0.62, 0.72, 1.98, 0, Math.PI / 2 - 0.5), as('head', cyl(0.13, 0.13, 0.07, 16, WARM, s * 0.62, 0.725, 1.985, 0, Math.PI / 2 - 0.5)), box(0.34, 0.12, 0.05, DARK, s * 0.55, 0.42, 2.14), box(0.05, 0.36, 0.3, DARK, s * 0.5, 1.12, -1.92), box(0.04, 0.24, 0.42, k, s * 0.92, 1.33, -2.0), box(0.13, 0.024, 4.0, k, s * 0.17, 0.712, 0.2), box(0.13, 0.03, 1.05, k, s * 0.17, 1.247, -0.36)]),
    box(1.8, 0.05, 0.36, k, 0, 1.35, -2.0, 0, 0.1), box(1.86, 0.05, 0.3, DARK, 0, 0.24, 2.12), box(0.8, 0.14, 0.04, DARK, 0, 0.42, 2.15), box(1.5, 0.05, 0.05, DARK, 0, 0.83, -2.0), as('tail', box(1.46, 0.07, 0.05, RED, 0, 0.75, -2.03)), box(1.3, 0.16, 0.05, DARK, 0, 0.4, -2.15), both((s) => cyl(0.06, 0.06, 0.12, 10, CHROME, s * 0.12, 0.4, -2.17, 0, Math.PI / 2)), [0, 1, 2, 3].map((i) => box(0.9, 0.02, 0.07, DARK, 0, 0.925, -1.62 - i * 0.1)),
    { wheel: [0, 0, 0, 0, 0] }], panel(0.5, 0.4, num, 0.915, 0.62, -0.42, Math.PI / 2), panel(0.5, 0.4, num, -0.915, 0.62, -0.42, -Math.PI / 2))
  rim ??= wheelGeo(); o.rims = [[0.82, 1.28], [-0.82, 1.28], [0.82, -1.28], [-0.82, -1.28]].map(([x, z]) => { const m = new THREE.Mesh(rim, rollMat); m.scale.set(0.27, 0.335, 0.335); m.position.set(x, 0.335, z); m.rotation.order = 'YXZ'; m.castShadow = true; o.add(m); return m })
  o.color = c; o.half = [0.9, 0.55, 2.15]
  /** Wheels turned by the distance rolled, front pair steered. */
  o.roll = (d, steer = 0) => o.rims.forEach((m, i) => { m.rotation.x = d / 0.335; m.rotation.y = i < 2 ? steer : 0 })
  return o
}
export const liveries = LIVERY.map((l) => l[0])
