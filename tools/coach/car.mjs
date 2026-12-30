// Turns a set of proportions and drawings into a finished vehicle. +z is forwards, +x is the car's left, the ground is y = 0, z = 0 lies midway between the axles.
import { THREE, Mesh, Build, M, mat, clamp, lerp, smooth, curve, smin, smax, rmax, rmin, rbox, capsule, poly, arc, skin, thin, fromGeo, boxM, cylM, ballM, torusM, latheM, tubeM, plateM } from './lib.mjs'
const pw = (v, e) => Math.pow(v, e), V = (...a) => new THREE.Vector3(...a)
/** The same turned shape, drawn from the outside face inwards. */
const latheD = (p, ...a) => latheM([...p].reverse(), ...a)
const gauss = (t) => Math.exp(-t * t)

/** Rubber and alloy: outer face towards +x, centre at the origin. */
export function wheel({ R = 0.34, w = 0.22, rim = 0.225, style = 'five', face = '#c9ccce', deep = '#2a2c2f', lugs = 5, chunky = 0, cap = null }) {
  const b = new Build(), h = w / 2, N = 40, side = (s) => (m) => m
  // tyre: tread with grooves, shoulder, bulging wall with ribs, bead
  const P = [[rim, h * 0.72], [rim + 0.012, h * 0.86], [lerp(rim, R, 0.3), h * 0.985], [lerp(rim, R, 0.34), h * 1.0], [lerp(rim, R, 0.52), h * 1.03], [lerp(rim, R, 0.56), h * 1.018], [lerp(rim, R, 0.78), h * 0.985], [R - 0.016, h * 0.9], [R - 0.005, h * 0.8], [R, h * 0.68]]
  const T = []; for (const g of [0.36, 0]) T.push([R, h * (g + 0.075)], [R - 0.009, h * (g + 0.06)], [R - 0.009, h * (g - 0.06)], [R, h * (g - 0.075)])
  const half = [...P, ...T.slice(0, 5)], prof = [...half, ...half.map(([r, y]) => [r, -y]).reverse()]
  b.add(latheD(prof.map(([r, y]) => [r, y]), N, 0.45).rot(0, 0, -Math.PI / 2), M.rubber)
  { const n = chunky ? 22 : 34, o = [], d = chunky ? 0.016 : 0.004; for (let k = 0; k < n; k++) for (const s of [-1, 1]) { const a = ((k + (s > 0 ? 0.5 : 0)) / n) * Math.PI * 2; o.push(boxM(h * (chunky ? 0.34 : 0.24), d * 2, ((2 * Math.PI * R) / n) * (chunky ? 0.56 : 0.72)).rot(0, 0, chunky ? 0 : -0.2 * s).move(s * h * (chunky ? 0.74 : 0.62), R - 0.002, 0).rot(a, 0, 0)); if (chunky) o.push(boxM(h * 0.5, d * 1.7, ((2 * Math.PI * R) / n) * 0.44).rot(0, 0.35 * s, 0).move(s * h * 0.22, R - 0.002, 0).rot(a + 0.08, 0, 0)) } b.add(o, M.rubber) }
  const F = mat(face, 0.22, 0.95), K = mat(deep, 0.35, 0.8)
  // rim: outer flange, barrel
  b.add(latheM([[rim + 0.006, h * 0.74], [rim + 0.013, h * 0.83], [rim + 0.006, h * 0.88], [rim - 0.008, h * 0.86], [rim - 0.017, h * 0.7]], N, 0.6).rot(0, 0, -Math.PI / 2), style === 'steel' ? K : F)
  b.add(latheD([[rim - 0.017, h * 0.7], [rim - 0.028, h * 0.3], [rim - 0.03, -h * 0.75]], N, 0.6).rot(0, 0, -Math.PI / 2).flip(), K)
  // brake disc, seen through the spokes
  b.add(latheD([[0.05, h * 0.02], [rim * 0.74, h * 0.02], [rim * 0.74, -h * 0.1]], 28, 0.5).rot(0, 0, -Math.PI / 2), M.steel); b.add(latheD([[0, h * 0.2], [rim * 0.36, h * 0.2], [rim * 0.36, -0.01]], 20, 0.5).rot(0, 0, -Math.PI / 2), M.gun)
  const r0 = 0.055, r1 = rim - 0.012, z = (r) => h * lerp(0.56, 0.74, smooth(r0, r1, r)) // face curves in towards the hub
  /** One spoke: centre line angle(t), half width(t), with bevelled, two-tone edges. */
  const spoke = (ang, wid, dep = 0.022, lift = 0, a0 = r0 * 0.8, a1 = r1 + 0.004) => { const n = 7, top = new Mesh(), sd = new Mesh(); for (let k = 0; k <= n; k++) { const t = k / n, r = lerp(a0, a1, t), a = ang(t), wd = wid(t), x = z(r) + lift, c = Math.cos(a), s = Math.sin(a), pt = (o, X) => [X, r * c - o * s, r * s + o * c], bv = Math.min(0.005, wd * 0.35)
      top.p.push(...pt(-wd + bv, x), ...pt(wd - bv, x)); top.n.push(1, 0, 0, 1, 0, 0); for (const g of [-1, 1]) { sd.p.push(...pt(g * (wd - bv), x), ...pt(g * wd, x - bv), ...pt(g * wd, x - bv), ...pt(g * wd * 0.9, x - dep)); const nb = [0.7, -s * g * 0.7, c * g * 0.7], ns = [0.1, -s * g, c * g]; sd.n.push(...nb, ...nb, ...ns, ...ns) } if (k < n) { const q = k * 2; top.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); const e = k * 8; for (const [u, v, f] of [[0, 1, 0], [2, 3, 0], [4, 5, 1], [6, 7, 1]]) f ? sd.i.push(e + u, e + u + 8, e + v, e + v, e + u + 8, e + v + 8) : sd.i.push(e + u, e + v, e + u + 8, e + v, e + v + 8, e + u + 8) } }
    return [top, sd] }
  const put = (list) => { for (const [t, s] of list) { b.add(t, F); b.add(s, K) } }
  const all = (n, f) => Array.from({ length: n }, (_, k) => f((k / n) * Math.PI * 2, k))
  if (style === 'five') put(all(5, (a) => [-1, 1].map((g) => spoke((t) => a + g * lerp(0.19, 0.2, t), (t) => lerp(0.012, 0.0145, t)))).flat())
  else if (style === 'ten') put(all(10, (a, k) => spoke((t) => a + 0.05 * Math.sin(t * 3), (t) => lerp(0.009, 0.015, t), 0.024, k % 2 ? -0.004 : 0)))
  else if (style === 'blade') put(all(5, (a) => [spoke((t) => a + 0.35 * t, (t) => lerp(0.017, 0.04, t)), spoke((t) => a + 0.62 + 0.2 * t, (t) => lerp(0.009, 0.012, t), 0.024, -0.007)]).flat())
  else if (style === 'six') put(all(6, (a) => spoke((t) => a, (t) => lerp(0.026, 0.032 + 0.012 * Math.sin(t * 3), t), 0.028)))
  else if (style === 'mesh') put(all(9, (a) => [-1, 1].map((g) => spoke((t) => a + g * 0.17 * t, (t) => lerp(0.009, 0.0115, t), 0.02, g * 0.0012))).flat())
  else if (style === 'steel') { b.add(latheD([[0.03, h * 0.46], [0.075, h * 0.46], [0.1, h * 0.58], [rim * 0.62, h * 0.6], [rim * 0.8, h * 0.42], [rim - 0.018, h * 0.4]], N, 0.6).rot(0, 0, -Math.PI / 2), F); b.add(all(10, (a) => latheD([[0, 0.0015], [0.0165, 0.001]], 10).rot(0, 0, -Math.PI / 2).move(h * 0.525, 0, 0).move(0, rim * 0.71, 0).rot(a, 0, 0)), M.cavity) }
  else if (style === 'cover') { put(all(7, (a) => spoke((t) => a, (t) => lerp(0.02, 0.05, t), 0.018, -0.002))); b.add(latheD([[0.03, h * 0.5], [rim - 0.02, h * 0.55]], N).rot(0, 0, -Math.PI / 2), M.plastic) }
  b.add(latheD([[0, h * 0.64], [0.028, h * 0.635], [0.032, h * 0.6], [0.034, h * 0.55], [0.062, h * 0.55], [0.07, h * 0.42]], 24, 0.4).rot(0, 0, -Math.PI / 2), cap ? mat(cap, 0.3, 0.3) : F)
  b.add(all(lugs, (a) => cylM(0.0085, 0.0085, 0.012, 6).rot(0, 0, -Math.PI / 2).move(h * 0.56, 0.049, 0).rot(a, 0, 0)), M.steel)
  return b.parts
}

