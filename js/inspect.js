// Stop anywhere, walk round the car, open it up, sit in it. The detailed model loads the first time you ask.
import * as THREE from 'three'
import { loadDetail } from './car.js'

// Figures from Porsche's published technical data for the 992 GT3 RS (EU model)
const PARTS = [
  { id: 'headlight', name: 'Headlights', at: [0.7, 0.78, 1.68], cam: [32, 6, 2.5], match: /^headlight/, text: 'Four-point LED lamps, set flush into the wings so they add no drag of their own.', specs: [['Type', 'LED matrix, four-point signature']] },
  { id: 'bumper', name: 'Front splitter', at: [0, 0.32, 2.16], cam: [8, 4, 3], match: /^bumper_F/, text: 'The nose divides the air: some over the car, the rest under it to active flaps that work together with the rear wing.', specs: [['Total downforce', '860 kg at 285 km/h'], ['Track, front', '1,630 mm']] },
  { id: 'hood', name: 'Bonnet', at: [0, 0.92, 1.45], cam: [16, 30, 3.1], match: /^hood/, text: 'One large radiator sits where the luggage would go. Hot air leaves through the two nostrils and is steered out to the sides, away from the engine intake.', specs: [['Luggage space', 'Given up for cooling'], ['Kerb weight (DIN)', '1,450 kg']] },
  { id: 'arch', name: 'Wheel-arch louvres', at: [0.88, 0.83, 1.12], cam: [64, 24, 2.5], match: /^fender/, text: 'Slots above the front wheels let high-pressure air escape, so the wheels don’t lift the nose.', specs: [['Aero suspension arms', 'About 40 kg extra downforce']] },
  { id: 'wheel', name: 'Wheels and tyres', at: [0.95, 0.4, 1.165], cam: [82, 3, 2.3], match: /^(wheel|tyre)/, text: 'Forged centre-lock wheels, an inch larger at the back, where the engine is.', specs: [['Front', '275/35 R 20'], ['Rear', '335/30 R 21']] },
  { id: 'brake', name: 'Brakes', at: [0.84, 0.44, -1.1], cam: [104, 4, 2.1], match: /^brake/, text: 'Look between the spokes. Fixed aluminium calipers grip very large discs, sized for lap after lap.', specs: [['Front calipers', 'Six pistons, monobloc'], ['Front discs', '408 mm']] },
  { id: 'door', name: 'Doors', at: [0.86, 0.72, 0.1], cam: [90, 7, 3.4], match: /^(door_|sideskirts|mirror)/, text: 'Carbon-fibre reinforced plastic, like the bonnet, wings and roof.', specs: [['Material', 'CFRP'], ['Wheelbase', '2,457 mm']] },
  { id: 'intake', name: 'Side intakes', at: [0.9, 0.82, -0.86], cam: [118, 10, 2.5], match: /^body/, text: 'They look like engine intakes, but here they serve the aerodynamics. The engine breathes through the rear lid.', specs: [['Track, rear', '1,582 mm']] },
  { id: 'wing', name: 'Rear wing', at: [0, 1.38, -2.05], cam: [152, 14, 3.3], match: /^(wing|ducktail)/, text: 'A fixed main blade and a moving upper one, held from above. It flattens on straights to cut drag and stands up as an air brake.', specs: [['DRS', 'First on a production Porsche'], ['Total downforce', '860 kg at 285 km/h']] },
  { id: 'exhaust', name: 'Exhaust', at: [0, 0.37, -2.36], cam: [180, 5, 2.5], match: /^(exhaust|bumper_R|taillight)/, text: 'Twin central tailpipes, with a particulate filter upstream.', specs: [['Maximum engine speed', '9,000 rpm']] },
  { id: 'engine', name: 'Engine', at: [0, 0.98, -1.78], cam: [184, 50, 2.3], match: /^engine/, open: true, text: 'A naturally aspirated flat six behind the rear axle, with individual throttle valves and a rigid valve train taken from racing. The cover lifts and the wing steps aside here so you can look in.', specs: [['Capacity', '3,996 cc, six cylinders'], ['Power', '386 kW (525 PS) at 8,500 rpm'], ['Torque', '465 Nm at 6,300 rpm'], ['Compression', '13.3 : 1'], ['Gearbox', '7-speed PDK'], ['0–100 km/h', '3.2 s'], ['Top speed', '296 km/h']] },
  { id: 'cabin', name: 'Interior', at: [0.35, 1.12, 0.1], cam: null, match: /^(glass|roof|seat|dash|steering|doorpanel|shifter|pedals)/, text: 'Drag to look around. Bucket seats, a rev counter in the middle of the dials, and red stitching throughout.', specs: [['Seats', 'Two'], ['Rev counter', 'To 9,000 rpm']] },
]
const rad = THREE.MathUtils.degToRad

