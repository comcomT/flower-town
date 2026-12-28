// 우리 반 꽃밭 - 서버 (Cloudflare Workers + D1)
// 반 아이들이 맞힌 문제를 한곳에 모아서, 모두의 화면에 같은 꽃밭을 보여 줘요.
// 표(table)는 첫 요청 때 저절로 만들어져요. 학생 이름은 받지도, 저장하지도 않아요.
//
//   POST /api/garden {name}                 -> 꽃밭 만들기 (반 코드와 선생님 열쇠)
//   GET  /api/garden?c=코드                 -> 지금 꽃밭 (꽃 수, 함께하는 친구)
//   POST /api/plant  {c, id, r}             -> 푼 문제 보내기 (r = [[3,4,1], ...] 3×4 맞힘)
//   POST /api/teacher {c, key, action}      -> 선생님 메뉴 (stats, dans, reset, delete)

const LETTERS = 'ABCDEFGHJKMNPQRTUVWXY346789';   // 헷갈리는 글자(0 O 1 I L 2 Z 5 S)는 뺐어요
const DAY_MAX = 30000;                            // 한 반이 하루에 심을 수 있는 꽃
const YEAR = 365 * 86400000;
let ready = false;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (!env.DB) return json({ ok: false, reason: 'no-db' }, 503);
    try {
      await tables(env.DB);
      const post = request.method === 'POST', at = url.pathname.slice(5);
      if (at === 'garden' && !post) return await look(env.DB, code(url.searchParams.get('c')));
      if (!post) return json({ ok: false, reason: 'method' }, 405);
      let body; try { body = JSON.parse(await request.text()); } catch { return json({ ok: false, reason: 'bad-json' }, 400); }
      if (!body || typeof body !== 'object') return json({ ok: false, reason: 'bad-json' }, 400);
      if (at === 'garden') return await create(env.DB, body);
      if (at === 'plant') return await plant(env.DB, body);
      if (at === 'teacher') return await teacher(env.DB, body);
      return json({ ok: false, reason: 'not-found' }, 404);
    } catch (err) {
      console.error(err);
      return json({ ok: false, reason: 'server-error' }, 500);
    }
  }
};

function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } }); }
function code(v) { const c = String(v ?? '').toUpperCase().trim(); return c.length === 5 && [...c].every(x => LETTERS.includes(x)) ? c : ''; }
function pick(chars, n) { const out = []; while (out.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 256 - 256 % chars.length && out.length < n) out.push(chars[b % chars.length]); return out.join(''); }
function today() { return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }   // 한국 날짜
function dansOf(v) { const d = [...new Set((Array.isArray(v) ? v : []).map(Number))].filter(n => Number.isInteger(n) && n >= 2 && n <= 9).sort(); return d.length ? d.join('') : ''; }

async function tables(db) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS gardens (code TEXT PRIMARY KEY, key TEXT NOT NULL, name TEXT NOT NULL, dans TEXT NOT NULL,
      total INTEGER NOT NULL DEFAULT 0, day TEXT NOT NULL, today INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL) WITHOUT ROWID`),
    db.prepare('CREATE TABLE IF NOT EXISTS facts (code TEXT, f INTEGER, ok INTEGER NOT NULL DEFAULT 0, miss INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (code, f)) WITHOUT ROWID'),
    db.prepare('CREATE TABLE IF NOT EXISTS visits (code TEXT, id TEXT, at INTEGER, PRIMARY KEY (code, id)) WITHOUT ROWID')
  ]);
  ready = true;
}

async function create(db, body) {
  const name = String(body.name ?? '').replace(/[\u0000-\u001f\u007f<>"'`&]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12) || '우리 반';
  const old = Date.now() - YEAR;     // 1년 동안 안 쓴 꽃밭은 지워요
  await db.batch([
    db.prepare('DELETE FROM facts WHERE code IN (SELECT code FROM gardens WHERE updated < ?1)').bind(old),
    db.prepare('DELETE FROM visits WHERE at < ?1').bind(Date.now() - 86400000),
    db.prepare('DELETE FROM gardens WHERE updated < ?1').bind(old)
  ]);
  for (let i = 0; i < 5; i++) {
    const c = pick(LETTERS, 5), key = pick('abcdefghijkmnpqrstuvwxyz23456789', 20);
    const r = await db.prepare('INSERT OR IGNORE INTO gardens (code, key, name, dans, day, updated) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(c, key, name, '23456789', today(), Date.now()).run();
    if (r.meta.changes) return json({ ok: true, c, key, name });
  }
  return json({ ok: false, reason: 'server-error' }, 500);
}

