import fs from 'node:fs'
const D = '../../assets/fleet'; fs.mkdirSync(D, { recursive: true }); const ORDER = ['kiran', 'shikhar', 'samrat', 'dhaula', 'parivaar', 'chotu', 'aakash', 'bijli', 'musafir', 'kisan', 'gajraj', 'himdhara', 'sarathi'], all = []; let near = 0
for (const id of ORDER) { const a = `./out/${id}.lite.json`; if (!fs.existsSync(a)) continue; all.push(JSON.parse(fs.readFileSync(a))); const d = JSON.parse(fs.readFileSync(`./out/${id}.json`)), s = JSON.stringify({ parts: d.parts, wheel: d.wheel }); fs.writeFileSync(`${D}/${id}.json`, s); near += s.length }
const s = JSON.stringify(all); fs.writeFileSync(D + '/all.json', s); console.log(all.map((d) => d.id).join(' '), 'all.json KB', (s.length / 1024) | 0, 'near KB', (near / 1024) | 0)
