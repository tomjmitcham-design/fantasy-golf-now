// Writes supabase/migrations/0003_seed_2027.sql from the golfer list and schedule.
// Run: npx vite-node scripts/make-seed.ts   (or: npx tsx scripts/make-seed.ts)
import { writeFileSync } from 'node:fs'
import { GOLFERS } from '../src/data/golfers'
import { GAMEWEEKS } from '../src/data/schedule'

const q = (s: string) => `'${s.replace(/'/g, "''")}'`
const thursday = (monday: string) => { const d = new Date(monday + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 3); return d.toISOString().slice(0, 10) }
let sql = '-- 2027 season data. Prices are starting guesses; deadlines are a placeholder 11:10 UK time on Thursday\n-- until the real first tee times are known (deadline = 90 minutes before the first tee).\n\n'
sql += 'insert into golfers (id, name, country, status, price) values\n' +
  GOLFERS.map((g) => `(${g.id}, ${q(g.name)}, ${q(g.country)}, ${q(g.status)}, ${Math.round(g.price * 10)})`).join(',\n') + ';\n'
sql += "select setval('golfers_id_seq', (select max(id) from golfers));\n\n"
sql += 'insert into gameweeks (gw, name, type, monday, deadline, field_size, cut_top) values\n' +
  GAMEWEEKS.map((t) => `(${t.gw}, ${q(t.name)}, ${q(t.type)}, ${q(t.monday)}, ${q(thursday(t.monday) + ' 11:10 Europe/London')}, ${t.fieldSize}, ${t.cutTop})`).join(',\n') + ';\n'
writeFileSync(new URL('../supabase/migrations/0003_seed_2027.sql', import.meta.url), sql)
console.log('written', GOLFERS.length, 'golfers', GAMEWEEKS.length, 'gameweeks')
