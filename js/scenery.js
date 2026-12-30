// The Himalaya: terrain and its materials, far ranges, forest, meadow grass, rocks, river and lake.
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import * as Q from './road.js'
import * as T from './textures.js'
import { AREA as A, NX, NZ, H, buildHeights, heightAt, slopeAt } from './land.js'
import { air, HAZE_GLSL } from './atmosphere.js'
import { photo, SPECIES, shrub, fern } from './plants.js'
import { RAIN_GLSL, rainUniforms, seasonUniform } from './weather.js'
import { rngLong, noise, fbm, ridged, clamp, smooth, lerp } from './noise.js'

const col = (h) => new THREE.Color(h)
const GRASS = [col('#65713a'), col('#86874c'), col('#4d6234')], SOIL = col('#80694d'), ROCK = [col('#7d776d'), col('#968d7f')], SAND = col('#c9a874'), SNOW = col('#eef3fa'), FOREST = col('#4a4a30'), MUD = col('#94795a')
const FIELD = [col('#8aa040'), col('#b9a548'), col('#688c3c'), col('#a08650')]
export const uniforms = { cam: { value: new THREE.Vector3() }, car: { value: new THREE.Vector4(0, -99, 0, 0) }, treeAt: { value: new THREE.Vector2(1e6, 1e6) }, treeR: { value: 110 }, bushR: { value: 100 } }
const link = (s) => { for (const k in uniforms) s.uniforms[k] = uniforms[k] }

let turf, schist, crag, occTex, heightTex, colTex, maskTex
const UVM = `vec2 uvm(vec2 p) { return vec2((p.x - ${A.x0.toFixed(1)}) / ${A.w.toFixed(1)}, (p.y - ${A.z0.toFixed(1)}) / ${A.d.toFixed(1)}); }`
const HEIGHT = `uniform highp sampler2D heightTex; ${UVM}
  float landY(vec2 p) { vec2 g = clamp((p - vec2(${A.x0.toFixed(1)}, ${A.z0.toFixed(1)})) / ${A.cell.toFixed(1)}, vec2(0.), vec2(${NX - 1.01}, ${NZ - 1.01})); ivec2 i = ivec2(g); vec2 f = g - vec2(i);
    float a = texelFetch(heightTex, i, 0).r, b = texelFetch(heightTex, i + ivec2(1, 0), 0).r, c = texelFetch(heightTex, i + ivec2(0, 1), 0).r, d = texelFetch(heightTex, i + ivec2(1, 1), 0).r;
    return f.x + f.y < 1. ? a + (b - a) * f.x + (c - a) * f.y : d + (c - d) * (1. - f.x) + (b - d) * (1. - f.y); }`
export const BUMP = `{ vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec3 r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(bumpH) * r1 + dFdy(bumpH) * r2)); }`

