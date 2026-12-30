// Seeded random numbers and smooth 2D noise.
export const rng = (seed) => () => ((seed = Math.imul(seed ^ (seed >>> 15), 1 | seed), seed ^= seed + Math.imul(seed ^ (seed >>> 7), 61 | seed)), ((seed ^ (seed >>> 14)) >>> 0) / 4294967296)
/** For large counts: never repeats within four billion calls. */
export const rngLong = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
export function noise(x, y) { // -1..1
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10)
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1)
  return 2 * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) - 1
}
export function fbm(x, y, o = 4) { let s = 0, a = 0.5; for (let k = 0; k < o; k++) { s += a * noise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= 0.5 } return s }
export function ridged(x, y, o = 5) { let s = 0, a = 0.5, w = 1; for (let k = 0; k < o; k++) { let n = 1 - Math.abs(noise(x, y)); n *= n * w; w = Math.min(1, n * 1.6); s += n * a; x = x * 2.07 + 31.3; y = y * 2.07 + 11.9; a *= 0.5 } return s }
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
export const lerp = (a, b, t) => a + (b - a) * t
