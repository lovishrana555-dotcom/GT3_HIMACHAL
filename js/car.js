import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { puff } from './textures.js'
import { WHEELS } from './vehicle.js'
import { beads } from './weather.js'

const RIDE = 0.46 // resting height of the physics body; the model's own origin is on the ground

export async function decodeModel(url, onProgress = () => {}) {
  // The model travels as base64 inside JSON, which every host serves; read it in chunks to show progress.
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register((parser) => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'img-textures' } })
  const res = await fetch(url)
  if (!res.ok) throw new Error('Car model: ' + res.status)
  const reader = res.body.getReader(), chunks = []
  for (let n = 0, r; !(r = await reader.read()).done;) { chunks.push(r.value); onProgress((n += r.value.length)) }
  const { glb } = JSON.parse(await new Blob(chunks).text())
  return loader.parseAsync(Uint8Array.from(atob(glb), (c) => c.charCodeAt(0)).buffer, '')
}
let detail = null
/** The detailed car, fetched once and shared by the driver's seat and the walk-round. */
export function loadDetail() {
  return (detail ??= decodeModel('./assets/car-detail.json').then((g) => {
    const seen = new Set(); g.scene.traverse((m) => { if (!m.isMesh) return; m.castShadow = true; m.receiveShadow = true; m.material.envMapIntensity = 1; if (!seen.has(m.material)) { seen.add(m.material); if (WETS.test(m.material.name)) beads(m.material, { glass: m.material.name === 'glass' }) } })
    return g.scene
  }).catch((e) => { detail = null; throw e }))
}
const WETS = /^(paint|glass|TwiXeR_992_carbon_roof.*)$/
export async function loadCar(scene, url, onProgress) {
  const gltf = await decodeModel(url, onProgress)
  const car = new THREE.Group(), tail = [], lamps = []
  // A soft shadow that stays under the car even when the sun is hidden
  { const s = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 5.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: puff(), color: '#000', transparent: true, opacity: 0.52, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -10 })); s.position.y = -RIDE + 0.03; s.renderOrder = 1; car.add(s); car.userData.contact = s }
  const beams = [-0.62, 0.62].map((x) => { const l = new THREE.SpotLight('#dfe9ff', 0, 95, 0.48, 0.65, 1.3); l.position.set(x, 0.25, 1.9); l.target.position.set(x * 1.4, -0.75, 14); car.add(l, l.target); return l })
  const wheels = {}
  for (const o of [...gltf.scene.children]) {
    o.traverse((m) => {
      if (!m.isMesh) return
      m.castShadow = true; m.receiveShadow = true; m.material.envMapIntensity = 1.15
      if (m.material.name === 'paint') { m.material.roughness = 0.3; m.material.metalness = 0.6 }
      if (m.material.name === 'glass') { m.material.roughness = 0.03; m.material.metalness = 0; m.material.envMapIntensity = 1.6 }
      if (m.material.name === 'headlight_led') lamps.push(m.material)
      m.material.side = THREE.DoubleSide
      if (WETS.test(m.material.name) && !m.material.userData.beads) { m.material.userData.beads = true; beads(m.material, { glass: m.material.name === 'glass' }) }
      if (m.material.name === 'tail_light') tail.push(m.material)
    })
    if (o.name.startsWith('wheel_')) {
      const hub = new THREE.Group(); hub.position.copy(o.position); hub.position.y -= RIDE
      const spin = new THREE.Group(); hub.add(spin)
      o.position.set(0, 0, 0); spin.add(o); car.add(hub); wheels[o.name] = { hub, spin }
    } else { o.position.y -= RIDE; car.add(o) }
  }
  scene.add(car)
  return {
    group: car, beams,
    lights(k) { for (const b of beams) { b.intensity = k * 190; b.visible = k > 0.02 } for (const m of lamps) m.emissiveIntensity = 1.4 + k * 5 },
    pose(vehicle, braking) {
      car.userData.contact.visible = vehicle.grounded > 1
      WHEELS.forEach((w, i) => {
        const { hub, spin } = wheels[w.name]
        hub.position.y = vehicle.wheelY(i)
        hub.rotation.y = w.front ? vehicle.steer : 0
        spin.rotation.x = vehicle.spin[i]
      })
      for (const m of tail) m.emissiveIntensity = braking ? 4 : 1
    },
  }
}