function ground(far) { // turf, earth and rock chosen per pixel by slope, with relief
  const m = new THREE.MeshLambertMaterial({ vertexColors: true })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tTurf: { value: turf }, tRock: { value: schist }, tCrag: { value: crag }, tOcc: { value: occTex }, tGrass: { value: photo.grass }, tSoil: { value: photo.soil } }); seasonUniform(s)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW, vN0;${far ? ' attribute float gully; varying float vGul;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvW = position; vN0 = normal;${far ? ' vGul = gully;' : ''}`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW, vN0; uniform sampler2D tTurf, tRock, tCrag, tOcc, tGrass, tSoil; uniform float ssn[3]; float bumpH, rocky; vec3 cliffN; ${far ? 'varying float vGul;' : ''} ${UVM}
      float tri(sampler2D t, vec3 p, vec3 w) { return texture2D(t, p.zy).r * w.x + texture2D(t, p.xz).r * w.y + texture2D(t, p.xy).r * w.z; }
      // rock seen from three sides: xyz the way it slopes, and its height and hollows in hv
      vec3 rockAt(vec3 p, vec3 w, out vec2 hv) { vec4 a = texture2D(tCrag, p.zy), b = texture2D(tCrag, p.xz), c = texture2D(tCrag, p.xy); hv = a.ra * w.x + b.ra * w.y + c.ra * w.z; vec2 x = a.gb - .5, y = b.gb - .5, z = c.gb - .5; return vec3(0., x.y, x.x) * w.x + vec3(y.x, 0., y.y) * w.y + vec3(z.x, z.y, 0.) * w.z; }`)
      .replace('#include <color_fragment>', `
      vec3 n0 = normalize(vN0), w3 = pow(abs(n0), vec3(5.)); w3 /= w3.x + w3.y + w3.z; float away = length(vFogV), nearK = 1. - smoothstep(25., 160., away);
      vec2 hA, hB, hC; vec3 kA = rockAt(vW * ${far ? '.00125' : '.0085'}, w3, hA), kB = rockAt(vW.xyz * ${far ? '.0051' : '.037'} + .37, w3, hB), kC = rockAt(vW * ${far ? '.0190' : '.16'} + .71, w3, hC); float fineK = ${far ? '1. - smoothstep(500., 1900., away)' : '1. - smoothstep(40., 190., away)'};
      vec3 lean = kA * 2.6 + kB * 2.3 + kC * 1.7 * fineK; cliffN = normalize(n0 - (lean - n0 * dot(lean, n0))); float r1 = hB.x, r2 = hA.x, rk = mix(mix(r2, r1, .5), hC.x, .3 * fineK), hollow = clamp(hA.y * hB.y * 2.9, 0., 1.35) * mix(1., .55 + .78 * hC.y, fineK);
      float g1 = texture2D(tTurf, vW.xz * .27).r, g2 = texture2D(tTurf, vW.zx * ${far ? '.006' : '.043'}).r, g3 = texture2D(tTurf, vW.xz * .0091).r;
      float bare = max(max(vColor.r, vColor.g), vColor.b), snow = smoothstep(.62, .8, min(vColor.r, vColor.b));
      float rock = smoothstep(.17, .3, 1. - n0.y + (r2 - .45) * .3) * (1. - snow * .35);
      vec3 turfC = vColor.rgb * (.3 + mix(g2, g1, nearK * .55) * 1.05 + g3 * .62);
      vec3 rockC = mix(vec3(.13, .12, .11), ${far ? 'vec3(.375, .34, .295)' : 'vec3(.44, .405, .355)'}, clamp(rk * 1.5 - .12, 0., 1.)) * mix(vec3(1.09, 1., .87), vec3(.88, .96, 1.07), smoothstep(.3, .62, g3)) * (.32 + .74 * hollow);
      { float stain = texture2D(tRock, vec2((vW.x + vW.z) * ${far ? '.0044' : '.03'}, vW.y * ${far ? '.0006' : '.004'})).r; rockC *= mix(1., .62, smoothstep(.45, .75, stain) * (1. - n0.y)); // where water runs down the face
        float ledge = smoothstep(.62, .84, cliffN.y + (g2 - .5) * .22) * (1. - snow) * ${far ? 'smoothstep(620., 380., vW.y + g3 * 90.)' : 'smoothstep(.2, .5, g3 + .12)'}; rockC = mix(rockC, mix(vec3(.1, .125, .05), vec3(.2, .205, .085), g2) * (.55 + .6 * hollow), ledge * ${far ? '.85' : '.6'}); // grass and juniper on the ledges
        snow = max(snow, smoothstep(.5, .78, cliffN.y) * smoothstep(${far ? '520., 820.' : '900., 1000.'}, vW.y + g3 * 160.)); }
      ${far ? '' : `vec2 gA = vW.xz * .31, gB = mat2(.8, -.6, .6, .8) * vW.xz * .117; vec3 blade = mix(texture2D(tGrass, gA).rgb, texture2D(tGrass, gB).rgb, .45) / vec3(.0651, .0725, .0313), dirt = mix(texture2D(tSoil, gA * .9).rgb, texture2D(tSoil, gB).rgb, .4);
      float shut = texture2D(tOcc, uvm(vW.xz)).r, green = smoothstep(-.015, .05, vColor.g - vColor.r * .93), litter = smoothstep(.86, .5, shut + (g3 - .45) * .5), fine = 1. - smoothstep(140., 420., away); { vec3 broadB = texture2D(tGrass, vW.zx * .031).rgb / vec3(.0651, .0725, .0313); blade = mix(blade, broadB * mix(1., g2 * 2., .6), smoothstep(30., 130., away)); }
      turfC = mix(turfC, vColor.rgb * mix(vec3(1.), clamp(blade, .25, 2.6), .85) * (.55 + g3 * .75), fine * green); vec3 earthC = dirt * vec3(8., 9.2, 8.6) * (vColor.r + .06) * (.75 + .5 * g3);
      turfC = mix(turfC, earthC, fine * (1. - .5 * smoothstep(18., 85., away)) * max((1. - green) * .8, max(litter * .85, smoothstep(.6, .78, g3 + (g2 - .5) * .6) * .55)));`}
      turfC = mix(turfC, turfC * vec3(1.55, 1.02, .5), ssn[1] * .8); turfC = mix(turfC, turfC * vec3(.6, 1.12, .5), ssn[2] * .8);
      ${far ? 'float sand = 0.;' : `float sand = 1. - smoothstep(.9, 1.03, length((vW.xz - vec2(${Q.DUNES.x}., ${Q.DUNES.z}.)) / vec2(${Q.DUNES.rx}., ${Q.DUNES.rz}.)) + (g3 - .5) * .1); rock *= 1. - sand;`}
      diffuseColor.rgb = mix(mix(turfC, vec3(.9, .93, .98) * (.8 + .25 * g2), snow), mix(rockC, vec3(.86, .9, .97) * (.72 + .36 * hollow), snow * smoothstep(.34, .62, cliffN.y + (g2 - .5) * .2) * .95), rock);
      vec3 sandC = vec3(.47, .345, .2) * (.8 + .26 * g3 + .14 * g1) * (.86 + .14 * n0.y); diffuseColor.rgb = mix(diffuseColor.rgb, sandC, sand);
      float white = ssn[0] * smoothstep(.46, .72, n0.y + (g3 - .5) * .42 + (g1 - .5) * .22 * nearK) * mix(1., .62 * smoothstep(.35, .6, g3 + (g2 - .5) * .4), sand); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.66, .72, .82) * (.76 + .3 * g2), white);
      ${far ? 'diffuseColor.rgb *= 1. - .55 * max(vGul, 0.) + .16 * max(-vGul, 0.);' : 'diffuseColor.rgb *= texture2D(tOcc, uvm(vW.xz)).r;'}
      bumpH = g1 * .05 * nearK * (1. - rock); bumpH *= 1. - .7 * white; rocky = rock * (1. - .7 * white) * ${far ? '1.' : '(1. - .35 * smoothstep(200., 500., away))'};
      bumpH = mix(bumpH, (sin(dot(vW.xz, vec2(8.6, 2.9)) + g3 * 24. + g2 * 7.) * .011 + g1 * .006) * (1. - smoothstep(18., 80., away)) * (1. - white), sand);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, (viewMatrix * vec4(cliffN, 0.)).xyz, rocky));\n' + BUMP)
  }
  m.customProgramCacheKey = () => 'ground' + far; return m
}
/** Grime, grain and relief for anything man-made or solid, so no surface is a flat colour. */
export function shade(mat, kind = 'worn') {
  const k = { worn: [0.42, 0.55, 0.012], stone: [0.5, 0.75, 0.03], hide: [2.6, 0.34, 0.0035], rock: [0.32, 1.15, 0.16] }[kind]
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tRock: { value: schist } }); seasonUniform(s)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG, vGn;').replace('#include <begin_vertex>', `#include <begin_vertex>\n#ifdef USE_INSTANCING\nvG = position * length(instanceMatrix[0].xyz) + instanceMatrix[3].xyz * .37;\n#else\nvG = position;\n#endif\nvGn = normal;`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG, vGn; uniform sampler2D tRock; uniform float ssn[3]; float bumpH;')
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 gw = pow(abs(normalize(vGn)), vec3(4.)); gw /= gw.x + gw.y + gw.z; vec3 gp = vG * ${k[0].toFixed(3)};
        float gr = texture2D(tRock, gp.zy).r * gw.x + texture2D(tRock, gp.xz).r * gw.y + texture2D(tRock, gp.xy).r * gw.z; float gr2 = texture2D(tRock, (gp.xy + gp.zz) * .23).r;
        diffuseColor.rgb *= mix(1., .42 + gr * .8 + gr2 * .5, ${k[1].toFixed(2)}); ${kind === 'rock' ? 'float seam = texture2D(tRock, vec2(vG.y * 1.1 + gr2 * .4, vG.x * .06 + vG.z * .05)).r; diffuseColor.rgb *= .72 + .5 * seam; float lich = smoothstep(.52, .7, gr2 + gr * .3) * smoothstep(-.2, .5, vGn.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .42, .3), lich * .45); float mossy = smoothstep(.35, .8, normalize(vGn).y + (gr - .5) * .9) * smoothstep(.35, .6, gr2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .17, .05) * (.6 + gr), mossy * .75);' : ''} bumpH = gr * ${k[2].toFixed(4)};${kind === 'hide' ? '' : ' { float wh = ssn[0] * smoothstep(.5, .78, normalize(vGn).y + (gr - .5) * .45); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .87, .95), wh * .94); }'}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + BUMP)
  }
  mat.customProgramCacheKey = () => 'shade' + kind; return mat
}
/** Road surfaces: beyond the painted edge the tar gives way to trodden earth and gravel. */
let stones = null
export function verge(mat, tarred = true) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tTurf: { value: turf }, tRock: { value: schist }, tSoil: { value: photo.soil }, tAgg: { value: (stones ??= T.aggregate()) } }); rainUniforms(s)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG; uniform sampler2D tTurf, tRock, tSoil, tAgg; float bumpH, wetK, seal, polish;' + RAIN_GLSL).replace('#include <map_fragment>', `
      float a1 = texture2D(tRock, vG.xz * .21).r, a2 = texture2D(tTurf, vG.xz * .62).r, a3 = texture2D(tTurf, vG.zx * .055).r, off = abs(vMapUv.x - .5);
      float k = smoothstep(.478, .497, off + (a3 - .45) * .035 + (a1 - .4) * .012); vec4 tar = texture2D(map, vec2(clamp(vMapUv.x, .004, .996), vMapUv.y));
      seal = polish = 0.; float tarUp = 0.; ${tarred ? `{ float d = length(vFogV), nearT = 1. - smoothstep(5., 26., d), midT = 1. - smoothstep(20., 90., d), lum = dot(tar.rgb, vec3(.33)), paint = smoothstep(.16, .34, lum);
        vec3 ag = texture2D(tAgg, vG.xz * 1.55).rgb, ag2 = texture2D(tAgg, mat2(.8, -.6, .6, .8) * vG.xz * .47).rgb; float u = vMapUv.x, lane = min(abs(u - .28), abs(u - .72)), track = smoothstep(.075, .02, abs(lane - .09));
        polish = track * (1. - paint); float tone = mix(1., .66 + .52 * ag.g + .22 * ag.r, nearT) * mix(1., .84 + .3 * ag2.g, midT * .8); tar.rgb *= mix(tone, 1., paint * .75) * (1. - .1 * track) * (1. - .16 * smoothstep(.05, .0, lane) * (.4 + a3)); // grey stones in black binder, polished where wheels run, an oily stripe between
        tar.rgb *= vec3(1.09, 1.02, .93); tar.rgb = mix(tar.rgb, vec3(.205, .17, .13), smoothstep(.36, .47, off) * (.25 + .5 * a2) * (1. - paint)); // dust along the edges
        float crk = texture2D(tAgg, vG.xz * .17 + a3 * .02).b, tired = smoothstep(.5, .66, a3 + .28 * track * (a1 - .2)), line = smoothstep(.06, .012, crk) * tired * midT; tar.rgb *= 1. - .62 * line; // the plates it breaks into where it is tired
        float sn = texture2D(tAgg, vG.zx * .047 + 3.7).b, some = smoothstep(.36, .3, a3 + (texture2D(tTurf, vG.xz * .0071).r - .45) * .9), sealed = smoothstep(.0165, .007, sn + (a2 - .45) * .006) * some * (1. - paint); seal = sealed; tar.rgb = mix(tar.rgb, vec3(.018), sealed * .8); // old cracks poured full of bitumen
        tar.rgb = mix(tar.rgb, tar.rgb * (.45 + .75 * ag.r), paint * nearT * .6); tarUp = (ag.r * .0042 * (1. - .4 * polish) * nearT - line * .006) * (1. - sealed) * (1. - paint * .5); }` : ''}
      tar.rgb *= .84 + .36 * a3; vec3 grit = mix(texture2D(tSoil, vG.xz * .42).rgb, texture2D(tSoil, vG.zx * .13).rgb, .4) / vec3(.0729, .0434, .0315); vec3 earth = vec3(.15, .122, .09) * (.5 + a1 * .5 + a2 * .4) * mix(vec3(1.), clamp(grit, .3, 2.6), .7); diffuseColor.rgb *= mix(tar.rgb, earth, k); bumpH = tarUp * (1. - k) + mix(a2 * .004, a1 * .035 + a2 * .03, k) * (1. - smoothstep(15., 70., length(vFogV)));
      { float w = rnAt(vG.xz), film = smoothstep(.36, .6, a3 + (a2 - .45) * .25) * (1. - k); wetK = w * (.55 + .45 * film); diffuseColor.rgb *= 1. - .5 * w; bumpH *= 1. - .8 * w * film; if (w > .01) bumpH += rnRings(vG.xz) * .0012 * w * (1. - smoothstep(8., 26., length(vFogV)));
        float lying = ssn[0] * max(k * smoothstep(.2, .42, a3 + a2 * .3), smoothstep(.37, .47, off + (a3 - .45) * .3 + (a2 - .45) * .06) * .9 + .22 * smoothstep(.5, .7, a3 + (a2 - .5) * .5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .575, .69) * (.8 + .34 * a2), clamp(lying, 0., .95)); wetK *= 1. - clamp(lying, 0., 1.); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor - .14 * polish, .62, seal); roughnessFactor = mix(roughnessFactor, .1, wetK);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + BUMP)
  }
  mat.customProgramCacheKey = () => 'verge' + tarred; return mat
}
/** Foliage: both sides lit alike, moving with the wind, thinning out of the way when it would block the view.
 *  type - ever: conifers. leaf: turns and falls. aspen: the same, from a photo taken in autumn. shrub: rusts. atlas: any of them, told apart by vK */
