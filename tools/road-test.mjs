import R from '../vendor/rapier.es.js'
import * as Q from '../js/road.js'
const g = Q.line.map((p, i) => (Q.line[(i + 10) % Q.N].y - p.y) / 10), k = Q.line.map((p) => Math.abs(p.k))
console.log('length', Q.N, 'low', Math.min(...Q.line.map((p) => p.y)).toFixed(1), 'high', Math.max(...Q.line.map((p) => p.y)).toFixed(1), 'steepest', Math.max(...g.map(Math.abs)).toFixed(3), 'tightest radius', (1 / Math.max(...k)).toFixed(1), 'potholes', Q.POTHOLES.length, 'bridge', Q.BRIDGE.s, 'start', Q.START, 'gorge under bridge', (Q.line[Q.BRIDGE.s].y - Q.ground(Q.gorgeX(230), 230)).toFixed(1))
let poke = 0; for (let i = 0; i < Q.N; i += 2) for (const l of [-4.4, 0, 4.4]) { const p = Q.at(i, l); if (Q.ground(p.x, p.z) > p.y - 0.3) poke++ } console.log('ground poking through road', poke)

// ---------- surface mesh and a drive along it ----------
const { roadMesh } = await import('../js/roadmesh.js')
let tris = 0; await R.init(); const w = new R.World({ x: 0, y: -16, z: 0 }); w.timestep = 1 / 60
for (const c of roadMesh()) { tris += c.index.length / 3; w.createCollider(R.ColliderDesc.trimesh(c.position, c.index).setFriction(1)) }
console.log('road triangles', tris)
const { Vehicle } = await import('../js/vehicle.js')
function drive(from, secs, speed, lane, label) {
  const p = Q.at(from, lane), v = new Vehicle(R, w, { x: p.x, y: Q.surfaceY(from, lane), z: p.z, yaw: Math.atan2(p.tx, p.tz) }); w.step()
  let off = 0, air = 0, vyMax = 0, tilt = 0, last = 0, jolt = 0, reach = 0
  for (let i = 0; i < secs * 60; i++) {
    const t = v.body.translation(), q = v.body.rotation(), n = Q.nearest(t.x, t.z, 60); if (!n || t.y < Q.line[n.i].y - 6) { off = 999; break }
    const a = Q.at(n.s + 5 + v.speed * 0.45, lane), h = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x)), want = Math.atan2(a.x - t.x, a.z - t.z), e = Math.atan2(Math.sin(want - h), Math.cos(want - h))
    const lim = Math.min(speed, Math.sqrt(9 / Math.max(0.001, Math.abs(Q.at(n.s + 12).k), Math.abs(Q.at(n.s + 4).k))))
    v.step({ throttle: v.speed < lim ? 1 : v.speed > lim + 3 ? -0.6 : 0, steer: Math.max(-1, Math.min(1, e * 3)), brake: 0, boost: 0 }, 1 / 60); w.step()
    off = Math.max(off, Math.abs(n.l - lane)); if (!v.grounded) air++; const vy = v.body.linvel().y; jolt = Math.max(jolt, Math.abs(vy - last)); last = vy; tilt = Math.max(tilt, 1 - (1 - 2 * (q.x * q.x + q.z * q.z))); reach = n.s
  }
  console.log(label.padEnd(12), 'from', from, 'to', reach.toFixed(0), 'max off lane', off.toFixed(1), 'frames airborne', air, 'hardest jolt', jolt.toFixed(2), 'tilt', tilt.toFixed(2), 'speed', v.speed.toFixed(1)); w.removeRigidBody(v.body)
}
drive(Q.START, 60, 12, -1.9, 'slow lap'); drive(Q.START, 60, 22, -1.9, 'fast'); drive(1200, 40, 22, -1.9, 'fast top'); drive(2000, 40, 16, -1.9, 'descent')
for (const b of Q.BREAKERS.slice(0, 3)) drive(Q.wrap(b.s - 60), 7, 22, -1.9, 'breaker')

