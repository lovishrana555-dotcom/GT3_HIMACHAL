// How people move. Feet are planted and stay planted; hips, spine, arms and head follow from where the feet are.
// Everything is solved from a pose { hip, yaw, lean, side, twist, feet, hands, look }, so walking, sitting and climbing in blend into one another.
import * as THREE from 'three'
import { clamp, lerp } from './noise.js'
import { sample, rhythm, strike } from './gait.js'

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }, near = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), m4 = new THREE.Matrix4(), t0 = new V3(), t1 = new V3(), t2 = new V3(), t3 = new V3(), t4 = new V3(), q0 = new Q4(), q1 = new Q4(), q2 = new Q4(), eu = new THREE.Euler()
/** The turn that carries axes (dir, hinge) of the resting body onto the wanted ones. */
function basis(out, dir, hinge) { t3.crossVectors(hinge, dir).normalize(); t4.crossVectors(dir, t3).normalize(); m4.makeBasis(t4, dir, t3); return out.setFromRotationMatrix(m4) }
const SIDES = ['L', 'R'], SGN = { L: 1, R: -1 }
const OUT = 0.15, WIDE = 0.008 // toes turned out when standing; a touch more room between the knees than the average
export const BALL = new V3(0.008, -0.058, 0.134), HEEL = new V3(0, -0.088, -0.07), ANKLE = 0.088

