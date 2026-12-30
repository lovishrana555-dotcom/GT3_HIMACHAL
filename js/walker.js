// You, on foot: a capsule for the hard world, a body for the eye, and the way in and out of anything with a steering wheel.
import * as THREE from 'three'
import * as Q from './road.js'
import { heightAt, waterDepth } from './land.js'
import { Figure, plan } from './figure.js'
import { clamp } from './noise.js'

const V3 = THREE.Vector3, turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)), HALF = 0.52, GIRTH = 0.3, FOOT = HALF + GIRTH
export class Walker {
  constructor(R, world, scene, person) {
    this.R = R; this.world = world; this.person = person; this.on = false; scene.add(person.root); person.root.visible = false
    this.body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -60, 0)); this.shape = world.createCollider(R.ColliderDesc.capsule(HALF, GIRTH).setFriction(0), this.body); this.body.setEnabled(false)
    const c = (this.ctl = world.createCharacterController(0.03)); c.setSlideEnabled(true); c.enableAutostep(0.38, 0.12, true); c.enableSnapToGround(0.4); c.setMaxSlopeClimbAngle(0.95); c.setMinSlopeSlideAngle(1.05); c.setApplyImpulsesToDynamicBodies(true); c.setCharacterMass(40)
    this.p0 = new V3(); this.p1 = new V3(); this.pos = new V3(); this.spin = this.yaw = this.yaw0 = this.look = this.vy = this.vx = this.vz = this.speed = this.down = this.water = this.steps = this.slope = this.landed = 0; this.tilt = 0.16; this.ground = true; this.dragged = -1e9; this.eyes = false; this.reach = 4; this.phase = 'seated'; this.ride = null; this.u = 0; this.hits = 0
    this.f = new Figure(person, (x, z, y) => this.under(x, z, y))
  }
  /** Height of whatever is solid under a foot. */
  under(x, z, y) { const h = this.world.castRay(new this.R.Ray({ x, y: y + 0.55, z }, { x: 0, y: -1, z: 0 }), 1.5, true, this.R.QueryFilterFlags.EXCLUDE_KINEMATIC | this.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, this.shape, this.body); return h ? y + 0.55 - h.timeOfImpact : Math.max(heightAt(x, z), y - 0.6) }
  /** Feet at x, z facing yaw. */
  put(x, y, z, yaw) { this.on = true; { const g = this.under(x, z, y + 0.3); if (g > y && g < y + 0.8) y = g } this.phase = 'foot'; this.ride = null; this.p1.set(x, y, z); this.p0.copy(this.p1); this.pos.copy(this.p1); this.yaw = this.yaw0 = yaw; this.spin = this.vx = this.vz = this.vy = this.speed = this.down = 0; this.solid(true); this.f.mover.place(this.p1, yaw) }
  solid(on) { this.body.setEnabled(on); this.body.setTranslation(on ? { x: this.p1.x, y: this.p1.y + FOOT + 0.03, z: this.p1.z } : { x: 0, y: -60, z: 0 }, true) }
  get busy() { return this.phase !== 'foot' && this.phase !== 'seated' }
  /** Behind the wheel at once, for the start and for races. */
  sit(ride) { this.on = false; this.phase = 'seated'; this.ride = ride; this.plan = plan(ride.seat); this.solid(false); this.f.fade = 0; ride.door(0) }
  /** Walk to the door and get in. */
  enter(ride) { const v = this.local(ride, this.p1); this.ride = ride; this.phase = 'goto'; this.since = 0; this.plan = plan(ride.seat, ride.seat.hinge ? ride.seat.side : v.x > 0 ? 1 : -1); this.wait = false; ride.look.prepare?.(); ride.kind?.detail().catch(() => {}) }
  /** Never mind. */
  cancel() { if (this.phase !== 'goto') return false; this.phase = 'foot'; this.ride = null; return true }
  /** Out through the driver's door. False if something solid is standing there. */
  exit(ride) { this.plan = plan(ride.seat, ride.seat.hinge ? ride.seat.side : this.free(ride, plan(ride.seat, -1)) ? -1 : 1); if (!this.free(ride, this.plan)) return false; this.ride = ride; this.phase = 'out'; this.u = this.plan.T; this.on = true; this.f.glide(0.2); ride.look.prepare?.(); ride.look.detailed?.(true); this.yaw = this.look = ride.yaw; this.tilt = 0.16; return true }
  spot(ride, P, out = new V3()) { return ride.toWorld(out.fromArray(P.stand)) }
  free(ride, P) { const s = this.spot(ride, P), y = this.under(s.x, s.z, s.y + 0.2); if (Math.abs(y - s.y) > 0.75) return false; return !this.world.intersectionWithShape({ x: s.x, y: y + 1.0, z: s.z }, { x: 0, y: 0, z: 0, w: 1 }, new this.R.Capsule(0.45, 0.24), undefined, undefined, this.shape, this.body) }
  local(ride, p) { return new V3().copy(p).sub(ride.pos).applyQuaternion(ride.quat.clone().invert()) }
  drag(dx, dy) { this.look -= dx; this.tilt = clamp(this.tilt + dy, -0.6, 1.1); this.dragged = performance.now() }
  /** Shoved aside by something heavy. */
  knock(vx, vz) { if (this.down > 0 || this.phase === 'in' || this.phase === 'out') return false; this.cancel(); this.vx = vx; this.vz = vz; this.vy = 3.4; this.down = 1.7; return true }
  /** The way round the vehicle to its door: straight there, or by one or two corners. */
  route(ride, to) {
    const s = ride.spec, a = this.local(ride, this.p1), b = new V3().fromArray(to), hx = s.half + 0.33, zf = s.ZF + 0.33, zr = s.ZR - 0.33, X = hx + 0.2, C = [[X, zf + 0.2], [-X, zf + 0.2], [-X, zr - 0.2], [X, zr - 0.2]], cuts = (p, q) => { let t0 = 0, t1 = 1; const d = [q[0] - p[0], q[1] - p[1]]; for (const [o, e, lo, hi] of [[p[0], d[0], -hx, hx], [p[1], d[1], zr, zf]]) { if (Math.abs(e) < 1e-6) { if (o <= lo || o >= hi) return false; continue } let u = (lo - o) / e, v = (hi - o) / e; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 >= t1) return false } return true }, A = [a.x, a.z], B = [b.x, b.z], D = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]); if (!cuts(A, B)) return b
    let best = null, bd = 1e9; for (let i = 0; i < 4; i++) { if (cuts(A, C[i])) continue; if (!cuts(C[i], B)) { const d = D(A, C[i]) + D(C[i], B); if (d < bd) { bd = d; best = C[i] } } for (const j of [(i + 1) % 4, (i + 3) % 4]) if (!cuts(C[j], B)) { const d = D(A, C[i]) + D(C[i], C[j]) + D(C[j], B); if (d < bd) { bd = d; best = C[i] } } } return best ? new V3(best[0], 0, best[1]) : b
  }
  /** i: { x right, y ahead, run, jump }, both relative to the camera. */
  step(i, dt) {
    this.p0.copy(this.p1); this.yaw0 = this.yaw; this.step1 = false; if ((this.down -= dt) < 0) this.down = 0
    if (this.phase === 'in' || this.phase === 'out') { const s = this.f.at; this.p1.copy(this.ride ? this.ride.toWorld(new V3(this.plan.side * 0.5, 0, 0)) : s); this.speed = 0; return }
    let n = Math.hypot(i.x, i.y), go = Math.min(1, n), free = this.down <= 0, to = null, top = 0, a = this.yaw; this.water = waterDepth(this.p1.x, this.p1.z, this.p1.y)
    if (this.phase === 'goto') {
      if (n > 0.5) { this.pushed = (this.pushed ?? 0) + dt; if (this.pushed > 0.22) { this.pushed = 0; this.cancel(); this.quit?.() } } else this.pushed = 0
      if (this.phase === 'goto') {
        const r = this.ride, S = [...this.plan.stand]; if (this.wait) { S[0] += this.plan.side * 0.95; S[2] -= 1.15 } this.since += dt; const goal = this.route(r, S), w = r.toWorld(goal.clone()), last = goal.x === S[0] && goal.z === S[2], dx = w.x - this.p1.x, dz = w.z - this.p1.z, d = Math.hypot(dx, dz), face = r.yaw + this.plan.face; n = go = 0
        if (last && (d < 0.1 || (this.since > 5 && d < 1.6))) { a = face; top = 0; this.near = true; if (!this.wait && Math.abs(turnTo(this.yaw, face)) < 0.25 && Math.abs(r.v ?? 0) < 0.3 && this.speed < 0.6 && (r.look.ready || this.since > 8)) { this.begin(); return } } else { this.near = false; a = Math.atan2(dx, dz); top = d > 4.5 ? 5 : d > 2.4 ? 2.9 : last ? clamp(d * 2.6, 0.45, 1.7) : 1.8; if (this.since > 14) { this.cancel(); this.quit?.() } }
        go = top > 0 ? 1 : 0; to = a
      }
    }
    if (this.phase === 'foot' && go > 0.12 && free) { to = this.look + Math.atan2(-i.x, i.y); top = (i.run ? 6.2 : 0.7 + go) * (i.run ? go : 1) * (1 - 0.5 * clamp(this.water)) }
    let tx = 0, tz = 0; if (to !== null && free) { const e = turnTo(this.yaw, to), rate = this.speed > 3.5 ? 4.8 : 6.4; this.spin += (clamp(e * 10, -rate, rate) - this.spin) * (1 - Math.exp(-dt * 16)); this.yaw += this.spin * dt; const k = clamp(Math.cos(turnTo(this.yaw, to)) * 1.35 - 0.1); tx = Math.sin(this.yaw) * top * k; tz = Math.cos(this.yaw) * top * k } else { this.spin *= Math.exp(-dt * 18); this.yaw += this.spin * dt }
    const k = 1 - Math.exp(-dt * (this.ground ? (free ? (Math.hypot(tx, tz) > this.speed ? 5.5 : 7.5) : 3) : 2)); this.vx += (tx - this.vx) * k; this.vz += (tz - this.vz) * k
    if (i.jump && this.ground && free && this.phase === 'foot') { this.vy = 4.9; this.ground = false } else this.vy = this.ground && this.vy <= 0 ? -1.5 : this.vy - 16 * dt
    this.ctl.computeColliderMovement(this.shape, { x: this.vx * dt, y: this.vy * dt, z: this.vz * dt }, undefined, undefined, (c) => c !== this.shape)
    const m = this.ctl.computedMovement(), was = this.ground, b = this.body.translation(); this.ground = this.ctl.computedGrounded(); if (this.ground && this.vy < 0) { this.landed = was ? 0 : -this.vy; if (this.landed) this.thud = this.landed; this.vy = 0 } else this.landed = 0
    if (!this.ground && Math.abs(m.y) < 1e-4 && this.vy > 0) this.vy = 0
    let y = b.y + m.y; const low = heightAt(b.x + m.x, b.z + m.z) - 1.2; if (y - FOOT < low && !Q.onBridge(Q.nearest(b.x, b.z, 9)?.s ?? -999)) y = low + 1.3 + FOOT // never below the world
    const at = { x: clamp(b.x + m.x, -414, 414), y, z: clamp(b.z + m.z, -374, 474) }; this.body.setNextKinematicTranslation(at)
    this.p1.set(at.x, at.y - FOOT - 0.03, at.z); this.speed = Math.hypot(at.x - b.x, at.z - b.z) / dt; this.airFor = this.ground ? 0 : (this.airFor ?? 0) + dt
    { const f = this.speed > 0.4 ? clamp((at.y - b.y) / (this.speed * dt), -0.7, 0.7) : 0; this.slope += (f - this.slope) * Math.min(1, dt * 8) }
    // with no hand on the view, the camera drifts round behind you
    if (go > 0.12 && performance.now() - this.dragged > 900) { const e = turnTo(this.look, this.yaw); if (Math.abs(e) < 2.5) this.look += e * (1 - Math.exp(-dt * (this.phase === 'goto' ? 0.7 : 1.5))) }
  }
  begin() { const r = this.ride; this.phase = 'in'; this.u = 0; this.solid(false); this.f.glide(0.24); r.look.detailed?.(true); if (r.open > 0.5 && this.plan.open) this.u = this.plan.open; this.rode = 0 }
  gy() { const r = this.ride, inv = r.quat.clone().invert(); return (x, z) => { const w = r.toWorld(new V3(x, 0.15, z)); w.y = this.under(w.x, w.z, w.y); return clamp(w.sub(r.pos).applyQuaternion(inv).y, -0.35, 0.35) } }
  /** o: { turn, gas } while seated; hooks: { sat, out, knob, slam }. */
  draw(a, dt, t, o, hooks) {
    this.pos.lerpVectors(this.p0, this.p1, a); const r = this.person.root, ph = this.phase; r.visible = true; this.person.level(0); const head = this.person.B.head.scale
    if (ph === 'in' || ph === 'out') {
      const P = this.plan, was = this.ride.open; this.u += dt * (ph === 'in' ? 1.12 : -1.2); const u = clamp(this.u, 0, P.T), k = this.f.board(dt, this.ride, P, u, { turn: 0, t, gy: this.gy() }); if (!P.doorless) { this.ride.door(k); if (was < 0.04 && k >= 0.04) hooks.knob(); if (was > 0.06 && k <= 0.06) hooks.slam() }
      if (ph === 'in' && this.u >= P.T) { this.phase = 'seated'; this.on = false; hooks.sat(this.ride) }
      else if (ph === 'out' && this.u <= 0) { const s = this.spot(this.ride, P), y = this.under(s.x, s.z, s.y + 0.2), ride = this.ride, look = this.look; this.put(s.x, y, s.z, ride.yaw + P.face); this.look = look; this.f.glide(0.24); ride.look.detailed?.(false); hooks.out(ride) }
      this.pos.copy(this.f.was.hip).applyQuaternion(this.f.turned).add(this.f.at); this.pos.y -= 0.95; this.p1.copy(this.pos); this.p0.copy(this.pos)
    } else if (ph === 'seated') { const P = this.plan; this.f.board(dt, this.ride, P, P.T, { turn: o.turn, gas: o.gas, t }) }
    else { const d = this.down, yaw = this.yaw0 + turnTo(this.yaw0, this.yaw) * a, thud = this.thud ?? 0; this.thud = 0; const m = this.f.walk(dt, this.pos, { speed: this.speed, yaw, up: (this.airFor ?? 0) > 0.07, vy: this.vy, landed: thud, slope: this.slope, look: this.look, lookX: this.tilt * 0.5 - 0.1, vx: this.vx, vz: this.vz, fall: d > 0 ? Math.min(1, (1.7 - d) * 5, d * 2) : 0 }); if (m.landed) { this.step1 = this.foot = true; m.landed = null } }
    const hide = o.hide || (this.eyes && this.on); head.setScalar(hide ? 1e-3 : 1)
  }
  /** Behind the shoulder, or through his own eyes; never inside a wall or under a hill. */
  camera(cam, dt, fresh, zoom, portrait) {
    const { pos } = this, h = pos.y + 1.62, sx = Math.sin(this.look), sz = Math.cos(this.look), ct = Math.cos(this.tilt), st = Math.sin(this.tilt), moving = this.phase === 'in' || this.phase === 'out', big = moving && this.ride.kind?.heavy
    cam.near = this.eyes ? 0.06 : 0.2; cam.fov += ((this.eyes ? (portrait ? 80 : 66) : portrait ? 66 : 56) + (this.speed > 4.5 ? 5 : 0) - cam.fov) * (fresh ? 1 : Math.min(1, dt * 6))
    if (this.eyes) { const w = this.f.rig.w.head, e = new V3(0, 0.1, 0.1).applyQuaternion(w.q).add(w.p).applyQuaternion(this.f.turned).add(this.f.at); cam.position.copy(e); cam.lookAt(e.x + sx * ct, e.y - st, e.z + sz * ct); return }
    const want = (moving ? (big ? 6.6 : 5) : 3.9) * zoom, dir = { x: -sx * ct, y: st, z: -sz * ct }, side = moving ? 0 : 0.42, from = { x: pos.x - sz * side * 0.6, y: h, z: pos.z + sx * side * 0.6 }; this.eyeY = fresh || this.eyeY === undefined ? h : this.eyeY + (h - this.eyeY) * (1 - Math.exp(-dt * 14)); from.y = this.eyeY
    const hit = this.world.castRay(new this.R.Ray(from, dir), want + 0.3, true, this.R.QueryFilterFlags.EXCLUDE_KINEMATIC, undefined, this.shape, this.body, (c) => !(moving && c.parent()?.userData?.ride)); let d = hit && !moving ? Math.max(0.7, hit.timeOfImpact - 0.25) : want
    this.reach = fresh || d < this.reach ? (fresh ? d : this.reach + (d - this.reach) * (1 - Math.exp(-dt * 16))) : this.reach + (d - this.reach) * (1 - Math.exp(-dt * 4)); d = this.reach
    const y = Math.max(from.y + dir.y * d, heightAt(from.x + dir.x * d, from.z + dir.z * d) + 0.25)
    cam.position.set(from.x + dir.x * d, y, from.z + dir.z * d); cam.lookAt(from.x + sx * 2, from.y - 0.12 - st * 2.2, from.z + sz * 2)
  }
}
