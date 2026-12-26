'use strict';
/* Production Dashboard — serveur local avec base SQLite dans le dossier du projet */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const tls = require('node:tls');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 4400);
const VERSION = '2.2'; // 26/12/2026 : sidebar Astryx comme l'apercu, sans onglet Scrap
const DATA_DIR = path.join(ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'production.sqlite');
const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL;');
db.exec(`
  CREATE TABLE IF NOT EXISTS app_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
    recipient TEXT, sent INTEGER NOT NULL DEFAULT 0, error TEXT
  );
  CREATE TABLE IF NOT EXISTS reports_sent (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_key TEXT UNIQUE NOT NULL, at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS save_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    bytes INTEGER NOT NULL
  );
`);

function getState() {
  const row = db.prepare('SELECT data, updated_at FROM app_state WHERE id=1').get();
  return row ? { data: JSON.parse(row.data), updatedAt: row.updated_at } : { data: null, updatedAt: null };
}
function backupDb() {
  try {
    const dir = path.join(DATA_DIR, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().slice(0, 10);
    const dest = path.join(dir, 'production-' + stamp + '.sqlite');
    if (!fs.existsSync(dest) && fs.existsSync(DB_FILE)) fs.copyFileSync(DB_FILE, dest);
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.sqlite')).sort();
    while (files.length > 14) fs.unlinkSync(path.join(dir, files.shift()));
  } catch (e) { console.error('backup:', e.message); }
}
function saveState(obj) {
  backupDb();
  const json = JSON.stringify(obj);
  const now = new Date().toISOString();
  db.prepare('INSERT INTO app_state (id,data,updated_at) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at').run(json, now);
  db.prepare('INSERT INTO save_log (at,bytes) VALUES (?,?)').run(now, Buffer.byteLength(json));
  return now;
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};
function send(res, code, body, type) {
  const b = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8', 'Content-Length': b.length, 'Cache-Control': 'no-store' });
  res.end(b);
}
const json = (res, obj, code = 200) => send(res, code, JSON.stringify(obj));


// --- Authentification serveur + temps reel (v3 multi-utilisateurs) ---
const sessions = new Map(); // token -> {username, role, lines, expires}
const sseClients = new Set();
function verifyPassword(password, salt, stored) {
  if (!stored) return false;
  if (stored.startsWith('pbkdf2$')) {
    const derived = crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('hex');
    return crypto.timingSafeEqual(Buffer.from('pbkdf2$' + derived), Buffer.from(stored));
  }
  const h = crypto.createHash('sha256').update(salt + password).digest('hex');
  return h === stored;
}
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
function currentUser(req) {
  const token = parseCookies(req).pd_session;
  const sess = token && sessions.get(token);
  if (!sess || sess.expires < Date.now()) return null;
  return sess;
}
function curTeamOf(d) { const h = new Date(d || Date.now()).getHours(); return h >= 6 && h < 14 ? 'A' : h >= 14 && h < 22 ? 'B' : 'C'; }
function refreshUser(user) {
  // Ligne imposee par le compte actuel (pas l'instantane de connexion).
  const state = getState().data || {};
  const fresh = (state.users || []).find(u => u.username === user.username);
  if (fresh) { user.lines = fresh.lines || []; user.role = fresh.role; user.name = fresh.name; }
  return user;
}
function broadcast(event, data) {
  const payload = 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';
  sseClients.forEach(res => { try { res.write(payload); } catch (e) {} });
}
function readBody(req, cb) {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    try { cb(null, JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
    catch (e) { cb(e); }
  });
}
// Un controleur ne peut modifier que ses lignes dans days/hourly/daily
// et ses notes de passation (handovers). L'admin n'est pas restreint.
function controllerAllowed(oldData, newData, lines, isAdmin) {
  const allowed = new Set((lines || []).map(String));
  // Whitelist: a controller may only change hourly/daily/days/handovers/scrap.
  const editable = new Set(['hourly','daily','days','handovers','scrap']);
  const allKeys = new Set([...Object.keys(oldData||{}), ...Object.keys(newData||{})]);
  for (const k of allKeys) {
    if (!editable.has(k) && JSON.stringify(oldData && oldData[k]) !== JSON.stringify(newData && newData[k])) return false;
  }
  // Ligne imposee par le compte + equipe imposee par l'heure :
  // un controleur n'ecrit que sa ligne, le jour de production courant,
  // les heures de l'equipe en cours, marquees de cette equipe.
  const today = prodDateOf(), team = curTeamOf(), teamHours = new Set(SHIFT_HOURS[team]);
  for (const section of ['days', 'hourly', 'daily']) {
    const oldS = (oldData && oldData[section]) || {};
    const newS = (newData && newData[section]) || {};
    const dates = new Set([...Object.keys(oldS), ...Object.keys(newS)]);
    for (const date of dates) {
      const oldD = oldS[date] || {}, newD = newS[date] || {};
      const keys = new Set([...Object.keys(oldD), ...Object.keys(newD)]);
      for (const k of keys) {
        if (k === 'd' || k === 'avg') continue;
        const pairs = (k === 'e' || k === 'f')
          ? [...new Set([...Object.keys(oldD[k] || {}), ...Object.keys(newD[k] || {})])].map(lk => [lk, (oldD[k] || {})[lk], (newD[k] || {})[lk]])
          : [[k, oldD[k], newD[k]]];
        for (const [lk, ov, nv] of pairs) {
          if (JSON.stringify(ov) === JSON.stringify(nv)) continue;
          if (!allowed.has(String(lk)) || date !== today) return false;
          if (section === 'hourly') {
            const o = ov || {}, n = nv || {};
            const fields = new Set([...Object.keys(o), ...Object.keys(n)]);
            for (const f of fields) {
              const oa = Array.isArray(o[f]) ? o[f] : [], na = Array.isArray(n[f]) ? n[f] : [];
              const idx = new Set([...oa.keys(), ...na.keys()]);
              for (const i of idx) {
                if (JSON.stringify(oa[i]) === JSON.stringify(na[i])) continue;
                if (oa[i] == null && na[i] == null) continue; // remplissage tableau epars
                if (!teamHours.has(i)) return false;
                if ((n.team || [])[i] !== team) return false;
              }
              if (!Array.isArray(o[f]) && !Array.isArray(n[f]) && JSON.stringify(o[f]) !== JSON.stringify(n[f])) return false;
            }
          }
        }
      }
    }
  }
  // Handovers: existing notes immutable; new notes only for own line.
  const oldH = (oldData && oldData.handovers) || [];
  const newH = (newData && newData.handovers) || [];
  if (!Array.isArray(newH)) return false;
  const oldSet = new Set(oldH.map(h => JSON.stringify(h)));
  for (const h of newH) {
    if (!oldSet.has(JSON.stringify(h)) && (!allowed.has(String(h && h.line)) || !h || h.team !== team || h.prodDate !== today)) return false;
  }
  // No deletion of other lines' notes: every old note must still be present
  // (allowing the client's 200-note cap to drop the oldest own-line notes).
  const newSet = new Set(newH.map(h => JSON.stringify(h)));
  for (const h of oldH) {
    if (!newSet.has(JSON.stringify(h)) && !allowed.has(String(h && h.line))) return false;
  }
  // Scrap: cible + listes de machines reservees a l'admin.
  // Un controleur n'ajoute/supprime que des saisies de sa ligne,
  // du jour de production courant et de l'equipe en cours.
  const scrapDefault = { target: 15, machines: {}, entries: [] };
  const oldScrap = (oldData && oldData.scrap) || scrapDefault;
  const newScrap = (newData && newData.scrap) || scrapDefault;
  if (typeof newScrap !== 'object' || Array.isArray(newScrap)) return false;
  if (!isAdmin) {
    if (JSON.stringify(oldScrap.target ?? 15) !== JSON.stringify(newScrap.target ?? 15)) return false;
    if (JSON.stringify(oldScrap.machines || {}) !== JSON.stringify(newScrap.machines || {})) return false;
  } else {
    const tg = Number(newScrap.target ?? 15);
    if (!Number.isFinite(tg) || tg < 0 || tg > 100) return false;
    if (newScrap.machines != null && (typeof newScrap.machines !== 'object' || Array.isArray(newScrap.machines))) return false;
  }
  const oldEntries = Array.isArray(oldScrap.entries) ? oldScrap.entries : [];
  const newEntries = Array.isArray(newScrap.entries) ? newScrap.entries : null;
  if (!newEntries || newEntries.length > 20000) return false;
  const scrapEntryOk = e => e && typeof e === 'object'
    && allowed.has(String(e.line)) && e.prodDate === today && e.team === team
    && typeof e.machine === 'string' && e.machine.trim().length >= 1 && e.machine.trim().length <= 80
    && Number.isFinite(Number(e.nr)) && Number(e.nr) >= 0 && Number(e.nr) <= 1000000
    && Number.isFinite(Number(e.r)) && Number(e.r) >= 0 && Number(e.r) <= 1000000;
  const oldEntrySet = new Set(oldEntries.map(e => JSON.stringify(e)));
  for (const e of newEntries) {
    if (!oldEntrySet.has(JSON.stringify(e)) && !scrapEntryOk(e)) return false;
  }
  const newEntrySet = new Set(newEntries.map(e => JSON.stringify(e)));
  for (const e of oldEntries) {
    if (!newEntrySet.has(JSON.stringify(e)) && !scrapEntryOk(e)) return false;
  }
  return true;
}


// --- Email (SMTP minimal, sans dependance) + alertes + rapports ---
function prodDateOf(d) {
  const x = new Date(d || Date.now());
  if (x.getHours() < 6) x.setDate(x.getDate() - 1);
  return x.getFullYear() + '-' + String(x.getMonth()+1).padStart(2,'0') + '-' + String(x.getDate()).padStart(2,'0');
}
const SHIFT_HOURS = { A: [6,7,8,9,10,11,12,13], B: [14,15,16,17,18,19,20,21], C: [22,23,0,1,2,3,4,5] };
function lineName(state, i) { return ((state.settings && state.settings.lines) || [])[i] || ('Ligne ' + (Number(i)+1)); }
function summarize(state, prodDate, team) {
  const lines = (state.settings && state.settings.lines) || [];
  const day = (state.hourly || {})[prodDate] || {};
  const daily = (state.daily || {})[prodDate] || {};
  const hours = team ? SHIFT_HOURS[team] : [...SHIFT_HOURS.A, ...SHIFT_HOURS.B, ...SHIFT_HOURS.C];
  let out = [];
  let gt=0, ga=0, gb=0, gs=0;
  lines.forEach((name, li) => {
    const r = day[li] || day[String(li)] || {};
    let t=0,a=0,b=0,st=0; const missed=[];
    hours.forEach(h => {
      const tv=Number((r.t||[])[h]||0), av=Number((r.a||[])[h]||0);
      t+=tv; a+=av; b+=Number((r.b||[])[h]||0); st+=Number((r.s||[])[h]||0);
      if (tv>0 && av<tv) missed.push(String(h).padStart(2,'0')+':00 '+av+'/'+tv+(((r.r||[])[h])?' ('+r.r[h]+')':''));
    });
    gt+=t; ga+=a; gb+=b; gs+=st;
    const pct = t ? Math.round(a/t*100) : 0;
    const d = daily[li] || daily[String(li)] || {};
    const scEntries = ((state.scrap && state.scrap.entries) || [])
      .filter(e => e.prodDate === prodDate && Number(e.line) === li && (!team || e.team === team));
    const scNR = scEntries.reduce((x, e) => x + Number(e.nr || 0), 0);
    const scR = scEntries.reduce((x, e) => x + Number(e.r || 0), 0);
    out.push('- ' + name + ' : ' + a + '/' + t + ' (' + pct + '%) | rebuts ' + b + ' | scrap NR ' + scNR + ' / R ' + scR + ' | arrets ' + st + ' min'
      + ' | securite ' + (d.safety ?? '-') + ' | qualite ' + (d.quality ?? '-') + ' | absence ' + (d.absence ?? '-') + ' | 5S ' + (d.fiveS ?? '-')
      + (missed.length ? '\n  Heures sous objectif : ' + missed.join(' ; ') : ''));
  });
  const gpct = gt ? Math.round(ga/gt*100) : 0;
  return 'Production totale : ' + ga + '/' + gt + ' (' + gpct + '%) | rebuts ' + gb + ' | arrets ' + gs + ' min\n' + out.join('\n');
}
function buildReport(state, prodDate, team) {
  if (team) return { subject: '[Dashboard] Rapport equipe ' + team + ' — ' + prodDate,
    body: 'Rapport fin de quart — Equipe ' + team + ' — Jour de production ' + prodDate + '\n\n' + summarize(state, prodDate, team) };
  return { subject: '[Dashboard] Rapport journalier combine — ' + prodDate,
    body: 'Rapport journalier combine (equipes A+B+C) — Jour de production ' + prodDate + '\n\n'
      + ['A','B','C'].map(tm => '== Equipe ' + tm + ' ==\n' + summarize(state, prodDate, tm)).join('\n\n')
      + '\n\n== Total jour ==\n' + summarize(state, prodDate, null) };
}
function smtpSend(cfg, to, subject, text) {
  return new Promise((resolve, reject) => {
    if (!cfg || !cfg.host || !to) return reject(new Error('SMTP non configure'));
    const port = Number(cfg.port || 587);
    const secure = cfg.secure === true || port === 465;
    let sock = secure ? tls.connect(port, cfg.host, { servername: cfg.host }) : net.connect(port, cfg.host);
    sock.setTimeout(20000);
    let buf = '', step = 0, upgraded = secure;
    const from = cfg.from || cfg.user || 'dashboard@localhost';
    const rcpts = (Array.isArray(to) ? to : String(to).split(',')).map(x => x.trim()).filter(Boolean);
    let rcptIdx = 0;
    const b64 = v => Buffer.from(String(v)).toString('base64');
    const msg = 'From: ' + from + '\r\nTo: ' + rcpts.join(', ') + '\r\nSubject: =?UTF-8?B?' + b64(subject) + '?=\r\n'
      + 'MIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n'
      + text.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..') + '\r\n.\r\n';
    function send(line) { sock.write(line + '\r\n'); }
    sock.on('timeout', () => { sock.destroy(); reject(new Error('SMTP timeout')); });
    sock.on('error', reject);
    sock.on('data', chunk => {
      buf += chunk.toString();
      if (!/\r\n$/.test(buf)) return;
      const lines = buf.trim().split('\r\n'); buf = '';
      const code = Number(lines[lines.length-1].slice(0,3));
      try {
        if (step === 0) { if (code !== 220) throw new Error('SMTP greeting ' + code); send('EHLO dashboard'); step = 1; }
        else if (step === 1) {
          if (!upgraded && cfg.starttls !== false && lines.join(' ').includes('STARTTLS')) { send('STARTTLS'); step = 2; }
          else { step = 3; authOrMail(); }
        }
        else if (step === 2) {
          if (code !== 220) throw new Error('STARTTLS refuse ' + code);
          const plain = sock; sock.removeAllListeners('data'); sock.removeAllListeners('error');
          sock = tls.connect({ socket: plain, servername: cfg.host }, () => { send('EHLO dashboard'); step = 3; });
          sock.on('error', reject);
          sock.on('data', c2 => { buf += c2.toString(); if (/\r\n$/.test(buf)) { const l2=buf.trim().split('\r\n'); buf=''; const cd=Number(l2[l2.length-1].slice(0,3)); handle(cd); } });
          upgraded = true;
        }
        else handle(code);
      } catch (e) { sock.destroy(); reject(e); }
    });
    function authOrMail() {
      if (cfg.user) { send('AUTH LOGIN'); step = 4; }
      else { send('MAIL FROM:<' + from + '>'); step = 7; }
    }
    function handle(code) {
      try {
        if (step === 3) { if (code >= 400) throw new Error('EHLO ' + code); authOrMail(); }
        else if (step === 4) { send(b64(cfg.user)); step = 5; }
        else if (step === 5) { send(b64(cfg.pass || '')); step = 6; }
        else if (step === 6) { if (code !== 235) throw new Error('AUTH refuse ' + code); send('MAIL FROM:<' + from + '>'); step = 7; }
        else if (step === 7) { if (code >= 400) throw new Error('MAIL FROM ' + code); send('RCPT TO:<' + rcpts[rcptIdx] + '>'); step = 8; }
        else if (step === 8) { if (code >= 400) throw new Error('RCPT TO ' + code); rcptIdx++; if (rcptIdx < rcpts.length) { send('RCPT TO:<' + rcpts[rcptIdx] + '>'); } else { send('DATA'); step = 9; } }
        else if (step === 9) { if (code !== 354) throw new Error('DATA ' + code); sock.write(msg); step = 10; }
        else if (step === 10) { if (code >= 400) throw new Error('Envoi refuse ' + code); send('QUIT'); sock.end(); resolve(true); }
      } catch (e) { sock.destroy(); reject(e); }
    }
  });
}
function recipientsFor(cfg, team, allTeams) {
  const te = (cfg && cfg.teamEmails) || {};
  const list = [cfg && cfg.managerEmail];
  if (allTeams) list.push(te.A, te.B, te.C);
  else if (team && te[team]) list.push(te[team]);
  return [...new Set(list.map(x => String(x || '').trim()).filter(Boolean))];
}
async function notify(kind, subject, body, team, allTeams) {
  const state = getState().data || {};
  const cfg = state.config || {};
  const rcpts = recipientsFor(cfg, team, allTeams);
  const to = rcpts.join(', ');
  const at = new Date().toISOString();
  let sent = 0, error = null;
  if (cfg.smtp && cfg.smtp.host && rcpts.length) {
    try { await smtpSend(cfg.smtp, rcpts, subject, body); sent = 1; }
    catch (e) { error = e.message; }
  } else error = 'SMTP/email responsable non configure — alerte journalisee seulement';
  const info = db.prepare('INSERT INTO alerts (at,kind,subject,body,recipient,sent,error) VALUES (?,?,?,?,?,?,?)')
    .run(at, kind, subject, body, to || null, sent, error);
  console.log('[alerte]', kind, subject, sent ? 'email envoye a ' + to : '(' + error + ')');
  return { id: Number(info.lastInsertRowid), sent: !!sent, error, recipients: rcpts };
}
// Planificateur rapports : fin de quart 14:00 (A), 22:00 (B), 06:00 (C + journalier)
let lastReportMinute = '';
setInterval(async () => {
  const now = new Date();
  const hm = String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
  if (hm === lastReportMinute) return;
  const plan = { '14:00': ['A'], '22:00': ['B'], '06:00': ['C', null] }[hm];
  if (!plan) return;
  lastReportMinute = hm;
  const state = getState().data || {};
  const pd = prodDateOf(new Date(now.getTime() - 60000)); // quart qui vient de finir
  for (const team of plan) {
    const key = pd + '-' + (team || 'DAY');
    try {
      db.prepare('INSERT INTO reports_sent (report_key,at) VALUES (?,?)').run(key, now.toISOString());
    } catch (e) { continue; } // deja envoye
    const rep = buildReport(state, pd, team);
    await notify(team ? 'shift-report' : 'daily-report', rep.subject, rep.body, team, !team);
  }
}, 20000);

const server = http.createServer((req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    const p = u.pathname;


    if (p === '/api/login' && req.method === 'POST') {
      return readBody(req, (err, body) => {
        if (err) return json(res, { ok: false, error: 'donnees invalides' }, 400);
        const state = getState().data || {};
        const user = (state.users || []).find(u => u.username === body.username);
        if (!user || !verifyPassword(String(body.password || ''), user.salt, user.hash)) {
          return json(res, { ok: false, error: 'identifiants incorrects' }, 401);
        }
        // Separate logins: scope 'admin' = account manager,
        // scope 'entry' = line managers AND admin as controller.
        const scope = body.scope === 'admin' ? 'admin' : 'entry';
        if (scope === 'admin' && user.role !== 'admin') {
          return json(res, { ok: false, error: 'admin requis' }, 403);
        }
        if (scope === 'entry' && user.role !== 'admin' && !(user.lines && user.lines.length)) {
          return json(res, { ok: false, error: 'aucune ligne assignee a ce compte' }, 403);
        }
        const token = crypto.randomBytes(32).toString('hex');
        sessions.set(token, { username: user.username, name: user.name, role: user.role, lines: user.lines || [], scope, expires: Date.now() + 12 * 3600 * 1000 });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Set-Cookie': 'pd_session=' + token + '; HttpOnly; Path=/; SameSite=Lax; Max-Age=43200' });
        res.end(JSON.stringify({ ok: true, user: { username: user.username, name: user.name, role: user.role, lines: user.lines || [], scope } }));
      });
    }
    if (p === '/api/logout' && req.method === 'POST') {
      const token = parseCookies(req).pd_session;
      if (token) sessions.delete(token);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Set-Cookie': 'pd_session=; HttpOnly; Path=/; Max-Age=0' });
      return res.end(JSON.stringify({ ok: true }));
    }
    if (p === '/api/me' && req.method === 'GET') {
      const u = currentUser(req);
      return json(res, { ok: !!u, user: u ? { username: u.username, name: u.name, role: u.role, lines: u.lines, scope: u.scope } : null });
    }
    if (p === '/api/events' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
      res.write('event: connected\ndata: {}\n\n');
      sseClients.add(res);
      const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) {} }, 25000);
      req.on('close', () => { clearInterval(ping); sseClients.delete(res); });
      return;
    }

    if (p === '/api/alert' && req.method === 'POST') {
      const user = currentUser(req);
      if (!user || !(user.scope === 'entry' || (user.scope === 'admin' && user.role === 'admin'))) return json(res, { ok: false, error: 'connexion Line Entry requise' }, 401);
      refreshUser(user);
      return readBody(req, async (err, body) => {
        if (err) return json(res, { ok: false, error: 'donnees invalides' }, 400);
        const allLines = ((getState().data || {}).settings || {}).lines || [];
        const lineOk = user.role === 'admin'
          ? (body.line != null && Number.isInteger(Number(body.line)) && Number(body.line) >= 0 && Number(body.line) < allLines.length)
          : (body.line != null && (user.lines || []).map(String).includes(String(body.line)));
        if (!lineOk) {
          return json(res, { ok: false, error: 'ligne non autorisee' }, 403);
        }
        if (body.team !== curTeamOf() || !SHIFT_HOURS[curTeamOf()].includes(Number(body.hour))) {
          return json(res, { ok: false, error: 'equipe/heure hors quart en cours' }, 403);
        }
        const state = getState().data || {};
        const line = lineName(state, body.line);
        const subject = body.subject || ('[Dashboard] Objectif horaire non atteint — ' + line);
        const text = body.body || ('Objectif horaire non atteint\nLigne : ' + line
          + '\nEquipe : ' + (body.team || '-') + '\nHeure : ' + (body.hour != null ? String(body.hour).padStart(2,'0') + ':00' : '-')
          + '\nProduction : ' + (body.actual ?? '-') + ' / Objectif : ' + (body.target ?? '-')
          + '\nMotif : ' + (body.reason || '-') + '\nSignale par : ' + user.username);
        const team = ['A','B','C'].includes(body.team) ? body.team : null;
        const r = await notify('hourly-alert', subject, text, team, false);
        json(res, { ok: true, logged: true, sent: r.sent, error: r.error, id: r.id, recipients: r.recipients });
      });
    }
    if (p === '/api/alerts' && req.method === 'GET') {
      const user = currentUser(req);
      if (!user || user.role !== 'admin' || user.scope !== 'admin') return json(res, { ok: false, error: 'admin requis' }, 403);
      const rows = db.prepare('SELECT id,at,kind,subject,recipient,sent,error FROM alerts ORDER BY id DESC LIMIT 50').all();
      return json(res, { ok: true, alerts: rows });
    }
    if (p === '/api/report/test' && req.method === 'POST') {
      const user = currentUser(req);
      if (!user || user.role !== 'admin' || user.scope !== 'admin') return json(res, { ok: false, error: 'admin requis' }, 403);
      return readBody(req, async (err, body) => {
        const state = getState().data || {};
        const rep = buildReport(state, body.prodDate || prodDateOf(), body.team || null);
        const r = await notify('test-report', rep.subject, rep.body, body.team || null, !body.team);
        json(res, { ok: true, sent: r.sent, error: r.error, subject: rep.subject, body: rep.body, recipients: r.recipients });
      });
    }
    if (p === '/api/state' && req.method === 'GET') {
      const s = getState();
      const user = currentUser(req);
      let data = s.data;
      if (data && !(user && user.scope === 'admin')) {
        data = JSON.parse(JSON.stringify(data));
        delete data.users; delete data.config; delete data.actions; delete data.auth;
      }
      return json(res, { ok: true, data, updatedAt: s.updatedAt });
    }
    if (p === '/api/state' && req.method === 'PUT') {
      const user = currentUser(req);
      if (!user) return json(res, { ok: false, error: 'connexion requise' }, 401);
      const chunks = [];
      req.on('data', c => chunks.push(c));
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!body || typeof body !== 'object' || !body.data || typeof body.data !== 'object') return json(res, { ok: false, error: 'donnees invalides' }, 400);
          const oldData = getState().data || {};
          refreshUser(user);
          let toSave;
          const allLineIdx = (((oldData.settings || {}).lines) || []).map((_, i) => i);
          const editable = new Set(['hourly','daily','days','handovers','scrap']);
          const changedKeys = [...new Set([...Object.keys(oldData), ...Object.keys(body.data)])]
            .filter(k => JSON.stringify(oldData[k]) !== JSON.stringify(body.data[k]));
          const entryOnlyChange = changedKeys.length > 0 && changedKeys.every(k => editable.has(k));
          if (user.scope === 'admin' && user.role === 'admin' && !entryOnlyChange) {
            // Admin page writes (settings/users/config/actions/logo...): full.
            toSave = body.data;
          } else if (user.scope === 'entry' || (user.scope === 'admin' && user.role === 'admin')) {
            // Line Entry write: controller = own line only;
            // admin-as-controller = any line. Both: current team hours only.
            const merged = user.scope === 'admin' ? body.data : Object.assign({}, body.data, {
              settings: oldData.settings, users: oldData.users,
              config: oldData.config, actions: oldData.actions, logo: oldData.logo
            });
            const allowedLines = user.role === 'admin' ? allLineIdx : user.lines;
            if (!controllerAllowed(oldData, merged, allowedLines, user.role === 'admin')) {
              return json(res, { ok: false, error: 'modification hors de vos lignes' }, 403);
            }
            toSave = merged;
          } else {
            return json(res, { ok: false, error: 'session non autorisee' }, 403);
          }
          const at = saveState(toSave);
          broadcast('state', { updatedAt: at, by: user.username });
          json(res, { ok: true, updatedAt: at });
        } catch (e) { json(res, { ok: false, error: e.message }, 400); }
      });
      return;
    }
    if (p === '/api/health' && req.method === 'GET') {
      return json(res, { ok: true, app: 'Factory Dashboard', version: VERSION, port: PORT });
    }
    if (p === '/api/info' && req.method === 'GET') {
      const s = getState();
      const saves = db.prepare('SELECT COUNT(*) n FROM save_log').get().n;
      return json(res, { ok: true, app: 'Factory Dashboard', version: VERSION, db: path.relative(ROOT, DB_FILE).replace(/\\/g, '/'), size: fs.statSync(DB_FILE).size, saves, updatedAt: s.updatedAt });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, { error: 'methode non autorisee' }, 405);
    const rel = p === '/' ? 'index.html' : decodeURIComponent(p.slice(1));
    const normalized = rel.replace(/\\/g, '/');
    if (normalized.startsWith('data/') || normalized.split('/').includes('..')) return send(res, 403, 'Forbidden', 'text/plain');
    const file = path.resolve(ROOT, normalized);
    if (!(file === ROOT || file.startsWith(ROOT + path.sep)) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, 'Not found', 'text/plain');
    const buf = fs.readFileSync(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store, no-cache, must-revalidate', 'Pragma': 'no-cache', 'Expires': '0', 'X-App-Version': VERSION });
    res.end(buf);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, { error: e.message }, 500);
  }
});

server.listen(PORT, process.env.HOST || '0.0.0.0', () => {
  const s = getState();
  console.log('Factory Dashboard v' + VERSION + ' — http://localhost:' + PORT);
  console.log('Base SQLite : ' + DB_FILE);
  console.log('Donnees : ' + (s.data ? Object.keys(s.data).length + ' collections' : 'vides (synchronisation au premier chargement)'));
});