export class Rig {
  constructor(person) {
    this.p = person; const { B } = person, at = (this.at = {}), up = (this.up = {}); this.B = B; this.w = {}
    for (const n in B) { const b = B[n], par = b.parent?.isBone ? b.parent.name : null; up[n] = par; at[n] = b.userData.rest.clone(); this.w[n] = { p: new V3(), q: new Q4() } }
    this.limbs = {}
    for (const s of SIDES) { this.limbs['arm' + s] = this.limb('arm' + s, 'fore' + s, 'hand' + s); this.limbs['thigh' + s] = this.limb('thigh' + s, 'shin' + s, 'foot' + s); const f = this.at['fingA' + s].clone().normalize(), z = new V3(0, 0, 1).addScaledVector(f, -f.z).normalize(); this['hand' + s] = { along: f, fwd: z, curl: z.clone().multiplyScalar(-SGN[s]), rest: basis(new Q4(), f, z).invert() } }
  }
  limb(a, b, c) { const d1 = this.at[b].clone(), d2 = this.at[c].clone(), l1 = d1.length(), l2 = d2.length(), d = d1.clone().add(d2).normalize(), k = d1.clone().addScaledVector(d, -d1.dot(d)).normalize(), h = new V3().crossVectors(k, d).normalize(); d1.normalize(); d2.normalize(); return { a, b, c, l1, l2, r1: basis(new Q4(), d1, h).invert(), r2: basis(new Q4(), d2, h).invert(), d1, h } }
  /** Where the joint is, given its parent. */
  joint(n) { const u = this.up[n], w = this.w[n]; if (u) w.p.copy(this.at[n]).applyQuaternion(this.w[u].q).add(this.w[u].p); return w.p }
  put(n, q) { const u = this.up[n], w = this.w[n]; this.joint(n); w.q.copy(q); const b = this.B[n]; if (u) b.quaternion.copy(this.w[u].q).invert().multiply(q); else b.quaternion.copy(q); return w }
  /** Extra turn on top of the parent's. */
  bend(n, x, y, z) { q0.setFromEuler(eu.set(x, y, z, 'YXZ')); return this.put(n, q1.copy(this.w[this.up[n]].q).multiply(q0)) }
  /** Two bones reaching for a point; pole is the way the knee or elbow points. k < 1 blends with what the limb was doing. */
  reach(name, target, pole, k = 1) {
    const L = this.limbs[name], a = this.joint(L.a), d = t0.copy(target).sub(a), far = L.l1 + L.l2; let l = d.length(); d.divideScalar(l || 1); l = clamp(l, Math.abs(L.l1 - L.l2) + 0.03, far * 0.9985)
    const e = t1.copy(pole).addScaledVector(d, -pole.dot(d)); if (e.lengthSq() < 1e-6) e.set(0.01, 0.02, 1); e.normalize(); const c = clamp((L.l1 * L.l1 + l * l - L.l2 * L.l2) / (2 * L.l1 * l), -1, 1), s = Math.sqrt(1 - c * c)
    const h = new V3().crossVectors(e, d).normalize(), d1 = new V3().copy(d).multiplyScalar(c).addScaledVector(e, s), d2 = new V3().copy(d).multiplyScalar(l).addScaledVector(d1, -L.l1).normalize()
    this.aim(L, d1, d2, h, k); return this.joint(L.c)
  }
  aim(L, d1, d2, h, k = 1, h2 = h) {
    basis(q2, d1, h).multiply(L.r1); if (k < 1) q2.copy(q0.copy(this.w[L.a].q)).slerp(basis(new Q4(), d1, h).multiply(L.r1), k); this.put(L.a, q2)
    const f = basis(new Q4(), d2, h2).multiply(L.r2); if (k < 1) f.copy(q0.copy(this.w[L.b].q).slerp(f, k)); this.put(L.b, f)
  }
  /** An arm by its angles: a swings it forward, out lifts it sideways, e bends the elbow, turn is the way the elbow opens, roll twists the sleeve and hand without moving them. */
  swing(s, a, out, e, turn = 0, roll = 0) {
    const g = SGN[s], q = this.w.chest.q, d1 = new V3(g * Math.sin(out), -Math.cos(a) * Math.cos(out), Math.sin(a) * Math.cos(out)), h = new V3(-1, 0, 0); h.addScaledVector(d1, -h.dot(d1)).normalize().applyAxisAngle(d1, g * turn); const d2 = d1.clone().applyAxisAngle(h, e), h2 = h.clone(); if (roll) { h.applyAxisAngle(d1, g * roll); h2.applyAxisAngle(d2, g * roll) }
    this.aim(this.limbs['arm' + s], d1.applyQuaternion(q), d2.applyQuaternion(q), h.applyQuaternion(q), 1, h2.applyQuaternion(q)); this.put('hand' + s, q1.copy(this.w['fore' + s].q))
  }
  /** Hand turned so the fingers run along `along` with the thumb side towards `thumb`; k blends from the forearm's own line. */
  palm(s, along, thumb, k = 1) { const f = basis(new Q4(), t0.copy(along).normalize(), t1.copy(thumb)).multiply(this['hand' + s].rest); this.put('hand' + s, q1.copy(this.w['fore' + s].q).slerp(f, k)) }
  grip(s, g, thumb = g) { const H = this['hand' + s], w = this.w['hand' + s].q; for (const [n, a] of [['fingA', 0.12 + 1.2 * g], ['fingB', 0.1 + 1.25 * g]]) { q0.setFromAxisAngle(H.curl, a); this.put(n + s, q1.copy(this.w[this.up[n + s]].q).multiply(q0)) } q0.setFromAxisAngle(t0.copy(H.along).addScaledVector(H.fwd, 0.4).normalize(), SGN[s] * (0.1 + 0.55 * thumb)); this.put('thumb' + s, q1.copy(w).multiply(q0)) }

