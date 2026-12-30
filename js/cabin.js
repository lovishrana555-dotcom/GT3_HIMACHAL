// The driver's seat: the detailed car, seen from inside while you drive.
import * as THREE from 'three'
import { loadDetail } from './car.js'
import { beads } from './weather.js'

const HIDE = /^(engine|engine_cover|bumper_|exhaust|taillight|headlight|wheel_|tyre_|brake_|chassis|ducktail|sideskirts|seats_rear)/
const HEAD = new THREE.Vector3(0.335, 1.135, -0.12), HUB = new THREE.Vector3(0.345, 0.857, 0.19), TILT = 21 * Math.PI / 180
export function buildCabin(scene, car) {
  const group = new THREE.Group(), wheel = new THREE.Group(), axis = new THREE.Vector3(0, Math.sin(TILT), -Math.cos(TILT)); group.visible = false; scene.add(group)
  const dim = []; let screen = null, ready = false, turn = 0, rev = 0, needle = null
  const q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3(), lag = new THREE.Quaternion()
  const parts = car.children.filter((c) => !c.isLight && !(c.type === 'Object3D' && !c.children.length))
  return {
    group, get ready() { return ready },
    async load() {
      if (ready) return
      const m = (await loadDetail()).clone(true), gone = []
      m.traverse((o) => { if (HIDE.test(o.name) && !o.isMesh) gone.push(o); else if (HIDE.test(o.name) && !/_\d+$/.test(o.name)) gone.push(o) }); gone.forEach((o) => o.removeFromParent())
      m.traverse((o) => { if (!o.isMesh) return
        if (o.material.name === 'glass') { o.material = o.material.clone(); o.material.opacity = 0.07; o.material.side = THREE.DoubleSide; o.material.envMapIntensity = 0.35; o.material.depthWrite = false; beads(o.material, { glass: true, wipers: true }); o.castShadow = false; o.renderOrder = 5 }
        else if (/^(leather|trim|fabric|screen|red_fabric|dark_chrome|stitch)$/.test(o.material.name)) { o.material = o.material.clone(); o.material.envMapIntensity = 3; if (!dim.includes(o.material)) { o.material.emissive.copy(o.material.color); o.material.emissiveMap = o.material.map; dim.push(o.material) } } }) // light finds its way in through the windows
      m.position.y -= 0.46; group.add(m); group.updateMatrixWorld(true)
      const sw = m.getObjectByName('steering_wheel'); wheel.position.copy(HUB).setY(HUB.y - 0.46); group.add(wheel); group.updateMatrixWorld(true); wheel.attach(sw)
      { const g = new THREE.BoxGeometry(0.0022, 0.031, 0.001).translate(0, 0.0125, 0); needle = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ff3b22', side: THREE.DoubleSide })); const dial = new THREE.Group(); dial.position.set(0.345, 0.911 - 0.46, 0.357); dial.rotation.x = -TILT; dial.add(needle); group.add(dial) }
      { // speed and gear on the small screen under the rev counter
        const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; screen = { g: cv.getContext('2d'), map: new THREE.CanvasTexture(cv), last: '' }; screen.map.colorSpace = THREE.SRGBColorSpace
        const p = new THREE.Mesh(new THREE.PlaneGeometry(0.046, 0.0172).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: screen.map, transparent: true, toneMapped: false })), d = new THREE.Group(); d.position.set(0.345, 0.882 - 0.46, 0.35); d.rotation.x = -TILT; d.add(p); group.add(d) }
      ready = true
    },
    /** A little daylight inside, so the dash is readable; less at night. */
    light(k) { for (const m of dim) m.emissiveIntensity = k },
    readout(kmh, gear) { const t = kmh + gear; if (!screen || !group.visible || t === screen.last) return; screen.last = t; const { g, map } = screen; g.clearRect(0, 0, 256, 96); g.textBaseline = 'middle'; g.fillStyle = '#fdfcf6'; g.font = '800 84px Mukta, sans-serif'; g.textAlign = 'right'; g.fillText(kmh, 150, 54); g.font = '500 30px Mukta, sans-serif'; g.textAlign = 'left'; g.fillText('km/h', 158, 66); g.fillStyle = '#ff5a3c'; g.fillText(gear, 158, 32); map.needsUpdate = true },
    show(on) { group.visible = on; for (const p of parts) p.visible = !on },
    /** Seat, wheel and rev counter follow the car; the head follows a beat later, so bumps feel soft. */
    update(dt, vehicle, camera, yaw, pitch, fresh, portrait, shake) {
      group.position.copy(car.position); group.quaternion.copy(car.quaternion); group.updateMatrixWorld()
      turn += (vehicle.wheelIn * 1.75 - turn) * (1 - Math.exp(-dt * 20)); wheel.quaternion.setFromAxisAngle(axis, turn)
      const s = Math.abs(vehicle.speed), g = [0, 8, 14, 20, 27, 40]; let k = 1; while (k < 5 && s > g[k]) k++; const lo = g[k - 1] * 0.55; rev += (0.1 + 0.8 * Math.min(1, Math.max(0, (s - lo) / (g[k] - lo))) - rev) * (1 - Math.exp(-dt * 7)); needle.rotation.z = -(rev * 4.2 - 2.1) * -1
      lag.slerp(car.quaternion, fresh ? 1 : 1 - Math.exp(-dt * 22)); v.copy(HEAD); if (portrait) v.z -= 0.06; v.y += shake * 0.05 - 0.46; group.localToWorld(v); camera.position.copy(v)
      camera.quaternion.copy(lag).multiply(q.setFromEuler(e.set(pitch - 0.055, yaw + Math.PI + vehicle.wheelIn * 0.07, 0)))
    },
  }
}
