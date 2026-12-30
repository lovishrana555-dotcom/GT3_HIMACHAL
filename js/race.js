// Racing: the grid, the countdown, the rivals, who is ahead, and the finish. Knows nothing about how the page looks.
import * as THREE from 'three'
import * as Q from './road.js'
import { COURSES } from './course.js'
import { racer } from './traffic.js'
import { clamp, lerp } from './noise.js'

export const LEVELS = [{ id: 'relaxed', name: 'Relaxed', top: 25.5, grip: 7.4 }, { id: 'quick', name: 'Quick', top: 31, grip: 10.6 }, { id: 'fierce', name: 'Fierce', top: 36, grip: 15 }]
const NAMES = ['Tenzin', 'Meera', 'Arjun', 'Pema', 'Kabir'], WAIT = 20000 // how long an online grid stays open
const gap = (N, a, b) => ((b - a + N * 1.5) % N) - N / 2 // metres from a to b the short way round
export const slotOf = (c, i) => ({ s: c.wrap(c.start - 7 - i * 5.5), l: (i % 2 ? 1 : -1) * Math.min(2.4, c.half * 0.5) })
export const courseOf = (id) => COURSES.find((c) => c.id === id)

export function buildRace({ R, physics, scene, hooks, store }) {
  const F = new THREE.Vector3(), Rr = new THREE.Vector3(), U = new THREE.Vector3(), B = new THREE.Matrix4(), up = [0, 0, 0]
  // ---------- computer drivers ----------
  const bots = [], hired = []
  function hire(i) { // built the first time they are needed
    if (hired[i]) return hired[i]
    const mesh = racer(i), body = physics.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -80 - i * 5, 0)); const col = physics.createCollider(R.ColliderDesc.roundCuboid(0.72, 0.38, 1.95, 0.16).setTranslation(0, 0.68, 0).setFriction(0), body); mesh.visible = false; scene.add(mesh)
    return (hired[i] = { name: NAMES[i], n: i, mesh, body, col, p0: new THREE.Vector3(), p1: new THREE.Vector3(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion() })
  }
  function pose(b, c) {
    const f = c.wrap(b.s + 1.28), r = c.wrap(b.s - 1.28), pf = c.at(f, b.l), pr = c.at(r, b.l), yf = (c.surf(f, b.l - 0.8) + c.surf(f, b.l + 0.8)) / 2, yr = (c.surf(r, b.l - 0.8) + c.surf(r, b.l + 0.8)) / 2, m = c.at(b.s, b.l)
    F.set(pf.x - pr.x, yf - yr, pf.z - pr.z).normalize(); Rr.set(-m.nx, -(c.surf(b.s, b.l + 0.8) - c.surf(b.s, b.l - 0.8)) / 1.6, -m.nz); const y = b.drift * 0.055; Rr.x -= F.x * y; Rr.z -= F.z * y; Rr.normalize() // points a little where it is heading
    U.crossVectors(F, Rr).normalize(); F.crossVectors(Rr, U); b.p1.set((pf.x + pr.x) / 2, (yf + yr) / 2, (pf.z + pr.z) / 2); b.q1.setFromRotationMatrix(B.makeBasis(Rr, U, F))
  }
  function drive(b, c, dt, me, everyone, lead) {
    // How fast may I go here and still make every bend ahead?
    const push = lead > 45 ? 0.88 : lead > 20 ? 0.95 : lead < -60 ? 1.12 : lead < -20 ? 1.05 : 1; let want = b.top * push, bend = 0
    for (let d = 0; d < 66; d += 6) { const k = Math.abs(c.at(b.s + d).k); want = Math.min(want, Math.sqrt((b.grip * push) / Math.max(k, 1e-4) + 2 * 9 * d)); if (d < 24) bend += c.at(b.s + d).k / 4 }
    if (c.id === 'pass') { for (const k of Q.BREAKERS) { const d = gap(c.N, b.s, k.s); if (d > -1 && d < 14) want = Math.min(want, 11 + d * 0.9) } if (Q.kindAt(b.s + 5) === 'gravel') want = Math.min(want, 17) }
    if (c.sand) want = Math.min(want, 25)
    let line = clamp(bend * 45, -1, 1) * (c.half - 1.5) * 0.75 + b.habit, held = want // in towards the apex
    for (const o of everyone) {
      if (o === b) continue; const d = gap(c.N, b.s, o.s), dl = o.l - b.l, room = o.me ? 1.05 + o.wide : 1.95, len = o.me ? 2.3 + o.long : 4.7 // a car standing sideways takes more road
      if (d > -4.4 && d < 16 && Math.abs(o.l - line) < room + 0.25) { const side = b.side ??= o.l > 0 ? -1 : 1; line = clamp(o.l + side * (room + 0.35), 1.1 - c.half, c.half - 1.1); if (Math.abs(line - o.l) < room - 0.05) line = clamp(o.l - side * (room + 0.35), 1.1 - c.half, c.half - 1.1) }
      if (d > 0 && d < len + 2.8 && Math.abs(dl) < room) held = Math.min(held, Math.max(0, o.v + (d - len - 0.5) * 1.6))
      if (Math.abs(d) < len && Math.abs(dl) < room) {
        b.l += -Math.sign(dl || b.habit || 1) * (o.me ? 6 : 2.4) * dt; if (b.drift * dl > 0) b.drift *= 0.5 // give way, never lean on anybody
        if (o.me && d > -1) { b.v = Math.min(b.v, Math.max(0, o.v) + (d > 3.4 ? -0.8 : 0.5)); held = Math.min(held, Math.max(0, o.v)) }
      }
      if (o.me && Math.abs(d) < len - 0.7 && Math.abs(dl) < room - 0.35) b.ghost = 0.5 // already overlapping: let it slide apart instead of being flung
      if (o.me && d > 0 && Math.abs(dl) < room + 0.1) b.v = Math.min(b.v, Math.sqrt(Math.max(0, o.v) ** 2 + 2 * 16 * Math.max(0, d - len - 0.2))) // can always stop behind you
    }
    b.wait = b.v < 1 ? b.wait + dt : 0; if (b.wait > 3) { b.ghost = 3; b.wait = 0 }
    if ((b.ghost -= dt) > 0 && b.ghost > 2) held = 8 // boxed in for three seconds: drive on through
    b.col.setSensor(b.ghost > 0); if (Math.random() < dt * 0.4) b.side = null
    want = Math.min(want, held); b.v += clamp(want - b.v, -14 * dt, 7.6 * (1 - 0.72 * b.v / b.top) * dt); b.brake += ((want < b.v - 0.4 ? 1 : 0) - b.brake) * Math.min(1, dt * 9)
    const slide = clamp((line - b.l) * 1.5, -3.4, 3.4) * clamp(b.v / 9); b.drift += (slide - b.drift) * Math.min(1, dt * 4); b.l = clamp(b.l + b.drift * dt, 1 - c.half, c.half - 1)
    b.s = c.wrap(b.s + b.v * dt); b.prog += b.v * dt; b.rolled += b.v * dt; b.steer = clamp(bend * 2.6 + b.drift * 0.05, -0.5, 0.5)
  }

  // ---------- one race ----------
  /** phase: idle, lobby (online, waiting for others), count, run, done */
  const race = {
    phase: 'idle', course: null, online: null, me: null, level: store.get('level', 'quick'), order: [], bots, clock: 0, LEVELS, COURSES,
    /** The flag has fallen and every computer driver has stopped. People racing online finish in their own time. */
    get over() { return this.phase === 'done' && (!this.online || !!this.online.alone) },
    get busy() { return this.phase !== 'idle' }, get held() { return this.phase === 'lobby' || this.phase === 'count' },
    best: (id) => store.get('best-' + (id === 'circuit' ? 'centre' : id), null),
    /** online: null for computer rivals, or { id, host, at, slot } where at is the start on this computer's clock. */
    begin(id, online = null) {
      const c = courseOf(id); this.stop(true); this.course = c; this.online = online; this.wait = 0; const slot = online ? online.slot : 3
      this.me = { me: true, name: 'You', prog: -7 - slot * 5.5, lap: 1, fin: 0, wide: 0.92, long: 2.15, laps: [], lapAt: 0, s: 0, l: 0, v: 0, seen: 0, off: 0 }
      if (!online) this.fill([0, 1, 2, 4, 5])
      if (id === 'pass') hooks.close(true)
      this.phase = online ? 'lobby' : 'count'; this.at = online ? online.at : performance.now() + 4200; this.last = 9; this.total = c.laps * c.N; this.order = []; this.said = false
      hooks.place(c, slotOf(c, slot)); hooks.changed()
    },
    fill(slots) {
      const c = this.course, lv = LEVELS.find((l) => l.id === this.level) ?? LEVELS[1]
      slots.forEach((slot, i) => { const b = hire(i), g = slotOf(c, slot), k = 1 + [0.035, -0.02, 0.01, -0.045, 0.02][i]; Object.assign(b, { s: g.s, l: g.l, v: 0, prog: -7 - slot * 5.5, top: lv.top * k, grip: lv.grip * k, habit: [-0.7, 0.5, 0, 0.9, -0.3][i], go: 120 + i * 90 + Math.random() * 200, drift: 0, brake: 1, rolled: 0, steer: 0, fin: 0, side: null, ghost: 0, wait: 0 }); b.col.setSensor(false); pose(b, c); b.p0.copy(b.p1); b.q0.copy(b.q1); b.body.setTranslation(b.p1, true); b.body.setRotation(b.q1, true); b.body.setNextKinematicTranslation(b.p1); b.body.setNextKinematicRotation(b.q1); b.mesh.visible = true; bots.push(b) })
    },
    stop(quiet) { for (const b of bots) { b.mesh.visible = false; b.body.setTranslation({ x: 0, y: -80 - b.n * 5, z: 0 }, true); b.body.setNextKinematicTranslation({ x: 0, y: -80 - b.n * 5, z: 0 }) } bots.length = 0; if (this.busy) hooks.close(false); this.phase = 'idle'; this.course = this.online = this.me = null; this.order = []; if (!quiet) hooks.changed() },
    /** Back on the track where you left it, never further on. */
    spot() { const c = this.course; if (this.held) return slotOf(c, this.online ? this.online.slot : 3); const l = [0, 2, -2, 3, -3].map((v) => clamp(v, 1.2 - c.half, c.half - 1.2)), s = c.wrap(c.start + this.me.prog - 2); return { s, l: l.find((v) => bots.every((b) => Math.abs(gap(c.N, s, b.s)) > 7 || Math.abs(b.l - v) > 2)) ?? 0 } },
    now() { return performance.now() - this.at },
    step(dt, car, others) { // car: { x, z, v }
      if (!this.busy) return; const c = this.course, me = this.me, t = this.now()
      if (this.held) {
        if (this.phase === 'lobby' && t > -4200) { this.phase = 'count'; if (!others.length) { this.online.alone = true; this.fill([0, 1, 2, 3, 4, 5].filter((i) => i !== this.online.slot).slice(0, 5)); hooks.say('Nobody joined, so the computer drivers did') } hooks.changed() }
        const n = Math.ceil(-t / 1000); if (this.phase === 'count' && n !== this.last && n <= 3) { this.last = n; hooks.count(n) }
        if (t >= 0) { this.phase = 'run'; hooks.count(0); hooks.changed() }
      }
      const here = c.nearest(car.x, car.z, 30)
      if (here) { me.s = here.s; me.l = here.l; me.v = car.v; { const p = c.at(here.s), k = Math.abs(Math.sin(car.yaw) * p.tx + Math.cos(car.yaw) * p.tz), q = Math.sqrt(1 - Math.min(1, k * k)); me.wide = 0.92 * k + 2.15 * q; me.long = 2.15 * k + 0.92 * q } const d = gap(c.N, c.wrap(c.start + me.prog), here.s); me.near = here.d < c.half + 9
        if (me.near && Math.abs(d) < 32 && !this.held && !this.over) { me.prog = Math.max(me.prog + d, -45); me.off = 0 } else if (!this.held) me.off += dt } else if (!this.held) { me.off += dt; me.near = false; me.l = 99 }
      if (me.off > 2.5 && !this.said && this.phase === 'run') { this.said = true; hooks.say('Off the track. Press R to go back') } else if (!me.off) this.said = false
      const all = me.near === false ? bots : [...bots, me]
      for (const b of bots) { b.p0.copy(b.p1); b.q0.copy(b.q1); if (this.over) { b.v = b.drift = b.steer = 0; b.brake = 1; continue } if (!this.held && t > b.go) drive(b, c, dt, me, all, b.prog - me.prog); pose(b, c); b.body.setNextKinematicTranslation(b.p1); b.body.setNextKinematicRotation(b.q1); if (!b.fin && b.prog >= this.total) b.fin = t; if (b.fin) b.top = Math.max(12, b.top - dt * 3) }
      if (this.phase === 'run') {
        const lap = clamp(Math.floor(me.prog / c.N) + 1, 1, c.laps); if (lap > me.lap) { me.laps.push(t - me.lapAt); me.lapAt = t; me.lap = lap; hooks.lap(lap, c.laps) }
        if (me.prog >= this.total) { me.fin = t; me.laps.push(t - me.lapAt); this.phase = 'done'; for (const b of bots) { b.p0.copy(b.p1); b.q0.copy(b.q1); b.body.setNextKinematicTranslation(b.p1); b.body.setNextKinematicRotation(b.q1) } const old = this.best(c.id); me.record = !old || t < old; if (me.record) store.set('best-' + (c.id === 'circuit' ? 'centre' : c.id), Math.round(t)); this.rank(others); hooks.finish(this.order.indexOf(me) + 1); hooks.changed() }
      }
      if ((this.wait -= dt) < 0) { this.wait = 0.2; this.rank(others) }
    },
    rank(others) { this.order = [this.me, ...bots, ...others].sort((a, b) => (a.fin && b.fin ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : b.prog - a.prog)) },
    draw(a) { for (const b of bots) { b.mesh.position.lerpVectors(b.p0, b.p1, a); b.mesh.quaternion.slerpQuaternions(b.q0, b.q1, a); b.mesh.roll(b.rolled, -b.steer); b.mesh.tail.emissiveIntensity = 0.3 + b.brake * 1.2 } },
    /** The next marker to aim for: one every eighth of a lap. */
    next() { if (this.phase !== 'run') return null; const c = this.course, g = c.N / 8, k = Math.max(0, Math.floor(this.me.prog / g + 0.02)) + 1; return c.wrap(c.start + Math.min(k * g, this.total)) },
  }
  race.WAIT = WAIT; return race
}
