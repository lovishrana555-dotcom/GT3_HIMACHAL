// The people of the valley: drivers behind every wheel, friends talking outside the tea stalls, and walkers along the verge.
import * as THREE from 'three'
import * as Q from './road.js'
import { WARDROBE, VILLAGERS } from './people.js'
import { Figure, Npc, plan } from './figure.js'
import { footing } from './rides.js'
import { clamp, rng } from './noise.js'

const V3 = THREE.Vector3, near = (s, t) => ((t - s + Q.N * 1.5) % Q.N) - Q.N / 2
export function buildCrowd({ R, physics, scene, people, rides, touch }) {
  const rand = rng(23), folk = [], out = [], cap = new R.Capsule(0.5, 0.34)
  const free = (x, z) => { const y = footing(x, z); return !physics.intersectionWithShape({ x, y: y + 1.0, z }, { x: 0, y: 0, z: 0, w: 1 }, cap) && Math.abs(footing(x + 0.5, z) - footing(x - 0.5, z)) < 0.35 }
  const add = (n, x, z, yaw, o) => { const p = new Npc(scene, people.make(VILLAGERS[n % VILLAGERS.length])); p.put(x, z, yaw); Object.assign(p, { home: { x, z }, greeted: -99, ...o }); folk.push(p); return p }
  // two or three talking outside each tea stall
  let n = 0; for (const [x, z] of [[null], [150, 108], [-60, -156]]) { let s, l; if (x === null) { s = Q.wrap(Q.START + 38); l = 10.8 } else { const r = Q.nearest(x, z, 80); s = r.s; l = Math.sign(r.l) * 10.8 }
    search: for (const back of [6.7, 7.4, 6.1]) for (let k = 0; k < 12; k++) { const S = s + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 1.6, c = Q.at(S, Math.sign(l) * back); if (![[0, 0], [0.62, 0], [-0.62, 0], [0, 0.62]].every(([a, b]) => free(c.x + a, c.z + b))) continue; const m = touch ? 2 : 3; for (let i = 0; i < m; i++) { const a = (i / m) * 6.283 + rand(), px = c.x + Math.sin(a) * 0.58, pz = c.z + Math.cos(a) * 0.58; add(n++, px, pz, a + Math.PI, { face: { x: c.x, z: c.z }, chat: { x: c.x, z: c.z }, turnTo: 0 }) } break search } }
  // and people on their way somewhere, beside the road
  for (const [x, z, len] of [[-40, 234, 34], [150, 118, 40], [88, 218, 30], [-125, 232, 30], [60, -154, 26], [-150, 60, 28], [165, 10, 30]].slice(0, touch ? 4 : 7)) { const r = Q.nearest(x, z, 60); if (!r) continue; const side = Math.sign(r.l) || 1, l = side * 5.15, a = Q.at(r.s, l); add(n++, a.x, a.z, Math.atan2(a.tx, a.tz), { s: r.s, s0: r.s, l, len, way: rand() < 0.5 ? 1 : -1, pace: 1.15 + rand() * 0.3 }) }
  const hop = new V3()
  /** Somebody at the wheel of this ride, made the first time you come near. */
  function driverOf(r) { if (r.crew) return r.crew; const i = rides.all.indexOf(r), look = { ...WARDROBE[(i * 5 + 3) % WARDROBE.length] }; if (look.top === WARDROBE[0].top) look.top = '#4d5a3a'; const f = new Figure(people.make(look), (x, z) => footing(x, z)); scene.add(f.person.root); f.person.root.visible = false; r.crew = f; r.seatPlan = plan(r.seat); return f }
  return {
    folk, out,
    /** The driver steps out, moves aside and lets you take it. done() once the seat is free. */
    handOver(r, done) { const f = driverOf(r); f.person.root.visible = true; out.push({ r, f, u: r.seatPlan.T, npc: null, done, t: 0 }); f.board(0.016, r, r.seatPlan, r.seatPlan.T, { t: 0 }) },
    /** Anyone standing where somebody has to walk gives way. */
    update(dt, t, cam, you, rider, hooks) { // you: { x, y, z, speed, yaw, foot }
      for (let i = out.length - 1; i >= 0; i--) { const o = out[i]; o.t += dt
        if (!o.npc) { const P = o.r.seatPlan, end = P.open, was = o.u; o.u -= dt * 1.25; const k = o.f.board(dt, o.r, P, Math.max(end, o.u), { t }); if (!P.doorless) { o.r.door(k); if (was === P.T) hooks.knob() }
          if (o.u <= end) { const w = o.f.was.hip.clone().applyQuaternion(o.f.turned).add(o.f.at), p = (o.npc = new Npc(scene, o.f.person)); p.f = o.f; const yaw = o.r.yaw + P.face; p.pos.set(w.x, footing(w.x, w.z), w.z); p.yaw = yaw; p.f.mover.place(p.pos, yaw); p.f.glide(0.3); const s = P.side, g = o.r.toWorld(new V3(P.stand[0] + s * 1.5, 0, P.stand[2] - 2.6)); p.goal = { x: g.x, z: g.z }; p.pace = 1.7; p.pose = p.wave; p.arrived = () => { p.face = o.r.pos; p.want = 1; p.until = p.t + 2.6 }; o.t = 0 } }
        else if (o.back) { // you changed your mind: he gets back in and drives on
          const p = o.npc, P = o.r.seatPlan; if (!o.inside) { const g = o.r.toWorld(new V3().fromArray(P.stand)); p.want = 0; p.face = null; p.pace = 1.8; p.goal = { x: g.x, z: g.z }; p.step(dt); o.wait = (o.wait ?? 0) + dt; if (Math.hypot(p.pos.x - g.x, p.pos.z - g.z) < 0.4 || o.wait > 7) { o.inside = true; o.u = P.open; o.f.glide(0.3) } }
          else { o.u += dt * 1.25; const k = o.f.board(dt, o.r, P, Math.min(P.T, o.u), { t }); if (!P.doorless) { const was = o.r.open; o.r.door(k); if (was > 0.06 && k <= 0.06) hooks.slam() } if (o.u >= P.T) { out.splice(i, 1); o.r.held = o.r.hailed = false } } }
        else { const p = o.npc; if (p.until && p.t > p.until) p.want = 0; if (o.done && o.t > 0.75) { o.done(); o.done = null } p.step(dt); const d = p.pos.distanceTo(cam); p.person.root.visible = d < 170; p.person.level(d < 11 ? 0 : 1); if (d > 150 && !o.done && o.r.state !== 'road') { p.person.root.visible = false; out.splice(i, 1) } } }
      const steer = (r) => r.turn * 2.6
      for (const r of rides.all) { const on = r.state === 'road' && !r.hidden && r.far < (touch ? 34 : 62) && !out.some((o) => o.r === r); if (!on) { if (r.crew && !out.some((o) => o.r === r)) r.crew.person.root.visible = false; continue } const f = driverOf(r); f.person.root.visible = true; f.person.level(r.far < 9 ? 0 : 1); if (r.far < 30 || !f.seen || ((r.tick = (r.tick ?? 0) + 1) & 1)) f.board(dt, r, r.seatPlan, r.seatPlan.T, { t: t + r.s0, turn: steer(r) }); else { f.person.root.position.copy(r.pos); f.person.root.quaternion.copy(r.quat) } }
      for (const p of folk) {
        const d = p.pos.distanceTo(cam), show = d < (touch ? 80 : 130) && !(this.filming && d < 3.2); p.person.root.visible = show; if (!show) continue; p.person.level(d < (touch ? 5 : 9) ? 0 : 1)
        const dx = p.pos.x - you.x, dz = p.pos.z - you.z, far = Math.hypot(dx, dz), up = Math.abs(p.pos.y - you.y) < 3
        if (!you.foot && up && far < 3 + you.speed * 0.9 && you.speed > 1.5) { // out of the way of a car
          const s = Math.sin(you.yaw), c = Math.cos(you.yaw), ahead = dx * s + dz * c, off = dx * c - dz * s; if (ahead > -2.5 && Math.abs(off) < 2.6) { const g = Math.sign(off) || 1; p.goal = { x: p.pos.x + c * g * 3, z: p.pos.z - s * g * 3 }; p.pace = 4.4; p.fled = 2.5; const gap = Math.abs(off) - 1.25; if (Math.abs(ahead) < 2.8 && gap < 0.25) { p.pos.x += c * g * (0.25 - gap); p.pos.z -= s * g * (0.25 - gap) } } }
        if (p.fled > 0) { p.fled -= dt; if (p.fled <= 0) { p.goal = p.len ? null : { ...p.home }; p.pace = 1.3 } }
        else if (p.len && !p.goal) { const s = p.s0 + p.way * p.len * (0.5 + rand() * 0.5), a = Q.at(p.s, p.l), step = clamp(near(p.s, s), -6, 6); if (Math.abs(near(p.s0, p.s)) > p.len && Math.sign(near(p.s0, p.s)) === p.way) p.way *= -1; p.s = Q.wrap(p.s + p.way * 6); const b = Q.at(p.s, p.l); p.goal = { x: b.x, z: b.z }; if (rand() < 0.08) { p.rest = 2 + rand() * 4; } }
        // a greeting for a visitor on foot
        const close = you.foot && up && far < 3.1; if (close && p.t - p.greeted > 25) { p.greeted = p.t; p.pose = p.namaste; p.want = 1; p.hold = 2.2; p.face = you; if (p.len) p.keep = p.goal; p.goal = null; hooks.hello?.() } if (p.hold > 0) { p.hold -= dt; p.goal = p.fled > 0 ? p.goal : null; p.face = you; if (p.hold <= 0) { p.want = 0; p.face = p.chat ?? null; if (p.keep) p.goal = p.keep } } else if (p.chat && !p.goal) { p.turn = (p.turn ?? rand() * 5) - dt; if (p.turn < 0) { p.turn = 3 + rand() * 5; p.want = p.want ? 0 : 1 } p.pose = p.talk }
        if (you.foot && up && far < 0.62 && far > 0.01) { const k = (0.62 - far) / far; p.pos.x += dx * k; p.pos.z += dz * k } // never through one another
        p.step(dt, far < 6 && up ? Math.atan2(-dx, -dz) : undefined)
      }
    },
    /** Not wanted after all. */
    recall(r) { const o = out.find((e) => e.r === r); if (o) { o.back = true; o.done = null } else r.held = r.hailed = false },
    hide(on) { for (const p of folk) if (on) p.person.root.visible = false },
  }
}
