// Driving physics. No rendering in here, so it can be tuned and tested on its own.
export const WHEELS = [
  { name: 'wheel_FL', x: 0.77, z: 1.165, front: true },
  { name: 'wheel_FR', x: -0.77, z: 1.165, front: true },
  { name: 'wheel_RL', x: 0.77, z: -1.29, front: false },
  { name: 'wheel_RR', x: -0.77, z: -1.29, front: false },
]
export const RADIUS = 0.385
const BODY_Y = 0.55     // height of the body's origin above the tyres' contact with the ground
const REST = 0.26 // suspension
const BASE = 2.455 // axle to axle
/** What the physics needs to know about a vehicle. boxes are in metres round the body's origin, which rides 0.46 m up. */
export const PORSCHE = { wheels: WHEELS, R: RADIUS, base: BASE, mass: 900, half: 0.92, len: 4.5, lock: 0.54, top: 25, boost: 37, back: 9, push: 13.6, kick: 19, boxes: [[0.88, 0.17, 1.96, 0.21, -0.02], [0.62, 0.22, 1.1, 0.48, -0.25]] }

export class Vehicle {
  constructor(RAPIER, world, spawn) {
    this.R = RAPIER
    this.world = world
    this.spawn = spawn
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(spawn.x, (spawn.y ?? 0) + BODY_Y + 0.05, spawn.z)
        .setRotation(yawQuat(spawn.yaw)).setAngularDamping(0.9).setLinearDamping(0.04).setCanSleep(false).setCcdEnabled(true)
        .setAdditionalMassProperties(900, { x: 0, y: -0.28, z: 0.02 }, { x: 1500, y: 1500, z: 520 }, { x: 0, y: 0, z: 0, w: 1 }))
    this.colliders = []; this.shell(PORSCHE)
    const c = (this.ctl = world.createVehicleController(this.body))
    c.indexUpAxis = 1
    c.setIndexForwardAxis = 2
    WHEELS.forEach((w, i) => {
      c.addWheel({ x: w.x, y: RADIUS - BODY_Y + REST, z: w.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, RADIUS)
      c.setWheelSuspensionStiffness(i, 38)
      c.setWheelSuspensionCompression(i, 3.6)
      c.setWheelSuspensionRelaxation(i, 4.4)
      c.setWheelMaxSuspensionTravel(i, 0.24)
      c.setWheelMaxSuspensionForce(i, 60000)
    })
    this.steer = this.wheelIn = this.pedal = this.trying = this.tries = 0
    this.hold = false; this.righting = null
    this.speed = 0
    this.slip = 0
    this.grounded = 4
    this.airTime = 0
    this.flipped = 0
    this.spin = [0, 0, 0, 0]
  }

  /** The hard outline: boxes [half width, half height, half length, y, z] around the body's origin. */
  shell(spec) { for (const c of this.colliders) this.world.removeCollider(c, true); this.colliders = spec.boxes.map(([hx, hy, hz, y, z]) => { const r = Math.min(0.14, hy - 0.02); return this.world.createCollider(this.R.ColliderDesc.roundCuboid(hx - r, hy - r, hz - r, r).setTranslation(0, y, z).setDensity(12).setFriction(0.04).setRestitution(0.1), this.body) }); this.spec = spec }
  /** Become another vehicle: its own wheels, size, weight, pull and top speed. */
  configure(spec) {
    if (spec === this.spec) return; this.shell(spec); const c = this.ctl, m = spec.mass, l = (spec.len / 4.5) ** 2, w = (spec.half / 0.9) ** 2
    this.body.setAdditionalMassProperties(m, { x: 0, y: -0.28, z: 0.02 }, { x: m * 1.67 * l, y: m * 1.67 * l, z: m * 0.58 * w }, { x: 0, y: 0, z: 0, w: 1 }, true)
    spec.wheels.forEach((o, i) => { c.setWheelChassisConnectionPointCs(i, { x: o.x, y: spec.R - BODY_Y + REST, z: o.z }); c.setWheelRadius(i, spec.R) }); this.spin = [0, 0, 0, 0]
  }

