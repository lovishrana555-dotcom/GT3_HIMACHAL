// People: one skeleton, two figures, any clothes. Cloth, skin and hair are drawn from a point's place on the body, so weave and print stay put as it moves.
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { geometry } from './fleet.js'
import { puff } from './textures.js'

const JACKETS = ['#b8471f', '#1f5c7a', '#6a7f2c', '#7a2f5c', '#c08a1e', '#2f6b57', '#a3323a', '#4a4f8a']
export const WARDROBE = JACKETS.map((c, i) => ({ who: 'man', top: c, legs: ['#2c3b56', '#3a3a3c', '#54503f', '#28324a'][i % 4], cap: ['#8d877b', '#5b6a55', '#7a5a44', '#4f5560'][i % 4], skin: [1, 0.86, 1.08, 0.94][i % 4], hat: i % 3 !== 2 }))
const WOMEN = [['#a3283f', '#efe3c4', '#d9962a', '#4b2233'], ['#1f6f74', '#d8d2be', '#b23a48', '#2c3b39'], ['#c9772c', '#3b4a63', '#7d2b52', '#6b5a3c'], ['#5a4a8c', '#d9c7a0', '#2f7d5b', '#8c3a2e']].map(([top, legs, cap, wrap], i) => ({ who: 'woman', top, legs, cap, wrap, skin: [1, 0.9, 1.06, 0.96][i] }))
export const VILLAGERS = [WOMEN[0], WARDROBE[2], WOMEN[1], WARDROBE[5], WOMEN[2], WARDROBE[4], WARDROBE[7], WOMEN[3], WARDROBE[3], WARDROBE[1]]

