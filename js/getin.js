// Getting in, sitting, and getting out: where hands, feet and hips go, moment by moment, worked out from each vehicle's own door, seat and steering wheel.
import * as THREE from 'three'
import { blankPose, mixPose, ANKLE, BALL, HEEL } from './body.js'
import { clamp, lerp } from './noise.js'

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, S01 = (t) => { t = clamp(t); return t * t * (3 - 2 * t) }, Y = new V3(0, 1, 0), X = new V3(1, 0, 0), HALF_PI = Math.PI / 2
const near = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
/** keys: [[time, value, ...], ...]; returns the two around t and how far along. */
function seek(keys, t) { let i = 0; while (i < keys.length - 2 && t >= keys[i + 1][0]) i++; const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)]; return [a, b, b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0])) : 1] }
const num = (keys, t) => { const [a, b, k] = seek(keys, t); return lerp(a[1], b[1], S01(k)) }
const vec = (keys, t, out) => { const [a, b, k] = seek(keys, t), e = S01(k); return out.set(lerp(a[1][0], b[1][0], e), lerp(a[1][1], b[1][1], e), lerp(a[1][2], b[1][2], e)) }

/** g: { side (+1 the door is on the vehicle's left, -1 right), hip, floor, pedal, wheel: {at, tilt, r, bar}, hinge, handle, len, open, roof, half } */
export function plan(g, side = g.side) {
  const s = side, [hx, hy, hz] = g.hip, doorless = !g.hinge, climb = g.floor > 0.8, front = s < 0 ? 'R' : 'L', back = s < 0 ? 'L' : 'R' // hands and feet nearer the bonnet and the boot while he faces the vehicle
  const edge = g.half, inner = s < 0 ? 'L' : 'R', outer = s < 0 ? 'R' : 'L', face = -s * HALF_PI
  const stand = doorless ? [s * (edge + 0.42), 0, hz + 0.02] : [s * (Math.abs(g.handle[0]) + 0.47), 0, g.handle[2] - 0.13], o = doorless ? -1.0 : 0, k = climb ? 1.05 : 0, T = (doorless ? 2.55 - 1.0 : 2.75) + k
  const duck = g.roof > 5 ? 0 : clamp((hy + 1.1 - g.roof) * 5 + 0.25, 0, 1), sill = Math.max(g.floor, 0.28), off = [stand[0] + s * 0.1, 0, stand[2] - 0.12], in1 = [hx - s * 0.1, g.floor, g.pedal[2] - 0.2], out1 = [hx + s * 0.13, g.floor, g.pedal[2] - 0.17], by = [s * (edge + 0.24), 0, hz + 0.12]
  const at = (z, n) => [stand[0] + s * n * 0, 0, stand[2] + z], P = { g, side: s, T, open: doorless ? 0 : 1.02, stand, face, front, back, inner, outer, climb, doorless }
  const f = (t, p, yaw, pitch = 0, lift = 0.09) => [t, p, yaw, pitch, lift], F = (P.feet = {})
  F[front] = doorless ? [] : [f(0, at(0.11, 0), face), f(0.62, at(0.11, 0), face), f(0.86, [off[0], 0, off[2] + 0.12], face, 0, 0.05)]
  F[back] = doorless ? [] : [f(0, at(-0.11, 0), face), f(0.5, at(-0.11, 0), face), f(0.72, [off[0] + s * 0.03, 0, off[2] - 0.12], face, 0, 0.05)]
  if (doorless) { F[front].push(f(0, at(0.11, 0), face)); F[back].push(f(0, at(-0.11, 0), face)) }
  const t = (v) => v + o, y1 = g.floor * 0.52, y2 = g.floor * 0.79, stepZ = hz + 0.42, sx = s * (edge - 0.09)
  if (!climb) {
    F[outer].push(f(t(1.02), F[outer].at(-1)[1], F[outer].at(-1)[2]), f(t(1.26), by, -s * 0.55, 0, 0.07), f(t(1.72), by, -s * 0.4, 0.12), f(t(2.18), out1, 0.04 * s, -0.5, Math.max(0.12, sill - g.floor + 0.14)))
    F[inner].push(f(t(1.2), F[inner].at(-1)[1], F[inner].at(-1)[2]), f(t(1.62), in1, -s * 0.1, -0.45, Math.max(0.16, sill * 0.55)))
  } else {
    F[inner].push(f(1.1, F[inner].at(-1)[1], F[inner].at(-1)[2]), f(1.45, [sx, y1, stepZ - 0.05], -s * 0.8, 0, 0.12), f(2.12, [sx, y1, stepZ - 0.05], -s * 0.7, 0.3), f(2.5, in1, -s * 0.15, -0.45, 0.2))
    F[outer].push(f(1.62, [off[0], 0, off[2]], face * 0.8), f(2.0, [sx, y2, stepZ - 0.14], -s * 0.6, 0, 0.14), f(2.6, [sx, y2, stepZ - 0.14], -s * 0.4, 0.35), f(3.05, out1, 0.04 * s, -0.5, 0.2))
  }
  const st = 0.935, H = (P.hip = [[0, [stand[0], st, stand[2]]]]); if (!doorless) H.push([0.45, [stand[0] - s * 0.04, st - 0.01, stand[2] + 0.02]], [0.9, [off[0], st, off[2]]])
  if (!climb) H.push([t(1.28), [s * (edge + 0.17), Math.max(st - 0.05 - 0.08 * duck, hy + 0.12 - 0.08 * duck), hz + 0.02]], [t(1.62), [lerp(hx, s * edge, 0.42), hy + 0.13 - 0.07 * duck, hz - 0.03]], [t(1.95), [hx, hy, hz]])
  else H.push([1.3, [s * (edge + 0.3), st, hz + 0.12]], [1.78, [s * (edge + 0.14), y1 + 0.86, hz + 0.24]], [2.3, [s * (edge - 0.06), y2 + 0.85, hz + 0.2]], [2.7, [lerp(hx, s * edge, 0.4), hy + 0.16, hz + 0.04]], [3.0, [hx, hy, hz]])
  P.end = P.T; const q = climb ? 1.05 : 0
  P.yaw = [[0, face], [t(1.0), face], [t(1.36) + q * 0.3, -s * 0.75], [t(1.9) + q, 0]]
  P.lean = [[0, 0.02], [t(1.0), 0.04], [t(1.36) + q * 0.8, 0.12 + 0.46 * duck], [t(1.8) + q, 0.1 + 0.4 * duck], [t(2.2) + q, 0.12]]
  P.sideL = [[0, 0], [t(1.05), 0], [t(1.36) + q, s * (0.06 + 0.36 * duck)], [t(1.75) + q, s * (0.04 + 0.4 * duck)], [t(2.08) + q, 0], [t(2.2) + q, doorless ? 0 : -s * 0.2], [t(2.7) + q, 0]]
  P.tilt = [[0, 0.03], [t(1.45) + q, 0.1], [t(2.0) + q, -0.3]]
  P.sit = [t(1.5) + q, t(2.0) + q]; P.twist = [[t(1.9) + q, 0], [t(2.15) + q, doorless ? 0 : s * 0.35], [t(2.6) + q, 0]]
  // hands: when each one is on the handle, on something to hold, pulling the door, on the wheel
  P.reach = doorless ? null : [[0.0, 0], [0.38, 1], [0.86, 1], [1.08, 0]]; P.door = doorless ? null : [[0.42, 0], [1.02, 1], [t(1.98) + q, 1], [t(2.42) + q, 0]]
  P.pull = doorless ? null : [[t(1.72) + q, 0], [t(1.98) + q, 1], [t(2.4) + q, 1], [t(2.6) + q, 0]]; P.wheelIn = [[t(1.45) + q, 0], [t(1.8) + q, 1]]; P.wheelOut = doorless ? [[t(1.8), 0], [t(2.2), 1]] : [[t(2.42) + q, 0], [t(2.72) + q, 1]]
  P.hold = climb ? [[1.05, 0], [1.35, 1], [2.55, 1], [2.85, 0]] : null
  return P
}
const tmp = new V3(), tq = new Q4(), tq2 = new Q4()
/** Where a point on the door is when the door stands k open. */
export function onDoor(g, p, k, out) { const a = -k * g.open * Math.sign(g.hinge[0]); return out.set(p[0] - g.hinge[0], p[1], p[2] - g.hinge[2]).applyAxisAngle(Y, a).add(tmp.set(g.hinge[0], 0, g.hinge[2])) }
/** A hand on the rim of the steering wheel, turned by `turn`. */
export function onWheel(H, g, L, turn, k) {
  const w = g.wheel, s = L ? 1 : -1; tq.setFromAxisAngle(X, w.tilt)
  if (w.bar) { tq2.setFromAxisAngle(Y, turn * 0.35); H.at.set(s * 0.3, 0.05, -0.15).applyQuaternion(tq2).applyQuaternion(tq).add(tmp.fromArray(w.at)); H.along = new V3(-s * 0.15, -0.2, 1).applyQuaternion(tq2).applyQuaternion(tq); H.thumb = new V3(-s, 0.1, 0).applyQuaternion(tq) }
  else { const a = clamp((L ? 0.28 : Math.PI - 0.28) - turn * 0.85, L ? -0.62 : Math.PI - 0.88, L ? 0.88 : Math.PI + 0.62), c = Math.cos(a), n = Math.sin(a), t = L ? 1 : -1
    H.along = new V3(-c * 0.34, -n * 0.34 + 0.12, 0.9).normalize(); H.at.set(c * (w.r + 0.022), n * (w.r + 0.022), -0.012).addScaledVector(H.along, -0.088).applyQuaternion(tq).add(tmp.fromArray(w.at)); H.along.applyQuaternion(tq); H.thumb = new V3(-n * t, c * t, 0).applyQuaternion(tq) }
  H.pole.set(s * 0.75, -1, -0.35); H.grip = lerp(H.grip, 0.85, k); H.k = Math.max(H.k, k); return H
}
/** The pose `u` seconds into getting in; at plan.T he sits with both hands on the wheel. gy(x, z): the ground beside the vehicle, in its own space. */
export function boardPose(O, P, u, { turn = 0, gy = () => 0, t = 0, gas = 0 } = {}) {
  const g = P.g, sit = S01((u - P.sit[0]) / (P.sit[1] - P.sit[0])); vec(P.hip, u, O.hip); O.hip.y += gy(P.stand[0], P.stand[2]) * (1 - S01((u - P.sit[0] + 0.5) / 0.6)); O.yaw = num(P.yaw, u); O.hipYaw = 0; O.tilt = num(P.tilt, u); O.roll = 0; O.lean = num(P.lean, u); O.side = num(P.sideL, u); O.twist = num(P.twist, u); O.breath = Math.sin(t * 1.5); O.nod = 0; O.lookX = lerp(0.18, 0.02, sit); O.lookY = 0
  for (const s of ['L', 'R']) {
    const [a, b, k] = seek(P.feet[s], u), F = O.feet[s], e = S01(k), far = Math.hypot(a[1][0] - b[1][0], a[1][1] - b[1][1], a[1][2] - b[1][2]), up = far > 0.02 ? Math.sin(Math.PI * k) * b[4] : 0, ga = a[1][1] ? a[1][1] : gy(a[1][0], a[1][2]), gb = b[1][1] ? b[1][1] : gy(b[1][0], b[1][2]), rise = gb > ga ? S01(k * 1.5) : e
    const yaw = a[2] + near(a[2], b[2]) * e; let pitch = lerp(a[3], b[3], e) + (far > 0.02 ? 0.35 * Math.sin(Math.PI * k) : 0); if (s === 'R') pitch += gas * 0.16 * sit
    tq.setFromAxisAngle(Y, yaw); F.q.copy(tq).multiply(tq2.setFromAxisAngle(X, pitch)); const pv = pitch > 0 ? BALL : HEEL, c = tmp.copy(pv).setY(pv.y + ANKLE).applyQuaternion(tq); F.p.set(lerp(a[1][0], b[1][0], e), lerp(ga, gb, rise) + up, lerp(a[1][2], b[1][2], e)).add(c).sub(new V3().copy(pv).applyQuaternion(F.q)); F.yaw = yaw; F.toe = pitch > 0 ? pitch * 0.7 : 0; F.knee = sit > 0.35 ? new V3((s === 'L' ? 1 : -1) * 0.2, 1, 0.35) : null
    const H = O.hands[s]; H.a = lerp(0.05, 0.6, sit); H.out = 0.12; H.e = lerp(0.25, 0.9, sit); H.turn = 0.2; H.up = H.fwd = 0; H.grip = 0.25; H.k = 0; H.along = H.thumb = null
  }
  const Fh = O.hands[P.front], In = O.hands[P.inner], Ou = O.hands[P.outer], door = P.door ? num(P.door, u) : 0, s = P.side
  if (P.reach) { const k = num(P.reach, u); if (k > 0) { onDoor(g, g.handle, Math.min(door, 0.8), Fh.at); Fh.at.x += s * 0.07; Fh.at.y -= 0.01; Fh.pole.set(P.front === 'L' ? 0.4 : -0.4, -1, -0.3); Fh.along = new V3(-s * 0.75, 0.12, 0.1).applyAxisAngle(Y, -door * 0.8 * g.open * Math.sign(g.hinge[0])); Fh.thumb = new V3(0, 1, 0); Fh.grip = 0.55; Fh.k = k } }
  if (P.hold) { const k = num(P.hold, u); if (k > 0) { const hi = clamp(O.hip.y + 0.5, 1.35, 2.35); In.at.set(lerp(g.hip[0], s * g.half, 0.5), Math.min(hi, g.wheel.at[1] + 0.12), g.wheel.at[2] - 0.12); In.pole.set(0, -1, -0.5); In.grip = 0.9; In.k = Math.max(In.k, k); Ou.at.set(s * (g.half + 0.02), hi - 0.14, g.hip[2] - 0.24); Ou.pole.set(s * 0.4, -1, -0.4); Ou.grip = 0.9; Ou.k = Math.max(Ou.k, k) } }
  if (P.pull) { const k = num(P.pull, u); if (k > 0) { const p = [g.handle[0] - s * 0.13, g.handle[1] - 0.05, lerp(g.hinge[2], g.handle[2], 0.55)]; onDoor(g, p, door, Ou.at); Ou.pole.set(s * 0.3, -1, -0.5); Ou.along = null; Ou.grip = 0.7; Ou.k = Math.max(Ou.k, k) } }
  { const a = num(P.wheelIn, u), b = num(P.wheelOut, u); if (a > 0) onWheel(In, g, P.inner === 'L', turn, a); if (b > 0) onWheel(Ou, g, P.outer === 'L', turn, b) }
  return door
}
/** Carries a pose into another space: turned by q, then moved by d. */
export function respace(O, q, d, yaw) { O.hip.applyQuaternion(q).add(d); O.yaw += yaw; for (const s of ['L', 'R']) { const F = O.feet[s], H = O.hands[s]; F.p.applyQuaternion(q).add(d); F.q.premultiply(q); F.yaw += yaw; if (F.knee) F.knee = F.knee.clone().applyQuaternion(q); if (H.k > 0) { H.at.applyQuaternion(q).add(d); if (H.along) { H.along = H.along.clone().applyQuaternion(q); H.thumb = H.thumb.clone().applyQuaternion(q) } } } return O }
export { blankPose, mixPose }
