import * as THREE from 'three'
import RAPIER from 'rapier'
import * as Q from './road.js'
import { buildFinish } from './finish.js'
import { installHaze, buildSky, air } from './atmosphere.js'
import { heightAt, waterDepth, AREA } from './land.js'
import { buildScenery, uniforms } from './scenery.js'
import { buildStreet } from './street.js'
import { buildTraffic } from './traffic.js'
import { buildAnimals } from './animals.js'
import { shade } from './scenery.js'
import { buildInspect } from './inspect.js'
import { Vehicle, PORSCHE, rot } from './vehicle.js'
import { loadCar, Trail } from './car.js'
import { Input } from './input.js'
import { Sound, gearAt } from './audio.js'
import { Music } from './music.js'
import { Rain, inCar } from './weather.js'
import { loadPlants } from './plants.js'
import { season, SEASONS } from './season.js'
import { buildCabin } from './cabin.js'

import { loadPeople, WARDROBE } from './people.js'
import { Walker } from './walker.js'
import { buildRides, parkingSpots, RIDE } from './rides.js'
import { buildCrowd } from './crowd.js'
import { buildCourses } from './course.js'
import { buildRace, courseOf } from './race.js'
import { buildRaceHud } from './racehud.js'
import { buildOnline } from './online.js'

const $ = (id) => document.getElementById(id)
const touch = matchMedia('(pointer: coarse)').matches
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('gt3-himachal-' + k)) ?? d } catch { return d } },
  set(k, v) { try { localStorage.setItem('gt3-himachal-' + k, JSON.stringify(v)) } catch {} },
}
document.body.classList.toggle('touch', touch)
const CAR_BYTES = 1171617
const progress = (f, label) => { $('bar').style.transform = `scaleX(${f})`; if (label) $('loading').textContent = label }
const breathe = () => new Promise((r) => setTimeout(r, 20)) // lets the loading bar repaint between heavy steps

