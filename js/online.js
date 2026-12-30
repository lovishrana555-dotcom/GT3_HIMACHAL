// Other people on this page: where they are, what they drive, and which race they are in. Everything they send is checked before it is used.
import * as THREE from 'three'
import { racer, liveries } from './traffic.js'
import { WARDROBE } from './people.js'
import { Figure } from './figure.js'
import { PAINTS, footing } from './rides.js'
import { clamp } from './noise.js'

const num = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d)
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h }
const LAG = 170, MOST = 16 // others are shown this many ms late, so they move smoothly between updates

/** Turns one message into numbers in range, or null. */
export function read(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.p) || d.p.length !== 3) return null
  const o = { t: num(d.t, 0, 1e14), foot: d.m === 'w', k: typeof d.k === 'string' && Object.hasOwn(PAINTS, d.k) ? d.k : null, p: [num(d.p[0], -450, 450), num(d.p[1], -40, 400), num(d.p[2], -420, 520)], q: [0, 1, 2, 3].map((i) => num(d.q?.[i], -1, 1, i === 3 ? 1 : 0)), v: num(d.v, -20, 60), st: num(d.st, -0.8, 0.8), air: d.air === 1, race: null }
  const l = Math.hypot(...o.q); o.q = l > 0.5 ? o.q.map((v) => v / l) : [0, 0, 0, 1]
  const r = d.r; if (r && typeof r === 'object' && typeof r.id === 'string' && /^[\w-]{4,24}$/.test(r.id) && ['circuit', 'rally', 'pass'].includes(r.c)) o.race = { id: r.id, course: r.c, host: r.h === 1, at: num(r.at, 0, 1e14), slot: Math.round(num(r.s, 0, 7)), prog: num(r.g, -60, 9000, -60), fin: num(r.f, 0, 3.6e6) }
  return o
}

