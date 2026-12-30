// The Indian line-up: thirteen vehicles, each in three levels of detail, in any colour, with doors, wheels, steering and lamps that work.
import * as THREE from 'three'
import { MeshoptDecoder as D } from 'three/addons/libs/meshopt_decoder.module.js'
import * as T from './textures.js'
import { air } from './atmosphere.js'
import { DROPS, DROP_HASH } from './weather.js'

const UNIT = 8 / 32767, bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const vb = (s, n, w, A) => { const o = new Uint8Array(n * w); D.decodeVertexBuffer(o, n, w, bytes(s)); return new A(o.buffer) }
export function geometry(p) {
  const g = new THREE.BufferGeometry(), a = vb(p.p, p.n, 8, Int16Array), pos = new Float32Array(p.n * 3); for (let i = 0; i < p.n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = a[i * 4 + k] * UNIT
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(vb(p.q, p.n, 8, Int16Array), 4, true)); g.setAttribute('tint', new THREE.BufferAttribute(vb(p.c, p.n, 4, Uint8Array), 4, true)); g.setAttribute('mk', new THREE.BufferAttribute(vb(p.m, p.n, 4, Uint8Array), 4, true))
  if (p.b) { g.setAttribute('skinIndex', new THREE.BufferAttribute(vb(p.b, p.n, 4, Uint8Array), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(vb(p.w, p.n, 4, Uint8Array), 4, true)) }
  const i = new Uint8Array(p.t * 4); D.decodeIndexBuffer(i, p.t, 4, bytes(p.i)); const I = new Uint32Array(i.buffer); g.setIndex(new THREE.BufferAttribute(p.n < 65536 ? new Uint16Array(I) : I, 1)); g.computeBoundingSphere(); return g
}
const VERT = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tint, mk; varying vec4 vTint, vMk; varying vec3 vObj, vOn;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal.xyz;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = tint; vMk = mk; vObj = position; vOn = normal.xyz;') }
/** Paint, plastic, metal, cloth and lamps in one material: every point carries its own finish and how shaded its corner is. glow: head, tail, amber, screen. */
export function bodyMaterial(paint = '#c9ccce', paint2 = '#111214') {
  const glow = new Float32Array(4), m = new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.035, roughness: 0.4, metalness: 0.4, envMapIntensity: 1.15 }), u = { pA: { value: new THREE.Color(paint) }, pB: { value: new THREE.Color(paint2) }, glow: { value: glow }, lift: { value: 0 }, rnWet: { value: air.wet }, rnTime: { value: air.time }, rnSky: { value: air.haze } }; m.userData = { u, glow }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); VERT(s)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vTint, vMk; varying vec3 vObj, vOn; uniform vec3 pA, pB; uniform float lift, glow[4], rnWet[1], rnTime[1]; uniform vec3 rnSky; float kd, isP, bumpH;${DROP_HASH}
