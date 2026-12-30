// Every vehicle you can get into: what it looks like, how it drives, where its door and seat are, and who is sitting in it.
import * as THREE from 'three'
import * as Q from './road.js'
import { loadFleet } from './fleet.js'
import { loadDetail } from './car.js'
import { PORSCHE } from './vehicle.js'
import { heightAt } from './land.js'
import { clamp, lerp, rng } from './noise.js'

export const RIDE = 0.46 // the driving body's origin sits this far above the ground
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, UP = new V3(0, 1, 0)
/** Speeds in m/s. voice: [idle Hz, extra Hz flat out, loudness, how muffled]. */
const TUNE = {
  kiran: { top: 22, boost: 31, push: 11, kick: 15, mass: 950, voice: [52, 80, 1, 1] }, shikhar: { top: 21, boost: 29, push: 10.4, kick: 14, mass: 1250, voice: [40, 58, 1.1, 0.8] }, samrat: { top: 22, boost: 31, push: 10.4, kick: 14.4, mass: 1300, voice: [40, 60, 1.05, 0.8] }, dhaula: { top: 19, boost: 26, push: 11, kick: 14.6, mass: 1100, voice: [42, 56, 1.15, 0.85] },
  parivaar: { top: 20, boost: 28, push: 9.8, kick: 13.2, mass: 1150, voice: [44, 60, 1, 0.8] }, chotu: { top: 18, boost: 25, push: 9.2, kick: 12, mass: 700, voice: [60, 84, 0.95, 1.1] }, aakash: { top: 23, boost: 33, push: 11.4, kick: 15.6, mass: 1200, voice: [46, 74, 1, 0.85] }, bijli: { top: 22, boost: 31, push: 13.5, kick: 17.4, mass: 1150, voice: [150, 330, 0.34, 1.6] },
  musafir: { top: 22, boost: 31, push: 10.2, kick: 14, mass: 900, voice: [50, 78, 0.95, 0.9] }, kisan: { top: 19, boost: 26, push: 9.8, kick: 12.8, mass: 1200, voice: [38, 52, 1.15, 0.8] }, gajraj: { top: 14.5, boost: 19.5, push: 7, kick: 9.4, mass: 3200, voice: [27, 34, 1.35, 0.65] }, himdhara: { top: 15.5, boost: 21, push: 7, kick: 9.4, mass: 3000, voice: [28, 36, 1.3, 0.65] }, sarathi: { top: 12.5, boost: 15.5, push: 7.4, kick: 9.4, mass: 520, voice: [66, 70, 1, 1.25] },
}
const HORN = { gajraj: 'truck', himdhara: 'truck', kisan: 'car', sarathi: 'auto' }
export const PAINTS = { kiran: ['#a3121a', '#e9e8e4', '#1d4e89', '#d9731a', '#3a3f45', '#0f5b57'], shikhar: ['#1d2126', '#e6e6e2', '#8a1f22', '#6b7278', '#2b5a45'], samrat: ['#7d2226', '#eceae4', '#8a7558', '#8b9095', '#1f2327'], dhaula: ['#b3201d', '#4f6a42', '#d2b984', '#1f242a', '#47708c'], parivaar: ['#ecebe6', '#94999d', '#6f5743', '#355f8c'], chotu: ['#e9e8e2', '#c1c4c6', '#a3222a', '#2a5fa8', '#d8c24a'], aakash: ['#24487a', '#eceae6', '#7c272b', '#757c81', '#23272b'], bijli: ['#e8ebec', '#1b6fb5', '#0e6b62', '#2a2d31'], musafir: ['#eae9e3', '#22242a', '#7e8488', '#6d2025'], kisan: ['#ecebe4', '#7a8a5e', '#5f6b72', '#a8531c'], gajraj: ['#c9421f', '#1d5aa0', '#d9861f', '#1c6b45'], himdhara: ['#ecebe4', '#e6e9ea'], sarathi: ['#1f7a45', '#111315', '#1f5f9c'] }