async function boot() {
  const canvas = $('game')
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' })
  // Picture sharpness settles at whatever this machine can draw smoothly, and starts one step above that next time
  const LEVELS = [[1.6, 3], [1.35, 2], [1.15, 1], [1, 0], [0.85, 0]], best = Math.min(devicePixelRatio || 1, touch ? 1.3 : 1.6); let level = THREE.MathUtils.clamp(store.get('sharpness', 0) - 1, 0, 4), dpr = Math.min(best, LEVELS[level][0]), quality = touch ? 0.6 : 1
  renderer.setPixelRatio(dpr); const finish = buildFinish(renderer, { touch }), polish = () => { finish.level = Math.min(touch ? 1 : 3, LEVELS[level][1]) }; polish()
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92
  const scene = new THREE.Scene()
  installHaze()
  const sky = buildSky(scene, renderer, { shadowSize: touch ? 1536 : 3072 }); sky.set(store.get('hour', 0.115))
  const camera = new THREE.PerspectiveCamera(55, 1, 0.3, 7000); camera.layers.enable(1); camera.layers.enable(2)

  // ---------- load ----------
  const early = (u) => { const p = fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json() }); p.catch(() => {}); return p }, folkData = early('./assets/people.json'), fleetData = early('./assets/fleet/all.json')
  progress(0.04)
  await Promise.all([RAPIER.init(), ...['800 40px Mukta', '500 16px Mukta'].map((f) => document.fonts.load(f, 'Aक'))])
  const physics = new RAPIER.World({ x: 0, y: -16, z: 0 }); physics.timestep = 1 / 60
  const carLoading = loadCar(scene, './assets/car.json', (n) => progress(0.05 + 0.4 * Math.min(1, n / CAR_BYTES)))
  const [car] = await Promise.all([carLoading, loadPlants()])
  progress(0.5, 'Raising the Himalaya'); await breathe()
  const land = buildScenery(RAPIER, physics, scene, renderer, { quality: touch ? 0.35 : 1 })
  progress(0.74, 'Laying the road, potholes included'); await breathe()
  const street = buildStreet(RAPIER, physics, scene, land), courses = buildCourses(RAPIER, physics, scene); land.refreshMaps()
  progress(0.86, 'Waking up the trucks'); await breathe()
  progress(0.92, 'Letting the cows out'); await breathe()
  progress(0.94, 'Parking the cars'); const people = await loadPeople(folkData), [animals, rides] = await Promise.all([buildAnimals(RAPIER, physics, scene, './assets/animals.json', shade), buildRides({ R: RAPIER, physics, scene, car, data: fleetData, touch })])
  const porsche = rides.add('porsche'), traffic = buildTraffic(RAPIER, physics, rides, touch ? 10 : 16), walker = new Walker(RAPIER, physics, scene, people.make(WARDROBE[0]))
  const slope = (s, dir = 1) => Math.atan2(Q.at(s + 1.3).y - Q.at(s - 1.3).y, 2.6) * dir
  const roadSpot = (s, dir = 1) => { const l = -1.9 * dir, p = Q.at(s, l); return { x: p.x, y: Q.surfaceY(s, l), z: p.z, yaw: Math.atan2(p.tx * dir, p.tz * dir), pitch: slope(s, dir) } }
  const SPAWN = roadSpot(Q.wrap(Q.START - 104)) // just before the old bridge, under the prayer flags
  const vehicle = new Vehicle(RAPIER, physics, SPAWN); vehicle.reset(SPAWN); physics.step()
  { // vehicles left standing about, all of them yours to try
    const ids = ['dhaula', 'kiran', 'sarathi', 'samrat', 'chotu', 'kisan', 'aakash', 'shikhar', 'bijli', 'parivaar', 'musafir', 'gajraj', 'dhaula', 'chotu', 'himdhara', 'kiran']
    parkingSpots(physics, RAPIER, touch ? 10 : 16).forEach((k, i) => { const v = rides.add(ids[i % ids.length]); v.spot = { p: k.p.clone(), q: k.q.clone() }; v.park(k.p, k.q) }) }
  let cur = porsche; porsche.taken(); walker.sit(porsche)
  const crowd = buildCrowd({ R: RAPIER, physics, scene, people, rides, touch })
  const trail = new Trail(scene), sound = new Sound(), music = new Music(store)
  const rain = new Rain(scene, touch ? 900 : 2400), cabin = buildCabin(scene, car.group)
  season.set(store.get('season', 'summer'), true)
  const inspect = buildInspect({ scene, car: car.group, camera, canvas, onExit(msg) { fresh = true; showDoor(); if (msg) toast(msg) } })

  // ---------- helpers ----------
  let playing = false, toastTimer, still0 = 0
  function toast(t) { const e = $('toast'); e.textContent = t; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('show'), 2300) }
  const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`

  // ---------- controls ----------
  let chase = true, inside = false, camYaw = 0.6, camZoom = 1, orbit = 0, tiltUp = 0, lastDrag = -1e9
  const act = {
    respawn() { if (!playing || leaving) return; if (walker.on) { if (walker.busy) return; const p = beside(); walker.put(p.x, p.y, p.z, heading); walker.look = heading; fresh = true; return } if (race.busy) return placeOn(race.course, race.spot())
      const t = Q.onLoop(p1.x, p1.z, 34); if (t && !(where && where.d < t.d)) return placeOn(courseOf(t.track.id), { s: t.s, l: 0 }); const n = where ?? { s: lastRoad.s }; const f = Math.cos(heading - Math.atan2(Q.at(n.s).tx, Q.at(n.s).tz)) >= 0 ? 1 : -1; let s = lastRoad.s; for (let k = 0; k < 12 && traffic.list.some((c) => Math.abs(((c.s - s + Q.N * 1.5) % Q.N) - Q.N / 2) < 9); k++) s -= 6 * f; vehicle.reset(roadSpot(s, f)); snap(); chaseYaw = heading; fresh = true },
    mute() { sound.mute(!sound.muted); $('mute').setAttribute('aria-pressed', sound.muted); $('mute').lastElementChild.textContent = sound.muted ? 'Sound off' : 'Sound on'; store.set('mute', sound.muted); music.mute(sound.muted) },
    music() { sound.start(); music.toggle(sound.ctx) },
    /** Behind the car, the driver's seat, from above, and round again. */
    async camera() {
      if (inspect.active || seating) return
      if (walker.on) { walker.eyes = !walker.eyes; fresh = true; showView(); return }
      if (chase && !inside) { // the cabin loads the first time you sit in it
        if (cur === porsche && !cabin.ready) { seating = true; document.body.classList.add('fetching'); try { await cabin.load(); cabin.group.visible = true; await finish.within(() => renderer.compileAsync(cabin.group, camera, scene)) } catch (e) { console.error(e); toast('The cabin didn’t load. Try again.') } cabin.group.visible = false; seating = false; document.body.classList.remove('fetching'); if (!cabin.ready || inspect.active) return }
        inside = true; orbit = tiltUp = 0
      } else if (inside) { inside = false; chase = false; camYaw = heading + Math.PI } else { chase = true; orbit = tiltUp = 0; chaseYaw = heading }
      fresh = true; showView()
    },
    season() { if (inspect.active) return; const n = season.next(); store.set('season', n.id); showSeason(); if (playing) toast(`${n.hi} ${n.name}`) },
    horn(on) { if (playing && !walker.on) sound.horn(on); else on = false; honking = on },
    /** Get out wherever you are, or get into whatever you are standing next to. */
    door() {
      if (!playing || inspect.active || raceHud.open || seating) return
      if (!walker.on) { if (race.busy) return toast('Finish the race first, or leave it with G'); leaving = !leaving; return }
      if (walker.phase === 'goto') { walker.cancel(); return giveUp() } if (walker.busy) return
      const n = rides.nearest(walker.p1, 4.6); if (!n) return toast('Walk up to a vehicle first'); const v = n.ride; walker.enter(v); if (v.state === 'road') { v.hailed = true; walker.wait = true; sound.toot(v.horn, 0.25) }
    },
    race() { if (playing && !inspect.active) raceHud.toggle() },
    join() { if (playing && !inspect.active) joinRace() },
    inspect() { if (inspect.active) inspect.leave(); else if (raceHud.open || race.held || (race.busy && race.phase === 'run') || walker.busy || cur !== porsche) return; else if (walker.on && !nearCar(6)) return; else if (playing && Math.abs(vehicle.speed) < 1.5 && vehicle.grounded > 2) { sound.silence(); inspect.enter() } else if (playing) toast('Stop first, then press E') },
    time() { if (!playing) return; const next = [0.1, 0.38, 0.68, 0.8, 0.9].find((t) => t > sky.t + 0.02) ?? 0.1; skipTo = next < sky.t ? next + 1 : next },
  }
  let seating = false, honking = false, skipTo = null, leaving = false, offered = null
  const afoot = { chase: true, inside: false }, nearCar = (r) => Math.hypot(walker.p1.x - p1.x, walker.p1.z - p1.z) < r && Math.abs(walker.p1.y - p1.y) < 2.5
  const showView = () => { $('view').lastElementChild.textContent = walker.on ? (walker.eyes ? 'Your eyes' : 'Behind you') : inside ? 'Driver’s seat' : chase ? 'Behind car' : 'From above' }
  const showDoor = () => {
    const d = $('door'), l = $('look'), stopped = still0 > 4 && !race.busy; let text = 'Get out', on = stopped && !leaving
    if (walker.on) { if (walker.phase === 'goto') { text = 'Never mind'; on = true } else { const n = walker.phase === 'foot' && walker.down <= 0 ? rides.nearest(walker.p1, 4.6) : null, v = n?.ride; on = !!v; if (v) text = `${v.state === 'road' ? 'Stop and get in' : 'Get in'}: ${v.name}`; if (v !== offered) { offered = v ?? null; d.title = v ? v.what : '' } } }
    if (d.lastElementChild.textContent !== text) d.lastElementChild.textContent = text; d.classList.toggle('on', !inspect.active && on); l.classList.toggle('on', !inspect.active && cur === porsche && !walker.busy && (walker.on ? nearCar(4.5) && (offered === porsche || !offered) : stopped))
  }
  // ---------- changing vehicles ----------
  const upV = new THREE.Vector3(), foot3 = (p, q) => upV.set(0, -RIDE, 0).applyQuaternion(q).add(p).clone()
  function mountBeams() { const k = cur.spec, own = cur === porsche, base = own ? car.group : cur.group; car.beams.forEach((l, i) => { const g = i ? 1 : -1; base.add(l, l.target); own ? (l.position.set(g * 0.62, 0.25, 1.9), l.target.position.set(g * 0.87, -0.75, 14)) : (l.position.set(g * k.track * 0.8, k.H > 2.5 ? 1.12 : k.half < 0.7 ? 0.86 : 0.8, k.ZF - 0.02), l.target.position.set(g * 1.1, -0.35, k.ZF + 12)) }) }
  /** The vehicle under your hands changes: what you had stays where you left it, and the new one takes over the driving physics exactly where it stands. */
  function drive(v) {
    if (v === cur) return; const old = cur, b = vehicle.body; old.park(foot3(p1, q1), q1.clone()); if (v.state === 'road') traffic.leave(v); const p = upV.set(0, RIDE + 0.02, 0).applyQuaternion(v.quat).add(v.pos).clone(), q = v.quat.clone(); v.taken(); vehicle.configure(v.spec)
    b.setTranslation(p, true); b.setRotation(q, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); vehicle.steer = vehicle.wheelIn = vehicle.pedal = vehicle.speed = 0; vehicle.anchor = null; cur = v; snap(); mountBeams(); inHole.fill(null)
  }
  /** Out of the way: residents drive on, the rest go back to their parking place. */
  function sendHome(v) { if (v === cur) return; v.door(0); if (v.resident) { if (v.state !== 'road' && !crowd.out.some((o) => o.r === v)) traffic.rejoin(v, where?.s ?? lastRoad.s) } else if (v.spot) v.park(v.spot.p, v.spot.q); else { const s = roadSpot(Q.wrap(Q.START + 300)); v.park(new THREE.Vector3(s.x, s.y, s.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.yaw)) } }
  const giveUp = () => { for (const c of traffic.list) if (c.hailed && !c.held) c.hailed = false }
  walker.quit = giveUp
  const onDoor = {
    knob() { sound.latch() }, slam() { sound.door(!!walker.ride?.kind?.heavy) },
    sat(v) { const other = v !== cur; drive(v); leaving = false; chase = afoot.chase; inside = afoot.inside && (v !== porsche || cabin.ready); chaseYaw = heading; orbit = tiltUp = 0; vehicle.hold = false; input.held.brake = false; document.body.classList.remove('afoot'); if (inside) fresh = true; showView(); showDoor(); if (other && !v.driven) { v.driven = true; toast(`${v.name}: ${v.what.toLowerCase()}`) } if (v === porsche) v.look.detailed(false) },
    out() { input.tapped = {}; showView(); showDoor() },
  }
  /** Asked to get out: pull up first, then open the door. */
  function stepOut() {
    const b = vehicle.body, v = b.linvel(), h = Math.hypot(v.x, v.z); if (race.busy || raceHud.open) return void (leaving = false); if (h > 0.35) return b.setLinvel({ x: v.x * 0.955, y: v.y, z: v.z * 0.955 }, true); if (vehicle.grounded < 2) return
    leaving = false; Object.assign(afoot, { chase: chase || inside, inside }); sound.silence(); sound.horn(false); honking = false
    if (!walker.exit(cur)) { const p = beside(); if (!p) return toast('No room to open the door here'); walker.put(p.x, p.y, p.z, heading); walker.look = heading; sound.door() }
    document.body.classList.add('afoot'); showView(); showDoor()
  }
  /** A clear spot next to the car to stand on: driver's side first, then the other, behind and in front. */
  function beside() {
    const shape = new RAPIER.Capsule(0.45, 0.28)
    for (const [x, z] of [[1.65, 0.1], [-1.65, 0.1], [1.75, -1.4], [-1.75, -1.4], [0, -3.1], [0, 3.1]]) {
      const c = Math.cos(heading), s = Math.sin(heading), X = p1.x + c * x + s * z, Z = p1.z - s * x + c * z, hit = physics.castRay(new RAPIER.Ray({ x: X, y: p1.y + 2, z: Z }, { x: 0, y: -1, z: 0 }), 6, true, undefined, undefined, undefined, vehicle.body); if (!hit) continue
      const y = p1.y + 2 - hit.timeOfImpact; if (Math.abs(y - p1.y + 0.46) > 1.4 || physics.intersectionWithShape({ x: X, y: y + 0.85, z: Z }, { x: 0, y: 0, z: 0, w: 1 }, shape, undefined, undefined, undefined, vehicle.body)) continue
      return { x: X, y, z: Z }
    }
    return walker.on ? { x: p1.x, y: p1.y + 1.2, z: p1.z } : null
  }
  $('door').addEventListener('click', (e) => { act.door(); e.currentTarget.blur() })
  // ---------- racing ----------
  const net = buildOnline(scene, people, rides.kinds)
  function placeOn(c, { s, l }) { const p = c.at(s, l), y = c.surf(s, l), rise = c.at(s + 1.3).y - c.at(s - 1.3).y; vehicle.reset({ x: p.x, y, z: p.z, yaw: Math.atan2(p.tx, p.tz), pitch: Math.atan2(rise, 2.6) }); where = Q.nearest(p.x, p.z, 60); snap(); chaseYaw = heading; orbit = tiltUp = 0; fresh = true }
  const race = buildRace({ R: RAPIER, physics, scene, store, hooks: {
    place: placeOn, say: toast, changed: () => { raceHud.changed(); showDoor() }, close(on) { traffic.park(on); animals.clear(on) }, count(n) { raceHud.count(n); sound.beep(!n) }, lap(n, of) { toast(n === of ? 'Last lap' : `Lap ${n} of ${of}`); sound.cup() }, finish(n) { raceHud.finish(n); n === 1 ? sound.win() : sound.cup() } } })
  const goRace = (id, online) => { if (inspect.active) inspect.leave(); leaving = false; giveUp(); if (walker.on) { chase = afoot.chase; inside = afoot.inside } if (cur !== porsche) { const was = cur; drive(porsche); sendHome(was); toast('Your GT3 RS is on the grid') } walker.sit(porsche); porsche.look.detailed(false); if (inside && !cabin.ready) inside = false; document.body.classList.remove('afoot'); showView(); for (const v of rides.all) if (v !== cur && v.state === 'parked' && (Q.onLoop(v.pos.x, v.pos.z, 3) || (Q.nearest(v.pos.x, v.pos.z, 6)?.d ?? 9) < 5)) sendHome(v); if (!inside && !chase) { chase = true; showView() } race.begin(id, online); $('look').blur() }
  const joinRace = () => { const v = !race.busy && net.invite(); if (!v) return; const taken = new Set(net.racers(v.race.id).map((r) => r.slot)); let slot = 1; while (taken.has(slot) && slot < 7) slot++; raceHud.toggle(false); goRace(v.race.course, { id: v.race.id, host: false, at: v.at, slot }) }
  const raceHud = buildRaceHud({ race, net, store, on: { start: (id, online) => goRace(id, online ? { id: 'r' + Math.random().toString(36).slice(2, 12), host: true, at: performance.now() + race.WAIT, slot: 0 } : null), quit: () => race.stop(), join: joinRace } })
  net.changed = () => raceHud.refresh()
  /** Drive onto a race track and the game asks, once a visit: it asks again only after you have gone back to the mountain road or well away. */
  let asked = false
  function offerRace() {
    if (race.busy) { asked = true; return } if (!playing || walker.on || inspect.active || raceHud.open) return
    const n = Q.onLoop(p1.x, p1.z, 1.2); if (n && !asked) { asked = true; honking = false; sound.horn(false); sound.cup(); raceHud.ask(n.track.id) } else if (!n && asked && ((where && where.d < 5) || !Q.onLoop(p1.x, p1.z, 45))) asked = false
  }
  const heroUp = new THREE.Vector3()
  function share() {
    const w = walker.on, r = race.busy && race.online && !race.online.alone ? { id: race.online.id, c: race.course.id, h: race.online.host ? 1 : 0, at: Math.round(Date.now() + race.at - performance.now()), s: race.online.slot, g: Math.round(race.me.prog * 10) / 10, f: Math.round(race.me.fin) } : null
    const f = (v) => Math.round(v * 1000) / 1000; heroUp.set(0, -0.46, 0).applyQuaternion(q1).add(p1)
    net.send(w ? { m: 'w', p: walker.p1.toArray().map(f), q: [0, f(Math.sin(walker.yaw / 2)), 0, f(Math.cos(walker.yaw / 2))], v: f(walker.speed), st: 0, air: walker.ground ? 0 : 1, r } : { m: 'c', k: cur.id, p: heroUp.toArray().map(f), q: [q1.x, q1.y, q1.z, q1.w].map(f), v: f(vehicle.speed), st: f(vehicle.steer), air: 0, r }, w ? walker.speed > 0.05 : Math.abs(vehicle.speed) > 0.1 || race.busy)
  }
  $('look').addEventListener('click', (e) => { act.inspect(); e.currentTarget.blur() })
  const showSeason = () => { $('season').lastElementChild.textContent = season.now.name }; showSeason()
  $('season').addEventListener('click', (e) => { act.season(); if (e.detail) e.currentTarget.blur() })
  $('view').addEventListener('click', (e) => { act.camera(); e.currentTarget.blur() })
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && inspect.active) { inspect.part ? inspect.pick(null) : inspect.leave() } })
  const input = new Input(act)
  input.bindTouch($('stick'), $('knob'), document.querySelectorAll('[data-hold]'))
  $('mute').addEventListener('click', (e) => { act.mute(); if (e.detail) e.currentTarget.blur() })
  if (store.get('mute', false)) act.mute()
  { // music: a switch and a volume slider; both are remembered
    const b = $('music'), v = $('volume')
    music.changed = () => { b.lastElementChild.textContent = music.state === 'failed' ? 'Retry music' : music.on ? 'Music on' : 'Music off'; v.value = music.volume; v.style.setProperty('--v', (music.on ? music.volume : 0) + '%') }
    music.changed()
    b.addEventListener('click', (e) => { act.music(); if (e.detail) b.blur() })
    v.addEventListener('input', () => { sound.start(); music.setVolume(+v.value, sound.ctx) })
    v.addEventListener('pointerup', () => v.blur()) // hand the arrow keys back to the car
    // Browsers allow sound only after you touch the page, so the first click, tap or key press starts it
    const wake = () => { sound.start(); music.play(sound.ctx); if (sound.ctx?.state === 'running') for (const t of ['pointerup', 'keydown']) removeEventListener(t, wake, true) }
    for (const t of ['pointerup', 'keydown']) addEventListener(t, wake, true)
  }
  { // drag to look around, wheel or pinch to zoom
    const pts = new Map(); let pinch = 0
    const zoom = (f) => { if (inspect.active) return inspect.zoom(f); camZoom = THREE.MathUtils.clamp(camZoom * f, 0.6, 2.4) }
    $('volume').addEventListener('pointerup', (e) => e.currentTarget.blur()) // hand the arrow keys straight back to the car
    canvas.addEventListener('pointerdown', (e) => { window.focus(); pts.set(e.pointerId, e); canvas.setPointerCapture(e.pointerId) })
    canvas.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return
      if (pts.size === 1 && inspect.active) inspect.drag(e.clientX - p.clientX, e.clientY - p.clientY)
      else if (pts.size === 1 && walker.on) walker.drag((e.clientX - p.clientX) * 0.006, (e.clientY - p.clientY) * 0.004)
      else if (pts.size === 1) { const d = (e.clientX - p.clientX) * 0.006; camYaw -= d; orbit -= d; tiltUp = THREE.MathUtils.clamp(tiltUp + (e.clientY - p.clientY) * 0.004, -0.16, 0.9); lastDrag = performance.now() }
      pts.set(e.pointerId, e)
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch) zoom(pinch / d); pinch = d }
    })
    for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { pts.delete(e.pointerId); pinch = 0 })
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)) }, { passive: false })
  }

  // ---------- rules ----------
  const found = new Set(store.get('cups', []))
  for (const c of street.chai) if (found.has(c.id)) { c.found = true; c.mesh.visible = false }
  const showChai = () => { $('chai').textContent = `${found.size} of ${street.chai.length}` }; showChai()
  let holes = 0, where = null, lastRoad = { s: Q.wrap(Q.START - 104), l: 0 }
  const lap = { on: false, time: 0, gate: 0, dir: 1, last: null, best: store.get('best', null), step(s, dt) {
    if (this.on) this.time += dt
    const rel = ((s - Q.START - 25 + Q.N * 1.5) % Q.N) - Q.N / 2
    if (this.last !== null && Math.abs(rel) < 20 && Math.abs(this.last) < 20 && (rel >= 0) !== (this.last >= 0)) {
      const dir = rel > this.last ? 1 : -1
      if (this.on && this.gate >= 9 && dir === this.dir) { const t = this.time, rec = !this.best || t < this.best; if (rec) { this.best = t; store.set('best', t) } toast(rec ? `New best loop ${fmt(t)}` : `Loop ${fmt(t)}`); rec ? sound.win() : sound.cup() }
      this.on = true; this.time = 0; this.gate = 0; this.dir = dir
    }
    if (this.on) { const a = ((this.dir > 0 ? (rel + Q.N) % Q.N : (Q.N - rel) % Q.N) / Q.N) * 10; if (a >= this.gate + 0.9 && a < this.gate + 1.9) this.gate++ }
    this.last = rel
  } }
  const showLap = () => { $('lapname').textContent = lap.on ? 'Loop' : 'Best loop'; $('lap').textContent = lap.on ? fmt(lap.time) : lap.best ? fmt(lap.best) : 'None yet' }; showLap()

  const inHole = [null, null, null, null]; let shake = 0, shakeV = 0, breakerCool = 0, stuck = 0, splashCool = 0, holeToast = 0
  let waterNow = 0, wade = 0
  const wheelRoad = (i) => { const c = vehicle.contact(i); if (!c) return null; const n = Q.nearest(c.x, c.z, 30); return n && n.d < 7 ? { ...c, s: n.s, l: n.l } : null }
  const splashAt = (w, v) => { if (v < 1.5) return; const n = 1 + Math.min(4, v * 0.25); for (let k = 0; k < n; k++) trail.puff(w.x, w.y + 0.08, w.z, 0.35 + v * 0.03, 'spray', '#c9d0d0'); if (splashCool < 0) { splashCool = 0.45; sound.puddle(v) } }
  let raining = false
  function surfaceEffects(dt) {
    const v = Math.abs(vehicle.speed); let rough = 0
    breakerCool -= dt; splashCool -= dt; holeToast -= dt
    for (let i = 0; i < 4; i++) {
      const c0 = vehicle.contact(i); if (!c0) { inHole[i] = null; continue }
      const wet = waterDepth(c0.x, c0.z, c0.y); if (wet > 0.04 && v > 1) { if (Math.random() < 0.25 + v * 0.05) trail.puff(c0.x, c0.y + wet, c0.z, 0.55 + v * 0.05, 'spray', '#e6f1f1'); if (splashCool < 0 && v > 4) { splashCool = 0.8; sound.splash() } }
      const w = wheelRoad(i)
      if (!w || Math.abs(w.l) > 6.2) { // open country
        if (Q.POOLS.some((q) => (q.x - c0.x) ** 2 + (q.z - c0.z) ** 2 < q.r * q.r * 0.8)) { inHole[i] = null; splashAt(c0, v); rough = Math.max(rough, 0.6); continue }
        { const t = Q.CIRCUIT.nearest(c0.x, c0.z, 7); if (t && t.d < 6.6) { inHole[i] = null; rough = Math.max(rough, t.d > 5.55 && Math.abs(Q.CIRCUIT.at(t.s).k) > 0.014 ? 0.85 : 0.04); continue } }
        inHole[i] = null; const track = (Q.trail(c0.x, c0.z)?.d ?? 9) < 2.4; rough = Math.max(rough, track ? 0.75 : 0.95)
        const sand = Q.inDunes(c0.x, c0.z)
        if (sand > 0.4) { if (v > 3 && i > 1 && Math.random() < 0.1 + v * 0.03) trail.puff(c0.x, c0.y + 0.1, c0.z, 0.7 + v * 0.05, 'dust', '#d3b583'); rough = Math.min(rough, 0.45); continue }
        if (!wet && v > 4 && air.season[0] > 0.5) { if (Math.random() < v * 0.012) trail.puff(c0.x, c0.y + 0.1, c0.z, 0.8, 'dust', '#eef3fa'); continue }
        if (!wet && v > 4 && Q.rainAt(c0.x, c0.z) < 0.3 && Math.random() < v * (track ? 0.016 : 0.006)) trail.puff(c0.x, c0.y + 0.1, c0.z, track ? 1.1 : 0.7, 'dust', track ? '#b99c78' : '#9c9468'); continue
      }
      const { v: depth, p } = Q.holeAt(w.s, w.l)
      if (p && depth > 0.35 && inHole[i] !== p && v > 2) {
        inHole[i] = p; const hit = p.depth * 34 * Math.min(1, v / 14) + v * 0.08
        sound.thump(hit, p.wet); shakeV += (calm ? 0.25 : 1) * hit * 0.07 * (i % 2 ? -1 : 1)
        const o = vehicle.spec.wheels[i], q = q1; const at = rot(q, o.x, 0, o.z)
        vehicle.body.applyImpulseAtPoint({ x: 0, y: -vehicle.body.mass() * p.depth * Math.min(v, 22) * 0.09, z: 0 }, { x: p1.x + at.x, y: p1.y, z: p1.z + at.z }, true) // the wheel drops in, the corner follows
        for (let k = 0; k < (p.wet ? 9 : 4); k++) p.wet ? trail.puff(w.x, w.y + 0.1, w.z, 0.5, 'spray', '#a08c74') : trail.puff(w.x, w.y + 0.1, w.z, 0.7)
        if (!p.count || performance.now() - p.count > 1500) { p.count = performance.now(); holes++; $('holes').textContent = holes; if (hit > 5.4 && holeToast < 0) { holeToast = 6; toast(['गड्ढा! Pothole!', 'That one was deep', 'Suspension says ouch', 'गड्ढा! Mind the alloys'][holes % 4]) } }
      } else if (depth < 0.05) inHole[i] = null
      for (const b of Q.BREAKERS) if (Math.abs(((w.s - b.s + Q.N * 1.5) % Q.N) - Q.N / 2) < b.w * 0.7 && breakerCool < 0 && v > 3) { breakerCool = 1.2; sound.thump(v * 0.55); if (v > 13) { toast('Speed breaker!'); shakeV += calm ? 0.2 : 0.45 } }
      if (Q.puddleAt(w.s, w.l)) splashAt(w, v); else if (Q.rainAt(w.x, w.z) > 0.5 && v > 7 && i > 1 && Math.random() < v * 0.012) trail.puff(w.x, w.y + 0.1, w.z, 0.5, 'dust', '#cfd6d9') // tyre mist
      const kind = Q.kindAt(w.s), soft = Math.abs(w.l) > Q.HALF + 0.1 || kind === 'gravel'
      rough = Math.max(rough, soft ? 1 : kind === 'broken' ? 0.6 : kind === 'worn' ? 0.18 : Q.onBridge(w.s) ? 0.75 : 0.05)
      if (soft && v > 5 && Q.rainAt(w.x, w.z) < 0.3 && Math.random() < v * 0.011) trail.puff(w.x, w.y + 0.1, w.z, 0.9)
      if (Math.abs(((w.s - Q.NALA + Q.N * 1.5) % Q.N) - Q.N / 2) < 3.6 && v > 2) { if (Math.random() < 0.6) trail.puff(w.x, w.y + 0.1, w.z, 0.7, 'spray', '#dfeeee'); if (splashCool < 0) { splashCool = 1; sound.splash() } }
    }
    sound.gravelly(rough * Math.min(1, v / 18) * 0.4)
    if (!calm) shakeV += (Math.random() - 0.5) * rough * Math.min(1, v / 20) * 0.055
  }
  function rules(dt) {
    const p = p1; where = Q.nearest(p.x, p.z, 60)
    if (where && where.d < 5 && Math.abs(p.y - Q.line[where.i].y) < 3) { lastRoad = where; if (!race.busy && !walker.on) lap.step(where.s, dt); else lap.last = null }
    if (walker.on) sound.gravelly(0); else surfaceEffects(dt)
    const h = walker.on ? walker.p1 : p
    for (const c of street.chai) if (!c.found && (c.x - h.x) ** 2 + (c.z - h.z) ** 2 < (walker.on ? 2.2 : 6.5) && Math.abs(c.y - h.y) < 3) { c.found = true; c.pop = 1; found.add(c.id); store.set('cups', [...found]); showChai(); if (found.size === street.chai.length) { toast('Every last chai. Shabash!'); sound.win() } else { toast(`Chai ${found.size} of ${street.chai.length}`); sound.cup() } }
    // Only leaving the world altogether sends you back; everything else the car sorts out where it is.
    if (p.y < -12) { act.respawn(); toast('Back on the road') }
    street.bump(dt, { x: p.x, y: p.y, z: p.z, yaw: heading, speed: vehicle.speed }, () => { sound.knock('metal', 7); shakeV += calm ? 0.1 : 0.25 })
  }

  // ---------- simulation ----------
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion()
  let heading = SPAWN.yaw, controls = { throttle: 0, steer: 0, brake: 0, boost: 0 }, wasAir = 0, prevV = null, chaseYaw = SPAWN.yaw, fresh = true, tidyIn = 0, herdIn = 0, blockers = []
  function snap() { p1.copy(vehicle.body.translation()); q1.copy(vehicle.body.rotation()); p0.copy(p1); q0.copy(q1); const f = rot(q1, 0, 0, 1); heading = Math.atan2(f.x, f.z); prevV = null }
  snap()
  let tarred = false
  function walkStep(dt, busy) {
    walker.step(busy ? { x: 0, y: 0, run: false, jump: false } : input.walk(), dt); const w = walker.p1
    if (walker.foot) { walker.foot = false; const r = Q.nearest(w.x, w.z, 6); tarred = (r && r.d < 3.9) || !!Q.CIRCUIT.nearest(w.x, w.z, 5.6); sound.foot(walker.water > 0.05 ? 'water' : tarred ? 'tar' : 'earth', walker.speed > 4.5); if (walker.water > 0.05) trail.puff(w.x, w.y + walker.water, w.z, 0.4, 'spray', '#e6f1f1'); else if (!tarred && walker.speed > 4.5 && Q.rainAt(w.x, w.z) < 0.3 && air.season[0] < 0.5) trail.puff(w.x, w.y + 0.06, w.z, 0.35, 'dust', '#b3a27f') }
    if (walker.landed > 4) sound.foot('tar', true)
    if (!traffic.parked) for (const c of traffic.list) { const dx = w.x - c.p1.x, dz = w.z - c.p1.z; if (c.v < 2 || c === walker.ride || dx * dx + dz * dz > 40 || Math.abs(w.y - c.p1.y) > 2.5) continue; const f = rot(c.q1, 0, 0, 1), a = dx * f.x + dz * f.z, b = dx * f.z - dz * f.x; if (Math.abs(a) < c.h[2] + 0.5 && Math.abs(b) < c.h[0] + 0.42 && walker.knock(f.x * c.v * 0.6 + f.z * Math.sign(b || 1) * 3.4, f.z * c.v * 0.6 - f.x * Math.sign(b || 1) * 3.4)) { sound.thump(5); toast('संभल के! Mind the traffic') } }
  }
  /** Vehicles nobody wants any more: a borrowed one far behind you goes back to its driver, one you only stopped carries on. */
  function tidyRides(foot) {
    const me = foot ? walker.p1 : p1; for (const v of rides.all) { if (v === cur || v === walker.ride) continue; const d = Math.hypot(v.p1.x - me.x, v.p1.z - me.z)
      if (v.resident && v.state === 'parked' && d > 170 && !crowd.out.some((o) => o.r === v)) traffic.rejoin(v, where?.s ?? lastRoad.s); else if (v.held && v.state === 'road' && d < 45) { if ((v.idle = (v.idle ?? 0) + 0.4) > 2) { v.idle = 0; crowd.recall(v) } } else if (v.held && v.state === 'road') { const k = crowd.out.findIndex((o) => o.r === v); if (k >= 0) crowd.out.splice(k, 1); v.held = v.hailed = false; v.door(0) } }
  }
  function tick(dt) {
    const foot = walker.on, busy = inspect.active || raceHud.open
    if (foot) walkStep(dt, busy)
    { const v = walker.phase === 'goto' && walker.wait ? walker.ride : null; if (v && v.v < 0.15 && !v.held && Math.hypot(v.p1.x - walker.p1.x, v.p1.z - walker.p1.z) < 9) { v.held = true; toast(['ले जाइए, आराम से!', 'संभाल के चलाना!', 'लो जी, चाबी!'][(Math.random() * 3) | 0]); crowd.handOver(v, () => { if (walker.ride === v) walker.wait = false }) } }
    for (const v of rides.all) if (v.state === 'parked') v.settle(Math.hypot(v.p1.x - (foot ? walker.p1.x : p1.x), v.p1.z - (foot ? walker.p1.z : p1.z)) < 95)
    controls = foot ? { throttle: 0, steer: 0, brake: 1, boost: 0 } : playing && !busy ? input.read(heading, chase ? heading + Math.PI : camYaw, chase) : { throttle: 0, steer: 0, brake: 1, boost: 0 }
    if (leaving && !foot) { controls = { throttle: 0, steer: controls.steer, brake: 0, boost: 0 }; stepOut() }
    if (race.phase === 'done') { controls = { throttle: 0, steer: 0, brake: 1, boost: 0 }; const b = vehicle.body, v = b.linvel(), w = b.angvel(); if (Math.hypot(v.x, v.z) > 0.3) { b.setLinvel({ x: v.x * 0.8, y: v.y, z: v.z * 0.8 }, true); b.setAngvel({ x: w.x * 0.8, y: w.y * 0.8, z: w.z * 0.8 }, true) } } // race over: stop within a couple of car lengths
    if (raceHud.asking) { const b = vehicle.body, v = b.linvel(); if (Math.hypot(v.x, v.z) > 0.3) b.setLinvel({ x: v.x * 0.945, y: v.y, z: v.z * 0.945 }, true) } // pull up on the track, not beyond it
    if (race.held) controls = { throttle: 0, steer: controls.steer, brake: 1, boost: 0 }
    race.step(dt, { x: p1.x, z: p1.z, v: vehicle.speed, yaw: heading }, race.online ? net.racers(race.online.id) : [])
    waterNow = waterDepth(p1.x, p1.z, p1.y - 0.46)
    if (foot) land.solidNear(walker.p1.x, walker.p1.z); else land.solidNear(p1.x, p1.z); vehicle.step(controls, dt, { water: waterNow })
    const n = where ?? { s: lastRoad.s, l: 99 }
    if ((herdIn -= dt) < 0) { herdIn = 0.4; tidyRides(foot); blockers = animals.all.flatMap((a) => { const r = a.kind === 'dog' ? null : Q.nearest(a.x, a.z, 12); if (r && Math.abs(r.l) < 3.9) { if ((a.held = (a.held ?? 0) + 0.4) > 8) { const p = Q.at(r.s, (Math.sign(r.l) || 1) * 6.4); a.gx = p.x; a.gz = p.z; a.wait = 25; a.held = 4 } } else a.held = 0; return r && Math.abs(r.l) < 5 ? [{ s: r.s, l: r.l }] : [] }); for (const v of rides.all) { if (v.state !== 'parked' && !(v === cur && (foot || !playing)) && !v.held) continue; const c = v === cur ? p1 : v.p1, r = Q.nearest(c.x, c.z, 9); if (r && Math.abs(r.l) < 3.4 + v.spec.half) blockers.push({ s: r.s, l: r.l, room: v.h[2] + 5.5, still: true }) } }
    const you = foot ? { x: walker.p1.x, y: walker.p1.y, z: walker.p1.z, speed: walker.speed, yaw: walker.yaw } : { x: p1.x, y: p1.y, z: p1.z, speed: Math.abs(vehicle.speed), yaw: heading }, yr = foot ? Q.nearest(you.x, you.z, 12) : where
    animals.step(dt, you, honking, playing ? sound : null)
    traffic.step(dt, { s: yr?.s ?? n.s, l: yr ? yr.l : 99, ...you }, blockers, playing ? sound : null)
    physics.step()
    p0.copy(p1); q0.copy(q1); p1.copy(vehicle.body.translation()); q1.copy(vehicle.body.rotation())
    street.capture((kind, force, at) => { if (playing && Math.hypot(at.x - p1.x, at.z - p1.z) < 60) sound.knock(kind, force) })
    if ((tidyIn += dt) > 3) { tidyIn = 0; street.tidy(p1.x, p1.z) }
    const f = rot(q1, 0, 0, 1); heading = Math.atan2(f.x, f.z)
    share(); offerRace()
    if (vehicle.grounded && wasAir > 0.35 && playing) { sound.thump(4 + wasAir * 8); shakeV += calm ? 0.2 : Math.min(0.7, wasAir * 0.7); if (wasAir > 0.9) toast(`${wasAir.toFixed(1)} seconds of air`) }
    wasAir = vehicle.airTime
    const v = vehicle.body.linvel(); if (prevV) { const h = Math.hypot(v.x - prevV.x, v.z - prevV.z); if (h > 2.6 && playing) { sound.knock('metal', h); shakeV += calm ? 0.2 : Math.min(0.7, h * 0.05) } } prevV = v
    const sliding = vehicle.grounded >= 2 && (vehicle.slip > 3 || (controls.brake && Math.abs(vehicle.speed) > 4) || (controls.throttle > 0 && controls.boost && vehicle.speed < 11))
    for (const i of [2, 3]) { const c = vehicle.contact(i); trail.mark(i - 2, c, playing && c && ((sliding && where && Math.abs(where.l) < 4.4) || ((!where || Math.abs(where.l) > 7) && (Q.inDunes(c.x, c.z) > 0.5 || air.season[0] > 0.6))), c && Q.inDunes(c.x, c.z) > 0.5 ? '#7c5c36' : air.season[0] > 0.6 ? '#6f7f95' : '#151413'); if (c && sliding && playing && Math.random() < 0.3) trail.puff(c.x, c.y + 0.1, c.z, 0.8, 'dust', '#cfcac2') }
    shakeV += (-shake * 260 - shakeV * 17) * dt; shake += shakeV * dt
    if (playing) rules(dt)
  }

  // ---------- camera ----------
  const focus = new THREE.Vector3().copy(p1), look = new THREE.Vector3(), eye = new THREE.Vector3(), want = new THREE.Vector3(), camLook = new THREE.Vector3(), camPos = new THREE.Vector3()
  let intro = 1, clock = 0
  // Before the start: a few slow shots of the car and the valley, cut together with a dip to black
  const SHOTS = [
    { len: 11, fov: 41, a: [-0.98, -0.68], d: [6.3, 6.7], y: [0.35, 0.65], up: [1.3, 1.35], fwd: 0.5 },
    { len: 8, fov: 42, a: [-2.52, -2.2], d: [6.5, 6.1], y: [0.15, 0.4], up: [0.85, 0.8], fwd: 0 },
    { len: 11, fov: 46, a: [-0.62, -0.28], d: [44, 34], y: [24, 15], up: [3, 5], fwd: 34 },
    { len: 9, fov: 37, a: [0.9, 0.76], d: [10.6, 9.6], y: [0.9, 1.3], up: [1.85, 1.75], fwd: 0.2 },
  ], shot = { eye: new THREE.Vector3(), look: new THREE.Vector3(), fov: 47, t: 0, i: 0 }
  function film(dt, pos) {
    if (!playing) { shot.t += calm ? 0 : dt; if (shot.t > SHOTS[shot.i].len) { shot.t = 0; shot.i = (shot.i + 1) % SHOTS.length } }
    const s = SHOTS[shot.i], k = shot.t / s.len, at = ([a, b]) => a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * k)) * 0.5 + (b - a) * k * 0.5, a = heading + at(s.a), d = at(s.d)
    shot.eye.set(pos.x - Math.sin(a) * d, pos.y + at(s.y), pos.z - Math.cos(a) * d); shot.eye.y = Math.max(shot.eye.y, above(shot.eye.x, shot.eye.z, 0.42))
    shot.look.set(pos.x + Math.sin(heading) * s.fwd, pos.y - RIDE + at(s.up), pos.z + Math.cos(heading) * s.fwd); shot.fov = s.fov * (camera.aspect < 0.85 ? 1.72 : 1)
    const cut = playing ? 1 : THREE.MathUtils.smoothstep(Math.min(shot.t, s.len - shot.t), 0, 0.5); finish.fade = calm ? 1 : Math.max(cut, playing ? finish.fade + dt * 3 : 0)
    if (finish.fade > 1) finish.fade = 1
  }
  const above = (x, z, m) => Math.max(heightAt(x, z), (() => { const n = Q.nearest(x, z, 14); return n && n.d < 9 ? Q.line[n.i].y : -99 })()) + m
  function moveCamera(dt, pos) {
    const v = vehicle.body.linvel(), portrait = camera.aspect < 0.85, fast = Math.min(1, Math.abs(vehicle.speed) / 34)
    intro = playing ? Math.max(0, intro - dt / (calm ? 0.01 : 2)) : 1; if (intro > 0) film(dt, pos); else finish.fade = 1; const film1 = intro * intro * (3 - 2 * intro)
    if (walker.on) {
      walker.camera(camera, dt, fresh, camZoom, portrait); fresh = false; camPos.copy(camera.position); camLook.set(0, 0, -5).applyQuaternion(camera.quaternion).add(camera.position); chaseYaw = Math.atan2(-camera.matrix.elements[8], -camera.matrix.elements[10]); camera.setViewOffset(innerWidth, innerHeight, 0, 0, innerWidth, innerHeight)
      const w = walker.pos, ax = Math.sin(walker.look) * 13, az = Math.cos(walker.look) * 13; sky.near(true); sky.follow(w.x + ax, w.y, w.z + az); center.set(w.x + ax, w.y, w.z + az); return
    }
    camera.near = inside ? 0.07 : 0.3; sky.near(inspect.active)
    if (inside) {
      if (performance.now() - lastDrag > 1500) { const e = 1 - Math.exp(-dt * 3); orbit -= Math.atan2(Math.sin(orbit), Math.cos(orbit)) * e; tiltUp -= tiltUp * e }
      chaseYaw = heading; camera.fov += ((portrait ? 82 : cur === porsche ? 64 : 68) - camera.fov) * (fresh ? 1 : Math.min(1, dt * 6))
      if (cur === porsche) cabin.update(dt, vehicle, camera, THREE.MathUtils.clamp(-orbit, -2.4, 2.4) * -1, tiltUp, fresh, portrait, shake); else seatView(dt, THREE.MathUtils.clamp(-orbit, -2.4, 2.4) * -1, portrait); fresh = false; camPos.copy(camera.position); camLook.set(0, 0, 9).applyQuaternion(vquat).add(pos)
      camera.setViewOffset(innerWidth, innerHeight, 0, 0, innerWidth, innerHeight)
      const ax = Math.sin(heading) * 22, az = Math.cos(heading) * 22; sky.follow(pos.x + ax, pos.y, pos.z + az); center.set(pos.x + ax, pos.y, pos.z + az); return
    }
    let k
    if (chase) {
      chaseYaw += Math.atan2(Math.sin(heading - chaseYaw), Math.cos(heading - chaseYaw)) * (1 - Math.exp(-dt * 4.6))
      if (performance.now() - lastDrag > 1500 && Math.abs(vehicle.speed) > 1.5) { orbit += (0 - Math.atan2(Math.sin(orbit), Math.cos(orbit))) * (1 - Math.exp(-dt * 2.5)); tiltUp += (0 - tiltUp) * (1 - Math.exp(-dt * 2.5)) }
      const a = chaseYaw + orbit, big = Math.max(0, cur.spec.len - 4.5) * 0.95 + Math.max(0, cur.spec.H - 1.3) * 1.3, tall = (cur.spec.H - 1.3) * 0.42, d = (7.4 + big + fast * 1.6) * camZoom * (portrait ? 1.28 : 1), el = 0.27 + tiltUp
      const fy = rot(q1, 0, 0, 1).y
      eye.set(pos.x - Math.sin(a) * Math.cos(el) * d, pos.y + 0.55 + tall + Math.sin(el) * d - fy * d * 0.8, pos.z - Math.cos(a) * Math.cos(el) * d)
      eye.y = Math.max(eye.y, above(eye.x, eye.z, 0.7))
      look.set(pos.x + Math.sin(a) * 3, pos.y + 0.75 + tall + fy * 2.4, pos.z + Math.cos(a) * 3)
      camera.fov += ((portrait ? 64 : 54) + fast * 13 - camera.fov) * Math.min(1, dt * 5); k = 14
      if (intro > 0) { // from the film round to the driver's view, never through the car
        const m = film1, E = shot.eye, A = Math.atan2(E.x - pos.x, E.z - pos.z), B = Math.atan2(eye.x - pos.x, eye.z - pos.z), t = B + Math.atan2(Math.sin(A - B), Math.cos(A - B)) * m, r = THREE.MathUtils.lerp(Math.hypot(eye.x - pos.x, eye.z - pos.z), Math.hypot(E.x - pos.x, E.z - pos.z), m), y = THREE.MathUtils.lerp(eye.y, E.y, m)
        eye.set(pos.x + Math.sin(t) * r, y, pos.z + Math.cos(t) * r); eye.y = Math.max(eye.y, above(eye.x, eye.z, 0.42)); look.lerp(shot.look, m); camera.fov = THREE.MathUtils.lerp(portrait ? 64 : 54, shot.fov, m); k = 1e3
      }
    } else {
      want.set(pos.x + v.x * 0.3, pos.y, pos.z + v.z * 0.3); focus.lerp(want, fresh ? 1 : 1 - Math.exp(-dt * 5))
      const el = 0.74, d = (30 + fast * 12) * camZoom * (portrait ? 1.3 : 1); eye.set(Math.sin(camYaw) * Math.cos(el) * d, Math.sin(el) * d, Math.cos(camYaw) * Math.cos(el) * d).add(focus); eye.y = Math.max(eye.y, above(eye.x, eye.z, 3)); look.copy(focus); camera.fov += (38 - camera.fov) * 0.15; k = 8
    }
    const e = fresh ? 1 : 1 - Math.exp(-dt * k); camPos.lerp(eye, e); camLook.lerp(look, fresh || intro > 0 ? 1 : 1 - Math.exp(-dt * 18)); fresh = false
    camera.position.copy(camPos); camera.position.y += shake * 0.9; camera.lookAt(camLook); camera.rotation.z += shake * 0.05
    { const w = innerWidth, h = innerHeight; camera.setViewOffset(w, h, portrait ? 0 : -0.17 * w * film1, portrait ? 0.2 * h * film1 : 0, w, h) }
    const to = intro > 0 ? Math.atan2(look.x - eye.x, look.z - eye.z) : chaseYaw + orbit, ax = chase ? Math.sin(to) * 22 : 0, az = chase ? Math.cos(to) * 22 : 0
    sky.follow(pos.x + ax, pos.y, pos.z + az); center.set(pos.x + ax, pos.y, pos.z + az)
  }
  const center = new THREE.Vector3(), seatLag = new THREE.Quaternion(), seatQ = new THREE.Quaternion(), seatE = new THREE.Euler(0, 0, 0, 'YXZ')
  /** Your own eyes at the wheel of anything that isn't the Porsche. */
  function seatView(dt, yaw, portrait) { const h = cur.seat.hip; seatLag.slerp(vquat, fresh ? 1 : 1 - Math.exp(-dt * 22)); camera.position.copy(cur.toWorld(v3.set(h[0], Math.min(h[1] + 0.71, cur.seat.roof - 0.31) + shake * 0.05, h[2] + (portrait ? -0.12 : -0.05)))); camera.quaternion.copy(seatLag).multiply(seatQ.setFromEuler(seatE.set(tiltUp - 0.12 - (cur.kind.heavy ? 0.07 : 0), yaw + Math.PI + vehicle.wheelIn * 0.07, 0))) }

  // ---------- map ----------
  const map = $('map'), mg = map.getContext('2d'), MS = 146, mx = 0, mz = 62, sc = MS / 880; map.width = map.height = MS * 2; mg.scale(2, 2)
  const X = (x) => MS / 2 + (x - mx) * sc, Z = (z) => MS / 2 + (z - mz) * sc, still = document.createElement('canvas'); still.width = still.height = MS * 2
  { const g = still.getContext('2d'); g.scale(2, 2); g.beginPath(); g.arc(MS / 2, MS / 2, MS / 2, 0, 7); g.clip(); g.fillStyle = '#41583a'; g.fillRect(0, 0, MS, MS); g.strokeStyle = '#6fb3b5'; g.lineWidth = 7; g.beginPath(); for (let x = -430; x <= 430; x += 10) g.lineTo(X(x), Z(Q.riverZ(x))); g.stroke(); g.lineJoin = 'round'; g.fillStyle = 'rgba(150, 190, 225, .34)'; for (const r of Q.RAIN) { g.beginPath(); g.arc(X(r.x), Z(r.z), r.r * sc, 0, 7); g.fill() } g.fillStyle = '#d9bd86'; g.beginPath(); g.ellipse(X(Q.DUNES.x), Z(Q.DUNES.z), Q.DUNES.rx * sc * 0.92, Q.DUNES.rz * sc * 0.92, 0, 0, 7); g.fill(); g.fillStyle = '#6fb3b5'; g.beginPath(); g.ellipse(X(Q.LAKE.x), Z(Q.LAKE.z), Q.LAKE.rx * sc, Q.LAKE.rz * sc, 0, 0, 7); g.fill(); g.strokeStyle = '#c9a274'; g.lineWidth = 1.7; g.strokeStyle = '#c9a274'; g.lineWidth = 1.7; for (const t of Q.TRAILS) { g.beginPath(); t.pts.forEach((p) => g.lineTo(X(p.x), Z(p.z))); g.stroke() } for (const [c, w] of [['#1c201c', 6], ['#f0ede2', 3.2]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let i = 0; i < Q.N; i += 4) g.lineTo(X(Q.line[i].x), Z(Q.line[i].z)); g.closePath(); g.stroke() } for (const [w, k] of [[5.6, 0], [3.4, 1]]) for (const t of Q.LOOPS) { g.strokeStyle = k ? (t.sand ? '#ff9c3a' : '#ff4b2b') : '#fff'; g.lineWidth = w * (t.sand ? 0.8 : 1); g.beginPath(); t.line.forEach((p) => g.lineTo(X(p.x), Z(p.z))); g.closePath(); g.stroke() } }
  const dot = (x, z, r, c) => { mg.fillStyle = '#1b1b18'; mg.beginPath(); mg.arc(X(x), Z(z), r + 1, 0, 7); mg.fill(); mg.fillStyle = c; mg.beginPath(); mg.arc(X(x), Z(z), r, 0, 7); mg.fill() }
  function drawMap() { mg.clearRect(0, 0, MS, MS); mg.drawImage(still, 0, 0, MS, MS); for (const c of street.chai) if (!c.found) dot(c.x, c.z, 2.6, '#f0932b'); for (const c of rides.all) if (!c.hidden && c !== cur) dot(c.p1.x, c.p1.z, 1.5, c.state === 'road' ? '#9fd0ff' : c === porsche ? '#d8231f' : '#e9e2cc'); for (const b of race.bots) dot(b.p1.x, b.p1.z, 2, b.mesh.color); for (const o of net.others.values()) dot(o.pos.x, o.pos.z, 2.4, net.colour(o)); const w = walker.on; if (w) dot(p1.x, p1.z, 3, '#d8231f'); mg.save(); mg.translate(X(w ? walker.p1.x : p1.x), Z(w ? walker.p1.z : p1.z)); mg.rotate(-(w ? walker.yaw : heading)); mg.fillStyle = w ? '#f3c119' : '#d8231f'; mg.strokeStyle = '#fff'; mg.lineWidth = 1.8; mg.beginPath(); mg.moveTo(0, 7); mg.lineTo(4.6, -5); mg.lineTo(-4.6, -5); mg.closePath(); mg.stroke(); mg.fill(); mg.restore() }

  // ---------- small life: chimney smoke, birdsong, the river ----------
  let smokeIn = 0, birdIn = 3, hero = p1
  function ambience(dt) {
    if ((smokeIn -= dt) < 0) { smokeIn = 0.35; for (const s of street.smoke) if (Math.hypot(s.x - hero.x, s.z - hero.z) < 130) trail.puff(s.x, s.y, s.z, 1.1, 'smoke', '#cfd0d2') }
    if (!playing) return
    if ((birdIn -= dt) < 0) { birdIn = 1.5 + Math.random() * 6; if (sky.night < 0.4) sound.chirp() }
    const d = Math.min(Math.abs(Q.riverZ(hero.x) - hero.z), Math.abs(hero.x - Q.gorgeX(hero.z)) + (hero.z < -110 ? 99 : 6)); sound.river(0.018 * Math.max(0, 1 - d / 75))
  }

  // ---------- the vehicle under you ----------
  const vquat = new THREE.Quaternion(), crowdSounds = { knob() { sound.latch() }, slam() { sound.door() } }
  function poseRide(braking) {
    cur.pos.set(0, -RIDE, 0).applyQuaternion(vquat).add(pos); cur.quat.copy(vquat); cur.p0.copy(cur.p1); cur.p1.copy(cur.pos); cur.q1.copy(vquat); cur.group.position.copy(cur.pos); cur.group.quaternion.copy(vquat); if (cur !== porsche) { car.group.position.set(0, RIDE, 0).applyQuaternion(porsche.group.quaternion).add(porsche.group.position); car.group.quaternion.copy(porsche.group.quaternion) }
    if (cur === porsche) { car.group.position.copy(pos); car.group.quaternion.copy(vquat); return car.pose(vehicle, braking) }
    const L = cur.look, k = cur.spec, y = [0, 1, 2, 3].map((i) => vehicle.wheelY(i) + RIDE); for (const w of L.wheels) { const f = w.front ? 0 : 2; w.hub.position.y = w.x > 0.1 ? y[f] : w.x < -0.1 ? y[f + 1] : (y[f] + y[f + 1]) / 2; w.hub.rotation.y = w.front ? vehicle.steer : 0; w.spin.rotation.x = vehicle.spin[f] } L.steer(vehicle.wheelIn * 1.75)
    const dusk = THREE.MathUtils.smoothstep(sky.night, 0.25, 0.7), foot = walker.on; L.lamps(foot ? 0.05 : 0.5 + dusk * 3, (foot ? 0.08 : 0.3 + dusk * 2.1) + (braking && !foot ? 1.7 : 0), 0.05)
  }
  { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 72; const g = cv.getContext('2d'), map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.056), new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false })); let last = ''
    var readout = (kmh, gear) => { const c = cur.kind?.d.cluster; m.visible = !!c && inside && !walker.on; if (!m.visible) return; if (m.parent !== cur.group) { cur.group.add(m); m.position.set(c.at[0], c.at[1] + 0.02, c.at[2] - 0.006); m.rotation.set(-c.tilt, Math.PI, 0) } const t = kmh + gear; if (t === last) return; last = t; g.clearRect(0, 0, 256, 72); g.textBaseline = 'middle'; g.fillStyle = '#fdfcf6'; g.font = '800 62px Mukta, sans-serif'; g.textAlign = 'right'; g.fillText(kmh, 142, 41); g.font = '500 24px Mukta, sans-serif'; g.textAlign = 'left'; g.fillText('km/h', 150, 50); g.fillStyle = '#ffb52e'; g.fillText(gear, 150, 22); map.needsUpdate = true } }

  // ---------- loop ----------
  function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix() }
  addEventListener('resize', resize); resize()
  let dial = 0, gear = ''
  const v3 = new THREE.Vector3(), STEP = 1 / 60, pos = new THREE.Vector3(); let last = performance.now(), acc = 0, hud = 0, slow = 0, good = 0
  function frame(now) {
    const real = (now - last) / 1000; last = now; const dt = Math.min(0.1, Math.max(0.001, real)); acc += dt; clock += dt
    let n = 0; while (acc >= STEP && n++ < 6) { tick(STEP); acc -= STEP } if (n >= 6) acc = 0
    const a = acc / STEP
    pos.lerpVectors(p0, p1, a); vquat.slerpQuaternions(q0, q1, a); poseRide(controls.brake || leaving || (controls.throttle < 0 && vehicle.speed > 0.5))
    rides.draw(a, dt, camera.position, sky.night, walker.busy ? walker.ride : cur); walker.draw(a, dt, clock, { turn: vehicle.wheelIn * 1.75, gas: Math.max(0, controls.throttle), hide: inside && !walker.on }, onDoor); if (inspect.active) walker.person.root.visible = false; hero = walker.on ? walker.pos : pos; race.draw(a); net.draw(dt, clock, camera.position, hero); { const n = race.next(); courses.gate(n === null ? null : race.course, n, clock) }
    season.step(dt); crowd.filming = !playing
    crowd.update(dt, clock, camera.position, walker.on ? { x: walker.pos.x, y: walker.pos.y, z: walker.pos.z, speed: walker.speed, yaw: walker.yaw, foot: true } : { x: pos.x, y: pos.y, z: pos.z, speed: Math.abs(vehicle.speed), yaw: heading, foot: false }, null, crowdSounds)
    cabin.show(inside && !inspect.active && !walker.on && cur === porsche); if (cur.kind) cur.look.mat.userData.u.lift.value += ((inside && !walker.on ? 0.6 : 0) - cur.look.mat.userData.u.lift.value) * Math.min(1, dt * 6); cabin.light(0.55 - 0.4 * sky.night - 0.12 * rain.now); inCar.value.compose(pos, vquat, v3.set(1, 1, 1)).invert()
    const wasFresh = fresh, wet = rain.update(dt, hero.x, hero.z, camera, wasFresh); sky.rain = wet; sound.rain(playing && !inspect.active ? wet * (1 - air.flake[0]) : 0)
    if (playing && (wet > 0.5) !== raining && (wet > 0.6 || wet < 0.4)) { raining = !raining; if (raining && season.now.id !== 'monsoon') toast(air.flake[0] ? 'बर्फ़! Snow on the hill' : 'बारिश! Rain on the hill') }
    if (wet > 0.3 && (!inside || walker.on) && !air.flake[0] && Math.random() < wet * 0.5) { v3.set((Math.random() - 0.5) * 1.3, cur.spec.H - 0.68, (Math.random() - 0.5) * 3.4); if (cur === porsche) v3.y -= Math.max(0, Math.abs(v3.z) - 0.5) * 0.24; v3.applyQuaternion(vquat).add(pos); trail.puff(v3.x, v3.y, v3.z, 0.09, 'drip', '#eef4f7') } // drops bouncing off the roof
    // A day passes in about eleven minutes; T skips ahead
    if (skipTo !== null) { const s = Math.min(skipTo, sky.t + (skipTo > 1 && sky.t < 0.08 ? 1 : 0) + dt * 0.11); sky.set(s); if (s >= skipTo) { skipTo = null; store.set('hour', sky.t) } else if (skipTo > 1 && s >= 1) skipTo -= 1 } else sky.set(sky.t + (playing && !inspect.active ? dt / 660 : 0))
    air.time[0] = clock; const dusk = THREE.MathUtils.smoothstep(sky.night, 0.25, 0.7); car.lights(dusk); street.night(dusk); sky.sky.position.copy(camera.position)
    uniforms.car.value.set(pos.x, pos.z, vehicle.grounded ? 0 : 9, waterNow > 0.05 ? Math.min(1, 0.25 + Math.abs(vehicle.speed) * 0.12) : 0)
    animals.filming = !playing; animals.draw(clock, dt, camera.position); street.draw(a, clock, camera.position)
    if (inspect.active) { inspect.update(dt, (x, z) => above(x, z, 0)); sky.follow(pos.x, pos.y, pos.z); center.copy(pos) } else moveCamera(dt, pos)
    trail.update(dt, camera); ambience(dt); camera.updateMatrixWorld(); land.update(clock, camera, center, quality); raceHud.update(dt, camera)
    for (const c of street.chai) { if (!c.mesh.visible) continue; c.mesh.rotation.y = clock * 1.4 + c.id; if (c.pop > 0) { c.pop -= dt * 1.8; c.mesh.position.y = c.y + (1 - c.pop) * 3; c.mesh.scale.setScalar(Math.max(0.01, c.pop * 0.62)); if (c.pop <= 0) c.mesh.visible = false } else c.mesh.position.y = c.y + Math.sin(clock * 2 + c.id) * 0.12 }
    if (playing && !inspect.active && !walker.on) sound.engine(vehicle.speed, controls.throttle, vehicle.slip, vehicle.grounded, cur.spec.voice)
    if ((hud += dt) > 0.05) { hud = 0; { const kmh = Math.round(Math.abs(vehicle.speed) * 3.6), g = vehicle.speed < -0.6 ? 'R' : kmh < 2 ? 'N' : String(gearAt(Math.abs(vehicle.speed))); $('speed').textContent = kmh; if (g !== gear) $('gear').textContent = gear = g; cabin.readout(kmh, g); readout(kmh, g) } showLap(); drawMap(); still0 = Math.abs(vehicle.speed) < 0.6 ? still0 + 1 : 0; showDoor() }
    { const w = Math.min(1, Math.abs(vehicle.speed) * 3.6 / 160); dial += (w - dial) * (1 - Math.exp(-dt * 16)); $('needle').style.transform = `rotate(${(dial * 240 - 120).toFixed(2)}deg)`; $('sweep').style.strokeDashoffset = 100 - dial * 100 }
    finish.sun.copy(sky.dir); finish.sunCol = air.sunCol; finish.night = sky.night; finish.rain = Math.min(1, wet * 1.4); finish.render(scene, camera)
    if ((playing || clock > 2.5) && real < 0.25) { if (real > 0.0205) slow++; else good++; if (slow + good > 50) { if (slow > 32) { const was = dpr + finish.level * 10; while (level < 4 && Math.min(best, LEVELS[level][0]) + finish.level * 10 === was) { level++; polish(); if (Math.min(best, LEVELS[level][0]) !== dpr) break } const next = Math.min(best, LEVELS[level][0]); if (next !== dpr || dpr + finish.level * 10 !== was) { store.set('sharpness', level); if (next !== dpr) { dpr = next; renderer.setPixelRatio(dpr); resize() } } else quality = Math.max(0.4, quality * 0.8) } slow = good = 0 } }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) sound.silence(); sound.sleep(document.hidden); last = performance.now() })
  const test = new URLSearchParams(location.search).has('test')
  if (!test) renderer.setAnimationLoop(frame); else { frame(performance.now()); window.__game = { finish, rides, crowd, people, porsche, drive, sendHome, get cur() { return cur }, get leaving() { return leaving }, walker, race, net, raceHud, courses, placeOn, beside, joinRace, courseOf, season, SEASONS, air, act, cabin, rain, THREE, Q, RAPIER, scene, camera, renderer, vehicle, traffic, animals, sky, inspect, trail, sound, music, street, land, input, lap, tick, frame, snap, physics, heightAt, roadSpot, calm: () => { fresh = true; chaseYaw = heading }, set: (o) => { if ('chase' in o) chase = o.chase; if ('orbit' in o) { orbit = o.orbit; lastDrag = performance.now() + 1e7 } if ('tilt' in o) tiltUp = o.tilt; if ('zoom' in o) camZoom = o.zoom; if ('yaw' in o) camYaw = o.yaw; intro = 0; fresh = true }, honk: (v) => { honking = v }, state: () => ({ p: [p1.x, p1.y, p1.z].map((v) => +v.toFixed(1)), water: +waterNow.toFixed(2), hold: vehicle.hold, s: where && +where.s.toFixed(0), l: where && +where.l.toFixed(1), v: +vehicle.speed.toFixed(1), holes, chai: found.size, shake }) } }
  progress(1); document.body.classList.add('ready'); $('start').hidden = false; $('loading').hidden = $('barwrap').hidden = true; $('start').focus({ preventScroll: true })
  $('start').addEventListener('click', () => { if (playing) return; playing = true; setTimeout(() => porsche.look.prepare(), 1500); if (!touch) setTimeout(() => rides.stock(), 5000); sound.start(); music.play(sound.ctx); document.body.classList.add('playing'); $('start').blur() })
  net.start()
}
boot().catch((e) => { console.error(e); $('loading').textContent = 'The game couldn’t start in this browser. Try reloading, or open it in a recent version of Chrome, Edge, Safari or Firefox.'; $('barwrap').hidden = true })