/** A seat: cushion, bolsters, reclined back, head rest. Hip point at the origin. */
export function seat({ w = 0.5, back = 0.6, rake = 0.36, main = M.cloth, side = M.leather, head = true, bench = 0, base = 0.3 } = {}) {
  const W = (bench || w) / 2, c = Math.cos(rake), s = Math.sin(rake), sp = bench ? Math.round(bench / 0.46) : 1
  const f = (x, y, z) => { const ax = Math.abs(x), pad = bench ? 0.008 * Math.cos((x / bench) * sp * Math.PI * 2) : 0
    let d = rbox(x, y + 0.085 - 0.02 * smooth(0.0, 0.3, z) - pad, z - 0.13, W, 0.075, 0.27, 0.05)
    if (!bench) d = smin(d, capsule(ax, y, z, [W - 0.045, -0.035, -0.08], [W - 0.05, -0.02, 0.36], 0.048, 0.042), 0.05)
    const Y = (y + 0.02) * c - (z + 0.14) * s, Z = (y + 0.02) * s + (z + 0.14) * c // along the back
    let q = rbox(x, Y - back / 2, Z + 0.02 + pad - 0.02 * gauss((Y - 0.2) / 0.12), W - 0.015 - 0.045 * smooth(0.3, back, Y), back / 2, 0.055, 0.045)
    if (!bench) q = smin(q, capsule(ax, Y, Z, [W - 0.05, 0.06, 0.035], [W - 0.085, back - 0.12, 0.03], 0.046, 0.032), 0.045)
    d = smin(d, q, 0.03)
    if (head) for (const hx of bench ? (sp > 2 ? [-bench / 2 + 0.24, bench / 2 - 0.24] : [-bench / 4, bench / 4]) : [0]) d = Math.min(d, rbox(x - hx, Y - back - 0.115, Z + 0.005, 0.13, 0.078, 0.045, 0.04))
    return d }
  const m = skin(f, [-W - 0.07, -0.22, -0.55], [W + 0.07, 1.0, 0.46], 0.017), [mid, rest] = m.split((x, y, z, a, b2, c2) => Math.max(bench ? -1 : Math.abs(x) - W + 0.085, -(b2 * s + c2 * c) * 0.02 + 0.003, -Infinity))
  const o = [[thin(mid, 0.0022, { normals: 0.12 }), main], [thin(rest, 0.0022, { normals: 0.12 }), side]]
  if (head) for (const hx of bench ? (sp > 2 ? [-bench / 2 + 0.24, bench / 2 - 0.24] : [-bench / 4, bench / 4]) : [0]) for (const k of [-0.05, 0.05]) o.push([cylM(0.006, 0.006, 0.12, 6).move(0, back + 0.02, 0).rot(-rake, 0, 0).move(hx + k, -0.02, -0.15), M.chrome])
  if (!bench && base) o.push([boxM(w * 0.7, 0.06, 0.4, 0.01).move(0, -0.2, 0.1), M.plastic], ...[-1, 1].map((k) => [boxM(0.03, 0.03, 0.5).move(k * w * 0.33, -base + 0.02, 0.1), M.steel]), ...[-1, 1].map((k) => [boxM(0.03, Math.max(0.02, base - 0.22), 0.3).move(k * w * 0.33, -(base + 0.2) / 2, 0.1), M.plastic]))
  return o
}

const RIM = { three: [Math.PI / 2 + Math.PI, 0.12, Math.PI - 0.12], four: [0.35, Math.PI - 0.35, -0.55, Math.PI + 0.55] }
export function steering(r = 0.185, spokes = 'three', badge = '#b9bdc0') {
  const o = [[torusM(r, 0.0165, 40, 9), M.leather]], hub = skin((x, y, z) => smin(rbox(x, y, z, 0.078, 0.062, 0.022, 0.02), rbox(x, y + 0.03, z, 0.045, 0.06, 0.02, 0.018), 0.02), [-0.1, -0.12, -0.05], [0.1, 0.09, 0.05], 0.011); o.push([thin(hub.move(0, 0, -0.01), 0.001), M.dash], [cylM(0.019, 0.019, 0.006, 18).rot(Math.PI / 2, 0, 0).move(0, 0.008, -0.034), mat(badge, 0.2, 1)])
  for (const a of RIM[spokes]) o.push([boxM(r - 0.04, 0.034, 0.012, 0.005).move(r / 2 + 0.02, 0, 0).rot(0, 0, a), M.dash], [boxM(r * 0.42, 0.014, 0.015, 0.004).move(r * 0.62, 0, -0.002).rot(0, 0, a), M.satin])
  return o // the driver sees its -z side
}