/** Ground height for anything that isn't touching the physics: road, circuit or hillside. */
export function footing(x, z) { const n = Q.nearest(x, z, 12); if (n && n.d < 6) return Q.surfaceY(n.s, n.l); const c = Q.CIRCUIT.nearest(x, z, 9); if (c && c.d < 7) return Q.CIRCUIT.at(c.s, c.l).y; return heightAt(x, z) }
/** How something with these wheels sits at x, z, facing yaw. */
export function settle(x, z, yaw, zf, zr, track, p, q, ground = footing) {
  const s = Math.sin(yaw), c = Math.cos(yaw), y = (X, Z) => ground(x + c * X + s * Z, z - s * X + c * Z), a = y(track, zf), b = y(-track, zf), d = y(track, zr), e = y(-track, zr), f = (a + b) / 2, r = (d + e) / 2, F = new V3(s * (zf - zr), f - r, c * (zf - zr)).normalize(), L = new V3(c * 2 * track, (a + d) / 2 - (b + e) / 2, -s * 2 * track).normalize(), U = new V3().crossVectors(F, L).normalize(); L.crossVectors(U, F)
  q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(L, U, F)); const m = lerp(r, f, -zr / (zf - zr)); return p.set(x, m, z)
}

/** What the figure needs to know: door, seat, pedals, steering wheel. */
export function seatOf(kind) {
  const d = kind.d, sp = d.spec, h = d.hinge; return { side: h ? Math.sign(h.at[0]) : -1, hip: d.id === 'sarathi' ? [0, 0.9, 0.1] : [d.seat[0], d.seat[1] + 0.02, d.seat[2] - 0.02], floor: d.floor + 0.01, pedal: d.pedal, wheel: d.steer, hinge: h?.at, handle: h?.handle, len: h?.len, open: h?.open ?? 0, roof: d.heavy ? 9 : sp.H, half: Math.abs(h?.at[0] ?? sp.half) + 0.02 }
}
export const PORSCHE_SEAT = { side: 1, hip: [0.345, 0.43, -0.13], floor: 0.2, pedal: [0.345, 0.3, 0.74], wheel: { at: [0.345, 0.857, 0.19], tilt: 0.3665, r: 0.172 }, hinge: [0.83, 0, 0.63], handle: [0.9, 0.7, -0.4], len: 1.12, open: 1.05, roof: 1.27, half: 0.87 }