/** Dust, spray and skid marks. */
export class Trail {
  constructor(scene) {
    const COUNT = 220
    const mat = new THREE.MeshLambertMaterial({ map: puff(), transparent: true, depthWrite: false })
    mat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float thin; varying float vThin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvThin = thin;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vThin;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vThin;') }; mat.customProgramCacheKey = () => 'puffs'
    this.puffs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, COUNT); this.thin = new THREE.InstancedBufferAttribute(new Float32Array(COUNT), 1); this.puffs.geometry.setAttribute('thin', this.thin)
    this.marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.24, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -8 }), 900)
    const zero = new THREE.Matrix4().makeScale(0, 0, 0)
    for (const m of [this.puffs, this.marks]) { m.frustumCulled = false; for (let i = 0; i < m.count; i++) m.setMatrixAt(i, zero); scene.add(m) }
    this.p = Array.from({ length: COUNT }, () => ({ life: 0 })); for (let i = 0; i < COUNT; i++) this.puffs.setColorAt(i, new THREE.Color('#fff'))
    this.pi = this.mi = 0; this.prev = [null, null]
    this.m = new THREE.Matrix4(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.c = new THREE.Color()
    this.a = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0); this.o = new THREE.Vector3()
  }
  /** kind: 'dust' hangs in the air, 'spray' is thrown up and falls */
  puff(x, y, z, size = 1, kind = 'dust', color = '#b79f80') {
    const i = (this.pi = (this.pi + 1) % this.p.length), w = kind === 'spray', drip = kind === 'drip', sm = kind === 'smoke', r = () => Math.random() - 0.5
    this.p[i] = { life: 1, rate: drip ? 4 : w ? 1.7 : sm ? 0.28 : 1.1, x: x + r() * 0.4, y, z: z + r() * 0.4, vx: r() * (w ? 5 : 1.4), vy: w ? 3 + Math.random() * 3.5 : sm ? 1.5 : 0.7, vz: r() * (w ? 5 : 1.4), g: w ? 11 : drip ? 6 : 0, s: size * (0.7 + Math.random() * 0.8), grow: w ? 2.2 : drip ? 1.2 : sm ? 3.6 : 3.4, thin: w ? 0.17 : drip ? 0.32 : sm ? 0.22 : 0.2 }
    this.puffs.setColorAt(i, this.c.set(color)); this.puffs.instanceColor.needsUpdate = true
  }
  mark(side, p, on, color = '#151413') {
    const a = this.prev[side]
    if (!on || !p) return void (this.prev[side] = null)
    if (!a) return void (this.prev[side] = { ...p })
    const d = Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z)
    if (d < 0.4) return
    if (d < 3) {
      this.a.set(p.x, p.y, p.z); this.o.set(a.x, a.y, a.z); this.m.lookAt(this.a, this.o, this.up); this.q.setFromRotationMatrix(this.m)
      this.marks.setMatrixAt(this.mi, this.m.compose(this.v.set((p.x + a.x) / 2, (p.y + a.y) / 2 + 0.03, (p.z + a.z) / 2), this.q, this.s.set(1, 1, d)))
      this.marks.setColorAt(this.mi, this.c.set(color)); this.marks.instanceColor.needsUpdate = true
      this.marks.instanceMatrix.needsUpdate = true; this.mi = (this.mi + 1) % this.marks.count
    }
    this.prev[side] = { ...p }
  }
  update(dt, camera) {
    this.p.forEach((p, i) => {
      if (p.life <= 0) return
      p.life -= dt * p.rate; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      const t = 1 - p.life, s = p.life <= 0 ? 0 : p.s * (0.5 + t * p.grow) 
      this.thin.array[i] = p.thin * Math.min(1, p.life * 1.6) * Math.min(1, t * 9 + 0.25)
      this.puffs.setMatrixAt(i, this.m.compose(this.v.set(p.x, p.y, p.z), camera.quaternion, this.s.setScalar(s)))
    })
    this.puffs.instanceMatrix.needsUpdate = this.thin.needsUpdate = true
  }
}