export function buildCar(s) {
  const b = new Build(), zf = s.wb / 2, zr = -s.wb / 2, ZF = zf + s.fo, ZR = zr - s.ro, R = s.R, Ra = R + (s.archGap ?? 0.05), D = s.drv ?? -1 // -1: driver sits on the right, as in India
  const W = curve(s.plan), top = curve(s.top), bot = curve(s.bot), ins = curve(s.section), nose = curve(s.nose), tail = curve(s.tail), roof = curve(s.roof), G = s.glass, h = s.cell ?? 0.016
  const wz = [zf, zr], arch = (y, z) => Math.min(Math.hypot(z - zf, y - R) - Ra, Math.hypot(z - zr, y - R) - Ra), square = s.archSquare ?? 0
  const archD = square ? (y, z) => { const q = (c) => { const a = Math.abs(z - c), t = (z - c) * (c > 0 ? 1 : -1); return rmax(rmax(a - Ra - 0.02, y - R - Ra * 0.94, square), (y - R + a) * 0.7071 - Ra * 1.1, square * 0.6) }; return Math.min(q(zf), q(zr)) } : arch
  const feats = s.feats ?? [], width = (y, z) => { const e = archD(y, z); let w = W(z) - ins(y) + (s.flare ?? 0.02) * gauss((e - 0.045) / (s.flareW ?? 0.06)) * smooth(0.1, 0.3, y); for (const f of feats) w += f(y, z); return w }
  const low = (x, y, z) => { const ax = Math.abs(x), w0 = W(z), u = ax / w0, side = ax - width(y, z); let d = rmax(side, y - (top(z) - (s.crown ?? 0.05) * u * u + (s.hood ? s.hood(ax, z) : 0)), s.rTop ?? 0.055); d = rmax(d, bot(z) - y, s.rBot ?? 0.05); d = rmax(d, z - (ZF + nose(y) - s.fk * pw(u, s.fe ?? 2.4)), s.rF ?? 0.07); return rmax(d, ZR - tail(y) + s.rk * pw(u, s.re ?? 2.6) - z, s.rR ?? 0.06) }
  const line = ([z0, y0], [z1, y1], bend) => { const dz = z1 - z0, dy = y1 - y0, l = Math.hypot(dz, dy); return (ax, y, z) => ((z + bend * ax * ax - z0) * dy - (y - y0) * dz) / l }, ws = line(G.w0, G.w1, G.bend ?? 0.16), rg = line(G.r1, G.r0, -(G.rbend ?? 0.1))
  const wb2 = curve(G.belt), wr = curve(G.top), yb = G.yb, sideAt = (y, z) => { const t = clamp((y - yb) / (G.yt - yb), -0.3, 1.1); return lerp(wb2(z), wr(z), t) + (G.barrel ?? 0.012) * 4 * t * (1 - t) }
  const cab = (x, y, z) => { const ax = Math.abs(x); let d = rmax((ax - sideAt(y, z)) * 0.96, y - (roof(z) - (G.crown ?? 0.045) * pw(ax / 0.6, 2)), G.rr ?? 0.07); d = rmax(d, ws(ax, y, z), G.ra ?? 0.05); d = rmax(d, rg(ax, y, z), G.rc ?? 0.05); return Math.max(d, yb - 0.16 - y, z - G.w0[0] - 0.06, G.r0[0] - z) }
  const F = s.open ? low : (x, y, z) => smin(low(x, y, z), cab(x, y, z), s.blend ?? 0.022), F1 = s.fender ? (x, y, z) => { const ax = Math.abs(x), f = s.fender, e = archD(y, z); return Math.min(F(x, y, z), Math.max(rmax(Math.abs(e - f.t * 0.6) - f.t * 0.5, Math.abs(ax - (f.x0 + f.x1) / 2) - (f.x1 - f.x0) / 2, 0.018), f.y - y)) } : F, SF = s.extra ? (x, y, z) => s.extra(F1(x, y, z), x, y, z) : F1
  const xmax = Math.max(...s.plan.map((p) => p[1]), s.fender?.x1 ?? 0) + 0.08, ymax = (s.H ?? 1.7) + 0.05
  let shell = skin(SF, [-xmax, 0.05, ZR - 0.12], [xmax, ymax, ZF + 0.12], h)
  /** The bodywork's outside face at height y, station z. */
  const face = (y, z) => { let a = 0.2, c = xmax; for (let k = 0; k < 26; k++) { const m = (a + c) / 2; SF(m, y, z) < 0 ? (a = m) : (c = m) } return a }
  const frontAt = (x, y) => { let a = 0, c = ZF + 0.12; for (let k = 0; k < 26; k++) { const m = (a + c) / 2; SF(x, y, m) < 0 ? (a = m) : (c = m) } return a }, backAt = (x, y) => { let a = 0, c = ZR - 0.12; for (let k = 0; k < 26; k++) { const m = (a + c) / 2; SF(x, y, m) < 0 ? (a = m) : (c = m) } return a }
  // ---------- regions, all as distances: below zero is inside ----------
  const Df = s.wrapF ?? 0.85, Db = s.wrapR ?? 0.85, uF = (x, z) => Math.atan2(Math.abs(x), z - ZF + Df) * Df, uR = (x, z) => Math.atan2(Math.abs(x), ZR + Db - z) * Db
  const onF = (z) => (ZF - Df * 0.9 - z) * 0.5, onR = (z) => (z - ZR - Db * 0.9) * 0.5
  const front = (P, r) => { const f = poly(P, r); return (x, y, z) => Math.max(f(uF(x, z), y), onF(z)) }, back = (P, r) => { const f = poly(P, r); return (x, y, z) => Math.max(f(uR(x, z), y), onR(z)) }
  const sideways = (P, r) => { const f = poly(P, r); return (x, y, z) => Math.max(f(z, y), 0.42 - Math.abs(x)) }
  const doors = s.doors.map((d) => ({ ...d, f: sideways(d.poly, d.r ?? 0.05) })), drv = doors[0], windows = s.windows.map((w) => ({ ...w, f: sideways(w.poly, w.r ?? 0.03) }))
  const wsf = G.wsPoly && poly(G.wsPoly, 0.05), slope = (a, z, y) => { const dz = a[1][0] - a[0][0], dy = a[1][1] - a[0][1], l = Math.hypot(dz, dy); return ((z - a[0][0]) * dz + (y - a[0][1]) * dy) / l }
  const screens = []; if (!s.open) {
    const L0 = Math.hypot(G.w1[0] - G.w0[0], G.w1[1] - G.w0[1]), L1 = Math.hypot(G.r1[0] - G.r0[0], G.r1[1] - G.r0[1]), wa = G.wsw ?? [wb2(G.w0[0]) - 0.075, wr(G.w1[0]) - 0.07], ra = G.rgw ?? [wb2(G.r0[0]) - 0.11, wr(G.r1[0]) - 0.1], pf = poly([[-1, G.wl ?? 0.045], [wa[0], G.wl ?? 0.045], [wa[1], L0 - 0.05], [-1, L0 - 0.05]], 0.05), pr = poly([[-1, G.rl ?? 0.05], [ra[0], G.rl ?? 0.05], [ra[1], L1 - 0.05], [-1, L1 - 0.05]], 0.06)
    screens.push({ f: (x, y, z, a, c, n) => Math.max(pf(Math.abs(x), slope([G.w0, G.w1], z + (G.bend ?? 0.16) * x * x, y)), 0.12 - n * 0.5 - c * 0.12, -Math.abs(ws(Math.abs(x), y, z)) * 0 + Math.abs(ws(Math.abs(x), y, z)) - 0.05), id: 'ws', frit: 0.03 }, { f: (x, y, z, a, c, n) => Math.max(pr(Math.abs(x), slope([G.r0, G.r1], z - (G.rbend ?? 0.1) * x * x, y)), Math.abs(rg(Math.abs(x), y, z)) - 0.05), id: 'rg', frit: 0.022, tint: 'dark' }) }
  if (s.sunroof) { const [z0, z1, w] = s.sunroof, f = poly([[-1, z1], [w, z1], [w, z0], [-1, z0]], 0.05); screens.push({ f: (x, y, z, a, c) => Math.max(f(Math.abs(x), z), (0.6 - c) * 0.3), id: 'sun', tint: 'dark', frit: 0.012 }) }
  const wins = [...windows.map((w) => ({ frit: 0.011, ...w })), ...screens], dlo = s.dlo && sideways(s.dlo, s.dloR ?? 0.04)
  const FA = s.face, BA = s.rear, lampsF = (FA.lamps ?? []).map((l) => ({ ...l, f: front(l.poly, l.r ?? 0.02) })), grilles = (FA.grilles ?? []).map((l) => ({ ...l, f: front(l.poly, l.r ?? 0.03) })), lampsR = (BA.lamps ?? []).map((l) => ({ ...l, f: back(l.poly, l.r ?? 0.02) })), patches = [...(FA.patches ?? []).map((l) => ({ ...l, f: front(l.poly, l.r ?? 0.03) })), ...(BA.patches ?? []).map((l) => ({ ...l, f: back(l.poly, l.r ?? 0.03) })), ...(s.sidePatches ?? []).map((l) => ({ ...l, f: sideways(l.poly, l.r ?? 0.03) }))]
  const clad = s.clad ? (x, y, z) => { const e = archD(y, z); return Math.min(e - s.clad.arch, Math.max(y - s.clad.sill(z), -9)) } : null
  const gaps = doors.map((d) => [d.f, () => -1])
  if (s.hoodLine) { const f = poly([[-1, s.hoodLine.z0], [s.hoodLine.w0, s.hoodLine.z0], [s.hoodLine.w1, s.hoodLine.z1], [-1, s.hoodLine.z1]], 0.05); gaps.push([(x, y, z) => f(Math.abs(x), z), (x, y, z, a, c) => Math.max((0.25 - c) * 0.1, top(z) - 0.16 - y)]) }
  if (s.gate) { const f = poly(s.gate, 0.05); gaps.push([(x, y, z) => f(Math.abs(x), y), (x, y, z, a, c, n) => Math.max(z - ZR - 0.75, n * 0.1 + 0.005)]) }
  const cuts = [...(s.cuts ?? [])]; if (s.flap) gaps.push([(x, y, z) => rbox(0, y - s.flap.y, z - s.flap.z, 1, 0.075, 0.08, 0.03), (x) => 0.4 - x * s.flap.side])

  { // finer skin wherever something small will be cut
    const fine = [...lampsF, ...lampsR].map((l) => l.f), edge = [...wins.map((w) => w.f), ...grilles.map((l) => l.f), ...patches.map((l) => l.f), ...doors.map((d) => d.f), (x, y, z) => Math.max(archD(y, z), 0.4 - Math.abs(x))]
    shell = shell.refine((...a) => Math.min(...edge.map((f) => Math.abs(f(...a))), ...gaps.map(([f, lim]) => Math.max(Math.abs(f(...a)), lim(...a))), ...fine.map((f) => f(...a))), 1).refine((...a) => Math.min(...fine.map((f) => f(...a)), ...grilles.map((l) => Math.max(l.f(...a), 0) + (l.fine ? 0 : 9))), 1) }
  const shell0 = shell
  // ---------- wheel arches ----------
  { const [gone, rest] = shell.split((x, y, z) => Math.max(archD(y, z), 0.45 - Math.abs(x))); shell = rest
    b.add(thin(shell.walls((x) => [-Math.sign(x) * 0.035, 0, 0], (x, y, z) => Math.abs(archD(y, z)) < 0.004 && Math.abs(x) > 0.46), 0.0012), clad ? M.plastic : M.paint)
    for (const c of wz) for (const k of [-1, 1]) { const o = new Mesh(), n = 18, x0 = Math.abs(face(R + Ra * 0.6, c)) - 0.03, x1 = 0.5; if (x0 < 0.52) continue; const at = (q) => { const a = -0.12 + ((Math.PI + 0.24) * q) / n; let r = Ra + 0.012; if (square) { let lo2 = 0, hi2 = Ra * 1.6; for (let k2 = 0; k2 < 22; k2++) { const m2 = (lo2 + hi2) / 2; archD(R + Math.sin(a) * m2, c + Math.cos(a) * m2) < 0 ? (lo2 = m2) : (hi2 = m2) } r = lo2 + 0.012 } return [a, r] }; for (let q = 0; q <= n; q++) { const [a, r] = at(q); for (const X of [x0, x1]) { o.p.push(k * X, R + Math.sin(a) * r, c + Math.cos(a) * r); o.n.push(0, -Math.sin(a), -Math.cos(a)) } if (q < n) { const e = q * 2; k > 0 ? o.i.push(e, e + 1, e + 2, e + 1, e + 3, e + 2) : o.i.push(e, e + 2, e + 1, e + 1, e + 2, e + 3) } } b.add(o, M.under); b.add(plateDisc(k * x1, R, c, at, n, k), M.under) } }
  // ---------- the driver's door comes away from the rest ----------
  const isDrv = (x) => D * x > 0, dF = (x, y, z) => (isDrv(x) ? drv.f(x, y, z) : 1); let [doorSkin, bodySkin] = s.noDoor ? [new Mesh(), shell] : shell.split((x, y, z) => dF(x, y, z))
  const jamb = 0.05
  if (!s.noDoor) { const near = (x, y, z) => isDrv(x) && Math.abs(drv.f(x, y, z)) < 0.004; const seal = (skin2, k, node) => { const [up, lo] = skin2.walls((x, y, z, n) => { const q = y > yb + 0.01 ? Math.min(jamb * k, 0.024) : jamb * k; return [-n[0] * q, -n[1] * q, 0] }, near).split((x, y) => yb + 0.01 - y); b.add(thin(lo, 0.0015), M.paint, node); b.add(thin(up, 0.0015), M.belt, node) }; seal(doorSkin, 1, 'door'); seal(bodySkin, 1.5, 'body') }

  function dress(m, node) {
    let r = m; const cutR = (f) => { const [i, o] = r.split(f); r = o; return i }, add = (q, mt, o = {}) => b.add(thin(q, o.err ?? 0.0007), mt, node)
    // glass, each pane set a few millimetres in, with a black edge
    for (const w of wins) { const pane = cutR(w.f); if (!pane.i.length) continue; b.glass(thin(pane.offset(-0.0045), 0.0008), node, w.tint ?? s.tint ?? 'window'); add(r.walls((x, y, z, n) => [-n[0] * 0.03, -n[1] * 0.03, -n[2] * 0.03], (x, y, z) => Math.abs(w.f(x, y, z, 0, 1, 1)) < 0.0015), M.plastic, { err: 0.0012 }); add(cutR((...a) => w.f(...a) - w.frit), M.gloss) }
    if (dlo) add(cutR(dlo), s.dloMat ?? M.gloss)
    // lamps: a clear cover over a dark housing with real light elements in it
    for (const l of [...lampsF.map((l) => ({ ...l, dir: 1 })), ...lampsR.map((l) => ({ ...l, dir: -1 }))]) {
      const c = cutR(l.f); if (!c.i.length) continue; const inside = c.offset(-0.012), u = l.dir > 0 ? uF : uR
      b.glass(thin(c, 0.0008), node, l.cover ?? (l.dir > 0 ? 'lens' : 'red')); add(c.walls((x, y, z, n) => [-n[0] * 0.075, -n[1] * 0.075, -n[2] * 0.075]).flip(), l.dir > 0 ? M.gloss : M.redDark, { err: 0.002 }); add(c.offset(-0.075), l.bed ?? (l.dir > 0 ? mat('#23262a', 0.25, 0.7) : M.redDark), { err: 0.002 })
      for (const e of l.lights ?? []) { // bands following the outline, bars or shapes, standing up from the housing
        const g = e.band ? (x, y, z) => { const d = l.f(x, y, z); return Math.max(Math.abs(d + e.band[0]) - e.band[1], e.only ? e.only(u(x, z), y) : -9) } : (() => { const p = poly(e.poly, e.r ?? 0.008); return (x, y, z) => p(u(x, z), y) })()
        const [on] = c.offset(-(e.deep ?? 0.02)).split((x, y, z) => g(x, y, z)); if (!on.i.length) continue; add(on, e.m ?? (l.dir > 0 ? M.drl : M.red), { err: 0.001 }); add(on.walls((x, y, z, n) => [-n[0] * (e.h ?? 0.018), -n[1] * (e.h ?? 0.018), -n[2] * (e.h ?? 0.018)]), e.edge ?? e.m ?? (l.dir > 0 ? M.drl : M.red), { err: 0.0015 }) }
      for (const [pu, py, pr] of l.projectors ?? []) for (const k of [-1, 1]) { let best = null, bd = 1; c.each((x, y, z, nx, ny, nz) => { if (Math.sign(x) !== k) return; const d = Math.hypot(u(x, z) - pu, y - py); if (d < bd) { bd = d; best = [x, y, z] } }); if (!best || bd > 0.03) continue; const at = (q, dz) => q.move(best[0], best[1], best[2] - l.dir * dz), tr = (q) => q.rot((l.dir * Math.PI) / 2, 0, 0)
        b.add(at(tr(latheD([[pr * 0.98, -0.02], [pr * 1.12, 0.012], [pr * 1.3, 0.016], [pr * 1.34, -0.03]], 28, 0.5)), 0.045), l.bezel ?? M.chrome, node); b.add(at(tr(latheD([[0, 0.02], [pr * 0.5, 0.016], [pr * 0.85, 0.004], [pr, -0.014]], 24)), 0.045), l.dir > 0 ? M.beam : M.red, node) } }
    // grilles and intakes: a dark hollow with bars that follow the curve of the nose
    for (const l of grilles) { const c = cutR(l.f); if (!c.i.length) continue; add(c.offset(-(l.deep ?? 0.07)), M.cavity, { err: 0.003 }); add(c.walls((x, y, z, n) => [-n[0] * 0.07, -n[1] * 0.07, -n[2] * 0.07]).flip(), M.gloss, { err: 0.002 })
      const inset = c.offset(-(l.inset ?? 0.012)); if (l.bars) { const [on] = inset.split((x, y, z) => l.bars(uF(x, z), y, x)); add(on, l.m ?? M.gloss, { err: 0.0011 }); add(on.walls((x, y, z, n) => [-n[0] * 0.02, -n[1] * 0.02, -n[2] * 0.02]), M.cavity, { err: 0.002 }) }
      if (l.frame) { const [ring] = r.split((...a) => l.f(...a) - l.frame); r = r.split((...a) => l.f(...a) - l.frame)[1]; const up = ring.offset(0.006); add(up, l.fm ?? M.chrome); add(up.walls((x, y, z, n) => [-n[0] * 0.012, -n[1] * 0.012, -n[2] * 0.012]), l.fm ?? M.chrome, { err: 0.0012 }) } }
    for (const l of patches) { const c = cutR(l.f); if (!c.i.length) continue; if (l.sink) { add(c.offset(-l.sink), l.m); add(c.walls((x, y, z, n) => [-n[0] * l.sink, -n[1] * l.sink, -n[2] * l.sink]).flip(), l.m, { err: 0.0015 }) } else if (l.raise) { const up = c.offset(l.raise); add(up, l.m); add(up.walls((x, y, z, n) => [-n[0] * l.raise * 1.4, -n[1] * l.raise * 1.4, -n[2] * l.raise * 1.4]), l.m, { err: 0.0015 }) } else add(c, l.m) }
    // seams: real grooves, a few millimetres wide and deep
    for (const [f, lim] of gaps) { r = Mesh.join(r.split((...a) => f(...a) || 1e-4)); const g = cutR((...a) => Math.max(Math.abs(f(...a)) - 0.0026, lim(...a))); if (!g.i.length) continue; add(g.offset(-0.005), M.gap, { err: 0.0011 }); add(r.walls((x, y, z, n) => [-n[0] * 0.005, -n[1] * 0.005, -n[2] * 0.005], (x, y, z) => Math.abs(Math.abs(f(x, y, z, 0, 1, 1)) - 0.0026) < 0.0004 && lim(x, y, z, 0, 1, -1) < 0), M.gap, { err: 0.002 }) }
    for (const f of cuts) { const g = cutR((...a) => f(...a)); if (g.i.length) add(g.offset(-0.004), M.gap) }
    add(cutR((x, y, z, a, c) => Math.max(c + 0.75, y - bot(z) - 0.1)), M.under, { err: 0.003 })
    if (clad) { const c = cutR(clad), up = c.offset((x, y, z) => 0.004); add(up, M.plastic); add(up.walls((x, y, z, n) => [-n[0] * 0.006, -n[1] * 0.006, -n[2] * 0.006], (x, y, z) => Math.abs(clad(x, y, z)) < 0.012), M.plastic, { err: 0.0015 }) }
    if (s.two) add(cutR(s.two), M.paint2)
    add(r, M.paint)
  }
  dress(bodySkin, 'body'); if (!s.noDoor) dress(doorSkin, 'door')

  // ---------- inside faces of the body ----------
  const I = s.cabin, trimLow = s.trim?.low ?? M.dash, trimHigh = s.trim?.high ?? M.headliner
  if (!s.open) { // pillars and roof lining follow the outside skin exactly; below the windows a moulded panel stands in
    let up = shell0.split((x, y, z) => Math.max(yb - 0.03 - y, z - G.w0[0] + 0.02))[0]; for (const w of wins) up = up.split(w.f)[1]; up = up.offset(-0.03).flip()
    const [ud, ub] = s.noDoor ? [new Mesh(), up] : up.split((x, y, z) => dF(x, y, z)); for (const [q, node] of [[ud, 'door'], [ub, 'body']]) { b.add(thin(q, 0.004, { normals: 0.1 }), trimHigh, node) }
    let inner = skin(SF, [-xmax, I.floor - 0.03, I.z1 - 0.03], [xmax, ymax, I.z0 + 0.03], 0.026, { iso: -0.05 }).flip(); inner = inner.split((x, y, z) => rbox(0, y - ymax / 2 - I.floor / 2, z - (I.z0 + I.z1) / 2, 3, (ymax - I.floor) / 2, (I.z0 - I.z1) / 2, 0.02))[0]
    for (const w of wins) inner = inner.split((x, y, z, a, c, n) => w.f(x, y, z, -a, -c, -n) - 0.006)[1]
    const piece = (m, node) => { const [lo2] = m.split((x, y, z) => y - (yb + 0.0)); b.add(lo2.walls((x) => [Math.sign(x) * 0.04, 0.004, 0], (x, y) => Math.abs(y - yb) < 0.004), trimLow, node); const [band, lo3] = lo2.split((x, y) => Math.max(yb - 0.3 - y, y - yb + 0.12)); b.add(thin(lo3, 0.003), trimLow, node); b.add(thin(band, 0.003), s.trim?.mid ?? M.dashLight, node); }
    if (s.noDoor) piece(inner, 'body'); else { const [di, bi] = inner.split((x, y, z) => dF(x, y, z)); piece(bi, 'body'); piece(di, 'door') } }
  // ---------- fittings ----------
  const both = (f) => [f(-1), f(1)], sd = (k) => (k === D && !s.noDoor ? 'door' : 'body')
  // handles, mirrors, wipers, plates, rails, exhaust
  doors.forEach((d, q) => { for (const k of [-1, 1]) { const [z, y] = d.handle, X = face(y, z), node = q === 0 ? sd(k) : 'body'; b.add(boxM(0.014, 0.05, 0.17, 0.006).move(k * (X - 0.004), y - 0.002, z), M.gloss, node); b.add(thin(skin((a, c, e) => smax(rbox(a, c, e, 0.02, 0.0135, 0.105, 0.0125), -rbox(a + 0.02, c, e, 0.022, 0.03, 0.066, 0.01), 0.008), [-0.03, -0.02, -0.12], [0.03, 0.02, 0.12], 0.008), 0.0006).scale(k, 1, 1).move(k * (X + 0.017), y, z), s.handle ?? M.paint, node) } })
  { const m = s.mirror, node = (k) => (s.heavy ? 'body' : sd(k)); for (const k of [-1, 1]) { const [mx, my, mz] = m.at, cap2 = skin((x, y, z) => smax(rbox(x, y, z + 0.012, m.w / 2, m.h / 2, 0.075, 0.045), z * 1 - 0.052 + x * 0.1 + ((x / 0.2) ** 2 + (y / 0.16) ** 2) * 0.04, 0.03), [-0.17, -0.13, -0.11], [0.17, 0.13, 0.09], 0.013), [shell2, lowr] = cap2.split((x, y) => -y - m.h * 0.24), pl = (q) => q.rot(0, 0.12, 0).scale(k, 1, 1).move(k * mx, my, mz), [bk, fr] = shell2.split((x, y, z) => z + 0.084)
      b.add(pl(thin(fr, 0.0009)), s.mirrorMat ?? M.paint, node(k)); b.add(pl(thin(Mesh.join([lowr, bk]), 0.0009)), M.gloss, node(k)); b.add(pl(plateM(rr(m.w * 0.86, m.h * 0.78, 0.035), 0.003).rot(0, Math.PI, 0).move(0, 0, -0.086)), M.mirror, node(k)); b.add(pl(boxM(m.w * 0.42, 0.008, 0.01, 0.003).move(m.w * 0.2, -0.01, 0.062)), M.amber, node(k))
      const fx = face(my - m.h / 2 - 0.03, mz - 0.02); b.add(thin(skin((x, y, z) => capsule(x, y, z, [fx - 0.03, my - m.h * 0.62, mz - 0.03], [mx - m.w * 0.2, my - m.h * 0.42, mz], 0.028, 0.022), [fx - 0.09, my - 0.16, mz - 0.09], [mx + 0.05, my + 0.06, mz + 0.06], 0.012), 0.001).scale(k, 1, 1), M.gloss, node(k)) } }
  if (!s.open) { const [z0, y0] = G.w0, [z1, y1] = G.w1, L = Math.hypot(z1 - z0, y1 - y0), t = Math.atan2(y1 - y0, z0 - z1); for (const [px, len, a] of s.wipers ?? [[-0.1 * -D, 0.58, 1.38], [0.52 * -D, 0.52, 1.42]]) { const on = (x, q, up) => { const bz = (G.bend ?? 0.16) * x * x; return [x, y0 + ((y1 - y0) * q) / L + Math.cos(t) * up, z0 - bz + ((z1 - z0) * q) / L + Math.sin(t) * up] }, dir = -Math.sign(px || 1) * (px * D > 0.2 ? 1 : 1), sx = D * -1, A = on(px, 0.0, 0.012), B2 = on(px - Math.sin(a) * len * 0.95 * -sx * -1, Math.cos(a) * len + 0.02, 0.022); b.add(tubeM([A, [lerp(A[0], B2[0], 0.5), lerp(A[1], B2[1], 0.5) + 0.018, lerp(A[2], B2[2], 0.5) + 0.012], B2].map((e) => e), 0.0055, 6, 5), M.gloss); const c1 = on(px - Math.sin(a) * len * 0.28 * -sx * -1, 0.03, 0.007), c2 = on(px - Math.sin(a) * len * 0.62 * -sx * -1, 0.05, 0.007), c3 = on(px - Math.sin(a) * len * 1.0 * -sx * -1, 0.085, 0.007); b.add(tubeM([c1, c2, c3], 0.0065, 8, 4), M.rubber) } }
  const plateAt = (y, zz, back2, sink = 0.004) => { const g = back2 ? -1 : 1; b.add(boxM(0.52, 0.125, 0.008, 0.003).rot(back2 ? -(s.plateTilt ?? 0) : 0, 0, 0).move(0, y, zz + g * 0.012), M.gloss); }
  b.plates = [[0, FA.plate, frontAt(0, FA.plate) + 0.0185, 1], [0, BA.plate, backAt(0, BA.plate) - 0.0185, -1]]; plateAt(FA.plate, frontAt(0, FA.plate), false); plateAt(BA.plate, backAt(0, BA.plate), true)
  b.add(both((k) => boxM(0.05, 0.014, 0.02, 0.004).move(k * 0.12, BA.plate + 0.085, backAt(0, BA.plate) - 0.012)), M.white)
  if (s.rails) { const { x, z0, z1, m = M.satin, hgt = 0.035 } = s.rails, y = (z) => { let a = 1, c = ymax; for (let k = 0; k < 24; k++) { const q = (a + c) / 2; SF(x, q, z) < 0 ? (a = q) : (c = q) } return a }, n = 9; for (const k of [-1, 1]) { const pts = Array.from({ length: n }, (_, q) => { const t = q / (n - 1), z = lerp(z0, z1, t), e = Math.min(t, 1 - t); return [k * x, y(z) + hgt * smooth(0, 0.09, e) - 0.004, z] }); b.add(tubeM(pts, 0.014, 30, 8), m); for (const q of [0.04, 0.5, 0.96]) b.add(boxM(0.026, hgt + 0.012, 0.09, 0.01).move(k * x, y(lerp(z0, z1, q)) + hgt * 0.42 - 0.006, lerp(z0, z1, q)), M.gloss) } }
  if (s.fin) { const [z, y] = s.fin; b.add(thin(skin((x, Y, Z) => smax(smax(Math.abs(x) - 0.018 + Math.max(0, Y) * 0.16, Y - 0.062 - Z * 0.35, 0.01), smax(Math.abs(Z) - 0.085 + Y * 0.3, -Y - 0.02, 0.01), 0.012), [-0.04, -0.04, -0.12], [0.04, 0.12, 0.12], 0.01), 0.0008).rot(0, Math.PI, 0).move(0, y, z), M.paint) }
  for (const [x, y0, z0, r, sq] of s.pipes ?? []) { const y = Math.max(y0, bot(ZR + 0.3) + 0.03), z = z0 > ZR ? z0 : backAt(x, y) + 0.115; b.add([latheM([[r, 0], [r, 0.14], [r * 0.86, 0.14], [r * 0.82, 0.02]], 18, 0.5).rot(-Math.PI / 2, 0, 0).scale(sq ?? 1, 1, 1).move(x, y, z), latheM([[r * 0.84, 0], [0, 0.001]], 12).rot(-Math.PI / 2, 0, 0).scale(sq ?? 1, 1, 1).move(x, y, z - 0.03)], M.chrome) }
  if (s.steps) for (const k of [-1, 1]) { const { y, x, z0, z1 } = s.steps; b.add(boxM(0.15, 0.035, z0 - z1, 0.014).move(k * x, y, (z0 + z1) / 2), M.plastic); b.add(boxM(0.09, 0.006, z0 - z1 - 0.12, 0.002).move(k * x, y + 0.019, (z0 + z1) / 2), M.satin); for (const z of [lerp(z0, z1, 0.15), lerp(z0, z1, 0.85)]) b.add(boxM(0.2, 0.03, 0.05, 0.005).move(k * (x - 0.14), y + 0.005, z), M.under) }
  for (const k of [-1, 1]) if (s.flaps !== false) b.add(boxM(0.2, 0.17, 0.008).move(k * (W(zr) - 0.13), R * 0.68, zr - Ra - 0.02), M.rubber)
  // calipers, and what hangs underneath
  for (const c of wz) for (const k of [-1, 1]) b.add(thin(skin((x, y, z) => smax(rbox(x, y, z, 0.05, 0.11, 0.05, 0.02), Math.hypot(y, z - 0.13) * -1 + 0.1, 0.01), [-0.07, -0.13, -0.07], [0.07, 0.13, 0.07], 0.016), 0.002).rot(0, 0, 0).move(k * (s.track - 0.035), R + 0.02, c - (s.rim ?? 0.225) * 0.62), s.caliper ?? M.gun)
  { const y = bot(0) - 0.0; b.add(boxM(1.0, 0.05, s.wb - 2 * Ra - 0.1, 0.02).move(0, y + 0.02, 0), M.under); b.add([boxM(1.05, 0.09, 0.16, 0.03).move(0, R - 0.03, zf), cylM(0.04, 0.04, s.track * 1.75, 10).rot(0, 0, Math.PI / 2).move(0, R, zr), ballM(0.12, 10).move(0.0, R, zr), ...(s.ev || s.noPipe ? [] : [boxM(0.5, 0.12, 0.26, 0.05).move(-0.2, bot(ZR + 0.35) + 0.07, ZR + 0.36), tubeM([[0.2, y, zf - 0.4], [0.25, y - 0.01, 0], [0.32, y + 0.02, zr + 0.4], [0.3, R + 0.13, zr], [0.0, bot(ZR + 0.4) + 0.08, ZR + 0.45]], 0.028, 24, 7)])], M.gun) }

  if (s.cabin.dash) interior(b, s, { D, face, yb, W })
  s.after?.(b, { SF, face, frontAt, backAt, ZF, ZR, zf, zr, bot, W })
  if (!s.noDoor) { const zs = drv.poly.map((p) => p[0]), hz = Math.max(...zs) - 0.02; b.hinge = { at: [D * (face(yb - 0.2, hz) - 0.035), 0, hz], len: hz - Math.min(...zs), open: s.doorOpen ?? 1.12, handle: [D * (face(drv.handle[1], drv.handle[0]) + 0.02), drv.handle[1], drv.handle[0]] } }
  b.seat = [D * s.cabin.seatX, s.cabin.hip[1], s.cabin.hip[2]]; b.floor = s.cabin.floor; b.pedal = [D * s.cabin.seatX, s.cabin.floor + 0.1, s.cabin.z0 - 0.24]
  b.spec = { wb: s.wb, len: ZF - ZR, half: W(0), zf, zr, ZF, ZR, R, track: s.track, D, H: s.H, W: W(0), face }
  b.fn = { SF, face, frontAt, backAt, uF, uR }
  return b
}
const plateDisc = (x, y, z, at, n, k) => { const o = new Mesh([x, y, z], [k, 0, 0], []); for (let q = 0; q <= n; q++) { const [a, r] = at(q); o.p.push(x, y + Math.sin(a) * r, z + Math.cos(a) * r); o.n.push(k, 0, 0); if (q) k > 0 ? o.i.push(0, q + 1, q) : o.i.push(0, q, q + 1) } return o }
const rr = (w, h, r) => { const o = [], n = 4; for (const [cx, cy, a0] of [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 1], [-w / 2 + r, -h / 2 + r, 2], [w / 2 - r, -h / 2 + r, 3]]) for (let k = 0; k <= n; k++) { const a = (a0 + k / n) * Math.PI / 2; o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]) } return o }