export async function buildRides({ R, physics, scene, car, data, touch }) {
  const kinds = await loadFleet(data), all = [], NEAR = touch ? 13 : 21, MID = touch ? 48 : 80; let plateNo = 20
  const specs = {}
  function physicsOf(id) { // measurements for the driving physics
    if (id === 'porsche') return PORSCHE; if (specs[id]) return specs[id]; const k = kinds[id], sp = k.spec, t = TUNE[id], half = sp.half, H = sp.H, heavy = k.heavy, ZR = id === 'gajraj' ? -4.15 : sp.ZR, zr = id === 'gajraj' ? -2.65 : sp.zr, x = id === 'sarathi' ? 0.5 : sp.track, lo = heavy ? 0.66 : 0.5, belt = heavy ? Math.min(2.5, H) : Math.min(1.08, H - 0.4), mid = (sp.ZF + ZR) / 2, boxes = [[half, (belt - lo) / 2, (sp.ZF - ZR) / 2, (belt + lo) / 2 - RIDE, mid]]
    boxes.push(heavy ? [half - 0.06, (H - belt) / 2 + 0.1, (sp.ZF - ZR) / 2 - 0.2, (H + belt) / 2 - RIDE - 0.1, mid] : id === 'kisan' ? [half - 0.16, (H - belt) / 2 + 0.08, 0.75, (H + belt) / 2 - RIDE - 0.08, 0.72] : [half - 0.16, (H - belt) / 2 + 0.08, sp.len * 0.3, (H + belt) / 2 - RIDE - 0.08, -0.35])
    return (specs[id] = { ...t, id, back: heavy ? 6 : 8, lock: heavy ? 0.5 : id === 'sarathi' ? 0.62 : 0.56, R: sp.R, base: sp.zf - zr, len: sp.ZF - ZR, half, H, ZF: sp.ZF, ZR, zf: sp.zf, zr, track: sp.track, boxes, wheels: [[x, sp.zf, true], [-x, sp.zf, true], [x, zr, false], [-x, zr, false]].map(([a, b, front]) => ({ x: a, z: b, front })) })
  }
  Object.assign(PORSCHE, { id: 'porsche', H: 1.3, ZF: 2.25, ZR: -2.3, zf: 1.165, zr: -1.29, track: 0.77, voice: [56, 96, 1, 1] })

  class Ride {
    constructor(id, o = {}) {
      this.id = id; this.kind = kinds[id] ?? null; this.spec = physicsOf(id); this.name = this.kind ? this.kind.name : 'GT3 RS'; this.what = this.kind ? this.kind.kind : 'Sports car'; this.horn = HORN[id] ?? 'car'; this.seat = this.kind ? seatOf(this.kind) : PORSCHE_SEAT
      this.p0 = new V3(); this.p1 = new V3(); this.q0 = new Q4(); this.q1 = new Q4(); this.pos = new V3(); this.quat = new Q4(); this.state = 'parked'; this.driver = null; this.far = 1e9; this.roll0 = this.roll1 = this.brake = this.turn = this.v = 0; this.open = 0; this.blink = 0; this.lamp = 0
      if (this.kind) { const list = PAINTS[id], n = plateNo++; this.look = this.kind.make({ paint: o.paint ?? list[n % list.length], paint2: id === 'himdhara' ? ['#1f7a4a', '#1f4f8f'][n % 2] : id === 'sarathi' ? '#e0ac1c' : '#111214', hire: this.kind.heavy || id === 'sarathi' || (id === 'musafir' && n % 2 === 0), plate: `HP ${['01', '34', '58', '66', '32'][n % 5]} ${'ABCDEK'[n % 6]} ${String(1000 + ((n * 2741) % 8999))}` }); this.group = this.look.group } else { this.group = new THREE.Group(); this.look = porscheLook(car, this.group) }
      scene.add(this.group); this.group.matrixAutoUpdate = true; this.make()
    }
    /** A body of its own for when nobody is driving it: solid, heavy, and it can be nudged. */
    make() {
      const b = (this.body = physics.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -90, 0).setLinearDamping(1.2).setAngularDamping(2.5))), sp = this.spec; this.cols = sp.boxes.map(([x, y, z, cy, cz]) => physics.createCollider(R.ColliderDesc.cuboid(x, y, z).setTranslation(0, cy + RIDE, cz).setFriction(0.3).setDensity(1), b))
      this.skid = physics.createCollider(R.ColliderDesc.roundCuboid(sp.track * 0.9, 0.2, (sp.zf - sp.zr) / 2 + 0.1, 0.05).setTranslation(0, 0.27, (sp.zf + sp.zr) / 2).setFriction(0.8).setDensity(1), b); b.setAdditionalMass(sp.mass, true); b.userData = { ride: this }
    }
    get h() { const s = this.spec; return (this.box ??= [s.half, s.H / 2, s.len / 2]) }
    get axle() { return this.spec.base / 2 }
    /** Stand it somewhere, still. */
    park(p, q) { this.state = 'parked'; this.v = 0; this.p0.copy(p); this.p1.copy(p); this.q0.copy(q); this.q1.copy(q); this.pos.copy(p); this.quat.copy(q); const b = this.body; b.setEnabled(true); b.setBodyType(R.RigidBodyType.Dynamic, true); b.setTranslation({ x: p.x, y: p.y + 0.03, z: p.z }, true); b.setRotation(q, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); this.skid.setEnabled(true); this.home = [p.x, p.z]; this.asleep = false }
    /** On the road, moved along by the traffic. */
    onRoad() { this.state = 'road'; const b = this.body; b.setEnabled(true); b.setBodyType(R.RigidBodyType.KinematicPositionBased, true); this.skid.setEnabled(false); this.first = true }
    /** Yours: the driving physics carries it now. */
    taken() { this.state = 'you'; this.body.setEnabled(false) }
    /** Reads a parked vehicle back from the physics. Far from you nothing solid is loaded under it, so there it simply stays put. */
    settle(near) { if (this.state !== 'parked') return; const b = this.body; if (near !== !this.asleep) { this.asleep = !near; b.setEnabled(near); if (near) { b.setTranslation({ x: this.p1.x, y: this.p1.y + 0.02, z: this.p1.z }, true); b.setRotation(this.q1, true) } } this.p0.copy(this.p1); this.q0.copy(this.q1); if (!near) return; const t = b.translation(), q = b.rotation(); this.p1.set(t.x, t.y - 0.02, t.z); this.q1.set(q.x, q.y, q.z, q.w) }
    place(a) { this.pos.lerpVectors(this.p0, this.p1, a); this.quat.slerpQuaternions(this.q0, this.q1, a); this.group.position.copy(this.pos); this.group.quaternion.copy(this.quat) }
    door(k) { this.open = k; this.look.door(k) }
    /** From this ride's own space to the world. */
    toWorld(p) { return p.applyQuaternion(this.quat).add(this.pos) }
    get yaw() { const f = new V3(0, 0, 1).applyQuaternion(this.quat); return Math.atan2(f.x, f.z) }
  }
  const rides = {
    kinds, all, NEAR, MID, Ride,
    /** Fetches the close-up versions one after another while nothing else is going on. */
    async stock() { for (const k of Object.values(kinds)) { await new Promise((r) => setTimeout(r, 900)); await k.detail().catch(() => {}) } },
    add(id, o) { const r = new Ride(id, o); all.push(r); return r },
    /** The vehicle whose driver's door is nearest, within reach. */
    nearest(p, reach, skip) { let best = null, bd = reach; for (const r of all) { if (r === skip || r.hidden || Math.abs(r.pos.y - p.y) > 2.6 || Math.hypot(r.pos.x - p.x, r.pos.z - p.z) > reach + 5) continue; const v = new V3(p.x, p.y, p.z).sub(r.pos).applyQuaternion(r.quat.clone().invert()), sp = r.spec, dx = Math.max(0, Math.abs(v.x) - sp.half), dz = Math.max(0, v.z - sp.ZF, sp.ZR - v.z), d = Math.hypot(dx, dz); if (d < bd) { bd = d; best = r } } return best && { ride: best, d: bd } },
    /** Levels of detail, lamps and wheels, once a frame. */
    draw(a, dt, cam, night, focus) {
      for (const r of all) {
        if (r.hidden) { r.group.visible = false; continue } r.group.visible = true; if (r.state !== 'you') r.place(a)
        r.far = r.pos.distanceTo(cam); const l = r === focus || r.far < NEAR + r.spec.len * 0.4 + (r.look.at === 0 ? 3 : 0) ? 0 : r.far < MID + (r.look.at === 1 ? 6 : 0) ? 1 : 2; if (r.kind) r.look.level(l)
        if (r.state !== 'you' && r.kind) { const roll = lerp(r.roll0, r.roll1, a) / r.spec.R; for (const w of r.look.wheels) { w.spin.rotation.x = roll; w.hub.rotation.y = w.front ? r.turn : 0; w.hub.position.y = r.spec.R } r.look.steer(r.turn * 2.6); const on = r.state === 'road'; r.look.lamps(on ? 0.35 + night * 2.6 : 0.05, (on ? 0.25 + night * 1.9 : 0.08) + r.brake * 1.5, r.blink > 0 && (performance.now() / 400) % 1 < 0.5 ? 2.4 : 0.05) }
      }
    },
  }
  return rides
}