  /** Tree trunks, poles and boulders are round: leaning on one slides the car past it instead of stopping it dead. */
  glance(dir, fwd, side, dt) {
    const b = this.body.translation(), S = this.R.ShapeType; let hit = null
    for (const c of this.colliders) this.world.contactPairsWith(c, (o) => {
      const t = o.shape.type; if (o.parent()?.isDynamic() || (t !== S.Ball && t !== S.Capsule && t !== S.Cylinder)) return
      let on = false; this.world.contactPair(c, o, (m) => { if (m.numContacts()) on = true }); if (!on) return
      const p = o.translation(), d = { x: p.x - b.x, y: 0, z: p.z - b.z }, ahead = dot(d, fwd) * dir
      if (ahead > 0.4 && (!hit || ahead > hit.ahead)) hit = { ahead, x: dot(d, side) }
    })
    if (!hit) { this.away = 0; return }
    this.away ||= Math.abs(hit.x) < 0.12 && this.wheelIn ? Math.sign(this.wheelIn) : hit.x > 0 ? -1 : 1
    const v = this.body.linvel(), w = this.body.angvel(), k = this.away * Math.max(0, 2.2 - this.away * dot(v, side)) * Math.min(1, dt * 9)
    this.body.setLinvel({ x: v.x + side.x * k, y: v.y, z: v.z + side.z * k }, true)
    this.body.setAngvel({ x: w.x, y: w.y + (this.away * dir * 0.9 - w.y) * Math.min(1, dt * 6), z: w.z }, true)
  }

  get offsetY() { return BODY_Y }

