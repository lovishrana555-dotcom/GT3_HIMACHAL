// Light and air: the sun's path, sky, haze that thickens in the valley and glows towards the sun, and cloud shadows.
import * as THREE from 'three'
import { clamp, smooth, lerp } from './noise.js'

// Plain typed arrays are shared by reference between every material in the game.
export const air = { sunDir: new Float32Array([0, 1, 0]), sunCol: new Float32Array(3), time: new Float32Array(1), night: new Float32Array(1), rain: new Float32Array(1), season: new Float32Array(3), wx: new Float32Array([1, 0]), flake: new Float32Array(1), haze: new Float32Array(3), zenith: new Float32Array(3) }
const NOISE = `
float hzH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hzN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hzH(i), hzH(i + vec2(1, 0)), f.x), mix(hzH(i + vec2(0, 1)), hzH(i + vec2(1, 1)), f.x), f.y); }`
export const HAZE_GLSL = `
uniform vec3 hzDir; uniform vec3 hzCol; uniform float hzTime[1];${NOISE}
vec3 hzApply(vec3 c, vec3 v, vec3 base, float density) {
  float d = length(v), y = cameraPosition.y + v.y; vec3 n = v / max(d, .001);
  float k = density * (1. + 1.5 * exp(-max(y, 0.) / 34.) * smoothstep(20., 220., d));
  float f = 1. - exp(-pow(d * k, 1.2)); float s = max(dot(n, hzDir), 0.);
  return mix(c, mix(base, hzCol, pow(s, 5.) * .5), f);
}
float hzCloud(vec3 v) { vec2 p = (cameraPosition + v).xz * .0052 + hzTime[0] * vec2(.011, .006) + vec2(.5, 5.); float n = hzN(p) * .62 + hzN(p * 2.3 + 4.) * .38; return mix(.42, 1., smoothstep(.27, .46, n)); }`
export function installHaze() {
  const S = THREE.ShaderChunk
  S.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogV;\n#endif'
  S.fog_vertex = '#ifdef USE_FOG\nvFogV = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif'
  S.fog_pars_fragment = `#ifdef USE_FOG\nuniform vec3 hzBase; uniform float fogDensity; varying vec3 vFogV;${HAZE_GLSL}\n#endif`
  // three.js hands fogColor over already encoded for the screen; our haze is mixed in linear light, so it uses its own colour
  S.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb = hzApply(gl_FragColor.rgb, vFogV, hzBase, fogDensity);\n#endif'
  S.lights_fragment_begin = S.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n#ifdef USE_FOG\ndirectLight.color *= hzCloud(vFogV);\n#endif')
  // Haze is applied in linear light, before tone mapping, so it blends with the sky
  for (const k of ['meshlambert_frag', 'meshphysical_frag', 'meshbasic_frag']) S[k] = S[k].replace('#include <fog_fragment>', '').replace('#include <tonemapping_fragment>', '#include <fog_fragment>\n\t#include <tonemapping_fragment>')
  for (const k in THREE.ShaderLib) { const u = THREE.ShaderLib[k]; if (!u.uniforms) continue; u.uniforms.hzDir = { value: air.sunDir }; u.uniforms.hzBase = { value: air.haze }; u.uniforms.hzCol = { value: air.sunCol }; u.uniforms.hzTime = { value: air.time } }
  for (const [k, f] of [['lambert', 'meshlambert_frag'], ['physical', 'meshphysical_frag'], ['standard', 'meshphysical_frag'], ['basic', 'meshbasic_frag']]) THREE.ShaderLib[k].fragmentShader = S[f]
}