export function buildInspect({ scene, car, camera, canvas, onExit }) {
  const root = document.getElementById('inspect'), panel = document.getElementById('part'), labels = document.getElementById('labels'), esc = document.getElementById('leave')
  const st = { active: false, loading: false, part: null, az: 40, el: 10, r: 6.2, to: { az: 40, el: 10, r: 6.2, at: new THREE.Vector3(0, 0.65, 0) }, at: new THREE.Vector3(0, 0.65, 0), inside: 0, yaw: 0, pitch: -0.12 }
  let model = null, lid = null, open = 0; const wing = [], fill = new THREE.PointLight('#fff1dc', 0, 5, 1.4); const group = new THREE.Group(); group.visible = false; scene.add(group)
  const buttons = PARTS.map((p) => { const b = document.createElement('button'); b.textContent = p.name; b.addEventListener('click', () => pick(p)); labels.append(b); return b })
  function pick(p) {
    st.part = p; buttons.forEach((b, i) => b.setAttribute('aria-pressed', PARTS[i] === p)); panel.hidden = !p
    if (!p) { Object.assign(st.to, { r: 6.2, el: 10 }); st.to.at.set(0, 0.65, 0); return }
    panel.querySelector('h2').textContent = p.name; panel.querySelector('p').textContent = p.text; panel.querySelector('dl').replaceChildren(...p.specs.flatMap(([k, v]) => { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; return [a, b] }))
    if (p.cam) { let [az, el, r] = p.cam; az += Math.round((st.az - az) / 360) * 360; Object.assign(st.to, { az, el, r: r * (innerWidth < innerHeight ? 1.45 : 1) }); st.to.at.set(...p.at).multiply(new THREE.Vector3(0.7, 1, 0.85)) } else { st.yaw = 0; st.pitch = -0.14 }
  }
  panel.querySelector('button').addEventListener('click', () => pick(null))
  async function enter() {
    if (st.active || st.loading) return
    if (!model) {
      st.loading = true; document.body.classList.add('fetching')
      try { model = await loadDetail(); lid = model.getObjectByName('engine_cover'); if (lid) { lid.updateMatrix(); lid.userData.m = lid.matrix.clone(); lid.matrixAutoUpdate = false } wing.push(...['wing_blade', 'wing_supports'].map((n) => model.getObjectByName(n)).filter(Boolean)); fill.position.set(0, 1.12, 0.05); group.add(model, fill); const c = car.userData.contact?.clone(); if (c) { c.position.y = 0.03; c.visible = true; group.add(c) } } catch (e) { console.error(e); st.loading = false; document.body.classList.remove('fetching'); return onExit('The detailed car didn’t load. Try again.') }
      st.loading = false; document.body.classList.remove('fetching')
    }
    st.active = true; group.position.copy(car.position); group.quaternion.copy(car.quaternion); group.translateY(-0.46); group.visible = true; car.visible = false; root.hidden = false; document.body.classList.add('inspecting'); pick(null); st.az = 200; st.r = 7.4; st.el = 14; st.to.az = 222; esc.focus({ preventScroll: true })
  }
  function leave() { if (!st.active) return; st.active = false; group.visible = false; car.visible = true; root.hidden = true; document.body.classList.remove('inspecting'); camera.near = 0.3; onExit() }
  esc.addEventListener('click', leave)

  // A click on the bodywork picks that part; a drag turns the view
  const ray = new THREE.Raycaster(), v = new THREE.Vector3(), m = new THREE.Matrix4(); let down = null
  canvas.addEventListener('pointerdown', (e) => { if (st.active) down = [e.clientX, e.clientY] })
  canvas.addEventListener('pointerup', (e) => { if (!st.active || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return; ray.setFromCamera({ x: (e.clientX / innerWidth) * 2 - 1, y: 1 - (e.clientY / innerHeight) * 2 }, camera); let o = ray.intersectObject(model, true)[0]?.object; while (o && !PARTS.some((p) => p.match.test(o.name))) o = o.parent; const p = o && PARTS.find((q) => q.match.test(o.name)); if (p) pick(p) })
  return Object.assign(st, {
    PARTS, enter, leave, pick: (id) => pick(PARTS.find((p) => p.id === id) ?? null),
    drag(dx, dy) { if (st.part && !st.part.cam) { st.yaw += dx * 0.004; st.pitch = THREE.MathUtils.clamp(st.pitch + dy * 0.004, -0.9, 0.7) } else { st.to.az -= dx * 0.35; st.to.el = THREE.MathUtils.clamp(st.to.el + dy * 0.25, 1, 75) } },
    zoom(f) { st.to.r = THREE.MathUtils.clamp(st.to.r * f, 1.7, 9) },
    update(dt, ground) {
      const k = 1 - Math.exp(-dt * 6.5), cabin = st.part && !st.part.cam ? 1 : 0; st.inside += (cabin - st.inside) * (1 - Math.exp(-dt * 7.5)); if (Math.abs(cabin - st.inside) < 0.01) st.inside = cabin
      for (const q of ['az', 'el', 'r']) st[q] += (st.to[q] - st[q]) * k; st.at.lerp(st.to.at, k)
      open += ((st.part?.open ? 1 : 0) - open) * (1 - Math.exp(-dt * 3)); fill.intensity = st.inside * 1.5; for (const w of wing) w.visible = open < 0.35; if (lid) { m.makeTranslation(0, 1.05, -1.62).multiply(new THREE.Matrix4().makeRotationX(open * 0.95)).multiply(new THREE.Matrix4().makeTranslation(0, -1.05, 1.62)); lid.matrix.copy(m).multiply(lid.userData.m); lid.matrixWorldNeedsUpdate = true }
      const a = rad(st.az), e = rad(st.el), out = v.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(st.r).add(st.at).clone(), look = st.at.clone()
      const head = new THREE.Vector3(0.33, 1.13, -0.17), ahead = head.clone().add(new THREE.Vector3(Math.sin(st.yaw) * Math.cos(st.pitch), Math.sin(st.pitch), Math.cos(st.yaw) * Math.cos(st.pitch)))
      const t = st.inside * st.inside * (3 - 2 * st.inside); out.lerp(head, t); look.lerp(ahead, t); group.updateMatrixWorld(); out.applyMatrix4(group.matrixWorld); look.applyMatrix4(group.matrixWorld); if (t < 0.4) out.y = Math.max(out.y, ground(out.x, out.z) + 0.25)
      camera.near = t > 0.3 ? 0.04 : 0.15; camera.position.copy(out); camera.lookAt(look); camera.fov += ((t > 0.5 ? 68 : 40) - camera.fov) * k; camera.updateProjectionMatrix(); camera.updateMatrixWorld()
      // Names float beside the parts that face you
      PARTS.forEach((p, i) => { const b = buttons[i]; v.set(...p.at).applyMatrix4(group.matrixWorld); const w = v.clone().sub(camera.position).normalize(); v.project(camera); const c = new THREE.Vector3(...p.at).setY(0).normalize(), f = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)); const show = !st.part && v.z < 1 && Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.92 && (['hood', 'cabin', 'wing', 'engine'].includes(p.id) || c.dot(f) > 0.25) && !(p.id === 'engine' && f.z > -0.1) && !(p.id === 'hood' && f.z < -0.2); b.style.visibility = show ? 'visible' : 'hidden'; if (show) b.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight}px)` })
    },
  })
}