  /** pose: see Mover.pose(). Positions are in the space of the person's root. */
  solve(P) {
    const w = this.w, hb = this.B.hips; hb.position.copy(P.hip); this.p.sphere?.center.copy(P.hip); w.hips.p.copy(P.hip); q1.setFromAxisAngle(Y, P.yaw + P.hipYaw).multiply(q0.setFromEuler(eu.set(P.tilt, 0, P.roll, 'YXZ'))); this.put('hips', q1.clone())
    const tw = P.twist - P.hipYaw; this.bend('spine', P.lean * 0.42, tw * 0.45, P.side * 0.45 - P.roll * 0.6); this.bend('chest', P.lean * 0.58 + P.breath * 0.012, tw * 0.55, P.side * 0.55 - P.roll * 0.4)
    // the head keeps level and looks where he is going
    { const want = q2.setFromEuler(eu.set(P.lookX * 0.75 + P.nod, P.yaw + P.lookY * 0.8, P.side * 0.35, 'YXZ')), c = w.chest.q; this.put('neck', q1.copy(c).slerp(want, 0.5)); this.put('head', q1.copy(c).slerp(want, 0.93)) }
    for (const s of SIDES) {
      const H = P.hands[s], g = SGN[s]; this.bend('clav' + s, 0, g * -0.1 * clamp(H.a) + H.fwd * -g * 0.35, g * (H.up * 0.5 + 0.03 * P.breath * 0.3))
      this.swing(s, H.a, H.out, H.e, H.turn, H.roll); if (H.k > 0.002) { const tip = H.at; this.reach('arm' + s, tip, t2.copy(H.pole).applyQuaternion(q1.setFromAxisAngle(Y, P.yaw)).clone(), H.k); if (H.along) this.palm(s, H.along, H.thumb, H.k); else this.put('hand' + s, q1.copy(w['fore' + s].q)) }
      this.grip(s, H.grip)
    }
    for (const s of SIDES) {
      const F = P.feet[s], ky = P.yaw + P.hipYaw * 0.5 + clamp(near(P.yaw, F.yaw), -0.9, 0.9) * 0.5, pole = t2.set(SGN[s] * 0.12, 0, 1).applyQuaternion(q1.setFromAxisAngle(Y, ky)).clone(); if (F.knee) pole.copy(F.knee)
      this.reach('thigh' + s, F.p, pole); this.put('foot' + s, F.q); if (F.toe) { q0.setFromAxisAngle(X, -F.toe); this.put('toe' + s, q1.copy(F.q).multiply(q0)) } else this.put('toe' + s, F.q)
    }
    if (this.p.look?.who === 'woman') { const l = this.p.mat.userData.u.legs.value; SIDES.forEach((s, i) => ['thigh', 'shin', 'foot'].forEach((n, k) => l[i * 3 + k].copy(w[n + s].p))) }
  }
}
const hand = () => ({ a: 0, out: 0.1, e: 0.2, turn: 0.1, roll: 0, grip: 0.22, k: 0, at: new V3(), pole: new V3(0, -0.4, -1), along: null, thumb: null, up: 0, fwd: 0 })
export const blankPose = () => ({ hip: new V3(0, 0.95, 0), yaw: 0, hipYaw: 0, tilt: 0, roll: 0, lean: 0, side: 0, twist: 0, lookX: 0, lookY: 0, nod: 0, breath: 0, hands: { L: hand(), R: hand() }, feet: { L: { p: new V3(), q: new Q4(), yaw: 0, toe: 0, knee: null }, R: { p: new V3(), q: new Q4(), yaw: 0, toe: 0, knee: null } } })
export function mixPose(o, a, b, k) {
  o.hip.lerpVectors(a.hip, b.hip, k); o.yaw = a.yaw + near(a.yaw, b.yaw) * k; for (const n of ['hipYaw', 'tilt', 'roll', 'lean', 'side', 'twist', 'lookX', 'lookY', 'nod', 'breath']) o[n] = lerp(a[n], b[n], k)
  for (const s of SIDES) { const A = a.hands[s], Bb = b.hands[s], H = o.hands[s], ka = A.k * (1 - k), kb = Bb.k * k; for (const n of ['a', 'out', 'e', 'turn', 'roll', 'grip', 'up', 'fwd']) H[n] = lerp(A[n], Bb[n], k); H.k = Math.min(1, ka + kb); if (H.k > 0) { const u = kb / (ka + kb); H.at.lerpVectors(A.k ? A.at : Bb.at, Bb.k ? Bb.at : A.at, u); H.pole.lerpVectors(A.pole, Bb.pole, u); const m = u > 0.5 ? Bb : A; H.along = m.along; H.thumb = m.thumb }
    const F = a.feet[s], G = b.feet[s], O = o.feet[s]; O.p.lerpVectors(F.p, G.p, k); O.q.copy(F.q).slerp(G.q, k); O.yaw = F.yaw + near(F.yaw, G.yaw) * k; O.toe = lerp(F.toe, G.toe, k); O.knee = k > 0.5 ? G.knee : F.knee }
  return o
}

/** Walking, jogging, running, turning on the spot, jumping and landing, on any slope. The strides are real people's (see gait.js);
 *  what is added here is keeping every planted foot where it was put, and starting, stopping and leaning. ground(x, z, y) gives the height underfoot. */