const C = (h) => new THREE.Color(h), mix = (a, b, t) => C(a).lerp(C(b), t)
export function buildSky(scene, renderer, { shadowSize = 2048 } = {}) {
  let S = 50
  scene.fog = new THREE.FogExp2('#bccfe0', 0.00027)
  const hemi = new THREE.HemisphereLight('#cfe2f7', '#77694f', 1.4), sun = new THREE.DirectionalLight('#fff', 3.4)
  sun.castShadow = true; sun.shadow.mapSize.set(shadowSize, shadowSize); Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: 320 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05
  scene.add(hemi, sun, sun.target)
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5600, 40, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { hzDir: { value: air.sunDir }, hzCol: { value: air.sunCol }, hzTime: { value: air.time }, haze: { value: air.haze }, zenith: { value: air.zenith }, night: { value: air.night }, rain: { value: air.rain } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 hzDir, hzCol, haze, zenith; uniform float hzTime[1], night[1], rain[1];${NOISE}
      float fb(vec2 p) { float s = 0., a = .5; for (int k = 0; k < 5; k++) { s += a * hzN(p); p = p * 2.1 + 7.; a *= .5; } return s; }
      void main() {
        vec3 v = normalize(d); float y = max(v.y, 0.), s = max(dot(v, hzDir), 0.);
        vec3 c = mix(haze, zenith, pow(smoothstep(0., .72, y), .6));
        c = mix(c, hzCol, pow(s, 5.) * .42 * (1. - smoothstep(0., .5, y)));
        float st = pow(hzH(floor(v.xz / (v.y + .4) * 260.)), 900.); c += st * night[0] * smoothstep(.05, .3, y);
        vec2 p = v.xz / (y + .17) * 1.4 + hzTime[0] * vec2(.0045, .0025); float k = fb(p + fb(p * 1.7) * .55), k2 = fb(p + hzDir.xz * .18 + .3 * fb(p * 1.9));
        float cl = max(smoothstep(.47, .74, k), rain[0] * .9) * smoothstep(.02, .2, y);
        vec3 lit = mix(haze * .82, hzCol * .55 + haze * .62, smoothstep(.75, .35, k2)); lit += hzCol * pow(s, 9.) * .5 * (1. - smoothstep(.55, .8, k));
        c = mix(c, lit, cl * .92);
        float wisp = smoothstep(.5, .9, fb(vec2(p.x * .5, p.y * 2.6) + 20.)) * .3 * smoothstep(.12, .5, y); c = mix(c, lit * 1.05, wisp);
        c += hzCol * (pow(s, 24.) * .16 + smoothstep(.99955, .9998, s) * 9. * (1. - cl)) * (1. - rain[0]);
        c = mix(c, mix(haze, mix(haze, zenith, .5) * (.7 + .6 * k2), smoothstep(.5, 1., y)), rain[0]); // low cloud melts into the mist
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }))
  sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky)

  // What the car's paint reflects: this same sky, with a ring of hills
  const env = new THREE.Scene(), dome = sky.clone(), hill = new THREE.MeshBasicMaterial({ side: THREE.BackSide }), floor = new THREE.MeshBasicMaterial(); env.add(dome)
  { const g = new THREE.CylinderGeometry(900, 900, 1, 48, 1, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) > 0 ? 130 + 110 * Math.sin(p.getX(i) / 170) * Math.sin(p.getZ(i) / 230 + 1) : -400); env.add(new THREE.Mesh(g, hill), new THREE.Mesh(new THREE.CircleGeometry(900, 32).rotateX(-Math.PI / 2).translate(0, -45, 0), floor)) }
  const pm = new THREE.PMREMGenerator(renderer); let rt = null, envAge = 1e9, envAt = -9, envRain = 0, envSnow = 0
  const st = { t: 0.2, light: 1, dir: new THREE.Vector3(), night: 0, rain: 0, sun, hemi, sky, shadowSize, S }
  st.set = (t) => {
    st.t = ((t % 1) + 1) % 1
    const day = 0.82, d = st.t / day, a = d * Math.PI, el = d < 1 ? Math.sin(a) * 1.0 + 0.05 : 0, up = d < 1 ? Math.sin(el) : -0.2
    const full = smooth(0.1, 0.66, up), risen = smooth(0.03, 0.12, up) * smooth(0, 0.03, st.t) * (1 - smooth(day - 0.03, day, st.t)), night = (st.night = 1 - smooth(0.02, 0.2, up)), gold = (1 - full) * (1 - night * 0.8)
    // Moonlight takes over once the sun's own light has faded to nothing
    const moon = st.t > day; if (moon) st.dir.set(-0.45, 0.62, 0.5).normalize(); else st.dir.set(Math.cos(a) * Math.cos(el), Math.sin(el), 0.75 * Math.cos(el) * (0.35 + 0.65 * Math.sin(a))).normalize()
    const m = moon ? smooth(day, day + 0.03, st.t) * (1 - smooth(0.97, 1, st.t)) : 0
    const sc = moon ? C('#9db8ff') : mix('#ff8d45', '#fff0da', Math.pow(full, 0.8)); sun.color.copy(sc); sun.intensity = moon ? 1.7 * m : 5.3 * risen * (0.7 + 0.3 * full)
    const haze = mix('#a8c4e0', '#e6c299', gold * 0.7).lerp(C('#26344f'), night * 0.93), zen = mix('#1b57a8', '#33619f', gold).lerp(C('#070d1e'), night * 0.95)
    // Under a shower: flat grey light, soft shadows, and hills that fade into the rain
    const rn = st.rain, rc = 1 - (1 - rn) ** 3, grey = mix('#8b979f', '#151b27', night); haze.lerp(grey, rc * 0.85); zen.lerp(mix('#6d7982', '#0c111b', night), rc * 0.85); sun.intensity *= 1 - 0.8 * rn; sc.lerp(grey, rc * 0.8); scene.fog.density = 0.00027 + 0.0027 * rn * rn; air.rain[0] = rc
    scene.fog.color.copy(haze); haze.toArray(air.haze); zen.toArray(air.zenith); sc.clone().multiplyScalar(moon ? 0.12 * m : (0.5 + 0.5 * full) * (0.25 + 0.75 * risen)).toArray(air.sunCol)
    hemi.color.copy(mix('#cfe3fb', '#d6cbbd', gold * 0.7).lerp(C('#5b76ad'), night)); hemi.groundColor.copy(mix('#7f7458', '#7d5f48', gold).lerp(C('#1d2536'), night)); hemi.intensity = lerp(1.08 + 0.6 * rn, 0.95, night)
    hill.color.copy(mix('#4f5f3c', '#6e5a3c', gold).lerp(C('#0c1220'), night)); floor.color.copy(mix('#6a655a', '#6e5a4a', gold).lerp(C('#10131b'), night)); { const w = air.season[0] * 0.75, s = mix('#dfe6ee', '#39455c', night); hill.color.lerp(s, w); floor.color.lerp(s, w) }
    st.dir.toArray(air.sunDir); air.night[0] = night; renderer.toneMappingExposure = lerp(1.06 + 0.1 * rn, 1.9, night)
    if (Math.abs(st.t - envAt) > 0.011 || Math.abs(rn - envRain) > 0.24 || (rn !== envRain && (rn === 0 || rn > 0.99)) || Math.abs(air.season[0] - envSnow) > 0.3) { envSnow = air.season[0]; envAt = st.t; envRain = rn; const old = rt, tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; rt = pm.fromScene(env, 0, 1, 6000); renderer.toneMapping = tm; scene.environment = rt.texture; old?.dispose() }
    scene.environmentIntensity = 0.9 + 0.25 * rn
  }
  /** On foot the shadows cover less ground, so they are drawn twice as finely. */
  st.near = (on) => { const want = on ? 24 : 50; if (want === S) return; S = st.S = want; Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.normalBias = on ? 0.025 : 0.05 }
  st.follow = (x, y, z) => { const k = (S * 2) / shadowSize; sun.target.position.set(Math.round(x / k) * k, Math.round(y / k) * k, Math.round(z / k) * k); sun.position.copy(st.dir).multiplyScalar(150).add(sun.target.position) }
  return st
}