export function buildOnline(scene, people, kinds) {
  const others = new Map(), now = () => performance.now(); let room = null, user = null, sent = 0
  const net = {
    others, connected: false, /** ms between my clock and theirs, smallest seen, which is mostly the difference between the clocks */
    async start() {
      const claude = globalThis.claude; if (!claude?.use) return
      try { [room, user] = await Promise.all([claude.use('room'), claude.use('user')]) } catch { room = null }
      if (!room) return
      const take = (list) => { const here = new Set(); for (const p of list) { if (p.isMe || p.sameTab || p.kind === 'agent') continue; here.add(p.peer); hear(p) } for (const id of others.keys()) if (!here.has(id)) drop(id) }
      room.onPeers(({ peers }) => take(peers)); take(room.peers()); net.connected = room.connected?.() ?? true; room.onConnection?.((c) => { net.connected = typeof c === 'boolean' ? c : (c?.connected ?? true) })
    },
    /** What everyone else sees of me; about fifteen times a second, less when nothing moves. */
    send(state, moving) { if (!room || now() - sent < (moving && others.size ? 66 : 900)) return; sent = now(); try { room.presence({ ...state, t: Date.now() })?.catch?.(() => {}) } catch {} },
    racers(id) { return [...others.values()].filter((o) => o.now?.race?.id === id).map((o) => ({ peer: o, name: o.name, prog: o.now.race.prog, fin: o.now.race.fin, slot: o.now.race.slot })) },
    /** A grid somebody has opened and that can still be joined: start time on my clock. */
    invite() { for (const o of others.values()) { const r = o.now?.race; if (r?.host) { const at = now() + (r.at + o.skew - Date.now()); if (at - now() > 4600 && at - now() < 40000) return { from: o, race: r, at } } } return null },
    draw(dt, t, cam, me) {
      const shown = [...others.values()].sort((a, b) => a.far - b.far)
      shown.forEach((o, i) => {
        const b = o.buf, at = Date.now() - o.skew - LAG; if (!b.length) return; while (b.length > 2 && b[1].t <= at) b.shift()
        const [a, c] = b.length > 1 ? b : [b[0], b[0]], k = c.t > a.t ? clamp((at - a.t) / (c.t - a.t), 0, 1.25) : 1, jump = Math.hypot(c.p[0] - a.p[0], c.p[2] - a.p[2]) > 25
        const f = jump ? 1 : k; o.pos.set(a.p[0] + (c.p[0] - a.p[0]) * f, a.p[1] + (c.p[1] - a.p[1]) * f, a.p[2] + (c.p[2] - a.p[2]) * f); o.quat.fromArray(a.q).slerp(Q2.fromArray(c.q), Math.min(1, f)); o.far = o.pos.distanceTo(cam)
        const show = i < MOST && o.far < 420 && !(me && o.pos.distanceTo(me) < 1.7), kind = c.foot ? null : c.k ?? 'coupe'
        for (const n in o.cars) if (n !== kind || !show) o.cars[n].group.visible = false
        if (show && kind) { const v = (o.cars[kind] ??= vehicle(o, kind)); v.group.visible = true; v.group.position.copy(o.pos); v.group.quaternion.copy(o.quat); o.rolled += c.v * dt; v.turn(o.rolled, c.st, o.far) }
        const on = show && c.foot && o.far < 160; if (on && !o.man) { o.man = new Figure(people.make(WARDROBE[o.n % WARDROBE.length]), (x, z, y) => (Math.abs(footing(x, z) - y) < 0.6 ? footing(x, z) : y)); scene.add(o.man.person.root) } if (o.man) o.man.person.root.visible = on
        if (on) { const yaw = 2 * Math.atan2(o.quat.y, o.quat.w); if (!o.man.seen || jump) o.man.mover.place(o.pos, yaw); o.man.person.level(o.far < 9 ? 0 : 1); o.man.walk(dt, o.pos, { speed: Math.abs(c.v), yaw, up: c.air, vy: 0 }) }
      })
    },
    colour: (o) => liveries[o.n % liveries.length],
  }
  const Q2 = new THREE.Quaternion()
  /** What they are driving: a coupé in their colour, or one of the valley's own vehicles. */
  function vehicle(o, k) {
    if (k === 'coupe') { const car = racer(o.n); scene.add(car); car.tail.emissiveIntensity = 0.4; return { group: car, turn: (d, st) => car.roll(d, st), drop() { scene.remove(car); car.traverse((m) => { if (m.isMesh && m.geometry !== car.rims[0].geometry) m.geometry.dispose() }) } } }
    const l = kinds[k].make({ paint: PAINTS[k][o.n % PAINTS[k].length], plate: 'HP 07 T ' + (1000 + o.n * 37) }); scene.add(l.group); l.lamps(0.5, 0.4); return { group: l.group, turn(d, st, far) { l.level(far < 22 ? 0 : far < 80 ? 1 : 2); for (const w of l.wheels) { w.spin.rotation.x = d / l.kind.spec.R; w.hub.rotation.y = w.front ? st : 0 } l.steer(st * 3) }, drop: () => l.dispose() }
  }
  function hear(p) {
    const d = read(p.presence); if (!d) return
    let o = others.get(p.peer); if (!o) { o = { id: p.peer, by: p.by, n: hash(String(p.peer)) % liveries.length, name: 'Driver ' + (1 + (hash(String(p.peer)) % 98)), buf: [], skew: Infinity, pos: new THREE.Vector3(...d.p), quat: new THREE.Quaternion(), far: 0, rolled: 0, cars: {}, man: null, first: now() }; others.set(p.peer, o); named(o); net.changed?.() }
    if (o.now && d.t <= o.now.t) return
    o.skew = Math.min(o.skew, Date.now() - d.t); o.now = d; o.buf.push(d); if (o.buf.length > 40) o.buf.shift()
  }
  async function named(o) { try { const r = o.by && (await user?.profiles?.([o.by])), p = Array.isArray(r) ? r[0] : r?.get?.(o.by) ?? r?.[o.by]; if (p?.name) { o.name = String(p.name).split(' ')[0].slice(0, 18); net.changed?.() } } catch {} }
  function drop(id) { const o = others.get(id); for (const n in o.cars) o.cars[n].drop(); if (o.man) scene.remove(o.man.person.root); others.delete(id); net.changed?.() }
  return net
}