${DROPS}`)
      .replace('#include <color_fragment>', `kd = floor(vMk.z * 255. / 16. + .5); isP = step(.5, kd) * step(kd, 2.5); vec3 tc = vTint.rgb * vTint.rgb; diffuseColor.rgb = tc * mix(vec3(1.), mix(pA, pB, step(1.5, kd)) * 1.12, isP);
      { vec2 wq = (vObj.xy + vObj.zz * vec2(.7, 1.)) * 2600., ww = fwidth(wq), wv = sin(wq); if (kd > 6.5) diffuseColor.rgb *= .86 + .14 * wv.x * wv.y * (1. - smoothstep(.7, 1.9, max(ww.x, ww.y))); }
      { float low = 1. - smoothstep(.25, .85, vObj.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.21, .165, .115), low * low * .3 * step(kd, 2.5) * (1. - .8 * vMk.y * (1. - isP))); } // a little road dust along the sills`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = max(vMk.x, .03);
      bumpH = 0.; if (rnWet[0] > .02 && isP > .5) { float dn = length(vViewPosition), close = 1. - smoothstep(4., 9., dn); vec3 bd = close > 0. ? onBody(vObj, normalize(vOn), rnWet[0] * .8) : vec3(0.); bumpH = bd.z * .0045 * close; roughnessFactor = mix(roughnessFactor, .1, max(bd.z > 0. ? .8 * rnWet[0] * close : 0., rnWet[0] * .45)); diffuseColor.rgb *= 1. - .16 * rnWet[0]; }`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMk.y;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (rnWet[0] > .02) { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(bumpH) * r1 + dFdy(bumpH) * r2)); }')
      .replace('#include <emissivemap_fragment>', `{ float g = kd == 3. ? glow[0] : kd == 4. ? glow[1] : kd == 5. ? glow[2] : 0.; totalEmissiveRadiance = tc * g + diffuseColor.rgb * rnSky * lift * .3; } // daylight finds its way inside`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\nmaterial.clearcoat *= isP;
      { float nv = saturate(dot(normal, normalize(vViewPosition))); material.diffuseColor *= mix(1., .8 + .2 * nv, isP); material.diffuseColor += diffuseColor.rgb * .2 * isP * vMk.y; material.specularColor *= mix(1., .7 + .4 * nv, isP * vMk.y); }`)
      .replace('#include <aomap_fragment>', `{ float ao = mix(vMk.w, 1., lift), nv = saturate(dot(normal, normalize(vViewPosition))), so = saturate(pow(nv + ao, exp2(-16. * material.roughness - 1.)) - 1. + ao);
        reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= so; clearcoatSpecularIndirect *= saturate(ao * 1.25); reflectedLight.directSpecular *= smoothstep(.0, .35, ao); }`)
  }
  m.customProgramCacheKey = () => 'fleet-body'; return m
}
let glassMat = null, castOnly = null, footMat = new Map()
/** Glass keeps its reflections however clear it is: alpha follows whatever light it throws back. */
export function glassMaterial() {
  if (glassMat) return glassMat
  const m = (glassMat = new THREE.MeshPhysicalMaterial({ transparent: true, roughness: 0.03, metalness: 0, specularIntensity: 1, envMapIntensity: 1.5, depthWrite: false, premultipliedAlpha: true }))
  m.onBeforeCompile = (s) => { VERT(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTint, vMk; varying vec3 vObj;').replace('#include <color_fragment>', 'diffuseColor.rgb = vTint.rgb * vTint.rgb;')
    .replace('#include <opaque_fragment>', `{ vec3 shine = reflectedLight.directSpecular + reflectedLight.indirectSpecular; float nv = saturate(dot(normal, normalize(vViewPosition))), a = vTint.a; a = mix(a, 1., pow(1. - nv, 4.) * .55); gl_FragColor = vec4((reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * a + shine, a); }`)
    .replace('#include <premultiplied_alpha_fragment>', '') }
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor
  m.customProgramCacheKey = () => 'fleet-glass'; return m
}
const shadowOnly = () => (castOnly ??= new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }))

// ---------- number plates and hand-painted panels ----------
const PLATES = new Map()
function plateTex(text, back) { const k = text + back; if (PLATES.has(k)) return PLATES.get(k); const t = T.canvas(512, 122, (g, w, h) => { g.fillStyle = back; g.fillRect(0, 0, w, h); g.strokeStyle = '#1a1a1a'; g.lineWidth = 5; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, 10); g.stroke(); g.fillStyle = '#2346a0'; g.font = `800 17px ${T.FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('IND', 34, h * 0.72); g.fillStyle = '#141414'; g.font = `800 74px ${T.FONT}`; g.fillText(text, w / 2 + 18, h * 0.56, w - 92) }); PLATES.set(k, t); return t }
const word = (g, t, x, y, size, color, max) => { g.font = `800 ${size}px ${T.FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(t, x, y, max) }
const petal = (g, x, y, r, a, b) => { for (let k = 0; k < 10; k++) { g.fillStyle = a; g.beginPath(); g.ellipse(x + Math.cos(k * 0.628) * r * 0.62, y + Math.sin(k * 0.628) * r * 0.62, r * 0.4, r * 0.19, k * 0.628, 0, 7); g.fill() } g.fillStyle = b; g.beginPath(); g.arc(x, y, r * 0.3, 0, 7); g.fill() }
const vine = (g, x, y, w, h, n) => { g.strokeStyle = '#e8c34a'; g.lineWidth = h * 0.09; g.beginPath(); for (let i = 0; i <= 60; i++) g.lineTo(x + (w * i) / 60, y + Math.sin((i / 60) * n * Math.PI * 2) * h * 0.3); g.stroke(); for (let i = 0; i < n * 2; i++) { const X = x + (w * (i + 0.5)) / (n * 2), s = i % 2 ? 1 : -1; g.fillStyle = '#2f9a62'; g.beginPath(); g.ellipse(X, y - s * h * 0.12, h * 0.22, h * 0.1, s * 0.7, 0, 7); g.fill(); petal(g, X, y + s * h * 0.3, h * 0.17, '#ffe9b0', '#d43a2b') } }
/** A peacock of plain curves, the sort painted on every other tailboard. */
const bird = (g, x, y, s, flip) => { g.save(); g.translate(x, y); g.scale(flip ? -s : s, s); for (let i = 0; i < 9; i++) { const a = 2.5 + i * 0.2; g.strokeStyle = '#1d8a6b'; g.lineWidth = 0.05; g.beginPath(); g.moveTo(-0.1, 0.1); g.quadraticCurveTo(Math.cos(a) * 0.6, Math.sin(a) * 0.4 - 0.1, Math.cos(a) * 1.15, Math.sin(a) * 0.9 + 0.1); g.stroke(); for (const [r, c] of [[0.13, '#e8c34a'], [0.085, '#1f63b0'], [0.04, '#0f2a4a']]) { g.fillStyle = c; g.beginPath(); g.arc(Math.cos(a) * 1.15, Math.sin(a) * 0.9 + 0.1, r, 0, 7); g.fill() } } g.fillStyle = '#1f63b0'; g.beginPath(); g.ellipse(0.02, 0.12, 0.34, 0.2, -0.5, 0, 7); g.fill(); g.lineWidth = 0.13; g.lineCap = 'round'; g.strokeStyle = '#1f63b0'; g.beginPath(); g.moveTo(0.2, 0); g.quadraticCurveTo(0.48, -0.2, 0.36, -0.52); g.stroke(); g.beginPath(); g.arc(0.38, -0.56, 0.1, 0, 7); g.fill(); g.fillStyle = '#e8c34a'; g.beginPath(); g.moveTo(0.46, -0.6); g.lineTo(0.62, -0.54); g.lineTo(0.46, -0.5); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(0.4, -0.58, 0.022, 0, 7); g.fill(); g.restore() }
const ART = {
  truckSide: [1536, 372, (g, w, h) => { const n = 6; for (let i = 0; i < n; i++) { const x = (w * (i + 0.5)) / n; g.strokeStyle = '#f0b516'; g.lineWidth = 5; g.strokeRect(x - w / n / 2 + 26, 30, w / n - 52, h - 60); g.strokeStyle = '#17734a'; g.lineWidth = 3; g.strokeRect(x - w / n / 2 + 36, 40, w / n - 72, h - 80); if (i % 3 === 1) bird(g, x + 6, h * 0.55, h * 0.27, i > 3); else { for (const [r, a, b] of [[h * 0.26, '#f0b516', '#17734a'], [h * 0.17, '#ffe9b0', '#d43a2b']]) petal(g, x, h * 0.5, r, a, b); for (const s of [-1, 1]) petal(g, x + s * 0, h * 0.5 + s * h * 0.33, h * 0.075, '#ffe9b0', '#1c4f9c') } } }],
  truckBack: [1024, 580, (g, w, h) => { g.strokeStyle = '#f0b516'; g.lineWidth = 7; g.strokeRect(24, 24, w - 48, h - 48); vine(g, 60, h * 0.13, w - 120, h * 0.13, 5); word(g, 'HORN', w * 0.255, h * 0.37, h * 0.2, '#fff6dc', w * 0.27); word(g, 'OK', w * 0.5, h * 0.37, h * 0.27, '#ffd21f', w * 0.17); word(g, 'PLEASE', w * 0.745, h * 0.37, h * 0.2, '#fff6dc', w * 0.27); word(g, 'फिर मिलेंगे', w / 2, h * 0.63, h * 0.15, '#ffd21f'); bird(g, w * 0.2, h * 0.68, h * 0.13, false); bird(g, w * 0.8, h * 0.68, h * 0.13, true); vine(g, 60, h * 0.87, w - 120, h * 0.12, 5) }],
  truckCrown: [1024, 170, (g, w, h) => { petal(g, h * 0.55, h * 0.5, h * 0.36, '#ffe9b0', '#d43a2b'); petal(g, w - h * 0.55, h * 0.5, h * 0.36, '#ffe9b0', '#d43a2b'); word(g, 'पहाड़ों की रानी', w / 2, h * 0.57, h * 0.7, '#ffd21f', w * 0.7) }],
  busBoard: [1024, 145, (g, w, h) => { g.fillStyle = '#0c0c0d'; g.fillRect(0, 0, w, h); word(g, 'कुल्लू – मनाली', w / 2, h * 0.58, h * 0.78, '#ffb52e') }, true],
  busName: [1400, 62, (g, w, h) => word(g, 'हिमाचल पर्वतीय बस सेवा', w / 2, h * 0.58, h * 0.9, '#fdf8e6')],
}
const artMat = {}
const art = (id) => (artMat[id] ??= (() => { const [w, h, f, lit] = ART[id], map = T.canvas(w, h, f); return new THREE.MeshStandardMaterial({ map, roughness: 0.5, transparent: !lit, alphaTest: lit ? 0 : 0.06, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...(lit ? { emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.5 } : {}) }) })())
/** The soft dark patch a vehicle leaves on the ground right under itself. */
function foot(d, id) { if (footMat.has(id)) return footMat.get(id); const a = bytes(d.d), o = new Uint8Array(a.length * 4); for (let i = 0; i < a.length; i++) o[i * 4 + 3] = Math.min(255, a[i] * 1.1); const t = new THREE.DataTexture(o, d.nx, d.nz); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -10 }); footMat.set(id, m); return m }

export class Kind {
  constructor(d) { this.d = d; Object.assign(this, { id: d.id, name: d.name, kind: d.kind, spec: d.spec, heavy: !!d.heavy }); this.mid = d.mid.map((p) => ({ glass: p.glass, g: geometry(p) })); this.midW = d.midW.map(geometry)[0]; this.far = d.far.map(geometry)[0]; delete d.mid; delete d.midW; delete d.far; this.full = null; this.loading = null }
  /** The close-up version, fetched the first time somebody comes near one. */
  detail() { return (this.loading ??= fetch(`./assets/fleet/${this.id}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json() }).then((d) => { this.full = { parts: d.parts.map((p) => ({ node: p.node, glass: p.glass, g: geometry(p) })), wheel: d.wheel.map(geometry)[0] } }).catch((e) => { this.loading = null; throw e })) }
  make(o) { return new Look(this, o) }
}
/** One vehicle on show. level(): 0 close up, 1 middle distance, 2 far. */
export class Look {
  constructor(kind, { paint = '#c9ccce', paint2 = '#111214', plate = 'HP 01 A 0001', hire = false } = {}) {
    const d = kind.d, sp = kind.spec; this.kind = kind; this.at = -1; this.group = new THREE.Group(); this.mat = bodyMaterial(paint, paint2); this.glow = this.mat.userData.glow; this.paint = paint
    const add = (o, m, s) => { const e = new THREE.Mesh(o, m); if (m === glassMaterial()) e.renderOrder = 3; else { e.castShadow = s !== false; e.receiveShadow = true } return e }
    this.midB = new THREE.Group(); this.midBody = null; for (const p of kind.mid) { const e = add(p.g, p.glass ? glassMaterial() : this.mat); if (!p.glass) this.midBody = e; else this.midGlass = e; this.midB.add(e) }
    this.farB = add(kind.far, this.mat); this.group.add(this.midB, this.farB); this.near = null; this.nodes = {}
    this.wheels = (d.wheels ?? [[sp.track, sp.zf, 1], [-sp.track, sp.zf, 1], [sp.track, sp.zr, 0], [-sp.track, sp.zr, 0]]).map(([x, z, front]) => { const hub = new THREE.Group(), spin = new THREE.Group(), m = add(kind.midW, this.mat); hub.position.set(x, sp.R, z); hub.rotation.order = 'YXZ'; if (x < 0) m.rotation.y = Math.PI; spin.add(m); hub.add(spin); this.group.add(hub); return { hub, spin, front, m, x, z } })
    this.extras = new THREE.Group(); this.group.add(this.extras)
    for (const [x, y, z, f, k = 1] of d.plates ?? []) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5 * k, 0.11 * k), new THREE.MeshStandardMaterial({ map: plateTex(plate, hire ? '#f2c21a' : '#f1f0ea'), roughness: 0.45 })); m.position.set(x, y, z); m.rotation.y = f > 0 ? 0 : Math.PI; this.extras.add(m) }
    for (const p of d.panels ?? []) { const m = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), art(p.art)); m.position.set(...p.at); m.rotation.set(p.rx ?? 0, p.ry, 0, 'YXZ'); m.receiveShadow = true; m.renderOrder = 1; this.extras.add(m) }
    { const f = new THREE.Mesh(new THREE.PlaneGeometry(d.foot.w, d.foot.l).rotateX(-Math.PI / 2), foot(d.foot, kind.id)); { const u = f.geometry.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i)) } f.position.y = 0.03; f.renderOrder = 1; this.shade = f; this.group.add(f) }
    this.open = 0; this.turn = 0; this.level(2)
  }
  /** The door, wheel and seats belong to the close-up version. */
  get ready() { return !!this.kind.full }
  build() {
    const { kind } = this, d = kind.d, n = (this.near = new THREE.Group()), nodes = { body: n }; const node = (k) => (nodes[k] ??= (() => { const o = new THREE.Group(); n.add(o); return o })())
    if (d.steer) { const o = node('steer'); o.position.set(...d.steer.at); o.rotation.order = 'XYZ'; o.rotation.x = d.steer.tilt } if (d.hinge) node('door').position.set(...d.hinge.at)
    for (const p of kind.full.parts) { const m = new THREE.Mesh(p.g, p.glass ? glassMaterial() : this.mat); if (p.glass) m.renderOrder = 3; else { m.receiveShadow = true; m.castShadow = p.node === 'door' } node(p.node).add(m); if (p.node === 'door' && d.hinge) m.position.set(...d.hinge.at).negate() }
    this.nodes = nodes; this.group.add(n); this.door(this.open); this.steer(this.turn)
  }
  /** Fetches the close-up version if it is wanted and not there yet, and shows the best there is meanwhile. */
  level(l) {
    if (l === 0 && !this.kind.full) { this.kind.detail().catch(() => {}); l = 1 } if (l === this.at) return; this.at = l; if (l === 0 && !this.near) this.build()
    if (this.near) this.near.visible = l === 0; this.midB.visible = l < 2; this.midBody.material = l === 0 ? shadowOnly() : this.mat; this.midBody.receiveShadow = l > 0; if (this.midGlass) this.midGlass.visible = l === 1; this.farB.visible = l === 2; this.extras.visible = l < 2 || !!this.kind.d.panels
    for (const w of this.wheels) { w.hub.visible = l < 2; w.m.geometry = l === 0 ? this.kind.full.wheel : this.kind.midW }
  }
  /** 0 shut, 1 wide open. */
  door(k) { this.open = k; const h = this.kind.d.hinge; if (h && this.nodes.door) this.nodes.door.rotation.y = -k * h.open * Math.sign(h.at[0]) }
  steer(a) { this.turn = a; const s = this.nodes.steer; if (s) s.rotation.z = this.kind.d.steer.bar ? 0 : -a; if (s && this.kind.d.steer.bar) s.rotation.y = a * 0.35 }
  lamps(head, tail, amber = 0) { const g = this.glow; g[0] = head; g[1] = tail; g[2] = amber }
  dispose() { this.group.removeFromParent(); this.mat.dispose() }
}
/** Every type at once, light versions only: enough to fill the road straight away. */
export async function loadFleet(data) { await D.ready; const out = {}; for (const d of await data) out[d.id] = new Kind(d); return out }
