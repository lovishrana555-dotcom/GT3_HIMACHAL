// Every texture is painted on a canvas when the game loads, so nothing extra is downloaded.
import * as THREE from 'three'
import { rng, rngLong, fbm } from './noise.js'

export const FONT = 'Mukta, "Noto Sans Devanagari", "Kohinoor Devanagari", sans-serif'
export function canvas(w, h, draw, { repeat, srgb = true, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = aniso
  return t
}
const speckle = (g, w, h, n, colors, size, R) => { for (let i = 0; i < n; i++) { g.fillStyle = colors[(R() * colors.length) | 0]; const s = size * (0.4 + R()); g.fillRect(R() * w, R() * h, s, s) } }

/** Tar, 12 m long and repeating. marks: 1 fresh paint, 0.4 worn, 0 none. */
export function asphalt(marks, broken, seed) {
  const R = rng(seed)
  return canvas(1024, 1536, (g, w, h) => {
    g.fillStyle = '#5d5c5b'; g.fillRect(0, 0, w, h)
    for (let i = 0; i < 60; i++) { const x = R() * w, y = R() * h, r = 60 + R() * 190; for (const oy of [-h, 0, h]) { const q = g.createRadialGradient(x, y + oy, 0, x, y + oy, r); const d = R() < 0.5; q.addColorStop(0, d ? 'rgba(48,47,46,.24)' : 'rgba(128,120,108,.2)'); q.addColorStop(1, 'rgba(90,90,90,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h) } }
    speckle(g, w, h, 30000, ['#53524f', '#686560', '#575653', '#6f6b64', '#504f4d'], 2, R)
    // wheel tracks polished by trucks
    for (const u of [0.17, 0.35, 0.65, 0.83]) { const q = g.createLinearGradient((u - 0.055) * w, 0, (u + 0.055) * w, 0); q.addColorStop(0, 'rgba(40,40,42,0)'); q.addColorStop(0.5, 'rgba(40,40,42,.2)'); q.addColorStop(1, 'rgba(40,40,42,0)'); g.fillStyle = q; g.fillRect((u - 0.055) * w, 0, 0.11 * w, h) }
    // tar patches from old repairs
    for (let i = 0; i < (broken ? 2 : 1); i++) { const x = w * (0.1 + R() * 0.65), y = h * R() * 0.82, a = 70 + R() * 170, b = 70 + R() * 190; g.fillStyle = `rgba(38,38,40,${broken ? 0.2 + R() * 0.1 : 0.12 + R() * 0.1})`; g.beginPath(); for (let k = 0; k < 14; k++) { const t = (k / 14) * 6.28, c = Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.5, s = Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 0.5; g.lineTo(x + a / 2 + (c * a) / 2 + R() * 9, y + b / 2 + (s * b) / 2 + R() * 9) } g.fill() }
    if (marks) {
      const worn = (x, y, a, b, color) => { g.fillStyle = color; g.fillRect(x, y, a, b); g.save(); g.beginPath(); g.rect(x - 1, y, a + 2, b); g.clip(); const n = (a * b) / (marks > 0.7 ? 90 : 22); speckle(g, 1, 1, 0, ['#5d5c5b'], 1, R); for (let i = 0; i < n; i++) { g.fillStyle = R() < 0.5 ? '#5d5c5b' : '#514f4e'; const s = 2 + R() * (marks > 0.7 ? 4 : 9); g.fillRect(x + R() * a, y + R() * b, s, s * (1 + R())) } g.restore() }
      worn(w * 0.5 - 8, 0, 16, h * 0.27, '#e9e5da'); worn(w * 0.5 - 8, h * 0.5, 16, h * 0.27, '#e9e5da')
      for (const u of [0.092, 0.908]) worn(u * w - 7, 0, 14, h, '#e4dfd2')
    }
    g.lineCap = 'round'
    for (let i = 0; i < (broken ? 7 : 1); i++) { // the odd long crack; the fine ones are in the surface itself
      let x = R() * w, y = R() * h, a = R() * 6.28; g.strokeStyle = 'rgba(24,23,22,.75)'; g.lineWidth = 1 + R() * (broken ? 3 : 1.6); g.beginPath(); g.moveTo(x, y)
      for (let k = 0; k < 16; k++) { a += (R() - 0.5) * 1.3; x += Math.cos(a) * 16; y += Math.sin(a) * 16; g.lineTo(x, y) } g.stroke()
    }
  }, { repeat: true, aniso: 16 })
}
/** Tar seen up close, repeating. R: how far each stone stands out, G: its own shade, B: distance to the nearest fatigue crack, A: 255. Stones are 1/62 of the tile, crack plates 1/9. */
export function aggregate() {
  const N = 512, R = rngLong(31), data = new Uint8Array(N * N * 4)
  const cells = (n) => Array.from({ length: n * n }, () => [R(), R(), R()])
  const near2 = (c, n, x, y) => { const i = Math.floor(x), j = Math.floor(y); let a = 9, b = 9, id = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const p = c[((i + u + n) % n) + n * ((j + v + n) % n)], d = Math.hypot(i + u + p[0] - x, j + v + p[1] - y); if (d < a) { b = a; a = d; id = p[2] } else if (d < b) b = d } return [a, b, id] }
  const S = cells(62), P = cells(9), Q2 = cells(21)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, k = (x + y * N) * 4, [a, b, id] = near2(S, 62, u * 62, v * 62), edge = Math.min(1, (b - a) * 1.7), wx = 0.35 * Math.sin(v * 6.2832 * 3 + Math.sin(u * 6.2832 * 2)), wy = 0.35 * Math.sin(u * 6.2832 * 4 + Math.cos(v * 6.2832 * 3)), c = near2(P, 9, ((u * 9 + wx) % 9 + 9) % 9, ((v * 9 + wy) % 9 + 9) % 9), f = near2(Q2, 21, ((u * 21 + wx) % 21 + 21) % 21, ((v * 21 + wy) % 21 + 21) % 21)
    data[k] = 255 * Math.min(1, Math.max(0, edge * (0.55 + 0.6 * id))); data[k + 1] = 255 * id; data[k + 2] = 255 * Math.min(1, Math.min((c[1] - c[0]) * 1.1, (f[1] - f[0]) * 1.6 + 0.12)); data[k + 3] = 255
  }
  const t = new THREE.DataTexture(data, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true; return t
}
export const gravel = () => { const R = rngLong(9); return canvas(1024, 1024, (g, w, h) => { g.fillStyle = '#75644f'; g.fillRect(0, 0, w, h); for (let i = 0; i < 15000; i++) { const big = i > 14200, r = big ? 5 + R() * 9 : 1.5 + R() * 4, x = R() * w, y = R() * h, v = 84 + R() * 74 | 0, a = R() * 3; g.fillStyle = 'rgba(30,24,18,.45)'; g.beginPath(); g.ellipse(x + r * 0.2, y + r * 0.3, r, r * 0.75, a, 0, 7); g.fill(); g.fillStyle = `rgb(${v + 14},${v},${v - 18})`; g.beginPath(); g.ellipse(x, y, r * 0.92, r * 0.68, a, 0, 7); g.fill() } }, { repeat: true }) }
export const deck = () => { const R = rng(4); return canvas(512, 1536, (g, w, h) => { for (let y = 0; y < h; y += 32) { const v = 88 + R() * 34; g.fillStyle = `rgb(${v + 14},${v},${v - 18})`; g.fillRect(0, y, w, 32); g.fillStyle = 'rgba(20,14,10,.75)'; g.fillRect(0, y, w, 3); for (let k = 0; k < 9; k++) { g.fillStyle = 'rgba(40,28,18,.25)'; g.fillRect(R() * w, y + R() * 28, 60 + R() * 160, 1.5) } } g.fillStyle = 'rgba(105,104,102,.92)'; for (const u of [0.13, 0.57]) { g.fillRect(u * w, 0, 0.3 * w, h) } g.fillStyle = 'rgba(60,58,56,.8)'; for (let y = 0; y < h; y += 24) for (const u of [0.13, 0.57]) for (let k = 0; k < 6; k++) g.fillRect((u + 0.02 + k * 0.048) * w, y + (k % 2) * 12, 12, 4) }, { repeat: true }) }
/** Neutral grain that gives the terrain close-up detail; mid grey leaves colour unchanged. */
export const grain = () => canvas(512, 512, (g, w, h) => {
  const im = g.createImageData(w, h), R = rng(3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = (x / w) * 6.2832, v = (y / h) * 6.2832; const n = fbm(Math.cos(u) * 2.4 + 9, Math.sin(u) * 2.4 + Math.cos(v) * 2.4, 5) + fbm(Math.sin(v) * 5 + 3, Math.cos(u) * 5 + Math.sin(u) * 5, 4) * 0.6; const c = 128 + n * 95 + (R() - 0.5) * 52; const i = (y * w + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = c; im.data[i + 3] = 255 }
  g.putImageData(im, 0, 0)
}, { repeat: true, srgb: false })
/** One drooping deodar bough, tip to the right. */
export const bough = () => { const R = rng(12); return canvas(512, 256, (g, w, h) => {
  const twig = (x, y, a, len, wd) => { g.strokeStyle = '#4a3a2a'; g.lineWidth = wd; g.beginPath(); g.moveTo(x, y); const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len; g.lineTo(x2, y2); g.stroke(); const n = len * 1.15
    for (let i = 0; i < n; i++) { const t = i / n, px = x + (x2 - x) * t, py = y + (y2 - y) * t, s = R() < 0.5 ? -1 : 1, b = a + s * (0.7 + R() * 0.7), l = 9 + R() * 13; const c = 66 + R() * 72; g.strokeStyle = `rgb(${c * 0.7 | 0},${c | 0},${c * 0.68 | 0})`; g.lineWidth = 1.7; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * l, py + Math.sin(b) * l); g.stroke() } }
  twig(4, h / 2, 0, w - 40, 5)
  for (let i = 0; i < 26; i++) { const t = 0.05 + (i / 26) * 0.9, s = i % 2 ? 1 : -1; twig(4 + t * (w - 40), h / 2, s * (0.75 + R() * 0.35), (1 - t * 0.72) * h * 0.52, 2.2) }
}, { aniso: 4 }) }
const blades = (seed, hues, n) => { const R = rng(seed); return canvas(256, 256, (g, w, h) => { for (let i = 0; i < n; i++) { const x = w * (0.18 + R() * 0.64), l = h * (0.35 + R() * 0.6), b = (R() - 0.5) * 95; g.strokeStyle = hues[(R() * hues.length) | 0]; g.lineWidth = 2 + R() * 3.4; g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + b * 0.3, h - l * 0.6, x + b, h - l); g.stroke() } }, { aniso: 2 }) }
export const grass = () => blades(5, ['#5d7a35', '#718c3f', '#8b9a4c', '#4c6a2e', '#a39d59'], 78)
export const shrub = () => { const R = rng(6); return canvas(256, 256, (g, w, h) => { for (let i = 0; i < 26; i++) { g.strokeStyle = '#4b3a28'; g.lineWidth = 2; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w * (0.15 + R() * 0.7), h * (0.15 + R() * 0.5)); g.stroke() } for (let i = 0; i < 520; i++) { const a = R() * 6.28, r = Math.sqrt(R()) * 0.44, x = w * (0.5 + Math.cos(a) * r), y = h * (0.5 + Math.sin(a) * r * 1.05); const c = 60 + R() * 80; g.fillStyle = R() < 0.035 ? '#c43a56' : `rgb(${c * 0.7 | 0},${c | 0},${c * 0.42 | 0})`; g.beginPath(); g.ellipse(x, y, 8, 4.4, R() * 3, 0, 7); g.fill() } }, { aniso: 2 }) }
export const slate = () => { const R = rng(7); return canvas(512, 512, (g, w, h) => { for (let y = 0; y < 16; y++) for (let x = -1; x < 12; x++) { const c = 74 + R() * 44; g.fillStyle = `rgb(${c | 0},${c + 4 | 0},${c + 12 | 0})`; g.fillRect(x * 46 + (y % 2) * 23, y * 32, 45, 31); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(x * 46 + (y % 2) * 23, y * 32 + 28, 46, 4) } }, { repeat: true }) }
export const stone = () => { const R = rng(8); return canvas(512, 512, (g, w, h) => { g.fillStyle = '#4b463f'; g.fillRect(0, 0, w, h); for (let y = 0; y < 11; y++) { let x = -30 * R(); while (x < w) { const b = 34 + R() * 60, c = 108 + R() * 58; g.fillStyle = `rgb(${c + 6 | 0},${c | 0},${c - 13 | 0})`; g.beginPath(); g.roundRect(x + 2, y * 47 + 2, b - 4, 43, 9); g.fill(); g.fillStyle = 'rgba(255,255,255,.09)'; g.fillRect(x + 6, y * 47 + 5, b - 14, 7); x += b } } }, { repeat: true }) }
/** Corrugated tin, painted then rusted. */
export const tin = (color, seed = 1) => { const R = rng(seed + 20); return canvas(256, 256, (g, w, h) => { g.fillStyle = color; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, 0, 6, h); g.fillStyle = 'rgba(255,255,255,.17)'; g.fillRect(x + 9, 0, 3, h) } for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(122,66,34,${R() * 0.38})`; g.fillRect(R() * w, R() * h, 3 + R() * 14, 8 + R() * 60) } }, { repeat: true }) }
export const water = () => { const R = rng(11); return canvas(512, 512, (g, w, h) => { g.fillStyle = '#5fa3a0'; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { const x = R() * w, y = R() * h, l = 14 + R() * 70, f = R() < 0.3; g.strokeStyle = f ? `rgba(240,250,248,${0.25 + R() * 0.5})` : `rgba(${R() < 0.5 ? '38,104,108' : '132,196,188'},.4)`; g.lineWidth = 1 + R() * (f ? 4 : 5); for (const o of [-w, 0]) { g.beginPath(); g.moveTo(x + o, y); g.quadraticCurveTo(x + o + l / 2, y + (R() - 0.5) * 14, x + o + l, y); g.stroke() } } }, { repeat: true }) }
export const puff = () => canvas(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 2, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.5, 'rgba(255,255,255,.55)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64) }, { aniso: 1 })
/** Torn edge and loose stones around a pothole. */
export const hole = () => { const R = rng(14); return canvas(256, 256, (g, w) => {
  const c = w / 2, blob = (r, j, fill) => { g.fillStyle = fill; g.beginPath(); for (let k = 0; k < 44; k++) { const a = (k / 44) * 6.28, q = r * (1 + 0.1 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 7) + (R() - 0.5) * j); g.lineTo(c + Math.cos(a) * q, c + Math.sin(a) * q) } g.fill() }
  blob(104, 0.12, 'rgba(36,34,32,.55)'); blob(94, 0.1, '#211e1b'); blob(84, 0.12, '#4c4136'); blob(60, 0.2, '#3f352b')
  for (let i = 0; i < 330; i++) { const a = R() * 6.28, r = R() * 118, v = 82 + R() * 90; g.fillStyle = `rgba(${v + 12 | 0},${v | 0},${v - 18 | 0},${r > 90 ? 0.6 : 0.95})`; const s = 2 + R() * 6; g.beginPath(); g.ellipse(c + Math.cos(a) * r, c + Math.sin(a) * r, s, s * 0.7, R() * 3, 0, 7); g.fill() }
}) }
export const zebra = () => { const R = rng(15); return canvas(512, 128, (g, w, h) => { g.fillStyle = '#3c3b3a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#e8b81c' : '#efece2'; g.beginPath(); const x = (i * w) / 12; g.moveTo(x, h); g.lineTo(x + 26, 0); g.lineTo(x + 50, 0); g.lineTo(x + 24, h); g.fill() } speckle(g, w, h, 1500, ['#4a4948', '#3a3938', '#5b5a58'], 5, R) }) }
const mirror = (t) => { t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; return t }
/** Turf seen from above: thousands of short blades over bare earth. Grey, so the terrain's own colour shows. */
export const turf = () => { const R = rng(31); return mirror(canvas(1024, 1024, (g, w, h) => { g.fillStyle = '#6a6a6a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { const x = R() * w, y = R() * h, r = 30 + R() * 120, q = g.createRadialGradient(x, y, 0, x, y, r), d = R() < 0.5; q.addColorStop(0, d ? 'rgba(48,48,48,.4)' : 'rgba(168,168,168,.3)'); q.addColorStop(1, 'rgba(110,110,110,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2) } for (let i = 0; i < 34000; i++) { const x = R() * w, y = R() * h, a = R() * 6.28, l = 5 + R() * 13, v = 60 + R() * R() * 170 | 0; g.strokeStyle = `rgba(${v},${v},${v},.8)`; g.lineWidth = 1 + R() * 1.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke() } }, { srgb: false, repeat: true })) }
// Noise that repeats every n cells, so tiles join without a seam
const ph = (x, y, n, k) => { x = ((x % n) + n) % n; y = ((y % n) + n) % n; let h = Math.imul(x + k * 57, 374761393) + Math.imul(y + k * 131, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
const pn = (x, y, n, k) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), a = ph(i, j, n, k), b = ph(i + 1, j, n, k), c = ph(i, j + 1, n, k), d = ph(i + 1, j + 1, n, k); return 2 * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) - 1 }
/** Weathered rock: soft ridges and fine grain. */
export const schist = () => canvas(512, 512, (g, w, h) => { const im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x / w, v = y / h, q = pn(u * 5, v * 5, 5, 1) * 0.5 + pn(u * 10, v * 10, 10, 2) * 0.25; let a = 0, m = 0.5; for (let o = 0, n = 6; o < 5; o++, n *= 2) { const r = 1 - Math.abs(pn(u * n + q, v * n + q * 1.4, n, o + 3)); a += r * r * m; m *= 0.52 } const b = pn(u * 64, v * 64, 64, 9) * 0.5 + pn(u * 128, v * 128, 128, 10) * 0.5, c = 255 * Math.min(1, Math.max(0, a * 0.78 - 0.08 + b * 0.09 + q * 0.12)), i = (y * w + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = c; im.data[i + 3] = 255 } g.putImageData(im, 0, 0) }, { srgb: false, repeat: true })
/** Broken mountain rock, tiling. Red: height, green and blue: which way it slopes (so relief can be filtered like any picture), alpha: sheltered hollows. */
export const crag = (N = 512) => {
  const H = new Float32Array(N * N), at = (x, y) => H[((y + N) % N) * N + ((x + N) % N)]
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, q = pn(u * 4, v * 4, 4, 21) * 0.55 + pn(u * 9, v * 9, 9, 22) * 0.22, w = pn(u * 5, v * 5, 5, 23) * 0.5; let a = 0, m = 0.5, k = 1
    for (let o = 0, n = 4; o < 6; o++, n *= 2) { let r = 1 - Math.abs(pn(u * n + q, v * n + w, n, o + 31)); r *= r * k; k = Math.min(1, r * 1.7); a += r * m; m *= 0.53 }
    const bed = v * 14 + q * 2.2 + u * 2, f = bed - Math.floor(bed), step = f < 0.78 ? f / 0.78 : (1 - f) / 0.22 // beds of harder and softer stone, each a small ledge
    H[y * N + x] = a * 0.82 + step * 0.13 * (0.6 + 0.8 * Math.abs(w))
  }
  const d = new Uint8Array(N * N * 4), R = 7; const sum = new Float32Array(N * N); // hollows: lower than what surrounds them
  { const t = new Float32Array(N * N); for (let y = 0; y < N; y++) { let c = 0; for (let x = -R; x <= R; x++) c += at(x, y); for (let x = 0; x < N; x++) { t[y * N + x] = c; c += at(x + R + 1, y) - at(x - R, y) } } for (let x = 0; x < N; x++) { let c = 0; for (let y = -R; y <= R; y++) c += t[((y + N) % N) * N + x]; for (let y = 0; y < N; y++) { sum[y * N + x] = c / (2 * R + 1) ** 2; c += t[((y + R + 1) % N) * N + x] - t[((y - R + N) % N) * N + x] } } }
  const B = (v) => Math.max(0, Math.min(255, Math.round(v)))
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, h = at(x, y), gx = (at(x + 1, y) - at(x - 1, y)) * N / 2, gy = (at(x, y + 1) - at(x, y - 1)) * N / 2; d[i] = B(h * 235); d[i + 1] = B(127.5 + gx * 7); d[i + 2] = B(127.5 + gy * 7); d[i + 3] = B(150 + (h - sum[y * N + x]) * 900) }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t
}
/** A spray of broad leaves for oaks and orchard trees. */
export const leaves = () => { const R = rng(33); return canvas(512, 512, (g, w, h) => { for (let i = 0; i < 16; i++) { g.strokeStyle = '#4a3a2c'; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w * (0.12 + R() * 0.76), h * (0.12 + R() * 0.76)); g.stroke() } for (let i = 0; i < 620; i++) { const a = R() * 6.28, r = Math.pow(R(), 0.6) * 0.45, x = w * (0.5 + Math.cos(a) * r), y = h * (0.5 + Math.sin(a) * r), c = 62 + R() * 92, t = R() * 6.28; g.save(); g.translate(x, y); g.rotate(t); g.fillStyle = `rgb(${c * 0.72 | 0},${c | 0},${c * 0.4 | 0})`; g.beginPath(); g.moveTo(-17, 0); g.quadraticCurveTo(0, -11, 17, 0); g.quadraticCurveTo(0, 11, -17, 0); g.fill(); g.strokeStyle = 'rgba(220,235,170,.3)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-15, 0); g.lineTo(15, 0); g.stroke(); g.restore() } }, { aniso: 4 }) }
/** Blue pine: long soft needles in tufts. */
export const pine = () => { const R = rng(34); return canvas(512, 256, (g, w, h) => { const tuft = (x, y, a, s) => { for (let i = 0; i < 46; i++) { const b = a + (R() - 0.5) * 2.5, l = s * (0.6 + R() * 0.5), c = 78 + R() * 78; g.strokeStyle = `rgb(${c * 0.68 | 0},${c * 0.98 | 0},${c * 0.78 | 0})`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(b) * l * 0.6, y + Math.sin(b) * l * 0.6, x + Math.cos(b) * l, y + Math.sin(b) * l + 4); g.stroke() } }; g.strokeStyle = '#5b4836'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w - 60, h / 2); g.stroke(); for (let i = 0; i < 15; i++) { const t = 0.12 + (i / 15) * 0.8, s = i % 2 ? 1 : -1, l = (1 - t * 0.55) * 88, x = t * (w - 60), x2 = x + l * 0.8, y2 = h / 2 + s * l; g.lineWidth = 2.4; g.strokeStyle = '#5b4836'; g.beginPath(); g.moveTo(x, h / 2); g.lineTo(x2, y2); g.stroke(); tuft(x2, y2, s * 0.8, 44); tuft((x + x2) / 2, (h / 2 + y2) / 2, s * 0.8, 38) } tuft(w - 66, h / 2, 0, 58) }, { aniso: 4 }) }
