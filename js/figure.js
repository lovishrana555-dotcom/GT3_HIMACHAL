// A person in the world: walking about, getting into something, or sitting in it, always gliding from one pose to the next.
import * as THREE from 'three'
import { Rig, Mover, blankPose, mixPose } from './body.js'
import { boardPose, plan, respace } from './getin.js'
import { footing } from './rides.js'
import { clamp } from './noise.js'

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, ID = new Q4(), qi = new Q4(), vd = new V3(), turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)), yawOf = (q) => { vd.set(0, 0, 1).applyQuaternion(q); return Math.atan2(vd.x, vd.z) }
export class Figure {
  constructor(person, ground) { this.person = person; this.mover = new Mover(person, ground); this.rig = this.mover.rig; this.sat = blankPose(); this.mix = blankPose(); this.was = blankPose(); this.from = blankPose(); this.at = new V3(); this.turned = new Q4(); this.fade = 0; this.seen = false }
  /** Start gliding from wherever the body is now. */
  glide(t = 0.26) { if (!this.seen) return; mixPose(this.from, this.was, this.was, 0); respace(this.from, this.turned, this.at, yawOf(this.turned)); this.fade = this.span = t }
  show(P, at, q, dt) {
    let O = P; if (this.fade > 0) { this.fade -= dt; const k = 1 - clamp(this.fade / this.span), e = k * k * (3 - 2 * k), T = (this.tmp ??= blankPose()); mixPose(T, this.from, this.from, 0); qi.copy(q).invert(); respace(T, qi, vd.copy(at).applyQuaternion(qi).negate().clone(), -yawOf(q)); mixPose(this.mix, T, P, e); O = this.mix }
    const r = this.person.root; r.position.copy(at); r.quaternion.copy(q); this.rig.solve(O); if (O !== this.was) mixPose(this.was, O, O, 0); this.at.copy(at); this.turned.copy(q); this.seen = true
  }
  walk(dt, pos, i) { const s = this.person.shade; s.visible = true; s.position.y = 0.025 + (this.mover.stood ?? 0); s.scale.setScalar(i.up ? 0.7 : 1); this.show(this.mover.update(dt, pos, i), pos, ID, dt); return this.mover }
  /** At u seconds into the plan of getting into this ride. Upright on the ground, leaning with the vehicle once inside. */
  board(dt, ride, P, u, o = {}) {
    this.person.shade.visible = u < P.sit[0]; const door = boardPose(this.sat, P, u, o), k = clamp((u - P.sit[0] + 0.2) / 0.7), yaw = yawOf(ride.quat), q = new Q4().setFromAxisAngle(vd.set(0, 1, 0), yaw).slerp(ride.quat, k); if (k < 1) respace(this.sat, qi.copy(q).invert().multiply(ride.quat), vd.set(0, 0, 0).clone(), 0)
    this.show(this.sat, ride.pos, q, dt); return door
  }
}
export { plan }

/** Somebody going about their own business. Walks on the drawn ground, so nothing solid has to be loaded round them. */
export class Npc {
  constructor(scene, person) { this.f = new Figure(person, (x, z) => footing(x, z)); this.person = person; this.pos = new V3(); this.yaw = 0; this.v = 0; this.goal = null; this.pace = 1.3; this.t = Math.random() * 9; this.show = true; this.face = null; scene.add(person.root); this.gesture = 0; this.want = 0 }
  put(x, z, yaw) { this.pos.set(x, footing(x, z), z); this.yaw = yaw; this.v = 0; this.f.mover.place(this.pos, yaw) }
  /** goal: { x, z } to walk to; face: a point to turn to while standing. */
  step(dt, look) {
    this.t += dt; let want = 0; if (this.goal) { const dx = this.goal.x - this.pos.x, dz = this.goal.z - this.pos.z, d = Math.hypot(dx, dz); if (d < 0.25) { this.goal = null; this.arrived?.() } else { const e = turnTo(this.yaw, Math.atan2(dx, dz)); this.yaw += clamp(e, -4.5 * dt, 4.5 * dt); want = this.pace * clamp(1.3 - Math.abs(e)) * clamp(d * 1.4, 0.35, 1) } }
    else if (this.face) { const e = turnTo(this.yaw, Math.atan2(this.face.x - this.pos.x, this.face.z - this.pos.z)); if (Math.abs(e) > 0.3 || this.turning) { this.turning = Math.abs(e) > 0.06; this.yaw += clamp(e, -2.6 * dt, 2.6 * dt) } }
    this.v += (want - this.v) * (1 - Math.exp(-dt * 6)); this.pos.x += Math.sin(this.yaw) * this.v * dt; this.pos.z += Math.cos(this.yaw) * this.v * dt; this.pos.y += (footing(this.pos.x, this.pos.z) - this.pos.y) * Math.min(1, dt * 12)
    const m = this.f.mover, P = m.update(dt, this.pos, { speed: this.v, yaw: this.yaw, look }); this.gesture += (this.want - this.gesture) * (1 - Math.exp(-dt * 6)); if (this.gesture > 0.01) this.pose?.(P, this.gesture); this.f.show(P, this.pos, ID, dt)
  }
  /** Palms together, a small bow. */
  namaste(P, k) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), at = (x, y, z) => new V3(c * x + s * z, y, -s * x + c * z); for (const n of ['L', 'R']) { const H = P.hands[n], g = n === 'L' ? 1 : -1; H.at.copy(at(g * 0.022, P.hip.y + 0.3, 0.2)); H.pole.set(g * 0.9, -1, -0.1); H.along = at(0, 0.94, 0.3); H.thumb = at(0, 0.35, -1); H.k = k; H.grip = -0.08 } P.nod += 0.22 * k; P.lean += 0.05 * k }
  wave(P, k) { const H = P.hands.R, s = Math.sin(this.yaw), c = Math.cos(this.yaw), w = Math.sin(this.t * 8) * 0.09, at = (x, y, z) => new V3(c * x + s * z, y, -s * x + c * z); H.at.copy(at(-0.36 + w, P.hip.y + 0.72, 0.18)); H.pole.set(-1, -1, 0); H.along = at(w * 2, 1, 0.1); H.thumb = at(1, 0, 0); H.k = k; H.grip = 0 }
  talk(P, k) { for (const n of ['L', 'R']) { const H = P.hands[n], g = n === 'L' ? 1 : -1, b = Math.sin(this.t * (2.1 + g * 0.3)) * Math.sin(this.t * 0.9 + g); H.a += (0.35 + 0.2 * b) * k; H.e += (1.0 + 0.35 * b) * k; H.turn += 0.3 * k } P.nod += 0.05 * Math.sin(this.t * 2.6) * k }
}