const seeGarden = (db, c) => db.prepare('SELECT name, dans, total, day, today FROM gardens WHERE code = ?1').bind(c);
const seeFriends = (db, c) => db.prepare('SELECT COUNT(*) AS n FROM visits WHERE code = ?1 AND at > ?2').bind(c, Date.now() - 60000);
function view(g, p) {
  const row = g.results[0]; if (!row) return json({ ok: false, reason: 'no-garden' }, 404);
  return json({ ok: true, name: row.name, dans: [...row.dans].map(Number), total: row.total, today: row.day === today() ? row.today : 0, friends: p.results[0].n });
}
async function look(db, c) {
  if (!c) return json({ ok: false, reason: 'no-garden' }, 404);
  const [g, p] = await db.batch([seeGarden(db, c), seeFriends(db, c)]);
  return view(g, p);
}

async function plant(db, body) {
  const c = code(body.c), id = String(body.id ?? '');
  if (!c || !/^[a-z0-9]{8,24}$/.test(id)) return json({ ok: false, reason: 'bad-input' }, 400);
  const row = await seeGarden(db, c).first(); if (!row) return json({ ok: false, reason: 'no-garden' }, 404);
  const seen = {}; let good = 0;
  for (const x of (Array.isArray(body.r) ? body.r : []).slice(0, 20)) {
    if (!Array.isArray(x)) continue; const [a, b, ok] = x.map(Number);
    if (!(Number.isInteger(a) && Number.isInteger(b) && a >= 2 && a <= 9 && b >= 1 && b <= 9)) continue;
    const s = seen[a * 10 + b] || (seen[a * 10 + b] = [0, 0]); if (ok === 1) { s[0]++; good++; } else s[1]++;
  }
  const day = today(); if (row.day === day && row.today >= DAY_MAX) good = 0;
  const jobs = [db.prepare('INSERT INTO visits (code, id, at) VALUES (?1, ?2, ?3) ON CONFLICT (code, id) DO UPDATE SET at = excluded.at').bind(c, id, Date.now())];
  if (good) jobs.push(db.prepare('UPDATE gardens SET total = total + ?2, today = CASE WHEN day = ?3 THEN today + ?2 ELSE ?2 END, day = ?3, updated = ?4 WHERE code = ?1').bind(c, good, day, Date.now()));
  for (const f in seen) jobs.push(db.prepare('INSERT INTO facts (code, f, ok, miss) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (code, f) DO UPDATE SET ok = ok + excluded.ok, miss = miss + excluded.miss').bind(c, Number(f), seen[f][0], seen[f][1]));
  const out = await db.batch([...jobs, seeGarden(db, c), seeFriends(db, c)]);
  return view(out[out.length - 2], out[out.length - 1]);
}

async function teacher(db, body) {
  const c = code(body.c), key = String(body.key ?? '');
  const row = c && key ? await db.prepare('SELECT dans FROM gardens WHERE code = ?1 AND key = ?2').bind(c, key).first() : null;
  if (!row) return json({ ok: false, reason: 'no-key' }, 403);
  if (body.action === 'stats') { const r = await db.prepare('SELECT f, ok, miss FROM facts WHERE code = ?1').bind(c).all(); return json({ ok: true, dans: [...row.dans].map(Number), facts: r.results }); }
  if (body.action === 'dans') { const d = dansOf(body.dans); if (!d) return json({ ok: false, reason: 'bad-input' }, 400); await db.prepare('UPDATE gardens SET dans = ?2 WHERE code = ?1').bind(c, d).run(); return json({ ok: true }); }
  if (body.action === 'reset' || body.action === 'delete') {
    await db.batch([
      db.prepare('DELETE FROM facts WHERE code = ?1').bind(c), db.prepare('DELETE FROM visits WHERE code = ?1').bind(c),
      body.action === 'reset' ? db.prepare('UPDATE gardens SET total = 0, today = 0 WHERE code = ?1').bind(c) : db.prepare('DELETE FROM gardens WHERE code = ?1').bind(c)
    ]);
    return json({ ok: true });
  }
  return json({ ok: false, reason: 'bad-input' }, 400);
}
