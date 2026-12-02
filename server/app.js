// Serveur HTTP : API publique (calendrier), API d'administration, fichiers statiques.
// Aucun framework : node:http suffit pour une trentaine de routes.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { transaction } from './db.js';
import { daysUntilChristmas, unlockInstant } from './time.js';

const SESSION_COOKIE = 'avent_admin';
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_PER_CLIENT = 5;
const LOGIN_MAX_GLOBAL = 20;
const MAX_JSON_BYTES = 64 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const TYPES = new Set(['physical', 'voucher', 'note']);

const STATIC_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
};

const IMAGE_TYPES = {
  jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; "
    + "font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; "
    + "base-uri 'none'; form-action 'self'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

class HttpError extends Error {
  constructor(status, code, extra = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

/**
 * @param {object} opts
 * @param {import('node:sqlite').DatabaseSync} opts.db
 * @param {{year:number, unlockHour:number, timeZone:string, from?:string}} opts.calendar
 * @param {string} opts.adminPassword
 * @param {string} opts.dataDir
 * @param {string} opts.publicDir
 * @param {() => number} [opts.now]
 * @param {'auto'|'true'|'false'} [opts.cookieSecure]
 * @param {boolean} [opts.trustProxy]
 * @param {number} [opts.failureDelayMs]
 */
export function createApp(opts) {
  const {
    db, dataDir, publicDir,
    now = () => Date.now(), cookieSecure = 'auto', trustProxy = true, failureDelayMs = 400,
  } = opts;
  const calendar = { from: 'Flo', ...opts.calendar };
  if (!opts.adminPassword || opts.adminPassword.length < 12) {
    throw new Error('ADMIN_PASSWORD manquant ou trop court (12 caractères minimum).');
  }
  const pwSalt = randomBytes(16);
  const pwHash = scryptSync(opts.adminPassword, pwSalt, 32);
  const imagesDir = path.join(dataDir, 'images');
  const loginFailures = new Map(); // clé client -> [timestamps]
  let globalFailures = [];

  const q = {
    all: db.prepare('SELECT * FROM surprises ORDER BY day'),
    one: db.prepare('SELECT * FROM surprises WHERE day = ?'),
    markOpened: db.prepare('UPDATE surprises SET opened_at = ? WHERE day = ? AND opened_at IS NULL'),
    event: db.prepare('INSERT INTO events (at, day, action, detail) VALUES (?, ?, ?, ?)'),
    events: db.prepare('SELECT at, day, action, detail FROM events ORDER BY id DESC LIMIT 60'),
    sessionGet: db.prepare('SELECT csrf, expires_at FROM sessions WHERE token_hash = ?'),
    sessionPut: db.prepare('INSERT INTO sessions (token_hash, csrf, expires_at) VALUES (?, ?, ?)'),
    sessionDel: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    sessionPurge: db.prepare('DELETE FROM sessions WHERE expires_at < ?'),
    settingGet: db.prepare('SELECT value FROM settings WHERE key = ?'),
    settingSet: db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
  };
  const setting = (key) => q.settingGet.get(key)?.value ?? null;

  const log = (day, action, detail = '') => q.event.run(new Date(now()).toISOString(), day, action, detail);

  // ---------- Règles du calendrier ----------

  function dayState(row, t) {
    const unlockAt = unlockInstant(calendar, row.day);
    const reached = t >= unlockAt;
    const accessible = reached || row.early_unlock === 1;
    const status = row.opened_at ? 'opened' : accessible ? 'available' : 'locked';
    return { unlockAt, accessible, status };
  }

  /**
   * Contenu visible par elle, uniquement pour une case ouverte (ou en aperçu admin).
   * Ne contient JAMAIS la disponibilité d'un cadeau, l'état de la version papier d'un bon ni rien
   * qui trahisse une réorganisation.
   */
  function publicContent(row) {
    const revealed = row.type !== 'physical' || row.reveal_gift_name === 1 || row.delivered === 1;
    return {
      type: row.type,
      title: revealed ? row.title : null,
      message: row.message,
      giftName: row.type === 'physical' && revealed ? row.gift_name : null,
      delivered: row.type === 'physical' ? row.delivered === 1 : false,
      voucherUsed: row.type === 'voucher' ? row.voucher_used === 1 : false,
      festive: row.festive === 1 || row.day === 24,
      hasImage: Boolean(row.image_path),
      openedAt: row.opened_at,
    };
  }

  function calendarView() {
    const t = now();
    const rows = q.all.all();
    const states = rows.map((row) => dayState(row, t));
    let next = null;
    rows.forEach((row, i) => {
      const s = states[i];
      if (!s.accessible && (next === null || s.unlockAt < next.at)) next = { day: row.day, at: s.unlockAt };
    });
    // Mode « veille » : l'indice d'une case verrouillée n'apparaît que pour la prochaine porte.
    // Les réorganisations des jours suivants restent ainsi invisibles.
    const allHints = setting('hint_mode') === 'all';
    const days = rows.map((row, i) => {
      const s = states[i];
      const hintVisible = s.status !== 'locked' || allHints || (next && next.day === row.day);
      const item = { day: row.day, hint: hintVisible ? row.hint : null, status: s.status, unlockAt: new Date(s.unlockAt).toISOString() };
      if (s.status === 'opened') item.content = publicContent(row);
      return item;
    });
    const openedCount = days.filter((d) => d.status === 'opened').length;
    return {
      now: new Date(t).toISOString(),
      year: calendar.year,
      timeZone: calendar.timeZone,
      unlockHour: calendar.unlockHour,
      from: calendar.from,
      total: days.length,
      openedCount,
      allOpened: openedCount === days.length,
      daysUntilChristmas: daysUntilChristmas(calendar, t),
      welcome: { show: setting('welcome_seen_at') === null },
      next: next && { day: next.day, at: new Date(next.at).toISOString() },
      days,
    };
  }

  function getRow(day) {
    const row = q.one.get(day);
    if (!row) throw new HttpError(404, 'not_found');
    return row;
  }

  function openDay(day) {
    return transaction(db, () => {
      const row = getRow(day);
      const s = dayState(row, now());
      if (!s.accessible) throw new HttpError(403, 'locked', { unlockAt: new Date(s.unlockAt).toISOString() });
      const first = !row.opened_at;
      if (first) {
        q.markOpened.run(new Date(now()).toISOString(), day);
        log(day, 'open', row.early_unlock && now() < s.unlockAt ? 'ouverture anticipée' : '');
      }
      return { day, firstOpening: first, content: publicContent(getRow(day)) };
    });
  }

  // ---------- Sessions administrateur ----------

  function clientKey(req) {
    if (trustProxy) {
      const fwd = req.headers['x-forwarded-for'];
      if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
    }
    return req.socket.remoteAddress ?? 'unknown';
  }

  function isSecure(req) {
    if (cookieSecure === 'true') return true;
    if (cookieSecure === 'false') return false;
    return trustProxy && req.headers['x-forwarded-proto'] === 'https';
  }

  function readCookie(req, name) {
    const header = req.headers.cookie;
    if (!header) return null;
    for (const part of header.split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
    }
    return null;
  }

  function session(req) {
    const token = readCookie(req, SESSION_COOKIE);
    if (!token || token.length > 200) return null;
    const row = q.sessionGet.get(sha256(token));
    if (!row || row.expires_at < now()) return null;
    return { tokenHash: sha256(token), csrf: row.csrf };
  }

  function requireAdmin(req, { mutating }) {
    const s = session(req);
    if (!s) throw new HttpError(401, 'unauthorized');
    if (mutating) {
      const sent = req.headers['x-csrf-token'];
      if (typeof sent !== 'string' || sent.length !== s.csrf.length
        || !timingSafeEqual(Buffer.from(sent), Buffer.from(s.csrf))) {
        throw new HttpError(403, 'csrf');
      }
    }
    return s;
  }

  function recentFailures(list, t) {
    return list.filter((x) => t - x < LOGIN_WINDOW_MS);
  }

  async function login(req, res) {
    const t = now();
    const key = clientKey(req);
    const mine = recentFailures(loginFailures.get(key) ?? [], t);
    globalFailures = recentFailures(globalFailures, t);
    if (mine.length >= LOGIN_MAX_PER_CLIENT || globalFailures.length >= LOGIN_MAX_GLOBAL) {
      const oldest = Math.min(...(mine.length >= LOGIN_MAX_PER_CLIENT ? mine : globalFailures));
      const retry = Math.ceil((oldest + LOGIN_WINDOW_MS - t) / 1000);
      res.setHeader('Retry-After', String(retry));
      throw new HttpError(429, 'too_many_attempts', { retryAfter: retry });
    }
    const body = await readJson(req);
    const password = typeof body.password === 'string' ? body.password.slice(0, 256) : '';
    const candidate = scryptSync(password, pwSalt, 32);
    if (!timingSafeEqual(candidate, pwHash)) {
      mine.push(t);
      loginFailures.set(key, mine);
      globalFailures.push(t);
      log(null, 'login_failed', key);
      await new Promise((r) => setTimeout(r, failureDelayMs));
      throw new HttpError(401, 'bad_password');
    }
    loginFailures.delete(key);
    q.sessionPurge.run(t);
    const token = randomBytes(32).toString('base64url');
    const csrf = randomBytes(24).toString('base64url');
    q.sessionPut.run(sha256(token), csrf, t + SESSION_TTL_MS);
    log(null, 'login', '');
    res.setHeader('Set-Cookie', cookie(req, token, SESSION_TTL_MS / 1000));
    return { authenticated: true, csrf };
  }

  function cookie(req, value, maxAge) {
    return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`
      + (isSecure(req) ? '; Secure' : '');
  }

  // ---------- Administration ----------

  function adminRow(row, t) {
    const s = dayState(row, t);
    return {
      day: row.day,
      type: row.type,
      title: row.title,
      hint: row.hint,
      message: row.message,
      giftName: row.gift_name,
      revealGiftName: row.reveal_gift_name === 1,
      available: row.available === 1,
      delivered: row.delivered === 1,
      voucherUsed: row.voucher_used === 1,
      paperReady: row.paper_ready === 1,
      festive: row.festive === 1,
      hasImage: Boolean(row.image_path),
      openedAt: row.opened_at,
      earlyUnlock: row.early_unlock === 1,
      updatedAt: row.updated_at,
      status: s.status,
      unlockAt: new Date(s.unlockAt).toISOString(),
    };
  }

  // `status: true` : suivi de l'admin, modifiable même après l'ouverture (reçu, remis, bon utilisé…).
  // Les autres champs sont le contenu de la surprise : protégés une fois la case ouverte.
  const EDITABLE = {
    type: { col: 'type', check: (v) => TYPES.has(v) },
    title: { col: 'title', check: (v) => typeof v === 'string' && v.trim().length >= 1 && v.length <= 120 },
    hint: { col: 'hint', check: (v) => typeof v === 'string' && v.trim().length >= 1 && v.length <= 300 },
    message: { col: 'message', check: (v) => typeof v === 'string' && v.length <= 5000 },
    giftName: { col: 'gift_name', check: (v) => typeof v === 'string' && v.length <= 300 },
    festive: { col: 'festive', bool: true },
    revealGiftName: { col: 'reveal_gift_name', bool: true, status: true },
    available: { col: 'available', bool: true, status: true },
    delivered: { col: 'delivered', bool: true, status: true },
    voucherUsed: { col: 'voucher_used', bool: true, status: true },
    paperReady: { col: 'paper_ready', bool: true, status: true },
  };

  function assertEditable(row, force, what) {
    if (row.opened_at && force !== true) throw new HttpError(409, 'opened_locked', { field: what });
  }

  function updateDay(day, body) {
    const row = getRow(day);
    const { force, ...fields } = body;
    const sets = [];
    const values = [];
    for (const [key, value] of Object.entries(fields)) {
      const spec = EDITABLE[key];
      if (!spec) throw new HttpError(400, 'unknown_field', { field: key });
      if (spec.bool) {
        if (typeof value !== 'boolean') throw new HttpError(400, 'invalid_field', { field: key });
      } else if (!spec.check(value)) {
        throw new HttpError(400, 'invalid_field', { field: key });
      }
      const stored = spec.bool ? (value ? 1 : 0) : typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : value;
      if (stored === row[spec.col]) continue; // inchangé : ne déclenche pas la protection
      if (!spec.status) assertEditable(row, force, key);
      sets.push(`${spec.col} = ?`);
      values.push(stored);
    }
    if (sets.length === 0) return adminRow(row, now());
    sets.push('updated_at = ?');
    values.push(new Date(now()).toISOString());
    db.prepare(`UPDATE surprises SET ${sets.join(', ')} WHERE day = ?`).run(...values, day);
    log(day, row.opened_at ? 'edit_opened' : 'edit', sets.slice(0, -1).map((x) => x.split(' ')[0]).join(', '));
    return adminRow(getRow(day), now());
  }

  // Ce qui voyage avec une surprise quand on la déplace (contenu, indice, animation, suivi).
  // Restent attachés à la date : l'ouverture et l'autorisation d'ouverture anticipée.
  const MOVED = ['type', 'title', 'hint', 'message', 'gift_name', 'reveal_gift_name', 'available',
    'delivered', 'voucher_used', 'paper_ready', 'festive', 'image_path'];

  /**
   * Réorganisation : `order[k]` = jour dont le contenu va au jour k+1.
   * Les cases ouvertes doivent rester à leur place.
   */
  function reorder(order, detail) {
    if (!Array.isArray(order) || order.length !== 24 || !order.every((d) => Number.isInteger(d) && d >= 1 && d <= 24)
      || new Set(order).size !== 24) {
      throw new HttpError(400, 'invalid_order');
    }
    return transaction(db, () => {
      const rows = q.all.all();
      for (const r of rows) {
        const moved = order[r.day - 1] !== r.day || order.indexOf(r.day) !== r.day - 1;
        if (moved && r.opened_at) throw new HttpError(409, 'already_opened', { day: r.day });
      }
      const upd = db.prepare(`UPDATE surprises SET ${MOVED.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE day = ?`);
      const stamp = new Date(now()).toISOString();
      const changed = [];
      for (const r of rows) {
        const src = rows[order[r.day - 1] - 1];
        if (src.day === r.day) continue;
        upd.run(...MOVED.map((c) => src[c]), stamp, r.day);
        changed.push(r.day);
      }
      if (changed.length) log(null, 'reorder', detail ?? `cases ${changed.join(', ')}`);
      return { changed, days: q.all.all().map((r) => adminRow(r, now())) };
    });
  }

  function swapDays(a, b) {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a === b || a < 1 || b < 1 || a > 24 || b > 24) {
      throw new HttpError(400, 'invalid_days');
    }
    const order = Array.from({ length: 24 }, (_, i) => i + 1);
    order[a - 1] = b;
    order[b - 1] = a;
    const r = reorder(order, `${a} ⇄ ${b}`);
    return { a: r.days[a - 1], b: r.days[b - 1] };
  }

  function setEarlyUnlock(day, enabled) {
    if (typeof enabled !== 'boolean') throw new HttpError(400, 'invalid_field', { field: 'enabled' });
    getRow(day);
    db.prepare('UPDATE surprises SET early_unlock = ? WHERE day = ?').run(enabled ? 1 : 0, day);
    log(day, enabled ? 'early_unlock' : 'early_unlock_removed');
    return adminRow(getRow(day), now());
  }

  function resetOpening(day, confirm) {
    if (confirm !== true) throw new HttpError(400, 'confirmation_required');
    const row = getRow(day);
    db.prepare('UPDATE surprises SET opened_at = NULL WHERE day = ?').run(day);
    log(day, 'reset', row.opened_at ? `ouverture du ${row.opened_at} annulée` : 'déjà fermée');
    return adminRow(getRow(day), now());
  }

  async function saveImage(day, req, force) {
    const row = getRow(day);
    assertEditable(row, force, 'image');
    const buf = await readBody(req, MAX_IMAGE_BYTES);
    const ext = sniffImage(buf);
    if (!ext) throw new HttpError(415, 'unsupported_image');
    await mkdir(imagesDir, { recursive: true });
    const name = `${day}-${randomBytes(8).toString('hex')}.${ext}`;
    const tmp = path.join(imagesDir, `.${name}.tmp`);
    await writeFile(tmp, buf, { mode: 0o640 });
    await rename(tmp, path.join(imagesDir, name));
    db.prepare('UPDATE surprises SET image_path = ?, updated_at = ? WHERE day = ?')
      .run(name, new Date(now()).toISOString(), day);
    if (row.image_path) await unlink(path.join(imagesDir, row.image_path)).catch(() => {});
    log(day, 'image', `${buf.length} octets`);
    return adminRow(getRow(day), now());
  }

  async function deleteImage(day, force) {
    const row = getRow(day);
    assertEditable(row, force, 'image');
    db.prepare('UPDATE surprises SET image_path = NULL WHERE day = ?').run(day);
    if (row.image_path) await unlink(path.join(imagesDir, row.image_path)).catch(() => {});
    log(day, 'image_removed');
    return adminRow(getRow(day), now());
  }

  async function sendImage(res, row) {
    if (!row.image_path || !/^[\w.-]+$/.test(row.image_path)) throw new HttpError(404, 'not_found');
    const file = path.join(imagesDir, row.image_path);
    const ext = row.image_path.split('.').pop();
    const data = await readFile(file).catch(() => { throw new HttpError(404, 'not_found'); });
    res.writeHead(200, { 'Content-Type': IMAGE_TYPES[ext] ?? 'application/octet-stream', 'Cache-Control': 'private, no-store' });
    res.end(data);
  }

  function settingsView() {
    return { welcomeText: setting('welcome_text') ?? '', welcomeSeenAt: setting('welcome_seen_at'), hintMode: setting('hint_mode') ?? 'eve' };
  }

  function updateSettings(body) {
    for (const [key, value] of Object.entries(body)) {
      if (key === 'welcomeText') {
        if (typeof value !== 'string' || !value.trim() || value.length > 5000) throw new HttpError(400, 'invalid_field', { field: key });
        q.settingSet.run('welcome_text', value.replace(/\r\n/g, '\n').trim());
      } else if (key === 'hintMode') {
        if (value !== 'eve' && value !== 'all') throw new HttpError(400, 'invalid_field', { field: key });
        q.settingSet.run('hint_mode', value);
      } else {
        throw new HttpError(400, 'unknown_field', { field: key });
      }
    }
    log(null, 'settings', Object.keys(body).join(', '));
    return settingsView();
  }

  // ---------- Statique ----------

  async function serveStatic(req, res, pathname) {
    let rel = pathname === '/' ? '/index.html' : pathname === '/admin' || pathname === '/admin/' ? '/admin.html' : pathname;
    rel = path.posix.normalize(decodeURIComponent(rel));
    if (rel.includes('\0') || rel.split('/').some((seg) => seg.startsWith('.'))) throw new HttpError(404, 'not_found');
    const file = path.join(publicDir, rel);
    if (!file.startsWith(publicDir + path.sep)) throw new HttpError(404, 'not_found');
    const type = STATIC_TYPES[path.extname(file)];
    if (!type) throw new HttpError(404, 'not_found');
    let info;
    try { info = await stat(file); } catch { throw new HttpError(404, 'not_found'); }
    if (!info.isFile()) throw new HttpError(404, 'not_found');
    const etag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
    const headers = { 'Content-Type': type, 'Cache-Control': rel.startsWith('/fonts/') ? 'public, max-age=31536000, immutable' : 'no-cache', ETag: etag };
    if (rel === '/sw.js') headers['Service-Worker-Allowed'] = '/';
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return; }
    res.writeHead(200, { ...headers, 'Content-Length': info.size });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(file).pipe(res);
  }

  // ---------- Routage ----------

  async function route(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const p = url.pathname;
    const m = req.method ?? 'GET';
    let match;

    if (p === '/api/health' && m === 'GET') return { ok: true };
    if (p === '/api/calendar' && m === 'GET') return calendarView();
    if ((match = p.match(/^\/api\/days\/(\d{1,2})\/open$/)) && m === 'POST') return openDay(dayParam(match[1]));
    if ((match = p.match(/^\/api\/days\/(\d{1,2})\/image$/)) && m === 'GET') {
      const row = getRow(dayParam(match[1]));
      if (!row.opened_at && !session(req)) throw new HttpError(403, 'locked');
      await sendImage(res, row);
      return undefined;
    }

    if (p === '/api/welcome' && m === 'GET') return { text: setting('welcome_text') ?? '', year: calendar.year, from: calendar.from };
    if (p === '/api/welcome/seen' && m === 'POST') {
      // Les visites de l'admin (même navigateur) ne « consomment » pas l'écran d'accueil.
      if (session(req)) return { recorded: false };
      if (setting('welcome_seen_at') === null) {
        q.settingSet.run('welcome_seen_at', new Date(now()).toISOString());
        log(null, 'welcome_seen');
      }
      return { recorded: true };
    }

    if (p === '/api/admin/login' && m === 'POST') return login(req, res);
    if (p === '/api/admin/session' && m === 'GET') {
      const s = session(req);
      return s ? { authenticated: true, csrf: s.csrf } : { authenticated: false };
    }
    if (p.startsWith('/api/admin/')) {
      const mutating = m !== 'GET';
      const s = requireAdmin(req, { mutating });
      if (p === '/api/admin/logout' && m === 'POST') {
        q.sessionDel.run(s.tokenHash);
        res.setHeader('Set-Cookie', cookie(req, '', 0));
        return { authenticated: false };
      }
      if (p === '/api/admin/days' && m === 'GET') {
        const t = now();
        return { now: new Date(t).toISOString(), year: calendar.year, from: calendar.from, days: q.all.all().map((r) => adminRow(r, t)), events: q.events.all() };
      }
      if (p === '/api/admin/reorder' && m === 'POST') return reorder((await readJson(req)).order);
      if (p === '/api/admin/settings' && m === 'GET') return settingsView();
      if (p === '/api/admin/settings' && m === 'PUT') return updateSettings(await readJson(req));
      if (p === '/api/admin/welcome/reset' && m === 'POST') {
        q.settingSet.run('welcome_seen_at', null);
        log(null, 'welcome_reset');
        return settingsView();
      }
      if (p === '/api/admin/swap' && m === 'POST') {
        const body = await readJson(req);
        return swapDays(body.a, body.b);
      }
      if (p === '/api/admin/export' && m === 'GET') {
        res.setHeader('Content-Disposition', 'attachment; filename="calendrier-avent-export.json"');
        return { exportedAt: new Date(now()).toISOString(), days: q.all.all(), events: q.events.all() };
      }
      if ((match = p.match(/^\/api\/admin\/days\/(\d{1,2})(\/[a-z-]+)?$/))) {
        const day = dayParam(match[1]);
        const action = match[2] ?? '';
        if (action === '' && m === 'PUT') return updateDay(day, await readJson(req));
        if (action === '/preview' && m === 'GET') return { day, content: publicContent(getRow(day)) };
        if (action === '/early-unlock' && m === 'POST') return setEarlyUnlock(day, (await readJson(req)).enabled);
        if (action === '/reset' && m === 'POST') return resetOpening(day, (await readJson(req)).confirm);
        const force = url.searchParams.get('force') === '1';
        if (action === '/image' && m === 'PUT') return saveImage(day, req, force);
        if (action === '/image' && m === 'DELETE') return deleteImage(day, force);
      }
      throw new HttpError(404, 'not_found');
    }
    if (p.startsWith('/api/')) throw new HttpError(404, 'not_found');
    if (m !== 'GET' && m !== 'HEAD') throw new HttpError(405, 'method_not_allowed');
    await serveStatic(req, res, p);
    return undefined;
  }

  return async function handler(req, res) {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    try {
      const result = await route(req, res);
      if (result !== undefined && !res.headersSent) {
        const body = JSON.stringify(result);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(body);
      }
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      if (res.headersSent) { res.destroy(); return; }
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: err instanceof HttpError ? err.code : 'internal', ...(err.extra ?? {}) }));
    }
  };
}

function dayParam(s) {
  const d = Number(s);
  if (!Number.isInteger(d) || d < 1 || d > 24) throw new HttpError(404, 'not_found');
  return d;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] ?? 0);
    if (declared > limit) { reject(new HttpError(413, 'too_large')); req.resume(); return; }
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'too_large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const type = req.headers['content-type'] ?? '';
  if (!type.startsWith('application/json')) throw new HttpError(415, 'json_required');
  const buf = await readBody(req, MAX_JSON_BYTES);
  try {
    const v = JSON.parse(buf.toString('utf8') || '{}');
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error();
    return v;
  } catch {
    throw new HttpError(400, 'invalid_json');
  }
}

function sniffImage(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}