function cloth(o) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.8, metalness: 0, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color('#3a3a3a'), envMapIntensity: 0.9 }), C = (h) => ({ value: new THREE.Color(h ?? '#888') })
  const u = (m.userData.u = { pA: C(o.top), pB: C(o.legs), pC: C(o.cap), pD: C(o.wrap), tone: { value: o.skin ?? 1 }, legs: { value: Array.from({ length: 6 }, () => new THREE.Vector3(0, -9, 0)) } })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tint, mk; varying vec4 vTint, vMk; varying vec3 vObj; uniform vec3 legs[6];').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal.xyz;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = tint; vMk = mk; vObj = position;')
    // a long shirt hangs over the legs: wherever a thigh or a knee would come through, it is lifted off it
    s.vertexShader = s.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>
      if (abs(mk.z * 255. / 16. - 9.) < .5 && position.y < .93) { vec3 lf = normalize(vec3(1., 0., 1.) * (legs[0] - legs[3])), n = normalize(lf * position.x + cross(lf, vec3(0., 1., 0.)) * (position.z + .012)), at = transformed; float push = 0., side = .004 * sign(dot(objectNormal, n));
        for (int i = 0; i < 4; i++) { int j = i < 2 ? i : i + 1; vec3 a = legs[j], b = legs[j + 1], q = at - a, ab = b - a; float t = clamp(dot(q, ab) / dot(ab, ab), 0., 1.); q -= ab * t; float o = dot(q, n), e = length(q - n * o); push = max(push, (mix(.112, .1, t) + side - o) * smoothstep(.2, .07, e)); }
        transformed += n * push * smoothstep(.93, .8, position.y); }`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vTint, vMk; varying vec3 vObj; uniform vec3 pA, pB, pC, pD; uniform float tone; float kd, bmp;
      float ph(vec3 p) { p = fract(p * vec3(127.1, 311.7, 74.7)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
      float wv(float a) { return sin(a) * smoothstep(2.4, .7, fwidth(a)); } // a weave too fine to draw fades out instead of shimmering
      float is(float k) { return step(abs(kd - k), .4); }
      vec3 weave(float a, float t) { // the woven front of a hill cap: rows of diamonds between coloured lines
        vec3 red = vec3(.52, .02, .025), yel = vec3(.78, .42, .03), grn = vec3(.02, .22, .09), wht = vec3(.72, .66, .52), blk = vec3(.012), c = red;
        float u = a * 5.4, d = abs(fract(u) - .5) * 2., v = (t - .028) / .017, q = d + abs(v);
        c = mix(c, blk, step(abs(q - 1.05), .1)); c = mix(c, yel, step(q, .92)); c = mix(c, grn, step(q, .62)); c = mix(c, wht, step(q, .3)); c = mix(c, blk, step(abs(abs(t - .028) - .0195), .0012)); c = mix(c, yel, step(abs(abs(t - .028) - .0222), .0015)); c = mix(c, grn, step(.0245, abs(t - .028))); return c; }`)
      .replace('#include <color_fragment>', `kd = floor(vMk.z * 255. / 16. + .5); bmp = 0.; float far = smoothstep(9., 3., length(vViewPosition)); vec3 tc = vTint.rgb * vTint.rgb, p = vObj;
        if (is(1.) > .5) tc = tc * tone;
        if (is(4.) > .5) { tc *= pA; float w = wv(p.x * 2600.) * wv((p.y + p.z) * 2600.); tc *= 1. + .05 * w; }
        if (is(5.) > .5) { float r = wv(p.y * 1500.) * .5 + .5; tc *= .82 + .3 * r; bmp = r * .0006; }
        if (is(6.) > .5) { float tw = wv((p.y + p.x * 1.1 + p.z * 1.1) * 3000.), sl = ph(floor(vec3(p.x * 900., p.y * 60., p.z * 900.))); tc *= pB * (1. + (.12 * tw + .16 * (sl - .5)) * far); tc = mix(tc, tc + vec3(.05, .055, .06), smoothstep(.55, 1., tw) * .35 * far); }
        if (is(7.) > .5) { float n = ph(floor(p * 700.)); tc *= pC * (.86 + .26 * n); }
        if (is(8.) > .5) { if (pD.r + pD.g + pD.b > 1.45) { float a = atan(p.x, p.z + .008), t = p.y - 1.692 + .14 * (p.z + .01); tc = weave(a, t); } else { vec2 q = vec2(atan(p.x, p.z + .02) * .1, p.y) * 46.; q.x += .5 * step(1., mod(q.y, 2.)); vec2 f = fract(q) - .5; float d = length(f); tc *= mix(pC, vec3(.8, .72, .55), step(d, .13) + step(abs(d - .27), .035) * .7); } }
        if (is(9.) > .5) { float a = atan(p.x, p.z), hem = p.y - .435, yk = smoothstep(.045, .04, abs(p.x)) * step(1.2, p.y) * step(0., p.z); vec2 q = vec2(a * 6., p.y * 17.); q.x += .5 * step(1., mod(q.y, 2.)); vec2 f = fract(q) - .5; float d = abs(f.x) + abs(f.y) * 1.2; vec3 gold = vec3(.62, .4, .12); tc *= pA; float sprig = step(d, .13) * step(hem, .9) * step(.1, hem); tc = mix(tc, gold, sprig * .75);
          float b = step(hem, .085) + yk; vec2 g = fract(vec2(b > .5 && yk < .5 ? a * 12. : p.y * 26., 0.)); float z = abs(g.x - .5) * 2.; tc = mix(tc, pB * .8, step(hem, .085) * .85); tc = mix(tc, gold, step(abs(hem - .085), .004) + step(abs(hem - .012), .004)); tc = mix(tc, gold, step(abs(z - hem / .085), .16) * step(hem, .085)); tc = mix(tc, gold, yk * step(.55, z) * .8); }
        if (is(10.) > .5) { float n = ph(floor(p * vec3(500., 500., 500.))), e = p.y - (p.z > 0. ? 1.02 + .03 * sign(p.x) : 1.1); tc *= pD * (.86 + .24 * n); vec3 k1 = vec3(.6, .05, .06), k2 = vec3(.7, .42, .06), k3 = vec3(.03, .24, .13); float t = e / .1; if (t < 1.) { tc = mix(tc, k1, step(.2, t) * step(t, .8)); float a = atan(p.x, p.z) * 9., d = abs(fract(a) - .5) * 2. + abs(t - .5) * 4.; tc = mix(tc, k2, step(d, .9)); tc = mix(tc, k3, step(d, .5)); tc = mix(tc, k2, step(abs(abs(t - .5) - .34), .035)); } }
        diffuseColor.rgb = tc;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(vMk.x, .05);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMk.y;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (bmp > 0. && far > .1) { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(bmp) * r1 + dFdy(bmp) * r2)); }')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        { float sk = is(1.), hr = is(3.); material.sheenColor = sk > .5 ? diffuseColor.rgb * vec3(.5, .22, .16) : hr > .5 ? vec3(.05) : diffuseColor.rgb * .35 + .015; if (kd < .5 || kd == 2.) material.sheenColor = vec3(0.); if (is(4.) > .5) material.sheenColor = diffuseColor.rgb * .5 + .02; }`)
      .replace('#include <aomap_fragment>', `{ float ao = vMk.w, sk = is(1.); vec3 a3 = mix(vec3(ao), vec3(sqrt(ao), ao, ao * .92 + .04 * ao), sk); // light bleeds red through skin where it is shaded
        reflectedLight.indirectDiffuse *= a3; reflectedLight.indirectSpecular *= ao; reflectedLight.directDiffuse *= mix(vec3(1.), a3, .35); }`)
  }
  m.customProgramCacheKey = () => 'people'; return m
}

