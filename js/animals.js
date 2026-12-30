// Living things: cows, a shepherd's flock, village dogs, and birds. One skin per animal, moved by a skeleton.
import * as THREE from 'three'
import * as Q from './road.js'
import { heightAt } from './land.js'
import { noise, rng, clamp } from './noise.js'

const bytes = (s, T) => new T(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer)
const C = (h) => new THREE.Color(h)
const COATS = {
  cow: [
    { base: '#2a2421', patch: '#e9e4da', spots: 0.12, scale: 2.6 }, { base: '#8a5a35', patch: '#d9c3a0', spots: 0.34, scale: 2.1 }, { base: '#d8ccb6', patch: '#a88a68', spots: 0.4, scale: 1.7 },
    { base: '#ebe6dc', patch: '#3a2d27', spots: 0.06, scale: 2.4 }, { base: '#5d4030', patch: '#6d4b36', spots: 0.2, scale: 2 }, { base: '#b9b3a8', patch: '#7f7a72', spots: 0.24, scale: 1.8 },
  ],
  sheep: [{ base: '#e4dccb', patch: '#cfc3ab', spots: 0.2, scale: 9 }, { base: '#d8cdb8', patch: '#bfae93', spots: 0.2, scale: 9 }, { base: '#463a33', patch: '#5a4a40', spots: 0.2, scale: 9 }],
  dog: [{ base: '#a8794a', patch: '#d9bd92', spots: 0.24, scale: 6 }, { base: '#2b2624', patch: '#a87a4c', spots: 0.36, scale: 5 }],
}
const REGION = { cow: ['', '#4d443b', '#b58f7f', '#2b2320', '#9a7a62', '#0d0b0a'], sheep: ['', '#6d6050', '#2f2824', '#2f2824', '#3a302a', '#0d0b0a'], dog: ['', '#171312', '#6b5038', '#a8794a', '#5e4430', '#0d0b0a'] }

COATS.camel = [{ base: '#a57b4c', patch: '#7d5832', spots: 0.24, scale: 1.6 }, { base: '#8a6239', patch: '#6a4626', spots: 0.24, scale: 1.8 }, { base: '#bd9562', patch: '#94693c', spots: 0.22, scale: 1.5 }]; REGION.camel = ['', '#4a3a2a', '#8f6f50', '#4f331d', '#7d5c3c', '#0d0b0a']

