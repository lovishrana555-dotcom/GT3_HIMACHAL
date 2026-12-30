// Showers: where it rains, what falls, and the drops that gather on the car. Light and sky react in atmosphere.js.
import * as THREE from 'three'
import { air } from './atmosphere.js'
import { RAIN, rainAt } from './road.js'

air.zones = new Float32Array(RAIN.flatMap((r) => [r.x, r.z, r.r, 0])); air.wet = new Float32Array(1)
export const inCar = { value: new THREE.Matrix4() } // world -> car, so drops stay put on the bodywork
const HASH = `
float rnH(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`
/** Shared by the tar and the puddles: how wet a spot is, and rings where drops land. */
export const RAIN_GLSL = `uniform vec4 rnZone[${RAIN.length}]; uniform float rnTime[1], rnWx[2], ssn[3];${HASH}
float rnAt(vec2 p) { float k = 0.; for (int i = 0; i < ${RAIN.length}; i++) k = max(k, 1. - smoothstep(rnZone[i].z - 30., rnZone[i].z + 10., distance(p, rnZone[i].xy))); return max(k * rnWx[0], rnWx[1]); }
float rnRing(vec2 p, float t) { vec2 i = floor(p), f = fract(p) - .5; float h = rnH(i), a = fract(t + h), d = length(f - (vec2(rnH(i + 3.1), rnH(i + 7.7)) - .5) * .45) - a * .3; return sin(d * 70.) * smoothstep(.09, 0., abs(d)) * (1. - a); }
float rnRings(vec2 p) { return (1. - ssn[0]) * (rnRing(p * 3.1, rnTime[0] * 1.5) + rnRing(p * 4.3 + 9.2, rnTime[0] * 1.8 + .4)); }`
export const rainUniforms = (s) => Object.assign(s.uniforms, { rnZone: { value: air.zones }, rnTime: { value: air.time }, rnWx: { value: air.wx }, ssn: { value: air.season } })
/** Snow, autumn and monsoon, for any shader that wants to change with the year. */
export const seasonUniform = (s) => (s.uniforms.ssn = { value: air.season })

/** Where drops sit on a surface at p facing n, for wetness k: xy is the way each one curves, z its height. */
export const DROPS = `      vec3 dropIn(vec2 p, float cell, float fill, out float born) { vec2 q = p / cell, i = floor(q), f = fract(q) - .5; float h = rnH(i); born = rnH(i + 5.3); vec2 c = (vec2(rnH(i + 1.7), rnH(i + 9.1)) - .5) * .5; float r = .14 + .2 * rnH(i + 2.9); vec2 d = (f - c) / r; float l = dot(d, d); return h < fill && l < 1. ? vec3(d, sqrt(1. - l)) : vec3(0.); }
      vec3 onBody(vec3 p, vec3 n, float k) { vec3 a = abs(n); float b; if (a.y > max(a.x, a.z) * 1.5) { vec3 d = dropIn(p.xz, .05, k * .6, b); return d.z > 0. ? d : dropIn(p.zx + 3., .026, k * .45, b); }
        vec2 q = a.x > a.z ? p.zy : p.xy; float col = floor(q.x / .036); float v = .02 + .12 * pow(rnH(vec2(col, 3.)), 3.); vec3 d = dropIn(vec2(q.x, (q.y + rnTime[0] * v) * .55), .036, k * .5, b); return d.z > 0. ? d : dropIn(q + 7., .024, k * .4, b); }`