/** data: the contents of assets/people.json, or a promise of them. */
export async function loadPeople(data) {
  await MeshoptDecoder.ready; const d = await data, geo = {}; for (const w in d.who) { geo[w] = {}; for (const k in d.who[w]) geo[w][k] = { near: geometry(d.who[w][k].near), far: geometry(d.who[w][k].far) } }
  const inverse = d.bones.map((b) => new THREE.Matrix4().makeTranslation(-b.at[0], -b.at[1], -b.at[2]))
  /** look: { who, top, legs, cap, wrap, skin, hat } */
  const blob = new THREE.MeshBasicMaterial({ map: puff(), color: '#000', transparent: true, opacity: 0.5, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), disc = new THREE.PlaneGeometry(1.05, 0.95).rotateX(-Math.PI / 2)
  return { bones: d.bones, make(look) {
    const o = { who: 'man', ...look }; if (o.who === 'man') o.wrap = '#ffffff'
    const root = new THREE.Group(), B = {}, list = d.bones.map((b) => { const e = new THREE.Bone(), q = b.parent < 0 ? [0, 0, 0] : d.bones[b.parent].at; e.position.set(b.at[0] - q[0], b.at[1] - q[1], b.at[2] - q[2]); e.userData.rest = e.position.clone(); e.name = b.name; return (B[b.name] = e) }); d.bones.forEach((b, i) => (b.parent < 0 ? root : list[b.parent]).add(list[i]))
    const skel = new THREE.Skeleton(list, inverse), mat = cloth(o), near = [], far = [], eye = new THREE.Matrix4()
    for (const k of o.who === 'man' ? ['body', o.hat === false ? 'hair' : 'cap', 'hair'] : ['body']) { if (o.who === 'man' && k === 'hair' && near.some((m) => m.userData.k === 'hair')) continue; for (const l of ['near', 'far']) { const m = new THREE.SkinnedMesh(geo[o.who][k][l], mat); m.bind(skel, eye); m.castShadow = true; m.receiveShadow = true; m.userData.k = k; (l === 'near' ? near : far).push(m); root.add(m) } }
    const sphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.3); for (const m of [...near, ...far]) m.boundingSphere = sphere // roomy enough for any pose; it follows the hips
    const shade = new THREE.Mesh(disc, blob); shade.renderOrder = 1; root.add(shade) // a soft dark patch between the feet, for when the sun is hidden
    const p = { root, shade, sphere, B, list, mat, look: o, near, far, at: -1, level(l) { if (l === this.at) return; this.at = l; for (const m of near) m.visible = l === 0; for (const m of far) m.visible = l === 1 } }; p.level(1); return p
  } }
}