function foliage(o, sway, extra, type = 'ever') {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: true, vertexColors: true, ...o }), px = o.map?.image?.width ?? 512
  m.onBeforeCompile = (s) => {
    link(s); s.uniforms.wt = { value: air.time }; seasonUniform(s)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float wt[1]; varying float vUp, vId; ${type === 'atlas' ? 'varying float vK;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvUp = normal.y; vId = 0.; ${type === 'atlas' ? 'vK = kind;' : ''}
      #ifdef USE_INSTANCING
      vId = fract(sin(dot(floor(instanceMatrix[3].xz), vec2(12.99, 78.23))) * 437.5);
      { vec3 o = instanceMatrix[3].xyz; float g = sin(wt[0] * .55 + o.x * .035 + o.z * .028) * .5 + .7, r = length(position.xz), hgt = position.y;
        transformed.xz += ${sway.toFixed(3)} * g * hgt * hgt * .01 * vec2(sin(wt[0] * 1.1 + o.x), cos(wt[0] * .9 + o.z));
        transformed += ${(sway * 0.42).toFixed(3)} * g * min(r, 3.) * vec3(sin(wt[0] * 2.3 + position.z * 2.1 + hgt * 1.3), sin(wt[0] * 2.7 + r * 1.3 + hgt * 1.9 + o.x * 2.), sin(wt[0] * 2.1 + position.x * 2.3 + hgt)); }
      #endif`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float ssn[3]; varying float vUp, vId; ${type === 'atlas' ? 'varying float vK;' : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 dx = dFdx(vMapUv * ${px}.), dy = dFdy(vMapUv * ${px}.); diffuseColor.a *= 1. + .3 * max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)))); } // far sprigs keep their body
      #ifdef USE_FOG
      { float near = length(vFogV); if (near < 5.5 && near < 1.6 + 3.9 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))))) discard; }
      #endif`)
      .replace('#include <color_fragment>', `${type === 'aspen' ? 'vec3 fall = diffuseColor.rgb; diffuseColor.rgb = mix(vec3(.3, .52, .11) * dot(fall, vec3(.3, .6, .1)), fall * vec3(1.15, 1., .8), ssn[1]);' : ''}\n#include <color_fragment>
      { float leafy = ${{ ever: '0.', leaf: '1.', aspen: '1.', shrub: '0.', atlas: 'step(2.5, vK)' }[type]}, lum = dot(diffuseColor.rgb, vec3(.3, .6, .1)), bit = fract(sin(dot(floor(vMapUv * 23.), vec2(41.3, 289.1)) + vId * 9.) * 4375.5);
        if (leafy * ssn[0] * .86 > bit) discard;
        diffuseColor.rgb *= mix(vec3(.86, .98, 1.06), vec3(1.16, 1.02, .78), vId); // no two trees quite the same green
        vec3 gold = mix(vec3(1.35, .78, .1), vec3(1.25, .36, .07), smoothstep(.35, .9, vId)) * (.05 + lum * 1.9);
        ${type === 'aspen' ? '' : 'diffuseColor.rgb = mix(diffuseColor.rgb, gold, ssn[1] * leafy * .92);'} ${type === 'shrub' ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.1, .5, .16) * (.05 + lum * 1.5), ssn[1] * .7);' : ''} diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.78, 1.12, .7), ssn[2] * .7);
        float load = ssn[0] * (1. - leafy * .6) * smoothstep(.0, .75, vUp) * smoothstep(.12, .75, bit * .45 + clamp(lum * 5., 0., .75)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .84, .93) * (.5 + clamp(lum * 4., 0., .55)), load * .85); }`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      // sunlight glowing through leaves when you look towards the sun
      .replace('#include <opaque_fragment>', '#ifdef USE_FOG\noutgoingLight += diffuseColor.rgb * hzCol * pow(max(dot(normalize(vFogV), hzDir), 0.), 3.) * .7 * hzCloud(vFogV);\n#endif\n#include <opaque_fragment>')
    extra?.(s)
  }
  m.customProgramCacheKey = () => 'foliage' + type + px + sway + (extra ? extra.name : ''); return m
}
/** Soft-edged leaves use alpha for coverage only; it must never reach the canvas, or the page shows through. */
const keepAlpha = (m) => Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })
/** Photographed bark, mossy at the foot, snow along the tops of limbs. */
function barkMat(map) {
  const m = new THREE.MeshLambertMaterial({ map, normalMap: photo['bark-n'], normalScale: new THREE.Vector2(1.5, 1.5) })
  m.onBeforeCompile = (s) => { seasonUniform(s)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG, vGn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position; vGn = normal;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG, vGn; uniform float ssn[3];').replace('#include <color_fragment>', `#include <color_fragment>
      { float lum = dot(diffuseColor.rgb, vec3(.33)), moss = (1. - smoothstep(.1, 1.5, vG.y + lum * 2.)) * smoothstep(-.4, .7, vGn.x + .3); diffuseColor.rgb *= .5 + .5 * smoothstep(-.2, 1.3, vG.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.14, .19, .05) * (.5 + lum * 2.5), moss * .6 * (1. - ssn[0]));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .78, .88), ssn[0] * smoothstep(.35, .8, vGn.y + lum * .4)); }`) }
  m.customProgramCacheKey = () => 'bark'; return m
}

/** Cuts one big mesh into tiles that share its vertices, so tiles outside the camera's view cost nothing. */
function tiles(g, mat, keyOf, dress = () => {}) {
  const I = g.index.array, V = g.attributes.position.array, heap = new Map(), out = []
  for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, k = keyOf(V[a], V[a + 2]); (heap.get(k) ?? heap.set(k, []).get(k)).push(I[i], I[i + 1], I[i + 2]) }
  for (const l of heap.values()) {
    const t = new THREE.BufferGeometry(), b = new THREE.Box3(), v = new THREE.Vector3(); for (const k in g.attributes) t.setAttribute(k, g.attributes[k]); t.setIndex(new THREE.BufferAttribute(new Uint32Array(l), 1))
    for (const i of l) b.expandByPoint(v.fromArray(V, i * 3)); t.boundingBox = b; t.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); const m = new THREE.Mesh(t, mat); dress(m); out.push(m)
  }
  return out
}

export function buildScenery(R, physics, scene, renderer, { quality = 1 } = {}) {
  const rand = rngLong(77), M = new THREE.Matrix4(), E = new THREE.Euler(), Qn = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), tint = new THREE.Color(), c = new THREE.Color()
  turf = T.turf(); schist = T.schist(); crag = T.crag()
  const { pos, idx } = buildHeights()

  // ---------- painted maps: where grass grows, and where trees and walls keep the ground dark ----------
  const PX = 2, cw = A.w * PX, ch = A.d * PX, paper = (fill) => { const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const g = cv.getContext('2d'); g.fillStyle = fill; g.fillRect(0, 0, cw, ch); g.setTransform(PX, 0, 0, PX, -A.x0 * PX, -A.z0 * PX); g.lineCap = g.lineJoin = 'round'; return g }
  const mask = paper('#fff'), occ = paper('#fff'), stroke = (g, pts, w, color, close) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); pts.forEach((p) => g.lineTo(p.x, p.z)); if (close) g.closePath(); g.stroke() }
  const river = []; for (let x = A.x0 - 20; x <= -A.x0 + 20; x += 6) river.push({ x, z: Q.riverZ(x) })
  mask.filter = 'blur(2px)'; stroke(mask, river, 33, '#000'); { const p = []; for (let z = -72; z < 285; z += 4) p.push({ x: Q.gorgeX(z), z }); stroke(mask, p, 7, '#000') }
  for (const t of Q.TRAILS) { stroke(mask, t.pts, 4.6, '#444'); stroke(mask, t.pts, 1.1, '#aaa') }
  stroke(mask, Q.line, 11.6, '#000', true); stroke(mask, Q.CIRCUIT.line, 17.5, '#000', true); for (const k of Q.SPURS) stroke(mask, [{ x: k.x, z: k.z }, { x: k.x + k.dx * k.L, z: k.z + k.dz * k.L }], 9, '#000'); mask.filter = 'none'
  mask.fillStyle = '#000'; mask.beginPath(); for (let a = 0; a < 6.28; a += 0.1) mask.lineTo(Q.LAKE.x + Math.cos(a) * Q.LAKE.rx * 1.06, Q.LAKE.z + Math.sin(a) * Q.LAKE.rz * 1.06); mask.fill()
  const blob = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), q = g.createRadialGradient(32, 32, 2, 32, 32, 32); q.addColorStop(0, 'rgba(0,0,0,.5)'); q.addColorStop(0.55, 'rgba(0,0,0,.24)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return cv })()
  const darken = (x, z, r) => occ.drawImage(blob, x - r, z - r, r * 2, r * 2)
  /** Clear grass and darken the ground under something that stands there. */
  const mark = (x, z, r, grassR = r * 0.7) => { darken(x, z, r); mask.fillStyle = '#000'; mask.beginPath(); mask.arc(x, z, grassR, 0, 7); mask.fill() }

  // ---------- terrain ----------
  {
    const color = new Float32Array(NX * NZ * 3), tex = new Uint8Array(NX * NZ * 4)
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const n = j * NX + i, x = pos[n * 3], z = pos[n * 3 + 2], h = H[n], slope = slopeAt(x, z), m = noise(x / 34, z / 34), f = noise(x / 11 + 50, z / 11), dRiver = Math.abs(Q.riverZ(x) - z)
      c.copy(GRASS[0]).lerp(GRASS[1], clamp(0.45 + m)).lerp(GRASS[2], clamp(f)).lerp(FOREST, 0.5 * clamp(0.2 + fbm(x / 75 + 20, z / 75, 3) * 1.9))
      const lush = smooth(60, 24, dRiver); c.lerp(col('#5f7a35'), 0.4 * lush)
      const t = Q.terrace(x, z); if (t > 0.3 && slope < 0.55) c.lerp(FIELD[Math.abs(Math.floor(h / 2.6)) % 4], t * 0.85)
      c.lerp(SOIL, 0.8 * smooth(0.42, 0.75, slope + f * 0.14) + 0.25 * smooth(0.35, 0.7, noise(x / 17 + 9, z / 17)))
      const lp = Q.CIRCUIT.nearest(x, z, 24); if (lp) c.lerp(MUD, 0.75 * (1 - smooth(8, 15, lp.d)))
      const r = Q.nearest(x, z, 22); if (r) c.lerp(MUD, 0.7 * (1 - smooth(6.5, 12, r.d)))
      const tr = Q.trail(x, z); if (tr) c.lerp(MUD, 0.9 * (1 - smooth(1.6, 3.6, tr.d + f * 0.6)))
      if (dRiver < 28) c.lerp(ROCK[1], 0.85 * (1 - smooth(14, 27, dRiver + f * 4))); const k = Q.inLake(x, z); if (k < 1.35) c.lerp(ROCK[0], 0.75 * (1 - smooth(0.95, 1.3, k)))
      const sand = Q.inDunes(x, z); c.lerp(SAND, sand)
      const snow = smooth(158, 190, h + m * 16) * (1 - smooth(1.1, 1.7, slope)) + 0.7 * smooth(0.45, 0.7, noise(x / 19, z / 15 + 7)) * smooth(136, 146, h) * (z < -285 ? 1 : 0); c.lerp(SNOW, clamp(snow))
      // sky visibility: hollows and the feet of cliffs are darker
      let hid = 0; for (let a = 0; a < 8; a++) { const X = Math.cos(a * 0.785), Z = Math.sin(a * 0.785); let e = 0; for (const d of [6, 15, 36]) e = Math.max(e, (heightAt(x + X * d, z + Z * d) - h) / d); hid += e / Math.hypot(1, e) } const ao = clamp(1.04 - hid / 8 * 0.95, 0.4, 1)
      color.set([c.r * ao, c.g * ao, c.b * ao], n * 3); const grow = (1 - smooth(0.5, 0.8, slope)) * (1 - smooth(150, 172, h + m * 8)) * (1 - clamp(snow * 2)) * clamp(0.62 + 0.75 * noise(x / 13 + 3, z / 13) + 0.4 * lush) * (1 - smooth(0.02, 0.4, sand))
      tex.set([c.r * 255 * ao, c.g * 255 * ao, c.b * 255 * ao, grow * 255], n * 4)
    }
    colTex = new THREE.DataTexture(tex, NX, NZ, THREE.RGBAFormat); colTex.magFilter = colTex.minFilter = THREE.LinearFilter; colTex.needsUpdate = true
    heightTex = new THREE.DataTexture(H, NX, NZ, THREE.RedFormat, THREE.FloatType); heightTex.needsUpdate = true
    maskTex = new THREE.CanvasTexture(mask.canvas); occTex = new THREE.CanvasTexture(occ.canvas); for (const t of [maskTex, occTex]) { t.flipY = false; t.anisotropy = 4 }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(color, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals()
    scene.add(...tiles(g, ground(false), (x, z) => Math.floor((x - A.x0) / 84) + ',' + Math.floor((z - A.z0) / 84), (m) => { m.receiveShadow = true }))
    physics.createCollider(R.ColliderDesc.trimesh(pos, idx, R.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(0.5))
    for (const [x, z, hx, hz] of [[A.x0 + 6, 50, 1, 500], [-A.x0 - 6, 50, 1, 500], [0, A.z0 + 6, 500, 1], [0, A.z0 + A.d - 6, 500, 1]]) physics.createCollider(R.ColliderDesc.cuboid(hx, 400, hz).setTranslation(x, 100, z).setFriction(0))
  }

  // ---------- far ranges, one behind another ----------
  const woods = (x, z) => fbm(x / 130, z / 130, 3)
  const RINGS = 110, SEGS = 640, farY = new Float32Array((RINGS + 1) * (SEGS + 1)), CX = 0, CZ = 50
  const farHeight = (x, z) => { const a = (Math.atan2(z - CZ, x - CX) + 6.28319) % 6.28319, r = Math.hypot(x - CX, z - CZ), j = clamp(Math.pow(Math.max(0, r - 385) / 4400, 1 / 1.5) * RINGS, 0, RINGS - 0.01), i = clamp((a / 6.28319) * SEGS, 0, SEGS - 0.01), j0 = Math.floor(j), i0 = Math.floor(i), Y = (q, k) => farY[q * (SEGS + 1) + k]; return lerp(lerp(Y(j0, i0), Y(j0, i0 + 1), i - i0), lerp(Y(j0 + 1, i0), Y(j0 + 1, i0 + 1), i - i0), j - j0) }
  {
    const p = [], color = [], gul = [], id = [], w = SEGS + 1
    for (let j = 0; j <= RINGS; j++) for (let i = 0; i <= SEGS; i++) {
      const a = (i / SEGS) * 6.28319, r = 385 + Math.pow(j / RINGS, 1.5) * 4400, x = CX + Math.cos(a) * r, z = CZ + Math.sin(a) * r
      const valley = Math.abs(z - 288 - 170 * Math.sin(x / 760)), side = smooth(80, 850, valley), up = smooth(600, 2100, r), far = smooth(2300, 3800, r)
      const wx = x + 90 * noise(x / 400, z / 400), wz = z + 90 * noise(x / 400 + 9, z / 400), peak = ridged(wx / 1450 + 3.1, wz / 1450 + 7.7, 7), near = Q.wild(clamp(x, -880, 880), clamp(z, -880, 880))
      let h = lerp(Math.min(near, 300), 40 + 220 * side, smooth(420, 1000, r)) + up * side * (peak * 2350 - 380) + far * (ridged(x / 900 + 40, z / 900, 5) * 950) + side * smooth(420, 800, r) * (fbm(x / 210, z / 210, 5) * 95 + ridged(x / 330, z / 330, 4) * 90)
      if (r < 450) h -= 18 * (1 - smooth(405, 450, r)); if (Math.abs(x) < -A.x0 - 16 && z > A.z0 + 16 && z < A.z0 + A.d - 16) h = Math.min(h, near - 16); // stay under the close terrain
      h = Math.max(h, 0); farY[j * w + i] = h; p.push(x, h, z)
      if (j < RINGS && i < SEGS) { const k = j * w + i; id.push(k, k + 1, k + w, k + 1, k + w + 1, k + w) }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals()
    const N = g.attributes.normal; if (N.getY(5) < 0) { for (let i = 0; i < id.length; i += 3) [id[i], id[i + 1]] = [id[i + 1], id[i]]; g.setIndex(id); g.computeVertexNormals() }
    const dip = (i, k) => { const j = Math.floor(i / w), q = i % w, Y = (a, b) => farY[clamp(a, 0, RINGS) * w + ((b % SEGS) + SEGS) % SEGS]; return (Y(j - k, q) + Y(j + k, q) + Y(j, q - k) + Y(j, q + k)) / 4 - Y(j, q) } // how deep in a gully
    for (let i = 0; i < N.count; i++) { const x = p[i * 3], h = p[i * 3 + 1], z = p[i * 3 + 2], ny = g.attributes.normal.getY(i), n = noise(x / 90, z / 90) * 60 + noise(x / 330, z / 330) * 100, r = Math.hypot(x - CX, z - CZ), gully = clamp(dip(i, 2) / (r * 0.035) + dip(i, 5) / (r * 0.12), -1, 1), wood = smooth(-0.06, 0.12, woods(x, z)) * (1 - smooth(300, 450, h + n * 0.5))
      c.copy(col('#4a5a33')).lerp(GRASS[1], 0.55 * clamp(noise(x / 160, z / 160) + 0.25)).lerp(col('#26341f'), wood * 0.8).lerp(ROCK[0], smooth(330, 520, h + n)).lerp(SNOW, smooth(560, 760, h + n + (ny - 0.6) * 260)); color.push(c.r, c.g, c.b); gul.push(gully) }
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3)); g.setAttribute('gully', new THREE.Float32BufferAttribute(gul, 1)); scene.add(...tiles(g, ground(true), (x, z) => Math.floor(((Math.atan2(z - CZ, x - CX) + 6.28319) % 6.28319) / 6.28319 * 24)))
  }

  // ---------- trees ----------
  const mats = {}, barkOf = (n) => (mats[n] ??= barkMat(photo[n])), bark = barkOf('bark')
  const KINDS = SPECIES.map((k) => { const near = k.make(true), far = k.make(false); return { ...k, near, far, mat: foliage({ map: photo[k.leaf], color: k.tint }, k.sway, null, k.type ?? 'ever'), wood: barkOf(k.bark) } }), COLS = KINDS.length
  // Thousands of trunks and boulders, but only the few near the car need to be solid at any moment.
  const CELL = 24, cells = new Map(), solidAt = new Map(), cellOf = (v) => Math.floor(v / CELL); let hereX = 1e6, hereZ = 1e6
  const firm = (x, z, desc) => { const k = cellOf(x) + ',' + cellOf(z); (cells.get(k) ?? cells.set(k, []).get(k)).push(desc) }
  function solidNear(x, z) {
    const cx = cellOf(x), cz = cellOf(z); if (cx === hereX && cz === hereZ) return; hereX = cx; hereZ = cz
    for (const [k, l] of solidAt) { const [a, b] = k.split(','); if (Math.abs(a - cx) > 3 || Math.abs(b - cz) > 3) { for (const c of l) physics.removeCollider(c, false); solidAt.delete(k) } }
    for (let a = cx - 2; a <= cx + 2; a++) for (let b = cz - 2; b <= cz + 2; b++) { const k = a + ',' + b, l = cells.get(k); if (l && !solidAt.has(k)) solidAt.set(k, l.map((d) => physics.createCollider(d))) }
  }
  const items = KINDS.map(() => []), addTree = (k, x, z, s, v = 0.75 + rand() * 0.42) => { const y = heightAt(x, z) - 0.25; items[k].push({ x, y, z, s, a: rand() * 6.28, v, k, t: rand() * 0.07 }); darken(x, z, (k === 3 ? 4.4 : k === 4 ? 1.9 : 3.3) * s); firm(x, z, R.ColliderDesc.capsule(2.6 * s, KINDS[k].r * s).setTranslation(x, y + 2.6 * s, z).setFriction(0)) }
  let count = 0; const roadside = []
  for (let i = 0; i < 40000 && count < 4600; i++) {
    const x = A.x0 + 12 + rand() * (A.w - 24), z = A.z0 + 12 + rand() * (A.d - 24), dr = Math.abs(Q.riverZ(x) - z)
    if (fbm(x / 75 + 20, z / 75, 3) + 0.2 < rand() * 0.75 || Q.terrace(x, z) > 0.1 || Q.onLoop(x, z, 13) || Q.spur(x, z, 5) || dr < 27 || (Math.abs(x - Q.gorgeX(z)) < 9 && z > -130) || Q.inLake(x, z) < 1.5 || Q.inDunes(x, z) > 0.01) continue
    if (Math.hypot((x - Q.MEADOW.x) / 105, (z - Q.MEADOW.z) / 44) < 1 && rand() < 0.93) continue
    const r = Q.nearest(x, z, 40), t = Q.trail(x, z); if ((r && r.d < 11 + rand() * 7) || (t && t.d < 4.2)) continue
    const y = heightAt(x, z); if (y > 182 || slopeAt(x, z) > 0.85) continue
    if (r && r.d < 34) { if (roadside.some((o) => Math.hypot(o[0] - x, o[1] - z) < 4.2)) continue; roadside.push([x, z]) } // always room for a car between trunks
    // Kinds keep company: oaks and poplars by the river and villages, blue pine on drier spurs, deodar in the middle, fir towards the top
    const u = rand(), low = y < 55 || dr < 70, stand = noise(x / 48 + 70, z / 48) * 0.5 + (u - 0.5) * 0.75, k = low && u < 0.34 ? (stand < -0.16 ? 4 : 3) : y > 118 && stand > -0.1 ? 2 : stand > 0.16 ? 1 : stand < -0.36 ? 2 : 0
    addTree(k, x, z, (0.6 + rand() ** 1.7 * 1.5) * (k === 3 ? 0.78 : k === 4 ? 0.95 : 1) * (y > 150 ? 0.7 : 1)); count++
  }
  // orchards beside the villages
  for (const [ox, oz, a, nx, nz] of [[-118, 122, 0.1, 6, 3], [152, 128, 0, 5, 3], [44, 246, 0.2, 5, 2]]) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const u = (i - nx / 2) * 5.2, v = (j - nz / 2) * 5.2, x = ox + u * Math.cos(a) - v * Math.sin(a), z = oz + u * Math.sin(a) + v * Math.cos(a); if ((Q.nearest(x, z, 20)?.d ?? 99) > 11 && (Q.trail(x, z)?.d ?? 9) > 3) addTree(3, x, z, 0.44 + rand() * 0.08, 1.02) }

  // Stand-ins for distance: each kind photographed once into an atlas
  const shot = new THREE.WebGLRenderTarget(COLS * 384, 768, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace })
  { const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-3.4, 3.4, 11.2, -0.3, 0.1, 60); cam.position.set(0, 0, 30); s.add(new THREE.HemisphereLight('#fff', '#a0a08c', 2.9)); const d = new THREE.DirectionalLight('#fff', 1); d.position.set(-1, 1.4, 1); s.add(d)
    const old = renderer.getClearColor(new THREE.Color()).clone(), al = renderer.getClearAlpha(), tm = renderer.toneMapping, ac = renderer.autoClear; renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor('#46543a', 0); renderer.setRenderTarget(shot); renderer.clear(); renderer.autoClear = false
    KINDS.forEach((k, i) => { const a = new THREE.Mesh(k.near.crown, k.mat), b = new THREE.Mesh(k.near.trunk, k.wood); s.add(a, b); shot.viewport.set(i * 384, 0, 384, 768); renderer.setRenderTarget(shot); renderer.render(s, cam); s.remove(a, b) }); renderer.autoClear = ac; renderer.setRenderTarget(null); renderer.setClearColor(old, al); renderer.toneMapping = tm; KINDS.forEach((k) => keepAlpha(k.mat)) }
  {
    const flat = mergeGeometries([0, 1].map((k) => new THREE.PlaneGeometry(6.8, 11.5).translate(0, 5.45, 0).rotateY(k * 1.57))); { const n = flat.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0) }
    const list = items.flat(), inner = list.length
    for (let i = 0; i < 90000 && list.length < inner + (quality < 0.6 ? 5200 : 13000); i++) { const a = rand() * 6.28, r = 425 + rand() ** 1.3 * 900, x = CX + Math.cos(a) * r, z = CZ + Math.sin(a) * r; if ((Math.abs(x) < 424 && z > A.z0 - 4 && z < A.z0 + A.d + 4) || Math.abs(z - Q.riverZ(x)) < 45 || woods(x, z) < rand() * 0.16 - 0.05) continue; const y = farHeight(x, z); if (y > 380 + rand() * 70 || Math.abs(farHeight(x + 9, z) - y) + Math.abs(farHeight(x, z + 9) - y) > 13) continue; list.push({ x, y: y - 2, z, s: 1.1 + rand() * 1.5, a: rand() * 6, v: 0.6 + rand() * 0.35, k: rand() < 0.6 ? 0 : 2, t: 0 }) }
    const far = keepAlpha(foliage({ map: shot.texture, vertexColors: false, alphaTest: 0.36, color: '#e6ecdf' }, 0.02, function atlas(s) { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kind; uniform vec2 treeAt; uniform float treeR;').replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv.x = (vMapUv.x + kind) / ${COLS}.;`).replace('#include <project_vertex>', 'if (distance(instanceMatrix[3].xz, treeAt) < treeR) transformed = vec3(0.);\n#include <project_vertex>') }, 'atlas')), heap = new Map(); for (const t of list) { const k = Math.floor(t.x / 150) + ',' + Math.floor(t.z / 150); (heap.get(k) ?? heap.set(k, []).get(k)).push(t) }
    for (const l of heap.values()) { const g = flat.clone(), m = new THREE.InstancedMesh(g, far, l.length), kind = new Float32Array(l.length); l.forEach((t, i) => { kind[i] = t.k; m.setMatrixAt(i, M.compose(P.set(t.x, t.y, t.z), Qn.setFromEuler(E.set(0, t.a, 0)), S.setScalar(t.s))); m.setColorAt(i, tint.setRGB(t.v, t.v, t.v * 0.95)) }); g.setAttribute('kind', new THREE.InstancedBufferAttribute(kind, 1)); m.computeBoundingSphere(); scene.add(m) }
  }

  // ---------- things drawn in full only near you ----------
  const scatters = []
  /** o.from: leave the middle empty, where a finer version is drawn. */
  function scatter(list, meshes, reach, cap, o = {}) {
    const ms = meshes.map(([g, mat, shadow = true]) => { const m = new THREE.InstancedMesh(g, mat, cap); m.castShadow = shadow; m.receiveShadow = !o.leafy; m.frustumCulled = false; m.count = 0; m.setColorAt(0, tint.set('#fff')); scene.add(m); return m })
    if (!list.packed) { // every plant's matrix worked out once, and filed by the patch of ground it stands on
      list.packed = new Map(); for (const i of list) { i.m = new Float32Array(16); M.compose(P.set(i.x, i.y, i.z), Qn.setFromEuler(E.set(i.t ? Math.sin(i.a * 7) * i.t : 0, i.a, i.t ? Math.cos(i.a * 5) * i.t : 0)), S.setScalar(i.s)).toArray(i.m); const k = Math.floor(i.x / 20) + ',' + Math.floor(i.z / 20), c = list.packed.get(k) ?? list.packed.set(k, { x: Math.floor(i.x / 20) * 20 + 10, z: Math.floor(i.z / 20) * 20 + 10, y0: 1e9, y1: -1e9, l: [] }).get(k); c.l.push(i); c.y0 = Math.min(c.y0, i.y); c.y1 = Math.max(c.y1, i.y) }
      list.packed = [...list.packed.values()]
    }
    scatters.push({ list, ms, reach, cap, tree: o.tree, bush: o.bush, from: o.from ?? 0, tall: o.tall ?? 1.4, casts: ms.some((m) => m.castShadow) })
  }
  const FINE = quality < 0.6 ? 24 : 42
  KINDS.forEach((k, i) => { scatter(items[i], [[k.near.crown, k.mat], [k.near.trunk, k.wood]], FINE, 140, { leafy: true, tall: 9 }); scatter(items[i], [[k.far.crown, k.mat, false], [k.far.trunk, k.wood, false]], 120, 420, { tree: true, leafy: true, from: FINE, tall: 9 }) })
  const open = (x, z, pad) => { const r = Q.nearest(x, z, 20), t = Q.trail(x, z); return !(Q.onLoop(x, z, pad + 7) || Q.spur(x, z, pad + 3) || (r && r.d < pad + 5) || (t && t.d < pad + 2) || Math.abs(Q.riverZ(x) - z) < 15 || Q.inLake(x, z) < 1.12 || Q.inDunes(x, z) > 0.12) }
  const spread = (n, f) => { const l = []; for (let i = 0; i < n * 6 && l.length < n; i++) { const x = A.x0 + 12 + rand() * (A.w - 24), z = A.z0 + 12 + rand() * (A.d - 24), s = f(x, z); if (s) l.push({ x, z, y: heightAt(x, z) - 0.08, s, a: rand() * 6.28, v: 0.72 + rand() * 0.45, t: 0 }) } return l }
  const along = (n, lo, hi, size) => { const l = []; for (let i = 0; i < n; i++) { const s = rand() * Q.N, p = Q.at(s, (rand() < 0.5 ? -1 : 1) * (lo + rand() ** 1.7 * (hi - lo))); if (Q.onBridge(s) || Math.abs(s - Q.NALA) < 9 || !open(p.x, p.z, 0.6)) continue; l.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z) - 0.05, s: size * (0.6 + rand() * 0.8), a: rand() * 6.28, v: 0.72 + rand() * 0.45, t: 0 }) } return l }
  const damp = (x, z) => fbm(x / 28 + 60, z / 28, 3)
  const wooded = (x, z) => fbm(x / 75 + 20, z / 75, 3)
  const oakS = foliage({ map: photo.oak, color: '#8f9c70' }, 0.1, null, 'shrub'), ashS = foliage({ map: photo.ash, color: '#a5b588' }, 0.12, null, 'shrub'), fernM = foliage({ map: photo.ash, color: '#9ebd76' }, 0.1, null, 'shrub')
  for (const m of [oakS, ashS, fernM]) keepAlpha(m)
  const bushy = (x, z) => open(x, z, 1.2) && slopeAt(x, z) < 0.95 && heightAt(x, z) < 168 && Q.terrace(x, z) < 0.2, size = () => 0.4 + rand() ** 1.8 * 1.25
  const bushes = [[[...spread(3600, (x, z) => bushy(x, z) && damp(x, z) > 0.03 && size()), ...along(420, 6.6, 17, 0.7)], shrub(3), oakS], [[...spread(3400, (x, z) => bushy(x, z) && damp(x + 90, z - 40) > 0.05 && size()), ...along(420, 6.6, 17, 0.7)], shrub(8, { stems: 14, height: 1.6, width: 1.1, size: 0.95 }), ashS]]
  for (const [l, g, m] of bushes) scatter(l, [[g, m]], 100, 700, { leafy: true, bush: true })
  { // beyond that, bushes are stand-ins too, so no hillside goes bare
    const sheet = new THREE.WebGLRenderTarget(512, 256, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace }), W = 1.5, TOP = 2.2, s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-W, W, TOP, -0.15, 0.1, 60); cam.position.set(0, 0.9, 30); cam.top -= 0.9; cam.bottom -= 0.9; cam.updateProjectionMatrix()
    s.add(new THREE.HemisphereLight('#fff', '#8c8c78', 2.7)); { const d = new THREE.DirectionalLight('#fff', 1); d.position.set(-1, 1.6, 1); s.add(d) }
    const old = renderer.getClearColor(new THREE.Color()).clone(), al = renderer.getClearAlpha(), tm = renderer.toneMapping, ac = renderer.autoClear; renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor('#3a4a2c', 0); renderer.setRenderTarget(sheet); renderer.clear(); renderer.autoClear = false
    bushes.forEach(([, g, m], i) => { const a = new THREE.Mesh(g, m); s.add(a); sheet.viewport.set(i * 256, 0, 256, 256); renderer.setRenderTarget(sheet); renderer.render(s, cam); s.remove(a) }); renderer.autoClear = ac; renderer.setRenderTarget(null); renderer.setClearColor(old, al); renderer.toneMapping = tm
    const mat = keepAlpha(foliage({ map: sheet.texture, vertexColors: false, alphaTest: 0.34, color: '#dfe6d2' }, 0.02, function bush(q) { q.uniforms.bushR = uniforms.bushR; q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 treeAt; uniform float bushR;').replace('#include <project_vertex>', 'if (distance(instanceMatrix[3].xz, treeAt) < bushR) transformed = vec3(0.);\n#include <project_vertex>') }, 'shrub'))
    bushes.forEach(([l], i) => {
      const flat = mergeGeometries([0, 1].map((k) => new THREE.PlaneGeometry(W * 2, TOP + 0.15).translate(0, TOP / 2 - 0.075, 0).rotateY(k * 1.57))), n = flat.attributes.normal, u = flat.attributes.uv, heap = new Map(); for (let j = 0; j < n.count; j++) { n.setXYZ(j, 0, 1, 0); u.setX(j, (u.getX(j) * 0.98 + 0.01 + i) / 2) }
      for (const t of l) { const k = Math.floor(t.x / 160) + ',' + Math.floor(t.z / 160); (heap.get(k) ?? heap.set(k, []).get(k)).push(t) }
      for (const c of heap.values()) { const m = new THREE.InstancedMesh(flat, mat, c.length); c.forEach((t, j) => { m.setMatrixAt(j, M.compose(P.set(t.x, t.y, t.z), Qn.setFromEuler(E.set(0, t.a, 0)), S.setScalar(t.s))); m.setColorAt(j, tint.setRGB(t.v, t.v, t.v * 0.95)) }); m.computeBoundingSphere(); scene.add(m) } })
  }
  scatter(spread(5200, (x, z) => bushy(x, z) && wooded(x, z) + 0.25 * damp(x, z) > 0.04 && 0.55 + rand() * 0.75), [[fern(5), fernM, false]], 46, 900, { leafy: true })
  const rockGeo = (seed, sy) => { const g = mergeVertices(new THREE.IcosahedronGeometry(1, 3).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.72 + 0.42 * ridged(x * 0.8 + seed, y * 0.8 + z * 0.9, 3) + 0.12 * noise(x * 2.3 + z * 1.7 + seed, y * 2.3); p.setXYZ(i, x * k * 1.2, Math.max(-0.5, y * k * sy), z * k) } g.computeVertexNormals(); return g }
  const rockMat = shade(new THREE.MeshLambertMaterial({ color: '#b3a998' }), 'rock'), stones = (l, solid = 0.75) => { for (const r of l) { r.t = 0.35; if (r.s > solid) { firm(r.x, r.z, R.ColliderDesc.ball(r.s * 0.74).setTranslation(r.x, r.y - r.s * 0.06, r.z).setFriction(0)); darken(r.x, r.z, r.s * 2) } } return l }
  const shingle = []; for (let i = 0; i < 1700; i++) { const x = (rand() - 0.5) * 824, d = 6 + rand() ** 0.7 * 17, z = Q.riverZ(x) + (rand() < 0.5 ? -1 : 1) * d; if ((Q.trail(x, z)?.d ?? 9) < 3.2) continue; shingle.push({ x, z, y: heightAt(x, z), s: 0.14 + rand() ** 4 * (d < 9 ? 1.1 : 2.3), a: rand() * 6.28, v: 0.75 + rand() * 0.4 }) }
  for (let i = 0; i < 260; i++) { const a = rand() * 6.28, k = 1 + rand() * 0.25, x = Q.LAKE.x + Math.cos(a) * Q.LAKE.rx * k, z = Q.LAKE.z + Math.sin(a) * Q.LAKE.rz * k; if ((Q.trail(x, z)?.d ?? 9) > 3) shingle.push({ x, z, y: heightAt(x, z), s: 0.12 + rand() ** 3 * 1.1, a: rand() * 6.28, v: 0.8 + rand() * 0.35 }) }
  scatter(stones(shingle), [[rockGeo(1.7, 0.72), rockMat]], 190, 1200)
  scatter(stones(spread(1500, (x, z) => open(x, z, 2.4) && noise(x / 40 + 5, z / 40) > -0.1 && 0.18 + rand() ** 3.2 * 2.3)), [[rockGeo(8.3, 0.86), rockMat]], 230, 900)
  scatter([...stones(along(900, 5.9, 11, 0.24), 9)], [[rockGeo(4.1, 0.7), rockMat, false]], 90, 500)
  { // fallen logs and stumps in the forest
    const log = new THREE.CylinderGeometry(0.24, 0.3, 5.2, 9).rotateZ(Math.PI / 2).translate(0, 0.24, 0), l = spread(150, (x, z) => open(x, z, 2) && slopeAt(x, z) < 0.4 && fbm(x / 75 + 20, z / 75, 3) > 0.02 && 0.7 + rand() * 0.5); scatter(l, [[log, bark]], 120, 60) }

  // ---------- meadow grass: a carpet that travels with you ----------
  let grass
  {
    const SIZE = 74, n = Math.round(58000 * quality), g = new THREE.InstancedBufferGeometry(), p = [], b = []
    for (let k = 0; k < 6; k++) { const a = rand() * 6.28, r = rand() * 0.2, x = Math.cos(a) * r, z = Math.sin(a) * r, t = rand() * 6.28, w = 0.016 + rand() * 0.013, h = 0.5 + rand() * 0.38, l = 0.12 + rand() * 0.24, dx = Math.cos(t) * w, dz = Math.sin(t) * w, lx = -Math.sin(t) * l, lz = Math.cos(t) * l; const A0 = [x - dx, 0, z - dz], B0 = [x + dx, 0, z + dz], C0 = [x - dx * 0.75 + lx * 0.35, h * 0.55, z - dz * 0.75 + lz * 0.35], D0 = [x + dx * 0.75 + lx * 0.35, h * 0.55, z + dz * 0.75 + lz * 0.35], T0 = [x + lx, h, z + lz]; for (const v of [A0, B0, C0, B0, D0, C0, C0, D0, T0]) { p.push(...v); b.push(0, 1, 0) } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b, 3)); const o = new Float32Array(n * 4), T2 = 8, per = Math.floor(n / 64); for (let i = 0; i < n; i++) { const t = Math.min(63, Math.floor(i / per)); o.set([((t % T2) + rand()) * SIZE / T2, (Math.floor(t / T2) + rand()) * SIZE / T2, rand(), rand()], i * 4) } // blades filed in 8 x 8 patches
    const all = o.slice(); g.setAttribute('spot', new THREE.InstancedBufferAttribute(o, 4)); g.instanceCount = n
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide })
    m.onBeforeCompile = (s) => { link(s); Object.assign(s.uniforms, { heightTex: { value: heightTex }, colTex: { value: colTex }, maskTex: { value: maskTex }, occT: { value: occTex }, wt: { value: air.time } }); seasonUniform(s)
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 spot; uniform vec3 cam; uniform vec4 car; uniform float wt[1], ssn[3]; uniform sampler2D colTex, maskTex, occT; varying vec3 vGrass; ${HEIGHT}`).replace('#include <begin_vertex>', `
        vec2 c0 = cam.xz, w = mod(spot.xy - c0, ${SIZE}.) - ${SIZE / 2}. + c0, uvw = uvm(w); vec4 ct = texture2D(colTex, uvw); float dens = texture2D(maskTex, uvw).r * ct.a, away = distance(w, c0);
        float keep = step(spot.z, dens * 1.6) * (1. - smoothstep(${(SIZE * 0.3).toFixed(1)}, ${(SIZE * 0.49).toFixed(1)}, away)); float sz = keep * (.42 + fract(spot.w * 7.) * .5) * (.6 + .55 * dens) * mix(1., 1.55, smoothstep(.95, 1., spot.w)) * (1. - .45 * ssn[0] + .22 * ssn[2]);
        float an = spot.w * 91., cs = cos(an), sn = sin(an); vec3 q = position; q.xz = mat2(cs, sn, -sn, cs) * q.xz; vec3 transformed = q * vec3(mix(1., 1.9, smoothstep(10., 34., away)), 1., mix(1., 1.9, smoothstep(10., 34., away))) * sz; float tip = position.y * position.y;
        float gust = sin(wt[0] * 1.3 + w.x * .16 + w.y * .11) * .5 + sin(wt[0] * 3.1 + w.x * .7 + spot.w * 6.) * .16; transformed.xz += vec2(.8, .5) * gust * tip * sz * .34;
        vec2 dc = w - car.xy; float press = (1. - smoothstep(1.0, 2.1, length(dc))) * step(length(vec2(car.z, 0.)), 1.); transformed.y *= 1. - press * .82; transformed.xz += normalize(dc + .001) * press * .3 * position.y;
        transformed += vec3(w.x, landY(w) - .03, w.y); if (keep < .01) transformed = vec3(0., -900., 0.);
        float tuft = fract(spot.w * 17.), patchy = sin(w.x * .21 + sin(w.y * .17) * 2.) * .5 + .5; vec3 dry = mix(ct.rgb * vec3(.82, 1.02, .7), vec3(.44, .4, .19), .03 + .3 * tuft * tuft + .16 * patchy * tuft); vGrass = mix(ct.rgb * .42, dry * 1.7, smoothstep(0., .8, position.y)) * (.8 + .4 * fract(spot.z * 31.)) * texture2D(occT, uvw).r;
        vGrass = mix(vGrass, vGrass * vec3(1.5, 1.02, .5), ssn[1] * .8); vGrass = mix(vGrass, vGrass * vec3(.55, 1.08, .5), ssn[2] * .85); vGrass = mix(vGrass, vec3(.74, .8, .88) * (.55 + .5 * position.y), ssn[0] * (.55 + .4 * fract(spot.z * 13.)));
        if (spot.w > .978 && ssn[0] < .3) vGrass = mix(vGrass, fract(spot.z * 57.) < .4 ? vec3(.8, .62, .1) : fract(spot.z * 57.) < .7 ? vec3(.72, .7, .74) : vec3(.42, .16, .5), step(.9, position.y));`)
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrass;').replace('#include <color_fragment>', 'diffuseColor.rgb = vGrass;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * hzCol * pow(max(dot(normalize(vFogV), hzDir), 0.), 3.) * .7 * hzCloud(vFogV);\n#include <opaque_fragment>') }
    grass = new THREE.Mesh(g, m); grass.frustumCulled = false; grass.receiveShadow = true; grass.layers.set(1); scene.add(grass)
    // Further off the same tufts are drawn with one triangle a blade instead of three
    const q = [], few = new THREE.InstancedBufferGeometry(); for (let k = 0; k < 6; k++) for (const v of [0, 1, 8]) q.push(...p.slice((k * 9 + v) * 3, (k * 9 + v) * 3 + 3))
    few.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); few.setAttribute('normal', new THREE.Float32BufferAttribute(q.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); few.setAttribute('spot', new THREE.InstancedBufferAttribute(o.slice(), 4))
    const thin = new THREE.Mesh(few, m); thin.frustumCulled = false; thin.receiveShadow = true; thin.layers.set(1); scene.add(thin); grass.userData = { all, per, SIZE, thin }
  }

  // ---------- water ----------
  const mirrorT = new THREE.WebGLRenderTarget(Math.round(768 * Math.max(0.6, quality)), Math.round(432 * Math.max(0.6, quality)), { type: THREE.HalfFloatType }), mirrorM = new THREE.Matrix4(), hasMirror = { value: 0 }, rip = T.canvas(256, 256, (g, w, h) => { const im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = (x / w) * 6.28319, v = (y / h) * 6.28319, a = fbm(Math.cos(u) * 1.6 + 5, Math.sin(u) * 1.6 + Math.cos(v) * 1.6, 4) + fbm(Math.sin(v) * 1.6 + 9, Math.cos(v) * 1.6 + Math.sin(u) * 1.6, 4), i = (y * w + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 128 + a * 150; im.data[i + 3] = 255 } g.putImageData(im, 0, 0) }, { repeat: true, srgb: false })
  const waterMat = (still, level) => new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: { hzDir: { value: air.sunDir }, hzCol: { value: air.sunCol }, hzTime: { value: air.time }, haze: { value: air.haze }, zenith: { value: air.zenith }, night: { value: air.night }, heightTex: { value: heightTex }, rip: { value: rip }, tMirror: { value: mirrorT.texture }, mM: { value: mirrorM }, hasMirror, car: uniforms.car, level: { value: level }, dens: { value: 0.00027 } },
    vertexShader: 'varying vec3 vP; varying vec2 vF; varying vec4 vM; uniform mat4 mM; void main() { vP = (modelMatrix * vec4(position, 1.)).xyz; vF = uv; vM = mM * vec4(vP, 1.); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }',
    fragmentShader: `varying vec3 vP; varying vec2 vF; varying vec4 vM; uniform vec3 haze, zenith; uniform sampler2D rip, tMirror; uniform vec4 car; uniform float hasMirror, level, dens, night[1]; ${HAZE_GLSL} ${HEIGHT}
      float R(vec2 p) { return texture2D(rip, p).r; }
      float surf(vec2 p) { ${still ? 'return R(p * .05 + hzTime[0] * .006) * .5 + R(p.yx * .13 - hzTime[0] * .011) * .35 + R(p * .41 + hzTime[0] * .03) * .15;' : 'vec2 f = vF; return R(vec2(f.x * .7 - hzTime[0] * .16, f.y * 1.1)) * .5 + R(vec2(f.x * 1.9 - hzTime[0] * .37, f.y * 2.7 + .3)) * .33 + R(vec2(f.x * 5. - hzTime[0] * .8, f.y * 6.)) * .17;'} }
      void main() {
        vec3 V = vP - cameraPosition; float dist = length(V), fade = 1. / (1. + dist * .02); V /= dist;
        float e = .14 + dist * .004, a = surf(vP.xz), bx = surf(vP.xz + vec2(e, 0.)), bz = surf(vP.xz + vec2(0., e));
        ${still ? '' : 'e = .02; a = surf(vP.xz); vec2 g0 = vec2(dFdx(a), dFdy(a)); vec3 X = dFdx(vP), Z = dFdy(vP); float dt = X.x * Z.z - X.z * Z.x; vec2 gr = abs(dt) > 1e-9 ? vec2(g0.x * Z.z - g0.y * X.z, g0.y * X.x - g0.x * Z.x) / dt : vec2(0.);'}
        vec2 rg = length(vP.xz - car.xy) < 9. && car.w > 0. ? normalize(vP.xz - car.xy) * sin(length(vP.xz - car.xy) * 5. - hzTime[0] * 11.) * .1 * car.w * (1. - smoothstep(1.5, 9., length(vP.xz - car.xy))) : vec2(0.);
        vec3 N = normalize(vec3(${still ? '-(bx - a) / e * .55 * fade, 1., -(bz - a) / e * .55 * fade' : '-clamp(gr.x, -2., 2.) * .5 * fade, 1., -clamp(gr.y, -2., 2.) * .5 * fade'})); N.xz += rg; N = normalize(N);
        bool inside = vP.x > ${(A.x0 + 1).toFixed(1)} && vP.x < ${(-A.x0 - 1).toFixed(1)}; float depth = inside ? max(0., level - landY(vP.xz)) : .7;
        float F = .03 + .97 * pow(1. - max(dot(-V, N), 0.), 5.); vec3 rd = reflect(V, N); rd.y = abs(rd.y);
        vec3 sky = mix(haze, zenith, pow(smoothstep(0., .7, rd.y), .6)) * .95; vec3 hills = mix(vec3(.075, .1, .05), vec3(.012, .02, .04), night[0]) + haze * .1; sky = mix(hills, sky, smoothstep(.16, .34, rd.y + (a - .5) * .1));
        vec2 mu = vM.xy / vM.w + N.xz * .07; vec3 refl = mix(sky, texture2D(tMirror, clamp(mu, .002, .998)).rgb, hasMirror * step(0., vM.w));
        vec3 light = haze * .5 + hzCol * max(hzDir.y, 0.) * .95 * hzCloud(vP - cameraPosition);
        vec3 bed = vec3(.33, .3, .24) * (.6 + .5 * R(vP.xz * .3)), body = ${still ? 'vec3(.03, .19, .22)' : 'vec3(.11, .33, .34)'}; float k = 1. - exp(-depth * ${still ? '2.6' : '3.4'});
        vec3 c = mix(bed, body, k) * light; c = mix(c, refl, clamp(F * ${still ? '1.05' : '.85'}, 0., 1.));
        vec3 Hv = normalize(hzDir - V); c += hzCol * pow(max(dot(N, Hv), 0.), 420.) * 5. * (1. - night[0] * .7);
        float edge = 1. - smoothstep(.02, ${still ? '.07' : '.26'}, depth + (a - .5) * .12), foam = ${still ? 'edge * .35' : 'max(edge * .8, smoothstep(.62, .82, a) * .6)'}; c = mix(c, vec3(.86, .92, .93) * light * 1.15, clamp(foam, 0., 1.));
        gl_FragColor = vec4(hzApply(c, vP - cameraPosition, haze, dens), smoothstep(0., ${still ? '.09' : '.06'}, depth) * mix(.8, 1., max(k, F)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })
  const ribbon = (pts, width, mat, res = 1) => { const ps = [], uv = [], id = []; let v = 0; pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = -(b[2] - a[2]) / l, nz = (b[0] - a[0]) / l; if (i) v += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]); for (const s of [-1, 1]) { ps.push(p[0] + nx * s * width, p[1], p[2] + nz * s * width); uv.push(v / 14 * res, ((s + 1) * width) / 14 * res) } if (i) id.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2) }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.layers.set(2); scene.add(m); return m }
  { const p = []; for (let x = -1500; x <= 1500; x += 7) p.push([x, Q.RIVER_Y, Q.riverZ(x)]); ribbon(p, 21, waterMat(false, Q.RIVER_Y)) }
  { let p = []; const t = T.water(), runs = [p]; t.needsUpdate = true; for (let z = -72; z <= 279; z += 2.5) { const x = Q.gorgeX(z); if (Q.CIRCUIT.nearest(x, z, 10)) { if (p.length) runs.push((p = [])); continue } p.push([x, Math.max(Q.RIVER_Y, Math.min(heightAt(x - 1, z), heightAt(x + 1, z), heightAt(x, z)) + 0.34), z]) } const wm = new THREE.MeshStandardMaterial({ map: t, color: '#e4efee', roughness: 0.12, side: THREE.DoubleSide, transparent: true, opacity: 0.86 }); for (const r of runs) if (r.length > 1) { const m = ribbon(r, 2.3, wm, 2.6); m.layers.set(0); m.receiveShadow = true; m.userData.flow = t } scene.userData.brook = t }
  { const g = new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2).scale(Q.LAKE.rx * 1.25, 1, Q.LAKE.rz * 1.3).translate(Q.LAKE.x, Q.LAKE.y, Q.LAKE.z); const m = new THREE.Mesh(g, waterMat(true, Q.LAKE.y)); m.layers.set(2); scene.add(m) }
  const vcam = new THREE.PerspectiveCamera(), plane = new THREE.Plane(), clip = new THREE.Vector4(), qv = new THREE.Vector4(), look = new THREE.Vector3(), rotM = new THREE.Matrix4()
  function reflect(camera, level) { // the scene seen from below the surface
    P.setFromMatrixPosition(camera.matrixWorld); if (P.y < level + 0.05) { hasMirror.value = 0; return } rotM.extractRotation(camera.matrixWorld)
    look.set(0, 0, -1).applyMatrix4(rotM).add(P); vcam.position.set(P.x, 2 * level - P.y, P.z); vcam.up.set(0, 1, 0).applyMatrix4(rotM); vcam.up.y *= -1; vcam.lookAt(look.x, 2 * level - look.y, look.z); vcam.near = camera.near; vcam.far = camera.far; vcam.updateMatrixWorld(); vcam.projectionMatrix.copy(camera.projectionMatrix)
    mirrorM.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse)
    plane.setComponents(0, 1, 0, -level + 0.02).applyMatrix4(vcam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const e = vcam.projectionMatrix.elements; qv.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); clip.multiplyScalar(2 / clip.dot(qv)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w
    const su = renderer.shadowMap.autoUpdate, tm = renderer.toneMapping; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(mirrorT); renderer.clear(); renderer.render(scene, vcam); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = su; renderer.toneMapping = tm; hasMirror.value = 1
  }

  const seen = { x: 1e9, version: 0 }, frustum = new THREE.Frustum(), proj = new THREE.Matrix4(), ball = new THREE.Sphere(); let version = 0
  /** Is a ball of radius r in view? The top edge is ignored, because water shows what stands above the frame. */
  const inView = (x, y, z, r) => { const p = frustum.planes; for (let i = 0; i < 5; i++) { if (i === 3) continue; const n = p[i].normal; if (n.x * x + n.y * y + n.z * z + p[i].constant < -r) return false } return true }
  function pick(focus, q, c) {
    const sun = air.sunDir, sl = Math.min(26, 9 / Math.max(0.2, sun[1])), hx = -sun[0] * sl, hz = -sun[2] * sl
    for (const s of scatters) {
      const reach = s.reach * (0.55 + 0.45 * q), from = s.from && s.from * (0.55 + 0.45 * q); if (s.tree) { uniforms.treeAt.value.set(focus.x, focus.z); uniforms.treeR.value = reach } if (s.bush) uniforms.bushR.value = reach
      let n = 0; const mats = s.ms.map((m) => m.instanceMatrix.array), cols = s.ms.map((m) => m.instanceColor.array), far2 = reach * reach, from2 = from * from
      for (const k of s.list.packed) {
        const dx = k.x - focus.x, dz = k.z - focus.z, d = Math.hypot(dx, dz); if (d > reach + 15 || d < from - 15) continue
        const y = (k.y0 + k.y1) / 2 + s.tall * 0.6, R = 15 + (k.y1 - k.y0) / 2 + s.tall, slack = 0.05 * Math.hypot(k.x - c.x, k.z - c.z) + 2
        if (!inView(k.x, y, k.z, R + slack) && !(s.casts && d < 75 && inView(k.x + hx, y, k.z + hz, R + slack + sl * 0.5))) continue
        for (const i of k.l) { const f = (i.x - focus.x) ** 2 + (i.z - focus.z) ** 2; if (f >= far2 || f < from2 || n >= s.cap) continue; for (let j = 0; j < mats.length; j++) { mats[j].set(i.m, n * 16); const a = cols[j], o = n * 3; a[o] = i.v * 1.02; a[o + 1] = i.v; a[o + 2] = i.v * 0.95 } n++ }
      }
      for (const m of s.ms) { m.count = n; m.visible = n > 0; for (const [a, w] of [[m.instanceMatrix, 16], [m.instanceColor, 3]]) { a.clearUpdateRanges(); if (n) { a.addUpdateRange(0, n * w); a.needsUpdate = true } } }
    }
    { // grass: the same, patch by patch. A patch on the seam of the travelling square shows up on both sides of it
      const { all, per, SIZE, thin } = grass.userData, half = SIZE / 2, step = SIZE / 8, keep = Math.round(per * q), sets = [grass, thin].map((m) => ({ m, a: m.geometry.attributes.spot, n: 0 }))
      const wr = (p, o) => ((((p - o) % SIZE) + SIZE) % SIZE) - half + o, both = (v, o) => (v - o > half - step / 2 ? [v, v - SIZE] : v - o < step / 2 - half ? [v, v + SIZE] : [v])
      for (let t = 0; t < 64; t++) {
        let near = 1e9; for (const x of both(wr(((t % 8) + 0.5) * step, focus.x), focus.x)) for (const z of both(wr((Math.floor(t / 8) + 0.5) * step, focus.z), focus.z)) { if (Math.hypot(x - focus.x, z - focus.z) > half + step * 0.7) continue; const d = Math.hypot(x - c.x, z - c.z); if (inView(x, heightAt(x, z), z, step * 0.71 + 2 + 0.05 * d)) near = Math.min(near, d) }
        if (near > 1e8) continue
        const s = sets[near < 17 ? 0 : 1]; s.a.array.set(all.subarray(t * per * 4, (t * per + keep) * 4), s.n * 4); s.n += keep
      }
      for (const { m, a, n } of sets) { m.geometry.instanceCount = n; m.visible = n > 0; if (n) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true } }
    }
  }

  return {
    mark, addTree, darken, grass,
    solidNear,
    refreshMaps() { maskTex.needsUpdate = occTex.needsUpdate = true },
    /** Draws only what the camera can see: plants, rocks and grass are re-picked whenever the view turns or moves. */
    update(time, camera, focus, q) {
      scene.userData.brook.offset.x = -((time * 0.5) % 1); uniforms.cam.value.set(focus.x, focus.y, focus.z)
      const e = camera.matrixWorld.elements, c = camera.position, w = seen
      if (Math.hypot(c.x - w.x, c.y - w.y, c.z - w.z) > 1.6 || e[8] * w.a + e[9] * w.b + e[10] * w.c < 0.9988 || Math.abs(camera.fov - w.fov) > 1.5 || camera.aspect !== w.aspect || Math.hypot(focus.x - w.fx, focus.z - w.fz) > 4 || w.q !== q || w.version !== version) {
        Object.assign(w, { x: c.x, y: c.y, z: c.z, a: e[8], b: e[9], c: e[10], fov: camera.fov, aspect: camera.aspect, fx: focus.x, fz: focus.z, q, version })
        frustum.setFromProjectionMatrix(proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert())); pick(focus, q, c)
      }
      // The mirror is a second look at the whole scene, so only while water is really in view
      const near = (x, y, z, r) => { ball.center.set(x, y, z); ball.radius = r; return frustum.intersectsSphere(ball) }
      const dl = Math.hypot(c.x - Q.LAKE.x, c.z - Q.LAKE.z), dr = Math.abs(c.z - Q.riverZ(c.x)); let lake = dl < 190 && c.y < Q.LAKE.y + 70 && near(Q.LAKE.x, Q.LAKE.y, Q.LAKE.z, 62), river = false
      if (!lake && dr < 85 && c.y < 45 && q > 0.45) for (let x = c.x - 180; x <= c.x + 180 && !river; x += 20) river = near(x, Q.RIVER_Y, Q.riverZ(x), 21)
      if (lake) reflect(camera, Q.LAKE.y); else if (river) reflect(camera, Q.RIVER_Y); else hasMirror.value = 0
    },
    counts: { trees: count, rocks: shingle.length },
  }
}
