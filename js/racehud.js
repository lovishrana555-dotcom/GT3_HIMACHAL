// Everything you read about a race: the menu, the countdown, places, name tags and the result.
import * as THREE from 'three'
import { COURSES } from './course.js'
import { LEVELS } from './race.js'

const $ = (id) => document.getElementById(id)
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e }
export const clock = (ms) => { const t = Math.max(0, ms) / 1000; return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}` }
const nth = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] ?? 'th')

export function buildRaceHud({ race, net, store, on }) {
  let asking = false, want1 = null, open = false, rivals = 'computer', tick = 0, back = null
  // ---------- choose a track ----------
  const list = $('courses'), cards = COURSES.map((c) => {
    const b = el('button'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path'), xs = c.line.map((p) => p.x), zs = c.line.map((p) => p.z), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, h = Math.max(...zs) - z0, k = Math.min(76 / w, 46 / h)
    path.setAttribute('d', c.line.filter((_, i) => i % 5 === 0).map((p, i) => `${i ? 'L' : 'M'}${(42 + (p.x - x0 - w / 2) * k).toFixed(1)} ${(27 + (p.z - z0 - h / 2) * k).toFixed(1)}`).join('') + 'Z'); svg.setAttribute('viewBox', '0 0 84 54'); svg.setAttribute('aria-hidden', 'true'); svg.append(path)
    const t = el('span'), best = el('i'); t.append(el('b', c.name), el('small', `${c.sub}. ${c.laps > 1 ? c.laps + ' laps of ' + c.N + ' m' : (c.N / 1000).toFixed(1) + ' km, one lap'}`), best); b.append(svg, t); b.addEventListener('click', () => { hud.toggle(false); on.start(c.id, rivals === 'online') }); list.append(b); return { c, best }
  })
  const segment = (box, items, get, set) => { const bs = items.map((i) => { const b = el('button', i.name); b.addEventListener('click', () => { set(i.id); draw() }); box.append(b); return [i.id, b] }), draw = () => bs.forEach(([id, b]) => b.setAttribute('aria-pressed', id === get())); draw(); return draw }
  const showLevel = segment($('level'), LEVELS, () => race.level, (v) => { race.level = v; store.set('level', v) })
  const showWho = segment($('who'), [{ id: 'computer', name: 'Computer drivers' }, { id: 'online', name: 'Players online' }], () => rivals, (v) => { rivals = v; fill() })
  function fill() {
    const n = net.others.size, names = [...net.others.values()].map((o) => o.name); if (!n) rivals = 'computer'
    $('who').hidden = !n; $('levelrow').hidden = rivals === 'online'; showWho(); showLevel()
    $('online').textContent = n ? `Here now: ${names.slice(0, 4).join(', ')}${n > 4 ? ` and ${n - 4} more` : ''}. Pick a track and they get 20 seconds to join.` : 'No other players are here right now. When someone you share this page with opens it too, you can race each other.'
    for (const { c, best } of cards) { const b = race.best(c.id); best.textContent = b ? 'Your best ' + clock(b) : ''; best.hidden = !b }
    $('quit').hidden = !race.busy || race.phase === 'done'
  }
  // ---------- names over cars ----------
  const tags = $('tags'), pool = [], v = new THREE.Vector3()
  const tag = (i) => (pool[i] ??= (() => { const e = el('span'); tags.append(e); return e })())
  const hud = {
    get open() { return open || asking }, get asking() { return asking },
    /** "Do you want to race?", shown on reaching a track. Yes leads to the choice of tracks, with this one first in line. */
    ask(id) { asking = true; want1 = id; $('asktrack').textContent = `You’ve reached ${COURSES.find((c) => c.id === id).name}.`; $('ask').hidden = false; document.body.classList.add('choosing'); $('ask').focus({ preventScroll: true }) },
    answer(yes) { if (!asking) return; asking = false; $('ask').hidden = true; $('ask').blur(); document.body.classList.remove('choosing'); if (yes) hud.toggle(true) },
    toggle(want = !open) { if (asking) { hud.answer(want); return } if (want === open) return; open = want; if (open) { back = document.activeElement; $('result').hidden = true; fill() } $('racemenu').hidden = !open; if (!open && race.phase === 'done') on.quit(); // a finished race never lingers behind the menu
      document.body.classList.toggle('choosing', open); if (open) { const i = Math.max(0, COURSES.findIndex((c) => c.id === want1)); want1 = null; list.children[i].focus({ preventScroll: true }) } else back?.blur?.() },
    refresh() { if (open) fill() },
    count(n) { const e = $('count'); e.textContent = n || 'Go!'; e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop') },
    /** Whole-race changes: show or hide the race panels. */
    changed() { document.body.classList.toggle('racing', race.busy); if (!race.busy || race.phase === 'count' || race.phase === 'lobby') $('result').hidden = true; tick = 0; if (open) fill() },
    finish(place) { $('resulttitle').textContent = `${nth(place)} on ${race.course.name}`; $('again').hidden = !!race.online && !race.online.alone; $('result').hidden = false; this.table() },
    table() {
      const body = $('results'); body.replaceChildren(...race.order.map((r, i) => { const tr = el('tr'); if (r.me) tr.className = 'me'; tr.append(el('td', i + 1), el('td', r.name), el('td', r.fin ? clock(r.fin) : race.over ? `${Math.max(1, Math.round(race.me.prog - r.prog))} m behind` : 'Still racing')); return tr }))
      const me = race.me, lap = me.laps.length > 1 ? `Fastest lap ${clock(Math.min(...me.laps))}. ` : ''; $('record').textContent = lap + (me.record ? 'Your best time here yet.' : `Your best here is ${clock(race.best(race.course.id))}.`)
    },
    update(dt, cam) {
      const inv = !race.busy && net.invite(), e = $('invite'); e.hidden = !inv; if (inv) e.lastElementChild.textContent = `Join ${inv.from.name}’s race: ${COURSES.find((c) => c.id === inv.race.course).name}, starts in ${Math.ceil((inv.at - performance.now()) / 1000)} s`
      if (race.busy && (tick -= dt) < 0) {
        tick = 0.1; const me = race.me, c = race.course, o = race.order, i = o.indexOf(me), t = race.now()
        $('place').textContent = i < 0 ? '–' : `${i + 1} of ${o.length}`; $('laps').textContent = `${me.lap} of ${c.laps}`; $('racetime').textContent = race.phase === 'lobby' ? `Starts in ${Math.ceil(-t / 1000)}` : clock(me.fin || t)
        const ol = $('standing'); while (ol.children.length > o.length) ol.lastChild.remove(); o.forEach((r, k) => { const li = ol.children[k] ?? ol.appendChild(el('li')); li.className = r.me ? 'me' : ''; const gap = Math.round(r.prog - me.prog), s = `${r.name}${r.me || race.held ? '' : r.fin ? '  finished' : `  ${gap > 0 ? '+' : ''}${gap} m`}`; if (li.textContent !== s) li.textContent = s })
        if (!$('result').hidden && me.fin) this.table()
      }
      let n = 0; const put = (name, p, up, far) => { v.set(p.x, p.y + up, p.z); if (v.distanceTo(cam.position) > far) return; v.project(cam); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) return; const e = tag(n++); if (e.textContent !== name) e.textContent = name; e.style.transform = `translate(${((v.x + 1) * innerWidth / 2).toFixed(1)}px, ${((1 - v.y) * innerHeight / 2).toFixed(1)}px) translate(-50%, -100%)`; e.hidden = false }
      if (race.busy) for (const b of race.bots) put(b.name, b.mesh.position, 1.75, 60)
      for (const o of net.others.values()) if (o.car) put(o.name, o.pos, o.now.foot ? 2.05 : 1.85, 130)
      for (; n < pool.length; n++) pool[n].hidden = true
    },
  }
  $('racebtn').addEventListener('click', (e) => { hud.toggle(); if (e.detail) e.currentTarget.blur() })
  $('closerace').addEventListener('click', () => hud.toggle(false)); $('quit').addEventListener('click', () => { hud.toggle(false); on.quit() })
  $('invite').addEventListener('click', () => on.join()); $('again').addEventListener('click', () => on.start(race.course.id, false)); $('other').addEventListener('click', () => { on.quit(); hud.toggle(true) }); $('free').addEventListener('click', () => on.quit())
  $('askyes').addEventListener('click', () => hud.answer(true)); $('askno').addEventListener('click', () => hud.answer(false))
  addEventListener('keydown', (e) => {
    if (e.code === 'Enter' && e.repeat) return e.preventDefault() // a held key must not run through the menu
    if (asking && e.code === 'Escape') hud.answer(false); else if (asking && e.code === 'Enter' && !e.target.closest?.('#ask button')) { e.preventDefault(); hud.answer(true) } else if (e.code === 'Escape' && open) hud.toggle(false); else if (e.code === 'Escape' && race.phase === 'done') on.quit()
  })
  return hud
}