  /** input: throttle -1..1, steer -1..1 (left is +), brake 0/1, boost 0/1. env: { water: depth in metres } */
  step(input, dt, env = {}) {
    const { body, ctl } = this
    { // Being pinched between a truck and a wall must never fire the car into orbit
      const v = body.linvel(), h = Math.hypot(v.x, v.z), k = Math.min(1, 44 / Math.max(h, 1e-3)), y = Math.min(v.y, 9 + h * 0.3); if (k < 1 || y < v.y) body.setLinvel({ x: v.x * k, y, z: v.z * k }, true)
      const a = body.angvel(), m = Math.hypot(a.x, a.y, a.z); if (m > 7) body.setAngvel({ x: (a.x / m) * 7, y: (a.y / m) * 7, z: (a.z / m) * 7 }, true)
    }
    const q = body.rotation(), v = body.linvel()
    const fwd = rot(q, 0, 0, 1), up = rot(q, 0, 1, 0), side = rot(q, 1, 0, 0)
    const speed = (this.speed = dot(v, fwd)), slide = dot(v, side), mass = body.mass(), abs = Math.abs(speed)
    const ease = (a, b, r) => a + Math.max(-r * dt, Math.min(r * dt, b - a))

    // Keys are on or off; hands and feet are not. Both controls build up and let go progressively.
    // The wheel answers in the very next step and then settles, rather than winding up from nothing.
    // A key press gives a firm part of the turn at once, and the rest comes the longer it is held: quick, yet easy to place.
    const swap = !input.steer || input.steer * this.wheelIn < 0; this.turning = !input.steer || input.steer * (this.turnDir ?? 0) < 0 ? 0 : (this.turning ?? 0) + dt; this.turnDir = input.steer
    const first = 0.88 - 0.32 * Math.min(1, abs / 20), more = Math.min(1, this.turning / 0.32), ask = Math.abs(input.steer) === 1 ? input.steer * (first + (1 - first) * more * more * (3 - 2 * more)) : input.steer
    this.wheelIn += (ask - this.wheelIn) * (1 - Math.exp(-dt * (swap ? 26 : 22))); if (Math.abs(this.wheelIn - ask) < 0.004) this.wheelIn = ask
    this.pedal = ease(this.pedal, input.throttle, Math.abs(input.throttle) < Math.abs(this.pedal) || input.throttle * this.pedal < 0 ? 16 : 7)
    const curve = Math.sign(this.wheelIn) * Math.pow(Math.abs(this.wheelIn), 1.15) // bites at once, yet a tap stays a nudge
    // Full lock only at walking pace. Faster, a held key asks for a firm bend the tyres can hold, never a twitch.
    const K = this.spec, lock = Math.min(K.lock, (K.base * 15.5) / Math.max(1, abs * abs) + 0.022)
    this.steer = curve * lock

    const top = input.boost ? K.boost : K.top, wet = Math.min(1, (env.water ?? 0) / 0.9)
    let push = 0, brake = 0; const th = Math.sign(this.pedal) * Math.min(1, 0.5 + 0.5 * Math.abs(this.pedal)) * (input.throttle ? 1 : 0)
    if (input.throttle > 0) { if (speed < -0.8) brake = 0.8; else push = Math.max(0, th) * (input.boost ? K.kick : K.push) * Math.max(0, 1 - Math.pow(Math.max(0, speed) / top, 3)) }
    else if (input.throttle < 0) { if (speed > 0.8) brake = 0.85 * Math.min(1, Math.max(0, -th) + 0.5); else push = Math.min(0, th) * 9.5 * Math.max(0, 1 + speed / K.back) }
    else brake = abs < 2.2 ? 1 : 0.05
    const hand = input.brake ? 1 : 0
    push *= 1 - 0.35 * wet

    for (let i = 0; i < 4; i++) {
      const front = WHEELS[i].front
      if (front) ctl.setWheelSteering(i, this.steer)
      ctl.setWheelEngineForce(i, (hand ? push * 0.35 : push) * (input.throttle > 0 && fwd.y > 0.62 ? 0.15 : 1) * mass * 0.25) // all four pull, so hills and mud are possible
      ctl.setWheelBrake(i, Math.max(0, brake * 38 + (hand && !front ? 9 : 0))) // a negative brake would stop the physics engine
      ctl.setWheelFrictionSlip(i, front ? 2.6 : hand ? 0.95 : 2.35)
      ctl.setWheelSideFrictionStiffness(i, front ? 1 : hand ? 0.45 : 0.94)
    }
    ctl.updateVehicle(dt, this.R.QueryFilterFlags.EXCLUDE_SENSORS | this.R.QueryFilterFlags.EXCLUDE_KINEMATIC, undefined, (c) => c.parent()?.handle !== body.handle)
    let touching = 0
    for (let i = 0; i < 4; i++) { if (ctl.wheelIsInContact(i)) touching++; this.spin[i] += (speed / K.R) * dt }
    this.grounded = touching; this.slip = touching ? Math.abs(slide) : 0
    // Keep the nose down over a crest: front wheels light on a steep climb means ease the drive and press the front back.
    { const light = (ctl.wheelIsInContact(0) ? 0 : 1) + (ctl.wheelIsInContact(1) ? 0 : 1), d = Math.sign(input.throttle), up2 = fwd.y * d
      if (d > 0 && light && up2 > 0.3) { const w = body.angvel(), r = dot(w, side), k = Math.min(1, dt * (6 + 22 * (up2 - 0.3))) * (0.5 * light), want = 0.6 + 2.6 * (up2 - 0.3); if (r < want) body.setAngvel({ x: w.x + side.x * (want - r) * k, y: w.y + side.y * (want - r) * k, z: w.z + side.z * (want - r) * k }, true) } }
    // Low gear: banks steeper than any road still get climbed, slowly, instead of sliding back down with the throttle open.
    const dir = Math.sign(input.throttle), rise = fwd.y * dir, along = speed * dir
    if (dir && !hand && touching >= 2 && up.y > 0.5 && rise > 0.22 && along < 9) {
      const k = (9.81 * rise + Math.min(7, Math.max(0, 5 - along) * 2.4)) * Math.min(1, (9 - along) / 4) * Math.min(1, (rise - 0.22) / 0.1) * (1 - 0.6 * wet) * dt * mass * dir
      body.applyImpulse({ x: fwd.x * k, y: fwd.y * k, z: fwd.z * k }, true)
    }
    // Stability control: the car turns as fast as the front wheels ask, and stops turning when they straighten.
    if (touching >= 3 && !hand && abs > 4) { const w = body.angvel(), r = dot(w, up), want = (speed * Math.tan(this.steer)) / K.base, k = (want - r) * Math.min(1, dt * 26); body.setAngvel({ x: w.x + up.x * k, y: w.y + up.y * k, z: w.z + up.z * k }, true)
      const n = body.linvel(), off = -dot(n, side) * Math.min(1, dt * 5); body.setLinvel({ x: n.x + side.x * off, y: n.y + side.y * off, z: n.z + side.z * off }, true) } // it goes where it points, instead of drifting wide first
    if (touching) {
      const f = abs * abs * 1.1 * dt * mass / 90; body.applyImpulse({ x: -up.x * f, y: -up.y * f, z: -up.z * f }, true)
      this.airTime = 0
      // Hill hold: with no key pressed a slow car stays exactly where it is, whatever the slope.
      this.hold = !input.throttle && touching >= 2 && Math.hypot(v.x, v.z) < (this.hold ? 1.6 : 0.9) && up.y > 0.7
      if (!this.hold) this.anchor = null
      if (this.hold) { const k = Math.pow(0.0005, dt), n = body.linvel(); { // read the speed again: the springs have just pushed
          const t = body.translation(); if (!this.anchor && Math.hypot(n.x, n.z) < 0.12) this.anchor = { x: t.x, z: t.z }
          if (this.anchor && Math.hypot(this.anchor.x - t.x, this.anchor.z - t.z) > 0.4) this.anchor = null // shoved: hold the new spot instead
          const A = this.anchor; body.setLinvel(A ? { x: (A.x - t.x) * 4, y: n.y, z: (A.z - t.z) * 4 } : { x: n.x * k, y: n.y, z: n.z * k }, true) }
        const a = body.angvel(); body.setAngvel({ x: a.x * 0.9, y: a.y * k, z: a.z * 0.9 }, true) }
    } else {
      this.airTime += dt; this.hold = false
      const a = body.angvel(), k = 5 * dt
      body.setAngvel({ x: a.x + (-up.z - a.x * 0.25) * k, y: a.y * (1 - 0.6 * dt), z: a.z + (up.x - a.z * 0.25) * k }, true)
    }
    if (wet) { const k = 1 - Math.min(0.9, dt * wet * (0.35 + abs * 0.07)); const n = body.linvel(); body.setLinvel({ x: n.x * k, y: n.y, z: n.z * k }, true) }

    // Recover on the spot: never teleport for something a shove can solve.
    if (input.throttle && abs < 5) this.glance(Math.sign(input.throttle), fwd, side, dt)
    this.trying = input.throttle && Math.hypot(v.x, v.y, v.z) < 0.8 && !hand ? this.trying + dt : 0
    if (this.trying > 0.8) { // rock it free, a little harder each time
      const s = Math.sign(input.throttle), n = (this.tries = Math.min(4, this.tries + 1))
      body.setLinvel({ x: fwd.x * s * (1.6 + n * 0.7), y: 1.6 + n * 0.75, z: fwd.z * s * (1.6 + n * 0.7) }, true); this.trying = 0.35
    } else if (abs > 4) this.tries = 0
    this.flipped = up.y < 0.4 && Math.hypot(v.x, v.y, v.z) < 4 ? this.flipped + dt : 0
    if (this.flipped > 0.7) { // roll back onto the wheels
      const f = Math.hypot(fwd.x, fwd.z) > 0.2 ? Math.atan2(fwd.x, fwd.z) : 0, t = body.translation()
      this.righting = { t: 0, from: q, to: yawQuat(f), y: t.y }; this.flipped = 0
    }
    if (this.righting) { const r = this.righting; r.t += dt / 0.7; const e = Math.min(1, r.t), k = e * e * (3 - 2 * e); body.setRotation(slerp(r.from, r.to, k), true); body.setAngvel({ x: 0, y: 0, z: 0 }, true); body.setLinvel({ x: 0, y: e < 0.5 ? 2.6 : -0.6, z: 0 }, true); if (e >= 1) this.righting = null }
  }