export const DROP_HASH = HASH
/** Beads on paint and carbon, runs on the sides. On glass the drops are little lenses; `wipers` sweeps the windscreen. */
export function beads(mat, { glass = false, wipers = false } = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { inCar, rnWet: { value: air.wet }, rnTime: { value: air.time }, rnSky: { value: air.haze } })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 inCar; varying vec3 vB, vBn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nmat4 toCar = inCar * modelMatrix; vB = (toCar * vec4(position, 1.)).xyz + vec3(0., .46, 0.); vBn = mat3(toCar) * normal;')
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vB, vBn; uniform float rnWet[1], rnTime[1]; uniform vec3 rnSky; float bumpH;${HASH}
${DROPS}`)
    if (!glass) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nfloat bdK = 1. - smoothstep(2.6, 7.5, length(vViewPosition)); vec3 bd = bdK > 0. ? onBody(vB, normalize(vBn), rnWet[0]) : vec3(0.); bumpH = bd.z * .006 * bdK; roughnessFactor = mix(roughnessFactor, .1, max(bd.z > 0. ? .85 * rnWet[0] * bdK : 0., rnWet[0] * .5)); diffuseColor.rgb *= 1. - .16 * rnWet[0];')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(bumpH) * r1 + dFdy(bumpH) * r2)); }')
    else f = f.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      { float k = rnWet[0], born, seen = 1., arm = 0.; vec3 d;
        if (vB.z > .02 && abs(normalize(vBn).x) < .75) { vec2 g = vec2(vB.x, (vB.y - .93) * 2.24); ${wipers ? `
          const float T = 2.3, A = 1.62; float t = mod(rnTime[0], T), th = A * (.5 - .5 * cos(6.2832 * t / T)) + .05; seen = 9.;
          for (int i = 0; i < 2; i++) { vec2 r = g - vec2(i == 0 ? .6 : -.02, -.03); float R = length(r), a = atan(r.y, -r.x) - .05; if (R > .07 && R < .74 && a > 0. && a < A) { float t1 = acos(1. - 2. * a / A) / 6.2832 * T; seen = min(seen, min(mod(t - t1, T), mod(t - (T - t1), T))); }
            float e = abs(sin(a + .05 - th)) * R; if (k > .12 && R < .75 && cos(a + .05 - th) > 0.) arm = max(arm, 1. - smoothstep(.004, .0065, e * (R > .2 ? 1. : .7))); }` : ''}
          float slide = rnTime[0] * .05 * step(.72, rnH(vec2(floor(g.x / .03), 8.)));
          d = dropIn(g, .017, k * .42, born) * step(.3 + born * 2.4, seen); if (d.z == 0.) d = dropIn(vec2(g.x, g.y + slide), .026, k * .2, born) * step(.5 + born * 2.6, seen); if (d.z == 0.) d = dropIn(g + 4., .009, k * .4, born) * step(.2 + born * 2.2, seen); }
        else d = onBody(vB, normalize(vBn), k);
        float dk = 1. - smoothstep(3.4, 9., length(vViewPosition)); if (d.z > 0. && dk > 0.) { float up = clamp(.55 - d.y * .6, 0., 1.); vec3 c = mix(rnSky * .14, rnSky * 1.05, up) + pow(max(0., dot(d, normalize(vec3(-.4, .55, .7)))), 24.) * rnSky * 1.6; gl_FragColor = mix(gl_FragColor, vec4(c, 1.), (.5 + .3 * (1. - d.z)) * dk); } gl_FragColor.rgb += rnSky * .035 * k * (1. - dk);
        gl_FragColor = mix(gl_FragColor, vec4(vec3(.012), 1.), arm); }`)
    s.fragmentShader = f
  }
  mat.customProgramCacheKey = () => 'beads' + glass + wipers; mat.needsUpdate = true; return mat
}

/** Falling rain: a box of streaks that travels with the camera. */
export class Rain {
  constructor(scene, count) {
    const g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = Math.random()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = count
    this.vel = new THREE.Vector3(); this.last = new THREE.Vector3(); this.now = 0
    this.u = { inCar, time: { value: air.time }, sky: { value: air.haze }, amount: { value: 0 }, eye: { value: this.vel }, flake: { value: air.flake } }
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: `attribute vec4 seed; uniform float time[1], flake[1], amount; uniform vec3 eye; uniform mat4 inCar; varying float a, e, v0;
        void main() { const vec3 B = vec3(38., 24., 38.); float fl = flake[0]; vec3 fall = mix(vec3(1.6, -17. - 6. * seed.w, .8), vec3(1.1, -1.7 - 1.1 * seed.w, .6), fl), p = mod(seed.xyz * B + fall * time[0] - cameraPosition, B) - B * .5 + cameraPosition;
          p.xz += fl * .5 * vec2(sin(time[0] * 1.3 + seed.x * 40.), cos(time[0] * 1.1 + seed.z * 40.)); vec3 rel = fall - eye * mix(1., .35, fl), dir = normalize(rel), to = p - cameraPosition; float d = length(to), wd = mix(.004 + d * .0009, .013 + .017 * fract(seed.w * 37.) + d * .0008, fl), len = mix(clamp(length(rel) * .028, .4, 1.1), wd * 2. * (1. + length(rel) * .015), fl); v0 = (position.y - .5) * 2. * fl;
          vec3 side = normalize(cross(dir, to / max(d, .01))); vec3 q = (inCar * vec4(p, 1.)).xyz;
          bool off = seed.w > amount || (abs(q.x) < 1.15 && abs(q.z) < 2.5 && q.y > -1. && q.y < 1.9); e = position.x;
          a = mix(.46, .95, fl) * smoothstep(1.2, 4., d) * (1. - smoothstep(13., 19., d)) * mix(1. - abs(position.y - .5) * 1.4, 1., fl);
          gl_Position = off ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p + dir * position.y * len + side * position.x * wd, 1.); }`,
      fragmentShader: `uniform vec3 sky; varying float a, e, v0; void main() { gl_FragColor = vec4(sky * mix(1.12, 2., step(.0001, abs(v0))), a * clamp(1. - e * e - v0 * v0, 0., 1.)); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }` }))
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; scene.add(this.mesh)
  }
  /** Eases towards the weather at (x, z); returns how hard it is raining on the car, 0 to 1. */
  update(dt, x, z, camera, cut) {
    this.now += (rainAt(x, z) - this.now) * (1 - Math.exp(-dt * 1.1)); if (this.now < 0.004) this.now = 0
    const w = air.wet[0], on = this.now * (1 - 0.7 * air.flake[0]); air.wet[0] = on > w ? Math.min(on, w + dt * 0.4) : Math.max(on, w - dt * 0.035) // soaks fast, dries slowly
    if (!cut && dt > 0) { this.eyeNow ??= new THREE.Vector3(); this.eyeNow.copy(camera.position).sub(this.last).divideScalar(dt).clampLength(0, 40); this.vel.lerp(this.eyeNow, Math.min(1, dt * 8)) } this.last.copy(camera.position)
    this.u.amount.value = this.now; this.mesh.visible = this.now > 0; return this.now
  }
}