export class Mover {
  constructor(person, ground) {
    this.rig = new Rig(person); this.person = person; this.ground = ground; this.pose = blankPose(); this.phase = Math.random(); this.t = Math.random() * 40
    this.run = this.air = this.drop = this.dropV = this.fall = this.leanA = this.sideA = this.looks = this.lookv = this.lead = 0; this.v = 0; this.yaw = 0; this.yawV = 0; this.pv = 0; this.go = 0; this.under = 0; this.stood = 0; this.first = 'R'; this.last = new V3()
    this.S = { L: {}, R: {} }; this.arm = { L: { a: 0.03, e: 0.3, va: 0, ve: 0 }, R: { a: 0.03, e: 0.3, va: 0, ve: 0 } }
    this.feet = {}; for (const s of SIDES) this.feet[s] = { s, c: new V3(), from: new V3(), to: new V3(), yaw: 0, on: true, step: 0, pitch: 0, toe: 0, lift: 0, ex: 0, ez: 0, ey: 0, ep: 0, u: 0, ry: 0, rx: 0, hr: 0, gy: 0, up: 0, late: false }
  }
  /** Set down somewhere new, feet together. */
  place(pos, yaw) { this.yaw = yaw; this.v = this.pv = this.run = this.air = this.fall = this.drop = this.dropV = this.go = this.yawV = this.stood = 0; this.was = false; for (const s of SIDES) { const f = this.feet[s]; this.rest(f, pos, yaw, f.c); f.yaw = yaw + SGN[s] * OUT; f.on = true; f.air = false; f.step = f.pitch = f.lift = f.toe = f.ep = f.hr = 0; this.tilt(f) } this.base = pos.y }
  rest(f, pos, yaw, out) { const g = SGN[f.s] * 0.108, z = f.s === 'L' ? 0.045 : -0.03; out.set(pos.x + Math.cos(yaw) * g + Math.sin(yaw) * z, pos.y, pos.z - Math.sin(yaw) * g + Math.cos(yaw) * z); out.y = this.ground(out.x, out.z, pos.y); return out }
  /** How the ground slopes under a foot. */
  tilt(f) { const sx = Math.sin(f.yaw), sz = Math.cos(f.yaw), a = this.ground(f.c.x + sx * 0.14, f.c.z + sz * 0.14, f.c.y), b = this.ground(f.c.x - sx * 0.08, f.c.z - sz * 0.08, f.c.y), l = this.ground(f.c.x + sz * 0.05, f.c.z - sx * 0.05, f.c.y), r = this.ground(f.c.x - sz * 0.05, f.c.z + sx * 0.05, f.c.y); f.rx = clamp(-Math.atan2(a - b, 0.22), -0.55, 0.55); f.ry = clamp(Math.atan2(l - r, 0.1), -0.35, 0.35) }
  /** A planted foot can only be twisted so far from the way he faces; then it turns on its ball, as a real one does. */
  pivot(f, most) { const d = near(this.yaw, f.yaw); if (Math.abs(d) <= most) return; const y = this.yaw + Math.sign(d) * most, s0 = Math.sin(f.yaw), c0 = Math.cos(f.yaw), s1 = Math.sin(y), c1 = Math.cos(y); f.c.x += (s0 - s1) * BALL.z; f.c.z += (c0 - c1) * BALL.z; f.yaw = y }
  /** The ankle from the sole: rolling over the heel at first and the ball of the foot at the end, toes flat as long as they carry weight. */
  ankle(f, pos) {
    const F = this.pose.feet[f.s]; F.yaw = f.yaw; q1.setFromAxisAngle(Y, f.yaw).multiply(q2.setFromEuler(eu.set(f.rx, 0, f.ry, 'YXZ'))); F.q.copy(q1).multiply(q0.setFromAxisAngle(X, f.pitch)); const pv = f.pitch > 0 ? BALL : HEEL; t0.copy(pv).setY(pv.y + ANKLE).applyQuaternion(q1).add(f.c); t0.y += f.lift; t1.copy(pv).applyQuaternion(F.q); F.p.copy(t0).sub(t1).sub(pos)
    F.toe = clamp(f.on ? f.pitch : Math.max(f.toe, f.pitch - f.lift * 11), 0, 0.95)
  }
  /** i: { speed, yaw, up (off the ground), vy, fall 0..1, look (world yaw), lookX, slope } */
  update(dt, pos, i) {
    this.t += dt; const P = this.pose, e = (k) => 1 - Math.exp(-dt * k), t = this.t, v = (this.v += (i.speed - this.v) * e(18)), dy = near(this.yaw, i.yaw); this.yaw = i.yaw; this.yawV += (clamp(dy / Math.max(dt, 1e-3), -7, 7) - this.yawV) * e(10); const acc = clamp((v - this.pv) / Math.max(dt, 1e-3), -14, 14); this.pv = v
    this.run += (smooth(2.05, 2.7, v) - this.run) * e(12); const run = this.run, up = i.up ? 1 : 0; this.air += (up - this.air) * e(up ? 12 : 16); this.fall = i.fall ?? 0
    const go = v > 0.2 && !i.up; this.go += ((go ? 1 : 0) - this.go) * e(go ? 10 : 7); const [T, duty] = rhythm(v), slow = Math.min(1, v / 0.35), fx = Math.sin(this.yaw), fz = Math.cos(this.yaw)
    if (go) { if (!this.was) { const ahead = (f) => (f.c.x - pos.x) * fx + (f.c.z - pos.z) * fz, d = ahead(this.feet.L) - ahead(this.feet.R), s = !this.feet.L.on ? 'L' : !this.feet.R.on ? 'R' : Math.abs(d) > 0.05 ? (d < 0 ? 'L' : 'R') : this.first; this.first = s === 'L' ? 'R' : 'L'; this.phase = (duty + 0.015 + (s === 'R' ? 0.5 : 0)) % 1; for (const n of SIDES) { const f = this.feet[n]; f.step = 0; f.u = -1; f.hr = 0; f.ep = f.pitch } } this.phase = (this.phase + dt / T) % 1 } this.was = go
    const reach = strike(v) * slow; for (const s of SIDES) sample(this.S[s], v, this.phase + (s === 'R' ? 0.5 : 0))
    for (const s of SIDES) {
      const f = this.feet[s], g = SGN[s], G = this.S[s], u = (this.phase + (s === 'R' ? 0.5 : 0)) % 1
      if (i.up) { // push off with straight legs, tuck them at the top, reach for the ground on the way down
        const near1 = s === 'L', vy = i.vy ?? 0, sp = clamp(v / 4), top = smooth(3.6, 0.6, Math.abs(vy)), fall = smooth(-0.6, -3, vy); if (f.air) f.c.add(t1.copy(pos).sub(this.last)); f.on = false; f.air = true; f.step = 0
        const z = lerp(lerp(near1 ? 0.07 : -0.05, near1 ? 0.36 : -0.34, sp), lerp(near1 ? 0.09 : -0.01, near1 ? 0.26 : -0.06, sp), fall), y = lerp(0.03, lerp(near1 ? 0.17 : 0.12, near1 ? 0.33 : 0.2, sp), top)
        t0.set(pos.x + fz * g * 0.1 + fx * z, pos.y + y, pos.z - fx * g * 0.1 + fz * z); f.c.y += f.lift; f.lift = 0; f.c.lerp(t0, e(fall > 0.5 ? 18 : 12)); f.yaw += near(f.yaw, this.yaw + g * 0.06) * e(14); f.pitch += (lerp(vy > 0 ? 0.85 : 0.3, 0.5, top) - f.pitch) * e(11); f.toe *= 1 - e(8); f.rx *= 1 - e(10); f.ry *= 1 - e(10); continue
      }
      if (f.air) { f.air = false; f.on = true; f.c.y = this.ground(f.c.x, f.c.z, pos.y); f.pitch = f.toe = f.ep = f.lift = 0; this.tilt(f); f.u = u }
      if (go) {
        const wx = pos.x + fx * G.cz * slow + fz * g * (G.cx + WIDE), wz = pos.z + fz * G.cz * slow - fx * g * (G.cx + WIDE), wy = this.yaw + g * G.fy, down = !f.on && f.u >= 0 && u < f.u - 0.4 // round the corner of the stride: the heel strikes
        if (down) { f.on = true; f.lift = 0; f.c.y = this.ground(f.c.x, f.c.z, pos.y); f.ep = f.pitch - f.hr - G.pitch; this.tilt(f); this.landed = s }
        if (f.u < 0 && !f.on) { f.ex = f.c.x - wx; f.ez = f.c.z - wz; f.ey = near(wy, f.yaw); f.ep = f.pitch - G.pitch; f.from.copy(f.c); f.el = f.lift; f.gy = 0; f.off = Math.min(u, 0.98); f.up = 0 } // was already in the air
        if (f.on && !down && (u >= duty || (f.late && u > duty * 0.35))) { f.on = false; f.ex = f.c.x - wx; f.ez = f.c.z - wz; f.ey = near(wy, f.yaw); f.ep = f.pitch - f.hr - G.pitch; f.from.copy(f.c); f.el = f.gy = 0; f.late = 0; f.off = u; f.up = u < duty - 0.02 ? 0.055 * smooth(0, 0.2, duty - u + 0.05) : 0 }
        f.u = u
        if (!f.on) {
          const o = Math.min(f.off, 0.98), k = clamp((u - o) / (1 - o)), q = 1 - smooth(0, 0.85, k), left = (1 - u) * T, dx = i.vx ?? fx * v, dz = i.vz ?? fz * v
          f.c.x = wx + f.ex * q; f.c.z = wz + f.ez * q; f.yaw = wy + f.ey * q + clamp(this.yawV * 0.09, -0.35, 0.35) * (1 - q)
          f.to.set(pos.x + dx * left + fx * reach + fz * g * G.cx, pos.y, pos.z + dz * left + fz * reach - fx * g * G.cx); f.to.y = this.ground(f.to.x, f.to.z, pos.y); const ax = f.to.x - f.from.x, az = f.to.z - f.from.z, w = clamp(((f.c.x - f.from.x) * ax + (f.c.z - f.from.z) * az) / Math.max(0.01, ax * ax + az * az)), rise = f.to.y - f.from.y
          const line = f.from.y + rise * w, over = Math.max(0, this.ground(f.c.x + fx * 0.06, f.c.z + fz * 0.06, pos.y) - line) * smooth(1, 0.8, k); f.gy += (over - f.gy) * e(over > f.gy ? 30 : 14); f.c.y = line + f.gy; f.lift = G.lift * lerp(slow, 1, 0.4) + f.el * q + (clamp(rise * 0.25, 0, 0.05) + f.up) * Math.sin(Math.PI * k); f.ep *= 1 - e(14); f.hr *= 1 - e(12); f.pitch = G.pitch + f.ep + f.hr; f.toe = G.toe; f.rx *= 1 - e(8); f.ry *= 1 - e(8)
        } else { f.ep *= 1 - e(14); f.pitch = G.pitch * lerp(slow, 1, 0.3) + f.ep + f.hr; f.lift = 0; this.pivot(f, 0.8) }
      } else { // standing: bring the feet back under him, one at a time
        if (!f.step) { this.rest(f, pos, this.yaw, t0); const off = Math.hypot(t0.x - f.c.x, t0.z - f.c.z), o = this.feet[s === 'L' ? 'R' : 'L'], ty = Math.abs(near(f.yaw, this.yaw + g * OUT)); if (!f.on || ((off > (Math.abs(this.yawV) > 0.4 ? 0.13 : 0.06) || ty > 0.5) && !(o.step && o.step < 0.75))) { f.step = 1e-3; f.from.copy(f.c); f.l0 = f.lift; f.yaw0 = f.yaw; f.p0 = f.pitch; f.far = clamp(off * 0.16, 0.02, 0.05); f.on = false } else { f.pitch *= 1 - e(12); this.pivot(f, 0.8) } }
        if (f.step) { f.step = Math.min(1, f.step + dt * (Math.abs(this.yawV) > 1.2 ? 3.8 : 2.9)); const k = f.step, h = k * k * k * (10 + k * (6 * k - 15)); this.rest(f, pos, this.yaw, f.to); f.c.lerpVectors(f.from, f.to, h); f.yaw = f.yaw0 + near(f.yaw0, this.yaw + g * OUT) * h; f.lift = lerp(f.l0, 0, smooth(0, 0.8, k)) + f.far * Math.sin(Math.PI * k); f.pitch = lerp(f.p0, 0, smooth(0, 0.7, k)) + (0.35 * smooth(0, 0.3, k) * smooth(0.75, 0.3, k)) - 0.1 * Math.sin(Math.PI * clamp(k * 2 - 1)); f.toe = 0; if (k >= 1) { f.step = 0; f.on = true; f.lift = f.pitch = 0; this.tilt(f); this.landed = s } }
      }
    }
    this.last.copy(pos); const L = this.feet.L, R = this.feet.R, C = this.S.L, w = this.go * (1 - this.air), idle = (1 - this.go) * (1 - this.air), mix = (a, b) => a + (b - a) * w; this.ankle(L, pos); this.ankle(R, pos)
    // landing gives at the knees and springs back
    if (i.landed > 2) this.dropV -= Math.min(2.6, i.landed * 0.34); this.dropV += (-this.drop * 190 - this.dropV * 19) * dt; this.drop = clamp(this.drop + this.dropV * dt, -0.36, 0.08)
    // standing people shift their weight from one leg to the other now and then
    const shift = Math.sin(t * 0.42 + 0.7 * Math.sin(t * 0.17)), lean = smooth(-0.35, 0.35, shift) * 2 - 1, stood = i.up ? 0 : clamp((L.c.y + R.c.y) / 2 - pos.y, -0.3, 0.3); this.stood += (stood - this.stood) * e(12); if (!(Math.abs(this.base - pos.y) < 0.6)) this.base = pos.y; this.base += (i.up ? (i.vy ?? 0) : (i.slope ?? 0) * v) * dt; this.base += (pos.y + (i.up ? 0 : this.stood) - this.base) * e(i.up ? 30 : 11); const sat = this.base - pos.y
    this.leanA += (clamp(acc * 0.02, -0.11, 0.17) - this.leanA) * e(5.5); this.sideA += (clamp(this.yawV * v * 0.022, -0.24, 0.24) - this.sideA) * e(6); this.lead += (clamp(this.yawV * 0.07, -0.32, 0.32) - this.lead) * e(8)
    const hx = C.hx * w + lean * 0.03 * idle, hz = C.hz * w - 0.012 * idle; let hip = mix(0.936 - 0.004 * Math.abs(lean), C.hy) - 0.03 * Math.abs(i.slope ?? 0) + this.drop - this.air * 0.02 - Math.abs(this.sideA) * 0.06
    P.hip.set(fz * hx + fx * hz, 0, -fx * hx + fz * hz); P.yaw = this.yaw; P.hipYaw = C.hipYaw * w - lean * 0.05 * idle; P.tilt = mix(0.05, C.tilt) + this.leanA * 0.35 + clamp(-this.drop) * 0.7; P.roll = C.roll * w + lean * 0.045 * idle - this.sideA * 0.45
    // a planted leg can only reach so far: first the heel comes up, and then the hips come down to it
    const ll = this.rig.limbs.thighL, leg = (ll.l1 + ll.l2) * 0.9965, cy = Math.cos(this.yaw + P.hipYaw), sy = Math.sin(this.yaw + P.hipYaw); let cap = 9
    for (const f of [L, R]) { const soon = f.on ? 0 : go && !f.air ? (1 - f.u) * 1.3 : 9; if (soon > 0.4) continue; const F = P.feet[f.s], g = SGN[f.s] * 0.09, gx = P.hip.x + cy * g, gz = P.hip.z - sy * g, gy = -0.035 + g * P.roll, top = () => F.p.y + Math.sqrt(Math.max(0.09, leg * leg - (F.p.x - gx) ** 2 - (F.p.z - gz) ** 2)) - gy; let m = top(), had = f.hr, bare = f.pitch - had; if (go && f.on && f.u > 0.12) { f.pitch = bare; this.ankle(f, pos); m = top(); let x = 0; for (let n = 0; n < 24 && m < hip + sat && bare + x < 1.25; n++) { x += 0.04; f.pitch = Math.max(bare + x, 0); this.ankle(f, pos); m = top() } f.hr += (x - had) * e(28); f.pitch = bare + f.hr; this.ankle(f, pos); m = top(); f.late = m < hip + sat - 0.02 } cap = Math.min(cap, m + soon) }
    const low = Math.min(0, cap - hip - sat); this.under += (low - this.under) * e(low < this.under ? 26 : 10); P.hip.y = Math.min(hip + sat + this.under, cap + 0.03)
    P.lean = mix(-0.02, C.lean - C.tilt) + this.leanA + (i.slope ?? 0) * 0.3 * w + clamp(-this.drop) * 1.4 + this.air * 0.1; P.side = C.side * w - lean * 0.02 * idle - this.sideA * 0.8; P.twist = C.twist * w + lean * 0.03 * idle + this.lead
    P.breath = Math.sin(t * (1.5 + run * 2.4)) * (1 + run); P.nod = C.nod * w * 0.7 + 0.03 * run
    const lk = i.look === undefined ? 0 : clamp(near(this.yaw, i.look), -1.15, 1.15) * (Math.abs(near(this.yaw, i.look)) > 2.2 ? 0 : 1); this.looks += (lk - this.looks) * e(5); this.lookv += (clamp(i.lookX ?? 0, -0.5, 0.5) - this.lookv) * e(5); P.lookY = this.looks + C.look * w + this.lead * 1.3 + Math.sin(t * 0.31) * Math.sin(t * 0.13) * 0.3 * idle; P.lookX = this.lookv + Math.sin(t * 0.23) * 0.04 * idle
    // arms swing as recorded, with a little weight of their own when he sets off, stops or lands
    for (const s of SIDES) {
      const H = P.hands[s], G = this.S[s], A = this.arm[s], g = SGN[s], wa = mix(0.02 + 0.02 * Math.sin(t * 0.8 + g) - acc * 0.012, G.a - acc * 0.006) + this.air * lerp(s === 'L' ? 0.22 : 0.38, s === 'L' ? -0.35 : 0.8, clamp(v / 4)), we = mix(0.34 + 0.03 * Math.sin(t * 0.55 + g * 2), G.e) + this.air * 0.45 + clamp(-this.drop) * 1.2
      for (const [n, vn, x] of [['a', 'va', wa], ['e', 've', we]]) { const q = Math.min(dt, 0.05) / 2; for (let j = 0; j < 2; j++) { A[vn] += ((x - A[n]) * 900 - A[vn] * 46) * q; A[n] += A[vn] * q } }
      H.a = A.a; H.e = clamp(A.e, 0.05, 2.3); H.out = mix(0.13, G.out) + 0.012 * P.breath * idle + this.air * lerp(0.42, 0.3, clamp(v / 4)) + clamp(-this.drop) * 0.9; H.turn = mix(0.12, G.turn); H.roll = mix(0, clamp(0.2 + 0.25 * run - G.turn, -0.4, 1.2)); H.grip = lerp(0.4, 0.62, run * w); H.k = 0; H.up = this.air * 0.25; H.fwd = G.cf * w; H.along = null
    }
    if (this.fall > 0) this.tumble(P, this.fall, fx, fz)
    return P
  }
  /** Knocked over: down on his back, then up again. */
  tumble(P, k, fx, fz) { const h = k * k * (3 - 2 * k); P.hip.y = lerp(P.hip.y, 0.17, h); P.hip.x -= fx * 0.25 * h; P.hip.z -= fz * 0.25 * h; P.tilt = lerp(P.tilt, -1.38, h); P.lean = lerp(P.lean, 0.25, h); P.nod += 0.5 * h; P.lookX = 0; for (const s of SIDES) { const F = P.feet[s], g = SGN[s]; t0.set(fz * g * 0.16 + fx * (g > 0 ? 0.62 : 0.5), 0.1 + (g > 0 ? 0 : 0.02), -fx * g * 0.16 + fz * (g > 0 ? 0.62 : 0.5)); F.p.lerp(t0, h); F.knee = null; const H = P.hands[s]; H.a = lerp(H.a, 0.5, h); H.out = lerp(H.out, 0.9, h); H.e = lerp(H.e, 0.7, h) } }
  draw() { this.rig.solve(this.pose) }
}