/** Everything you sit in, reach for or look at. */
export function interior(b, s, { D, yb }) {
  const I = s.cabin, Fl = I.floor, dx = D * I.seatX, X = I.halfW, T = s.trim ?? {}, low = T.low ?? M.dash, mid = T.mid ?? M.dashLight, main = T.seat ?? M.cloth, bol = T.bolster ?? M.leather
  // floor, tunnel, sills
  b.add(boxM(X * 2, 0.03, I.z0 - I.z1).move(0, Fl - 0.01, (I.z0 + I.z1) / 2), M.carpet); b.add(boxM(X * 2, 0.55, 0.03).move(0, Fl + 0.24, I.z0 - 0.02), M.carpet)
  for (const k of [-1, 1]) b.add(boxM(0.09, 0.12, I.sill?.[1] ?? 1.9, 0.02).move(k * (X - 0.01), Fl + 0.03, I.sill?.[0] ?? -0.1), M.plastic)
  // front seats
  const front = seat({ main, side: bol, back: I.back ?? 0.6, rake: I.rake ?? 0.34, base: I.hip[1] - Fl }); for (const k of [-1, 1]) for (const [m, mt] of front) b.add(m.move(k * I.seatX, I.hip[1], I.hip[2]), mt)
  for (const r of I.rows ?? []) for (const [m, mt] of seat({ bench: r.w, main, side: bol, back: r.back ?? 0.56, rake: r.rake ?? 0.4, head: r.head ?? true })) b.add(m.move(0, r.y, r.z), mt)
  for (const r of I.rows ?? []) b.add(boxM(r.w - 0.04, Math.max(0.05, r.y - Fl - 0.14), 0.42, 0.02).move(0, (r.y - 0.14 + Fl) / 2, r.z + 0.12), M.carpet)
  // dashboard: a moulded beam with a hood over the dials
  const Dy = I.dash[0], Dz = I.dash[1], prof = (x, y, z) => { const c = 0.05 * (x / X) ** 2; let d = rbox(x, y - Dy + 0.07, z - Dz - 0.1 + c, X - 0.02, 0.09, 0.2, 0.05); d = smax(d, (y - Dy) * 0.9 - (z - Dz) * 0.18 - 0.01, 0.03); d = smin(d, rbox(x, y - Dy + 0.2, z - Dz - 0.13 + c, X - 0.03, 0.1, 0.16, 0.04), 0.05)
    if (I.hoodCluster !== false) d = smin(d, smax(rbox(x - dx, y - Dy - 0.005, z - Dz - 0.02, 0.19, 0.06, 0.1, 0.045), -rbox(x - dx, y - Dy - 0.005, z - Dz + 0.12, 0.165, 0.045, 0.1, 0.03), 0.01), 0.03); return d }
  const dash = skin(prof, [-X, Dy - 0.36, Dz - 0.16], [X, Dy + 0.1, Dz + 0.34], 0.02); { const [band, r] = dash.split((x, y, z, a, c, n) => Math.max(Math.abs(y - Dy + 0.1) - 0.028, n * 0.05 + 0.01)); const [lo2, hi2] = r.split((x, y) => y - Dy + 0.15); b.add(thin(band.offset(0.004), 0.0015), T.inlay ?? M.satin); b.add(thin(lo2, 0.002), mid); b.add(thin(hi2, 0.002), low) }
  { const z = Dz - 0.115, vent = (x, y, w) => { b.add(boxM(w, 0.05, 0.03, 0.008).move(x, y, z + 0.012), M.gloss); b.add([-1, 0, 1].map((k) => boxM(w - 0.02, 0.005, 0.02).rot(0.4, 0, 0).move(x, y + k * 0.013, z - 0.004)), M.plastic); b.add(boxM(0.008, 0.018, 0.012, 0.002).move(x, y, z - 0.014), M.satin) }
    for (const x of [-X + 0.12, X - 0.12, -0.09, 0.09]) vent(x, Dy - 0.05 - (Math.abs(x) > 0.2 ? 0 : 0.03), 0.13)
    if (I.screen) { const [w, h, up = 0.03] = I.screen; b.add(boxM(w, h, 0.016, 0.006).move(0, Dy + up, z - 0.004), M.gloss); b.add(boxM(w - 0.016, h - 0.016, 0.002).move(0, Dy + up, z - 0.013), M.screen) } else b.add(boxM(0.18, 0.055, 0.012, 0.004).move(0, Dy - 0.14, z + 0.01), M.gloss)
    b.add([-1, 0, 1].map((k) => cylM(0.021, 0.023, 0.026, 16).rot(Math.PI / 2, 0, 0).move(k * 0.062, Dy - 0.2, z + 0.012)), M.satin); b.add([-2, -1, 0, 1, 2].map((k) => boxM(0.03, 0.014, 0.01, 0.003).move(k * 0.036, Dy - 0.165, z + 0.012)), M.plastic)
    b.add(boxM(0.3, 0.004, 0.004).move(-dx, Dy - 0.16, z + 0.026), M.gap); b.add(boxM(0.09, 0.016, 0.012, 0.004).move(-dx, Dy - 0.18, z + 0.024), M.plastic) }
  // centre console, gear lever, handbrake
  { const z0 = Dz - 0.02, z1 = I.hip[2] - 0.12; b.add(boxM(0.2, 0.2, z0 - z1, 0.03).move(0, Fl + 0.1, (z0 + z1) / 2), low); b.add(boxM(0.17, 0.3, 0.16, 0.03).move(0, Fl + 0.28, z0 - 0.01), low); b.add(boxM(0.16, 0.13, 0.28, 0.03).move(0, Fl + 0.27, z1 + 0.12), low); b.add(boxM(0.17, 0.02, 0.29, 0.01).move(0, Fl + 0.345, z1 + 0.12), bol)
    const gz = lerp(z0, z1, 0.36), gy = Fl + 0.2; b.gear = [0, gy + 0.2, gz - 0.03]; b.add(latheM([[0.055, 0], [0.045, 0.02], [0.032, 0.035], [0.024, 0.06], [0.01, 0.075]], 12).move(0, gy, gz), M.leather); b.add(cylM(0.007, 0.007, 0.15, 6).rot(-0.12, 0, 0).move(0, gy + 0.12, gz - 0.01), M.chrome); b.add(ballM(0.026, 10).scale(1, 1.25, 1).move(0, gy + 0.205, gz - 0.022), M.gloss)
    b.add([boxM(0.03, 0.035, 0.24, 0.012).rot(-0.16, 0, 0).move(0.055, gy + 0.05, gz - 0.24)], low); b.add([-1, 1].map((k) => cylM(0.037, 0.033, 0.012, 16).move(-0.045, gy + 0.004, gz - 0.14 - (k + 1) * 0.045)), M.gap) }
  // pedals
  for (const [x, w] of [[0.1, 0.05], [0, 0.06], [-0.12, 0.05]].map(([x, w]) => [x, w])) { b.add(boxM(w, 0.075, 0.012, 0.004).rot(-0.5, 0, 0).move(dx + x, Fl + 0.13, I.z0 - 0.2), M.rubber); b.add(cylM(0.006, 0.006, 0.2, 5).rot(-0.9, 0, 0).move(dx + x, Fl + 0.2, I.z0 - 0.12), M.steel) }
  // dials
  const c = [dx, Dy - 0.0, Dz - 0.062]; b.add(boxM(0.31, 0.088, 0.01, 0.004).rot(-0.18, 0, 0).move(c[0], c[1], c[2] + 0.02), M.gloss); b.cluster = { at: [c[0], c[1], c[2] + 0.0145], w: 0.29, h: 0.078, tilt: 0.18 }
  // steering wheel on its column
  const st = I.wheel; b.steer = { at: [dx, st[0], st[1]], tilt: st[2] ?? 0.42, r: st[3] ?? 0.185 }; for (const [m, mt] of steering(b.steer.r, st[4] ?? 'three', T.badge)) b.add(m, mt, 'steer'); b.add(tubeM([[dx, st[0] - Math.sin(b.steer.tilt) * 0.02, st[1] + 0.02], [dx, st[0] - Math.sin(b.steer.tilt) * 0.3, st[1] + Math.cos(b.steer.tilt) * 0.3]], 0.035, 3, 10), low); b.add([-1, 1].map((k) => boxM(0.12, 0.016, 0.02, 0.006).rot(0, 0, k * 0.12).move(dx + k * 0.1, st[0] + 0.02, st[1] + 0.055)), M.plastic)
  // door cards: arm rest, pull, speaker, lock
  for (const d of s.doors) for (const k of [-1, 1]) { const node = d === s.doors[0] && k === D && !s.noDoor ? 'door' : 'body', P = d.poly, z0 = Math.max(...P.map((p) => p[0])), z1 = Math.min(...P.map((p) => p[0])), zc = (z0 + z1) / 2, L = z0 - z1, x = k * (X - 0.0), y = yb - 0.24; if (s.noCards) continue
    b.add(boxM(0.07, 0.05, L * 0.62, 0.022).move(x - k * 0.015, y, zc - L * 0.04), low, node); b.add(boxM(0.045, 0.03, 0.16, 0.01).move(x - k * 0.03, y + 0.03, zc + L * 0.12), M.gloss, node); b.add(boxM(0.018, 0.022, 0.1, 0.008).move(x - k * 0.02, y + 0.13, zc + L * 0.2), M.satin, node); b.add(cylM(0.075, 0.075, 0.014, 20).rot(0, 0, Math.PI / 2).move(x + k * 0.005, Math.max(Fl + 0.16, y - 0.24), z0 - 0.2), M.plastic, node) }
  // mirror, visors, belts, and a string of marigolds
  if (I.head) { const [y, z] = I.head; b.add(boxM(0.24, 0.065, 0.025, 0.012).rot(0.15, 0, 0).move(0, y - 0.09, z), M.gloss); b.add(boxM(0.22, 0.05, 0.002).rot(0.15, 0, 0).move(0, y - 0.092, z - 0.0145), M.mirror); b.add(cylM(0.008, 0.008, 0.08, 6).move(0, y - 0.04, z + 0.015), M.gloss); b.add([-1, 1].map((k) => boxM(0.36, 0.012, 0.14, 0.005).rot(-0.25, 0, 0).move(k * I.seatX, y - 0.012, z - 0.04)), M.headliner)
    if (I.garland !== false) { const O = mat('#e2791b', 0.95), Y = mat('#efb21f', 0.95); for (let k = 0; k < 14; k++) { const a = (k / 13) * Math.PI * 1.7 + 0.5; b.add(ballM(0.0115, 6).move(Math.sin(a) * 0.028, y - 0.185 - Math.cos(a) * 0.045, z - 0.005), k % 2 ? O : Y) } b.add(cylM(0.0015, 0.0015, 0.05, 4).move(0, y - 0.13, z), M.belt) } }
  if (I.belt) { const [z, y] = I.belt; for (const k of [-1, 1]) { b.add(boxM(0.012, y - Fl - 0.35, 0.045).rot(0, 0, k * 0.02).move(k * (X - 0.03), (y + Fl + 0.3) / 2, z), M.belt); b.add(boxM(0.02, 0.05, 0.06, 0.006).move(k * (X - 0.035), y, z), M.plastic) } }
}
