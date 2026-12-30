// The finish: the scene is drawn in full range light, then soft shade is added where things meet, bright things glow,
// low sun throws shafts, and the picture is graded like film. Each step can be dropped on slower machines.
import * as THREE from 'three'

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }'
const IGN = 'float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }'
const pass = (uniforms, fragmentShader, o = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...o })
const U = (value) => ({ value })

export function buildFinish(renderer, { touch = false, look = {} } = {}) {
  const gl = renderer.getContext(), HALF = THREE.HalfFloatType, size = new THREE.Vector2(), can = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))
  const quad = new THREE.Mesh(tri); quad.frustumCulled = false; const stage = new THREE.Scene(); stage.add(quad); const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const target = (o = {}) => { const t = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, type: HALF, ...o }); t.texture.generateMipmaps = false; return t }
  const main = new THREE.WebGLRenderTarget(4, 4, { type: can ? HALF : THREE.UnsignedByteType, samples: 4 }); main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); main.texture.generateMipmaps = false
  const byte = { type: THREE.UnsignedByteType }, shadeA = target(byte), shadeB = target(byte), rays = target(byte), mips = Array.from({ length: 6 }, () => target())
  const draw = (mat, to) => { quad.material = mat; renderer.setRenderTarget(to); renderer.render(stage, flat) }

  // ---------- soft shade where surfaces meet ----------
  const P = U(new THREE.Vector4()), px = U(new THREE.Vector2()), DEPTH = `uniform sampler2D tDepth; uniform vec4 P;
    float viewZ(float d) { return -P.w / (d * 2. - 1. + P.z); }
    vec3 at(vec2 uv) { float z = viewZ(texture2D(tDepth, uv).x); return vec3((uv * 2. - 1.) * -z / P.xy, z); }`
  const occlude = pass({ tDepth: U(main.depthTexture), P, px, reach: U(1.25), power: U(0.34) }, `varying vec2 vUv; uniform vec2 px; uniform float reach, power; ${DEPTH} ${IGN}
    void main() {
      vec3 c = at(vUv); float far = -c.z; if (far > 130.) { gl_FragColor = vec4(1.); return; }
      vec2 dx = vec2(px.x, 0.), dy = vec2(0., px.y); vec3 r = at(vUv + dx) - c, l = c - at(vUv - dx), u = at(vUv + dy) - c, d = c - at(vUv - dy);
      vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
      float R = reach * (1. + far * .035), rs = min(R * P.y / far * .5, .16), turn = ign(gl_FragCoord.xy) * 6.28318, sum = 0., R2 = R * R;
      for (int i = 0; i < 11; i++) { float k = (float(i) + .5) / 11., a = k * 6.28318 * 7. + turn; vec3 v = at(vUv + vec2(cos(a) * px.x / px.y, sin(a)) * rs * k) - c; float vv = dot(v, v), vn = dot(v, n), f = max(R2 - vv, 0.); sum += f * f * f * max((vn - .012 - far * .0012) / (.02 + vv), 0.); }
      float ao = max(0., 1. - sum * power * 5. / (R2 * R2 * R2 * 11.) * R); ao = mix(max(ao, .25), 1., smoothstep(55., 130., far));
      float key = clamp(far / 130., 0., 1.) * 255.; gl_FragColor = vec4(ao, floor(key) / 255., fract(key), 1.); }`)
  const soften = pass({ t: U(null), step1: U(new THREE.Vector2()) }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 step1; float key(vec4 c) { return c.g + c.b / 255.; }
    void main() { vec4 c = texture2D(t, vUv); float k = key(c), s = c.r * .22, w = .22; for (int i = -4; i <= 4; i++) { if (i == 0) continue; vec4 q = texture2D(t, vUv + step1 * float(i)); float g = (.22 - abs(float(i)) * .035) * max(0., 1. - abs(key(q) - k) * 420. / (1. + k * 26.)); s += q.r * g; w += g; } gl_FragColor = vec4(s / w, c.gb, 1.); }`)

  // ---------- glow ----------
  const bright = pass({ t: U(main.texture), px: U(new THREE.Vector2()), exposure: U(1), knee: U(1) }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float exposure, knee;
    vec3 g(vec2 o) { vec3 c = max(texture2D(t, vUv + o * px).rgb, 0.) * exposure; float m = max(c.r, max(c.g, c.b)); c *= min(1., 26. / max(m, .001)); return c / (1. + dot(c, vec3(.2126, .7152, .0722))); }
    void main() { vec3 c = (g(vec2(-1.)) + g(vec2(1., -1.)) + g(vec2(-1., 1.)) + g(vec2(1.))) * .25; c /= max(1. - dot(c, vec3(.2126, .7152, .0722)), .04); float m = max(c.r, max(c.g, c.b)), s = clamp(m - knee + .45, 0., .9); s = s * s / 1.8; gl_FragColor = vec4(c * max(s, m - knee) / max(m, .0001), 1.); }`)
  const down = pass({ t: U(null), px: U(new THREE.Vector2()) }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main() { vec3 c = texture2D(t, vUv).rgb * 4.; for (int i = 0; i < 4; i++) { vec2 s = vec2(i < 2 ? -1. : 1., (i == 0 || i == 2) ? -1. : 1.); c += texture2D(t, vUv + s * px).rgb; } gl_FragColor = vec4(c / 8., 1.); }`)
  const upward = pass({ t: U(null), px: U(new THREE.Vector2()), k: U(1) }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k; void main() { vec3 c = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(t, vUv + vec2(float(x), float(y)) * px).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); gl_FragColor = vec4(c / 16. * k, 1.); }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation })

  // ---------- shafts of low sun between trees and ridges ----------
  const shafts = pass({ tDepth: U(main.depthTexture), sun: U(new THREE.Vector2()), wide: U(1) }, `varying vec2 vUv; uniform sampler2D tDepth; uniform vec2 sun; uniform float wide; ${IGN}
    void main() { vec2 d = (sun - vUv) * .9 / 26., p = vUv + d * ign(gl_FragCoord.xy); float s = 0., w = 1.; for (int i = 0; i < 26; i++) { vec2 e = (p - sun) * vec2(wide, 1.); s += step(.99999, texture2D(tDepth, clamp(p, .002, .998)).x) * w * exp(-dot(e, e) * 5.); w *= .965; p += d; } gl_FragColor = vec4(vec3(s / 17.), 1.); }`)

  // ---------- the print ----------
  const print = pass({ t: U(main.texture), tShade: U(shadeA.texture), tGlow: U(mips[0].texture), tRays: U(rays.texture), px: U(new THREE.Vector2()), exposure: U(1), glow: U(0), shade: U(0), ray: U(new THREE.Vector3()), warm: U(new THREE.Vector3(1, 1, 1)), night: U(0), sharp: U(0.22), fade: U(1) }, `varying vec2 vUv; uniform sampler2D t, tShade, tGlow, tRays; uniform vec2 px; uniform float exposure, glow, shade, night, sharp, fade; uniform vec3 ray, warm; ${IGN}
    vec3 film(vec3 c) { c = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777) * (c / .6); c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081); return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c, 0., 1.); }
    vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
    vec3 lit(vec2 uv) { return max(texture2D(t, uv).rgb, 0.) * exposure; }
    void main() {
      vec3 c = lit(vUv);
      if (sharp > 0.) { vec3 a = lit(vUv + vec2(px.x, 0.)), b = lit(vUv - vec2(px.x, 0.)), d = lit(vUv + vec2(0., px.y)), e = lit(vUv - vec2(0., px.y)), lo = min(c, min(min(a, b), min(d, e))), hi = max(c, max(max(a, b), max(d, e))); c = clamp(c + (c * 4. - a - b - d - e) * sharp, lo * .9, hi * 1.08); }
      if (shade > 0.) { float ao = texture2D(tShade, vUv).r, y = dot(c, vec3(.2126, .7152, .0722)); ao = mix(1., ao, shade * mix(1., .5, smoothstep(.35, 1.6, y))); c *= mix(vec3(ao), pow(vec3(ao), vec3(1.05, 1., .93)), .6); }
      c += texture2D(tGlow, vUv).rgb * glow; c += texture2D(tRays, vUv).r * ray * exposure;
      float y = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(y), c, 1.1 - .08 * night); // richer colour
      c = c * mix(vec3(.94, 1.0, 1.075), warm, smoothstep(.02, .75, y)); // cool shade, warm light
      c = film(c); vec3 s = srgb(c); s = mix(s, s * s * (3. - 2. * s), .24 - .1 * night); // a gentle s-curve
      vec2 q = (vUv - .5) * vec2(1.05, 1.); s *= 1. - dot(q, q) * .3; s += (ign(gl_FragCoord.xy) - .5) / 255.; gl_FragColor = vec4(s * fade, 1.); }`)

  const st = { target: main, level: touch ? 1 : 3, ok: can, fade: 1, sun: new THREE.Vector3(0, 1, 0), sunCol: new Float32Array(3), night: 0, rain: 0 }; const v = new THREE.Vector3(), v4 = new THREE.Vector4()
  st.resize = () => {
    renderer.getDrawingBufferSize(size); const { x: w, y: h } = size; if (main.width === w && main.height === h) return; main.setSize(w, h); const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1); shadeA.setSize(hw, hh); shadeB.setSize(hw, hh); rays.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2))
    mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); print.uniforms.px.value.set(1 / w, 1 / h)
  }
  st.render = (scene, camera) => {
    st.resize(); const auto = renderer.shadowMap.autoUpdate, clear = renderer.autoClear; renderer.setRenderTarget(main); renderer.render(scene, camera); renderer.shadowMap.autoUpdate = false; renderer.autoClear = false
    const e = camera.projectionMatrix.elements, w = main.width, h = main.height, X = print.uniforms, exposure = renderer.toneMappingExposure, L = st.level; P.value.set(e[0], e[5], e[10], e[14])
    if (L > 1) { px.value.set(1 / shadeA.width, 1 / shadeA.height); draw(occlude, shadeA); soften.uniforms.t.value = shadeA.texture; soften.uniforms.step1.value.set(1 / shadeA.width, 0); draw(soften, shadeB); soften.uniforms.t.value = shadeB.texture; soften.uniforms.step1.value.set(0, 1 / shadeA.height); draw(soften, shadeA) }
    if (L > 0) {
      bright.uniforms.px.value.set(1 / w, 1 / h); bright.uniforms.exposure.value = exposure; draw(bright, mips[0]); const n = L > 1 ? 6 : 5
      for (let i = 1; i < n; i++) { down.uniforms.t.value = mips[i - 1].texture; down.uniforms.px.value.set(0.5 / mips[i - 1].width * 2, 0.5 / mips[i - 1].height * 2); draw(down, mips[i]) }
      for (let i = n - 1; i > 0; i--) { upward.uniforms.t.value = mips[i].texture; upward.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height); upward.uniforms.k.value = 0.95; draw(upward, mips[i - 1]) }
    }
    let ray = 0; if (L > 2) { v.copy(st.sun).multiplyScalar(4000).add(camera.position); const f = v4.set(v.x, v.y, v.z, 1).applyMatrix4(camera.matrixWorldInverse).z; if (f < 0) { v.project(camera); const off = Math.max(Math.abs(v.x), Math.abs(v.y)); ray = Math.max(0, 1 - Math.max(0, off - 0.9) / 0.7) * Math.min(1, Math.max(0, -f / 4000 - 0.25) * 2) * (1 - st.night) * (1 - st.rain) } if (ray > 0.01) { shafts.uniforms.sun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5); shafts.uniforms.wide.value = w / h; draw(shafts, rays) } }
    const low = Math.max(0, 1 - Math.abs(st.sun.y) * 1.6), S = st.sunCol, m = Math.max(S[0], S[1], S[2], 1e-3), a = 0.05 + 0.1 * low; X.exposure.value = exposure; X.glow.value = L > 0 ? 0.085 + 0.05 * st.night : 0; X.shade.value = L > 1 ? 1 : 0; X.ray.value.set(S[0] / m, S[1] / m, S[2] / m).multiplyScalar(ray * (0.2 + 0.42 * low)); X.warm.value.set(1 + a * 0.62, 1 + a * 0.12, 1 - a * 0.7); X.night.value = st.night; X.sharp.value = L > 0 ? 0.2 : 0.12; X.fade.value = st.fade
    draw(print, null); renderer.shadowMap.autoUpdate = auto; renderer.autoClear = clear
  }
  /** Shaders are built for the place they will be drawn to; call compile work inside this. */
  st.within = (f) => { const old = renderer.getRenderTarget(); renderer.setRenderTarget(main); try { return f() } finally { renderer.setRenderTarget(old) } }
  return st
}
