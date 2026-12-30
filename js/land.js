// The ground as numbers: one height grid shared by the physics, the terrain mesh, the grass and the water.
import * as Q from './road.js'
import { clamp } from './noise.js'

export const AREA = { x0: -420, z0: -381, w: 840, d: 861, cell: 3 }
export const NX = AREA.w / AREA.cell + 1, NZ = AREA.d / AREA.cell + 1
export let H = null
export function buildHeights() {
  if (!H) { H = new Float32Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) H[j * NX + i] = Q.ground(AREA.x0 + i * AREA.cell, AREA.z0 + j * AREA.cell) }
  const pos = new Float32Array(NX * NZ * 3), idx = new Uint32Array((NX - 1) * (NZ - 1) * 6)
  for (let j = 0, k = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const n = j * NX + i; pos[n * 3] = AREA.x0 + i * AREA.cell; pos[n * 3 + 1] = H[n]; pos[n * 3 + 2] = AREA.z0 + j * AREA.cell; if (i < NX - 1 && j < NZ - 1) { idx.set([n, n + NX, n + 1, n + 1, n + NX, n + NX + 1], k); k += 6 } }
  return { pos, idx }
}
export function heightAt(x, z) {
  const u = clamp((x - AREA.x0) / AREA.cell, 0, NX - 1.001), v = clamp((z - AREA.z0) / AREA.cell, 0, NZ - 1.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, a = H[j * NX + i], b = H[j * NX + i + 1], c = H[(j + 1) * NX + i], d = H[(j + 1) * NX + i + 1]
  return f + g < 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g)
}
export const slopeAt = (x, z) => Math.hypot(heightAt(x + 2, z) - heightAt(x - 2, z), heightAt(x, z + 2) - heightAt(x, z - 2)) / 4
/** How deep the water is here; 0 on dry land. */
export function waterDepth(x, z, y) {
  const d = Math.abs(Q.riverZ(x) - z)
  if (d < 24) return Math.max(0, Q.RIVER_Y - y)
  if (Q.inLake(x, z) < 1.15) return Math.max(0, Q.LAKE.y - y)
  return 0
}