export async function buildAnimals(R, physics, scene, url, shade) {
  const data = await (await fetch(url)).json(), rand = rng(17)
  const mat = shade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }), 'hide')
  const kinds = {}
  for (const [name, d] of Object.entries(data)) {
    const p = Float32Array.from(bytes(d.pos, Int16Array), (v) => v / (d.unit ?? 16000)), reg = bytes(d.reg, Uint8Array)
    const base = { position: new THREE.BufferAttribute(p, 3), normal: new THREE.BufferAttribute(bytes(d.nor, Int8Array), 3, true), skinIndex: new THREE.BufferAttribute(bytes(d.si, Uint8Array), 4), skinWeight: new THREE.BufferAttribute(bytes(d.sw, Uint8Array), 4, true) }, index = new THREE.BufferAttribute(bytes(d.idx, Uint16Array), 1)
    kinds[name] = { bones: d.bones, geos: COATS[name].map((coat, v) => {
      const g = new THREE.BufferGeometry(); for (const k in base) g.setAttribute(k, base[k]); g.setIndex(index)
      const col = new Float32Array(p.length), a = C(coat.base), b = C(coat.patch), t = new THREE.Color(), s = coat.scale
      for (let i = 0; i < reg.length; i++) {
        const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], n = noise(Math.abs(x) * s * 0.7 + v * 7 + z * s, y * s + (x > 0 ? 0.35 : 0) + v * 3) + 0.25 * noise(z * s * 3, y * s * 3 + x * 5)
        t.copy(a).lerp(b, clamp((n - (0.5 - coat.spots * 1.6)) * 7))
        const top = name === 'sheep' ? 1.25 : name === 'camel' ? 1.9 : 1.35, low = clamp((y / top - 0.18) * 1.6) // muddy, shaded legs and belly
        t.multiplyScalar(0.62 + 0.42 * low + 0.06 * noise(x * 40, z * 40 + y * 30)); if (reg[i]) t.lerp(C(REGION[name][reg[i]]), reg[i] === 4 ? 0.45 : 0.92)
        t.toArray(col, i * 3)
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeBoundingSphere(); g.boundingSphere.radius *= 1.3; return g
    }) }
  }
  function make(kind, coat, size) {
    const k = kinds[kind], m = new THREE.SkinnedMesh(k.geos[coat % k.geos.length], mat), B = {}, list = k.bones.map((b) => { const o = new THREE.Bone(); o.name = b.name; const q = b.parent < 0 ? [0, 0, 0] : k.bones[b.parent].at; o.position.set(b.at[0] - q[0], b.at[1] - q[1], b.at[2] - q[2]); o.userData.y = o.position.y; return (B[b.name] = o) })
    k.bones.forEach((b, i) => (b.parent < 0 ? m.add(list[i]) : list[b.parent].add(list[i]))); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton(list)); m.castShadow = m.receiveShadow = true; m.scale.setScalar(size); scene.add(m)
    return { mesh: m, B }
  }

  const all = []
  function add(kind, x, z, o = {}) {
    const size = (o.size ?? 1) * (0.92 + rand() * 0.16), body = physics.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()), h = { cow: [0.3, 0.62, 0.85], sheep: [0.2, 0.4, 0.42], dog: [0.12, 0.3, 0.32], camel: [0.34, 0.9, 1.05] }[kind]
    physics.createCollider(R.ColliderDesc.cuboid(h[0] * size, h[1] * size, h[2] * size).setTranslation(0, h[1] * size + 0.1, 0).setFriction(0), body)
    const a = { kind, ...make(kind, Math.floor(rand() * 9) % COATS[kind].length, size), size, body, x, z, hx: x, hz: z, gx: x, gz: z, roam: o.roam ?? 5, yaw: rand() * 6.28, v: 0, phase: rand() * 6, wait: rand() * 8, scared: 0, mood: rand() < 0.6 ? 'graze' : 'look', nod: 0, turn: 0, seed: rand() * 100, road: o.road ?? null, first: true, y: 0, y0: 0, dead: false }
    all.push(a); return a
  }
  // On the road, exactly where you don't want them
  for (const [x, z, l] of [[-80, 147, 0.6], [-90, 147, -2.4], [100, 100, 1.8], [-110, -148, -0.8], [180, -56, 2.2], [-196, 220, -4.4], [40, 229, 3.2]]) { const s = Q.find(x, z), p = Q.at(s, l); add('cow', p.x, p.z, { roam: 4.5, road: s }) }
  for (const [x, z, n, r] of [[-128, 186, 4, 12], [62, 246, 3, 9], [4, -226, 5, 16], [86, 330, 3, 12], [150, 86, 3, 8]]) for (let i = 0; i < n; i++) add('cow', x + (rand() - 0.5) * r * 1.6, z + (rand() - 0.5) * r, { roam: 9, size: i === n - 1 ? 0.62 : 1 })
  for (let i = 0; i < 22; i++) { const a = rand() * 6.28, r = Math.sqrt(rand()) * 13; add('sheep', -66 + Math.cos(a) * r, -243 + Math.sin(a) * r * 0.7, { roam: 6, size: rand() < 0.2 ? 0.7 : 1.05 }) }
  for (let i = 0; i < 8; i++) add('sheep', -30 + rand() * 14, 134 + rand() * 9, { roam: 4 })
  for (const [x, z] of [[-86, 224], [70, 226], [-74, -252], [136, 116]]) add('dog', x, z, { roam: 11 })

  // A string of camels resting among the dunes
  for (const [x, z, s] of [[-168, 367, 1], [-160, 371, 1.04], [-173, 375, 0.95], [-163, 378, 0.66], [-246, 372, 1.02], [-253, 366, 0.97]]) add('camel', x, z, { roam: 8, size: s })

  // ---------- birds: a flock wheeling over the valley and a few kites riding the thermals ----------
  const wing = (span, chord) => { const g = new THREE.BufferGeometry(), P = [], c = []; for (const s of [-1, 1]) { const q = [[0, 0, chord * 0.5], [s * span * 0.5, 0, chord * 0.42], [s * span, 0, -chord * 0.1], [0, 0, -chord * 0.5], [s * span * 0.5, 0, -chord * 0.35]]; for (const t of [[0, 1, 3], [1, 4, 3], [1, 2, 4]]) for (const i of t) P.push(...q[i]) } const b = [[0, 0.02, chord], [0.05, 0, 0], [-0.05, 0, 0], [0, 0, -chord * 1.5], [0.12, 0, -chord * 1.9], [-0.12, 0, -chord * 1.9]]; for (const t of [[0, 1, 2], [1, 3, 2], [3, 4, 5]]) for (const i of t) P.push(...b[i]); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g }
  const flight = { value: 0 }, birds = []
  for (const [n, span, color, flap] of [[34, 0.34, '#2a2a2e', 13], [5, 0.95, '#4a3626', 1.6]]) {
    const m = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }); m.onBeforeCompile = (s) => { s.uniforms.t = flight; s.vertexShader = 'uniform float t;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat id = float(gl_InstanceID); float beat = ${flap > 5 ? 'sin(t * 13. + id * 1.7) * step(-.3, sin(t * .8 + id))' : 'sin(t * 1.6 + id) * .18 + .12'}; transformed.y += abs(position.x) * beat * .85;`) }
    const mesh = new THREE.InstancedMesh(wing(span, span * 0.36), m, n); mesh.frustumCulled = false; scene.add(mesh); birds.push({ mesh, n, kite: flap < 5 })
  }

  const M = new THREE.Matrix4(), E = new THREE.Euler(), P = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), q2 = new THREE.Quaternion()
  const groundY = (x, z) => { const r = Q.nearest(x, z, 10); return r && Math.abs(r.l) < 6 ? Q.surfaceY(r.s, r.l) : heightAt(x, z) }
  return {
    all, cows: all.filter((a) => a.kind === 'cow'),
    /** Marshals walk the cows off the tar before a race, and let them wander back afterwards. */
    clear(on) { for (const a of all) if (a.road !== null) { a.kept ??= [a.hx, a.hz, a.roam]; if (on) { const l = Q.nearest(a.x, a.z, 20)?.l ?? 1, p = Q.at(a.road, (Math.sign(l) || 1) * 10.5); a.x = a.hx = a.gx = p.x; a.z = a.hz = a.gz = p.z; a.roam = 1.2; a.first = true } else [a.hx, a.hz, a.roam] = a.kept } },
    step(dt, car, horn, sound) {
      for (const a of all) {
        const dx = a.x - car.x, dz = a.z - car.z, d = Math.hypot(dx, dz)
        if (d > 170 && !a.first) continue // asleep until you come near
        const big = a.kind === 'cow' || a.kind === 'camel', bold = big ? 0.8 : 1.35, danger = d < (horn ? 20 : 5 + car.speed * 0.75) * bold && (horn || car.speed > 5)
        if (danger && a.scared < 1) { // step aside: away from the car's path, not straight ahead of it
          const side = Math.sign(dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw)) || 1, k = big ? 6 : 9; a.scared = 5 + rand() * 3
          a.gx = a.x + Math.cos(car.yaw) * side * k + dx * 0.2; a.gz = a.z - Math.sin(car.yaw) * side * k + dz * 0.2; if (d < 26) a.kind === 'cow' ? rand() < 0.5 && sound?.moo(1 - d / 28) : a.kind === 'sheep' ? rand() < 0.25 && sound?.bleat(1 - d / 28) : a.kind === 'camel' ? rand() < 0.4 && sound?.grumble(1 - d / 28) : sound?.bark(1 - d / 28)
        } else if (a.scared > 0) { a.scared -= dt; if (a.scared <= 0) a.wait = 4 + rand() * 5 }
        else if ((a.wait -= dt) < 0) { a.wait = 6 + rand() * 14; a.mood = rand() < 0.55 && !a.road ? 'graze' : rand() < 0.5 ? 'look' : 'chew'; if (rand() < 0.55) { const t = rand() * 6.28, r = rand() * a.roam; a.gx = a.hx + Math.cos(t) * r; a.gz = a.hz + Math.sin(t) * r } }
        const ex = a.gx - a.x, ez = a.gz - a.z, e = Math.hypot(ex, ez), run = a.scared > 0, top = (run ? { cow: 2.4, sheep: 3.6, dog: 5, camel: 2.8 } : { cow: 0.65, sheep: 0.55, dog: 1.3, camel: 0.8 })[a.kind]
        const want = e > 0.4 ? top : 0; a.v += (want - a.v) * Math.min(1, dt * 2.4)
        if (e > 0.4) { const w = Math.atan2(ex, ez), t = Math.atan2(Math.sin(w - a.yaw), Math.cos(w - a.yaw)); a.turn += (clamp(t, -1, 1) - a.turn) * dt * 4; a.yaw += clamp(t, -1, 1) * dt * (run ? 4 : 1.6); const go = a.v * dt * Math.max(0, Math.cos(t)); a.x += Math.sin(a.yaw) * go; a.z += Math.cos(a.yaw) * go; a.phase += (go / a.size) * { cow: 4.4, sheep: 8.5, dog: 9, camel: 3.3 }[a.kind] } else a.turn *= 1 - dt * 2
        a.y += (groundY(a.x, a.z) - a.y) * (a.first ? 1 : Math.min(1, dt * 12))
        P.set(a.x, a.y, a.z); q.setFromAxisAngle(up, a.yaw)
        if (a.first) { a.body.setTranslation(P, true); a.first = false }
        a.body.setNextKinematicTranslation(P); a.body.setNextKinematicRotation(q)
      }
    },
    draw(t, dt, cam) {
      flight.value = t
      for (const a of all) {
        const d = Math.hypot(a.x - cam.x, a.z - cam.z); a.mesh.visible = d < 200 && !(this.filming && d < 4); if (!a.mesh.visible) continue; a.mesh.castShadow = d < 60
        // stand square to the slope
        nrm.set(heightAt(a.x - 1, a.z) - heightAt(a.x + 1, a.z), 2, heightAt(a.x, a.z - 1) - heightAt(a.x, a.z + 1)).normalize().lerp(up, 0.45).normalize(); q2.setFromUnitVectors(up, nrm)
        a.mesh.position.set(a.x, a.y, a.z); a.mesh.quaternion.setFromAxisAngle(up, a.yaw).premultiply(q2)
        if (d > 110) continue
        const B = a.B, w = clamp(a.v / 0.6), run = clamp((a.v - 1.4) / 1.5), p = a.phase, amp = (0.3 + 0.22 * run) * w, idle = t + a.seed
        // four-beat walk that tightens into a trot
        const leg = (up_, lo, o, back) => { const s = Math.sin(p + o), l = Math.max(0, Math.cos(p + o)); B[up_].rotation.x = -s * amp + (back ? 0.02 : 0); B[lo].rotation.x = (back ? -1 : 1) * l * amp * 1.5 }
        const diag = Math.PI * (1 - 0.5 * (1 - run)); leg('FL', 'FL2', 0); leg('FR', 'FR2', Math.PI); leg('BL', 'BL2', diag, true); leg('BR', 'BR2', Math.PI + diag, true)
        const graze = a.mood === 'graze' && w < 0.4 && a.scared <= 0 ? 1 : 0; a.nod += (graze - a.nod) * Math.min(1, dt * 1.4)
        const reach = { cow: 1.12, sheep: 0.95, dog: 0.5, camel: 1.25 }[a.kind]
        B.neck.rotation.x = a.nod * reach + Math.sin(p * 2) * 0.05 * w + Math.sin(idle * 0.6) * 0.04 - run * 0.1; B.neck.rotation.y = (a.mood === 'look' ? Math.sin(idle * 0.33) * 0.55 : Math.sin(idle * 0.21) * 0.12) * (1 - a.nod) + a.turn * 0.3
        B.head.rotation.x = a.nod * 0.28 + Math.sin(idle * 0.9) * 0.05 + (a.nod > 0.8 ? Math.sin(idle * 2.6) * 0.06 : 0); B.head.rotation.z = a.nod > 0.8 ? Math.sin(idle * 1.3) * 0.12 : Math.sin(idle * 0.5) * 0.05
        const flick = Math.max(0, Math.sin(idle * 0.9)) ** 6; B.tail.rotation.z = a.kind === 'dog' ? Math.sin(t * 11) * 0.5 : Math.sin(idle * 3.2) * (0.08 + flick * 0.7); B.tail.rotation.x = a.kind === 'cow' ? -flick * 0.3 : 0; B.tail2.rotation.z = Math.sin(idle * 3.2 - 0.9) * (0.12 + flick * 0.8)
        B.body.position.y = B.body.userData.y + (Math.abs(Math.sin(p)) * 0.025 * w + Math.sin(idle * 1.5) * 0.004) * a.size
      }
      for (const b of birds) { for (let i = 0; i < b.n; i++) { const o = b.kite ? t * (0.1 + i * 0.012) + i * 2.1 : t * 0.21 + (i % 7) * 0.05 + Math.floor(i / 7) * 0.03, r = b.kite ? 38 + i * 17 : 62 + Math.sin(t * 0.13) * 30 + (i % 5) * 2.6, cx = b.kite ? -60 + i * 60 : Math.sin(t * 0.02) * 120, cz = b.kite ? 60 - i * 70 : 110 + Math.cos(t * 0.027) * 110, y = b.kite ? 175 + i * 9 + Math.sin(t * 0.2 + i) * 8 : 88 + Math.sin(t * 0.3) * 14 + Math.sin(t * 1.1 + i * 2.3) * 1.8 + (i % 4); P.set(cx + Math.cos(o) * r, y, cz + Math.sin(o) * r * 0.8); E.set(0, -o, b.kite ? 0.3 : 0.45, 'YXZ'); b.mesh.setMatrixAt(i, M.compose(P, q.setFromEuler(E), one)) } b.mesh.instanceMatrix.needsUpdate = true }
    },
  }
}