// ---------- off the road ----------
{ const { AREA, buildHeights } = await import('../js/land.js'); const t0 = performance.now(), { pos, idx } = buildHeights(); console.log('terrain built in', (performance.now() - t0).toFixed(0), 'ms,', idx.length / 3, 'triangles'); w.createCollider(R.ColliderDesc.trimesh(pos, idx).setFriction(0.9)); w.step() }
const { heightAt } = await import('../js/land.js')
for (const tr of Q.TRAILS) { let g = 0; tr.pts.forEach((p, i) => { const n = tr.pts[i + 4]; if (n) g = Math.max(g, Math.abs(heightAt(n.x, n.z) - heightAt(p.x, p.z)) / 6) })
  const a = tr.pts[3], b = tr.pts[7], v = new Vehicle(R, w, { x: a.x, y: heightAt(a.x, a.z) + 0.6, z: a.z, yaw: Math.atan2(b.x - a.x, b.z - a.z) }); let k = 0, time = 0, off = 0
  for (; time < 90 && k < tr.pts.length - 6; time += 1 / 60) { const p = v.body.translation(), q = v.body.rotation(); while (k < tr.pts.length - 1 && Math.hypot(tr.pts[k].x - p.x, tr.pts[k].z - p.z) < 6) k++; const c = tr.pts[k], h = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x)), wn = Math.atan2(c.x - p.x, c.z - p.z), e = Math.atan2(Math.sin(wn - h), Math.cos(wn - h)); off = Math.max(off, Q.trail(p.x, p.z)?.d ?? 12); v.step({ throttle: v.speed < 9 ? 1 : 0, steer: Math.max(-1, Math.min(1, e * 2.5)), brake: 0, boost: 0 }, 1 / 60); w.step() }
  console.log(tr.name.padEnd(13), 'steepest', g.toFixed(2), k >= tr.pts.length - 6 ? 'driven end to end in ' + time.toFixed(0) + ' s' : 'STOPPED at ' + k + '/' + tr.pts.length, 'strayed', off.toFixed(1)); w.removeRigidBody(v.body) }
{ // parked on the steepest bit with no keys pressed
  let s = 0, m = 0; for (let i = 0; i < Q.N; i++) { const g = Math.abs(Q.at(i + 2).y - Q.at(i - 2).y); if (g > m) { m = g; s = i } }
  const p = Q.at(s, -1.9), v = new Vehicle(R, w, { x: p.x, y: Q.surfaceY(s, -1.9), z: p.z, yaw: Math.atan2(p.tx, p.tz) }), N0 = { throttle: 0, steer: 0, brake: 0, boost: 0 }; for (let i = 0; i < 90; i++) { v.step(N0, 1 / 60); w.step() } const a = v.body.translation(); for (let i = 0; i < 600; i++) { v.step(N0, 1 / 60); w.step() } const b = v.body.translation(); console.log('parked on a', (m / 4 * 100).toFixed(0) + '% slope for 10 s, moved', Math.hypot(a.x - b.x, a.z - b.z).toFixed(3), 'm'); for (let i = 0; i < 120; i++) { v.step({ ...N0, throttle: 1 }, 1 / 60); w.step() } console.log('then pulls away at', v.speed.toFixed(1), 'm/s')
  v.body.setRotation({ x: 0, y: 0, z: 1, w: 0 }, true); let t = 0; for (; t < 8; t += 1 / 60) { v.step(N0, 1 / 60); w.step(); const q = v.body.rotation(); if (t > 1 && 1 - 2 * (q.x * q.x + q.z * q.z) > 0.9) break } console.log('upside down, back on its wheels after', t.toFixed(1), 's') }
{ // random wandering across open country
  let stuck = 0, n = 0; const { rng } = await import('../js/noise.js'), r = rng(5); for (let k = 0; k < 24; k++) { const x = (r() - 0.5) * 560, z = -120 + r() * 420, v = new Vehicle(R, w, { x, y: heightAt(x, z) + 0.8, z, yaw: r() * 6 }); let far = 0; for (let i = 0; i < 600; i++) { v.step({ throttle: 1, steer: Math.sin(i / 90 + k) * 0.4, brake: 0, boost: 0 }, 1 / 60); w.step() } const p = v.body.translation(); far = Math.hypot(p.x - x, p.z - z); n++; if (far < 15) stuck++; w.removeRigidBody(v.body) } console.log('cross-country starts:', n, 'that failed to get anywhere:', stuck) }

{ // mash every control at random for five minutes: nothing may break
  const { rng } = await import('../js/noise.js'), r = rng(9), v = new Vehicle(R, w, { x: 0, y: heightAt(0, 250) + 1, z: 250, yaw: 0 }); let i = {}, ok = true
  for (let k = 0; k < 18000; k++) { if (k % 9 === 0) i = { throttle: Math.round(r() * 2 - 1), steer: Math.round(r() * 2 - 1), brake: r() < 0.15 ? 1 : 0, boost: r() < 0.3 ? 1 : 0 }; v.step(i, 1 / 60, { water: r() < 0.1 ? 0.6 : 0 }); w.step(); if (k % 1200 === 1199) { const p = v.body.translation(); if (!Number.isFinite(p.x)) ok = false; const x = (r() - 0.5) * 600, z = r() * 400 - 150; v.reset({ x, y: heightAt(x, z), z, yaw: r() * 6 }) } } console.log('five minutes of random controls:', ok ? 'fine' : 'BROKE') }

{ // park, then press R: the car must simply be there, standing still
  const a = Q.at(400, -1.9), b = Q.at(Q.START, -1.9), v = new Vehicle(R, w, { x: a.x, y: a.y, z: a.z, yaw: 0 }), N0 = { throttle: 0, steer: 0, brake: 0, boost: 0 }; for (let i = 0; i < 240; i++) { v.step(N0, 1 / 60); w.step() } v.reset({ x: b.x, y: b.y, z: b.z, yaw: Math.atan2(b.tx, b.tz) }); let top = 0; for (let i = 0; i < 120; i++) { v.step(N0, 1 / 60); w.step(); const u = v.body.linvel(); top = Math.max(top, Math.hypot(u.x, u.z)) } console.log('reset after parking: fastest', top.toFixed(2), 'm/s (should be near 0)') }