/** The Porsche seen through the same eyes as the others: the detailed model steps in while its door is moving. */
function porscheLook(car, group) {
  let rig = null, want = false; const shell = car.group.children.filter((c) => !c.isLight && !(c.type === 'Object3D' && !c.children.length) && c !== car.group.userData.contact)
  const L = { at: 0, wheels: [], extras: { visible: true }, glow: [], steer(a) { if (rig) rig.sw.quaternion.setFromAxisAngle(rig.axis, a) }, level() {}, lamps() {},
    /** Fetch the detailed car quietly, so the door can open the moment it is needed. */
    prepare() { if (want) return; want = true; loadDetail().then((src) => {
      const m = src.clone(true), door = new THREE.Group(), hinge = PORSCHE_SEAT.hinge; door.position.set(...hinge); m.updateMatrixWorld(true)
      const holder = new THREE.Group(); holder.add(m, door); holder.updateMatrixWorld(true); for (const n of ['door_L', 'doorpanel_L', 'mirror_L']) { const o = m.getObjectByName(n); if (o) door.attach(o) }
      m.traverse((o) => { if (!o.isMesh || o.material.name !== 'glass' || o.parent.name === 'headlightglass_L') return; // the driver's window goes with the door
        const g = o.geometry, p = g.attributes.position, ix = g.index, inD = [], rest = [], v = new V3(); if (!ix) return; const M = o.matrixWorld; for (let i = 0; i < ix.count; i += 3) { let x = 0, z = 0, y = 0; for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, ix.getX(i + k)).applyMatrix4(M); x += v.x / 3; y += v.y / 3; z += v.z / 3 } (x > 0.5 && z > -0.62 && z < 0.62 && y > 0.8 && x > 0.62 - (y - 0.85) * 0.5 ? inD : rest).push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)) }
        if (!inD.length) return; const a = g.clone(), b = g.clone(); a.setIndex(rest); b.setIndex(inD); o.geometry = a; const w = new THREE.Mesh(b, o.material); w.renderOrder = o.renderOrder; w.applyMatrix4(M); holder.add(w); door.attach(w) })
      const sw = m.getObjectByName('steering_wheel'), hub = new THREE.Group(), W = PORSCHE_SEAT.wheel; hub.position.set(...W.at); holder.add(hub); holder.updateMatrixWorld(true); if (sw) hub.attach(sw)
      holder.visible = false; group.add(holder); rig = { holder, door, sw: hub, axis: new V3(0, Math.sin(W.tilt), -Math.cos(W.tilt)) }; if (L.k) L.door(L.k)
    }).catch(() => { want = false }) }, k: 0,
    get ready() { return !!rig },
    /** Show the detailed car (with a door that opens and an interior to sit in) instead of the light one. */
    detailed(on) { if (!rig) return; rig.holder.visible = on; for (const s of shell) s.visible = !on },
    door(k) { L.k = k; if (rig) rig.door.rotation.y = -k * PORSCHE_SEAT.open } }
  return L
}