  /** Where wheel i touches the ground, or null in the air. */
  contact(i) { return this.ctl.wheelIsInContact(i) ? this.ctl.wheelContactPoint(i) : null }
  suspension(i) { return this.ctl.wheelSuspensionLength(i) ?? REST }
  wheelY(i) { return this.spec.R - BODY_Y + REST - this.suspension(i) }

  reset(at = this.spawn) {
    const b = this.body
    b.setTranslation({ x: at.x, y: (at.y ?? 0) + BODY_Y + 0.4, z: at.z }, true)
    const h = yawQuat(at.yaw), t = (at.pitch ?? 0) / 2, sx = -Math.sin(t), cx = Math.cos(t)
    b.setRotation({ x: h.w * sx, y: h.y * cx, z: -h.y * sx, w: h.w * cx }, true)
    b.setLinvel({ x: 0, y: 0, z: 0 }, true)
    b.setAngvel({ x: 0, y: 0, z: 0 }, true)
    this.steer = this.wheelIn = this.pedal = this.trying = this.tries = this.flipped = this.airTime = 0; this.righting = this.anchor = null; this.hold = false
  }
}
export const yawQuat = (a) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) })
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z
function slerp(a, b, t) { let d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w, s = 1; if (d < 0) { d = -d; s = -1 } const o = Math.acos(Math.min(1, d)), n = Math.sin(o), p = n < 1e-3 ? 1 - t : Math.sin((1 - t) * o) / n, q = (n < 1e-3 ? t : Math.sin(t * o) / n) * s; return { x: a.x * p + b.x * q, y: a.y * p + b.y * q, z: a.z * p + b.z * q, w: a.w * p + b.w * q } }
export function rot(q, x, y, z) {
  const ix = q.w * x + q.y * z - q.z * y, iy = q.w * y + q.z * x - q.x * z, iz = q.w * z + q.x * y - q.y * x, iw = -q.x * x - q.y * y - q.z * z
  return { x: ix * q.w - iw * q.x - iy * q.z + iz * q.y, y: iy * q.w - iw * q.y - iz * q.x + ix * q.z, z: iz * q.w - iw * q.z - ix * q.y + iy * q.x }
}