/** Quiet places to leave vehicles standing: beside houses, at the tea stalls, by the lake, in the circuit's paddock. */
export function parkingSpots(physics, R, count) {
  const rand = rng(97), spots = [], test = (x, z, yaw, h) => { const p = new V3(), q = new Q4(); settle(x, z, yaw, 1.3, -1.3, 0.8, p, q); const up = new V3(0, 1, 0).applyQuaternion(q); if (up.y < 0.97) return null; let max = 0; for (const [a, b] of [[1, 2.4], [-1, 2.4], [1, -2.4], [-1, -2.4], [0, 0]]) { const X = x + Math.cos(yaw) * a + Math.sin(yaw) * b, Z = z - Math.sin(yaw) * a + Math.cos(yaw) * b, l = p.y + (F.set(X - x, 0, Z - z).applyQuaternion(q).y); max = Math.max(max, Math.abs(footing(X, Z) - l)) } return max > h ? null : { p, q, yaw } }, F = new V3()
  for (let k = 0; k < 2600 && spots.length < count; k++) {
    const s = k < 40 ? Q.wrap(Q.START + 14 + k * 1.6) : rand() * Q.N, side = rand() < 0.5 ? -1 : 1, l = side * (6.15 + rand() * 0.7), a = Q.at(s, l); if (Q.onBridge(s) || Math.abs(Q.at(s).k) > 0.03 || spots.some((o) => Math.hypot(o.p.x - a.x, o.p.z - a.z) < (k < 1200 ? 95 : 55))) continue; const t = Q.at(s), yaw = Math.atan2(t.tx, t.tz) + (side > 0 ? Math.PI : 0) + (rand() - 0.5) * 0.12, r = test(a.x, a.z, yaw, 0.3); if (!r) continue
    const hit = physics.intersectionWithShape({ x: a.x, y: r.p.y + 1.35, z: a.z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, new R.Cuboid(1.25, 0.85, 2.9)); if (hit) continue; if (Q.CIRCUIT.nearest(a.x, a.z, 9) || Q.trail(a.x, a.z)?.d < 4 || Q.spur(a.x, a.z, 3)) continue; spots.push({ ...r, s, l })
  }
  return spots
}
