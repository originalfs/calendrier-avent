// Tests essentiels : règles d'ouverture, administration, sécurité, persistance.
// Lancement : node --test tests/
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';
import { writeFileSync } from 'node:fs';
import { SEED } from '../server/seed.js';
import { unlockInstant } from '../server/time.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const PASSWORD = 'mot-de-passe-de-test-123';
const CAL = { year: 2026, unlockHour: 9, timeZone: 'Europe/Brussels' };

/** Instant en heure de Bruxelles (décembre = UTC+1). */
const brussels = (day, h, m = 0, s = 0) => Date.UTC(2026, 11, day, h - 1, m, s);

let dir;
let db;
let server;
let base;
let clock = brussels(1, 19, 4);

async function start() {
  db = openDatabase(path.join(dir, 'calendrier.sqlite'));
  const handler = createApp({
    db, calendar: CAL, dataDir: dir, publicDir: PUBLIC, adminPassword: PASSWORD,
    now: () => clock, failureDelayMs: 0,
  });
  server = http.createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
}

async function stop() {
  await new Promise((r) => server.close(r));
  db.close();
}

async function req(p, { method = 'GET', body, cookie, csrf, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (cookie) h.Cookie = cookie;
  if (csrf) h['X-CSRF-Token'] = csrf;
  const res = await fetch(base + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* fichier statique */ }
  return { status: res.status, json, text, headers: res.headers };
}

async function login(extraHeaders = {}) {
  const r = await req('/api/admin/login', { method: 'POST', body: { password: PASSWORD }, headers: extraHeaders });
  assert.equal(r.status, 200);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  return { cookie, csrf: r.json.csrf };
}

before(() => { dir = mkdtempSync(path.join(os.tmpdir(), 'avent-')); });
after(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(async () => {
  if (server) await stop();
  rmSync(dir, { recursive: true, force: true });
  dir = mkdtempSync(path.join(os.tmpdir(), 'avent-'));
  clock = brussels(1, 19, 4);
  await start();
});
after(async () => { if (server) await stop(); server = null; });

describe('fuseau horaire', () => {
  test('9 h à Bruxelles en décembre = 08:00 UTC', () => {
    assert.equal(new Date(unlockInstant(CAL, 5)).toISOString(), '2026-12-05T08:00:00.000Z');
  });
});

describe('règles d\'ouverture', () => {
  test('ouverture refusée à 8 h 59', async () => {
    clock = brussels(5, 8, 59, 59);
    const r = await req('/api/days/5/open', { method: 'POST' });
    assert.equal(r.status, 403);
    assert.equal(r.json.error, 'locked');
    assert.equal(r.json.unlockAt, '2026-12-05T08:00:00.000Z');
  });

  test('ouverture autorisée à 9 h pile', async () => {
    clock = brussels(5, 9, 0, 0);
    const r = await req('/api/days/5/open', { method: 'POST' });
    assert.equal(r.status, 200);
    assert.equal(r.json.firstOpening, true);
    assert.equal(r.json.content.type, 'physical');
  });

  test('la case du 1er est ouverte le jour du déploiement après 9 h', async () => {
    const cal = (await req('/api/calendar')).json;
    assert.equal(cal.days[0].status, 'available');
    assert.equal(cal.days[1].status, 'locked');
    const r = await req('/api/days/1/open', { method: 'POST' });
    assert.equal(r.status, 200);
    assert.equal(r.json.content.type, 'physical');
  });

  test('une case passée non ouverte reste accessible', async () => {
    clock = brussels(10, 12);
    const r = await req('/api/days/3/open', { method: 'POST' });
    assert.equal(r.status, 200);
  });

  test('une case future reste verrouillée', async () => {
    clock = brussels(10, 12);
    const r = await req('/api/days/11/open', { method: 'POST' });
    assert.equal(r.status, 403);
  });

  test('une case ouverte se revoit, l\'heure de première ouverture ne change pas', async () => {
    await req('/api/days/1/open', { method: 'POST' });
    const first = (await req('/api/calendar')).json.days[0].content.openedAt;
    clock += 3600_000;
    const again = await req('/api/days/1/open', { method: 'POST' });
    assert.equal(again.json.firstOpening, false);
    assert.equal(again.json.content.openedAt, first);
  });

  test('compte à rebours : prochaine porte = 2 décembre 9 h', async () => {
    const cal = (await req('/api/calendar')).json;
    assert.deepEqual(cal.next, { day: 2, at: '2026-12-02T08:00:00.000Z' });
    assert.equal(cal.daysUntilChristmas, 24);
    assert.equal(cal.openedCount, 0);
  });

  test('message final quand les 24 cases sont ouvertes', async () => {
    clock = brussels(24, 10);
    for (let d = 1; d <= 24; d++) assert.equal((await req(`/api/days/${d}/open`, { method: 'POST' })).status, 200);
    const cal = (await req('/api/calendar')).json;
    assert.equal(cal.allOpened, true);
    assert.equal(cal.next, null);
  });
});

describe('aucune fuite de contenu', () => {
  test('le calendrier public ne contient que les indices des cases non ouvertes', async () => {
    clock = brussels(3, 10);
    const r = await req('/api/calendar');
    for (const d of r.json.days) {
      assert.deepEqual(Object.keys(d).sort(), ['day', 'hint', 'status', 'unlockAt']);
      if (d.status === 'locked' && d.day !== r.json.next.day) assert.equal(d.hint, null, `indice ${d.day} visible`);
    }
    const text = r.text;
    for (const s of SEED) {
      assert.ok(!text.includes(s.title), `titre ${s.day} présent`);
      if (s.giftName) assert.ok(!text.includes(s.giftName), `cadeau ${s.day} présent`);
      if (s.message) assert.ok(!text.includes(s.message.slice(0, 40)), `message ${s.day} présent`);
      if (s.day > 4) assert.ok(!text.includes(s.hint), `indice ${s.day} présent alors que ce n'est pas la veille`);
    }
  });

  test('la disponibilité, la version papier et les réorganisations ne sont jamais exposées', async () => {
    const { cookie, csrf } = await login();
    await req('/api/admin/swap', { method: 'POST', body: { a: 10, b: 11 }, cookie, csrf });
    clock = brussels(24, 10);
    for (let d = 1; d <= 24; d++) await req(`/api/days/${d}/open`, { method: 'POST' });
    const pub = await req('/api/calendar');
    for (const word of ['available', 'paperReady', 'paper_ready', 'updated', 'swap', 'reorder', 'en route', 'attente']) {
      assert.ok(!pub.text.toLowerCase().includes(word.toLowerCase()), `« ${word} » visible`);
    }
    const opened = await req('/api/days/10/open', { method: 'POST' });
    assert.ok(!('available' in opened.json.content));
  });

  test('mode « tous les indices » activable par l\'admin', async () => {
    const { cookie, csrf } = await login();
    await req('/api/admin/settings', { method: 'PUT', body: { hintMode: 'all' }, cookie, csrf });
    const cal = (await req('/api/calendar')).json;
    assert.ok(cal.days.every((d) => typeof d.hint === 'string'));
  });

  test('le nom d\'un cadeau physique ouvert reste caché par défaut', async () => {
    const r = await req('/api/days/1/open', { method: 'POST' });
    assert.equal(r.json.content.title, null);
    assert.equal(r.json.content.giftName, null);
    assert.ok(!r.text.includes(SEED[0].giftName));
    assert.ok(!(await req('/api/calendar')).text.includes(SEED[0].title));
  });

  test('les fichiers servis au navigateur ne contiennent aucune surprise', () => {
    const files = [];
    const walk = (d) => {
      for (const f of readdirSync(d)) {
        const p = path.join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(js|html|css|webmanifest|svg)$/.test(f)) files.push(p);
      }
    };
    walk(PUBLIC);
    for (const f of files) {
      const content = readFileSync(f, 'utf8');
      for (const s of SEED) {
        if (s.giftName) assert.ok(!content.includes(s.giftName), `${s.giftName} dans ${f}`);
        if (s.message) assert.ok(!content.includes(s.message.slice(0, 40)), `message ${s.day} dans ${f}`);
      }
    }
  });

  test('les fichiers du serveur ne sont pas servis', async () => {
    for (const p of ['/server/seed.js', '/../server/seed.js', '/%2e%2e/server/seed.js', '/.env', '/calendrier.sqlite']) {
      const r = await req(p);
      assert.equal(r.status, 404, p);
    }
  });

  test('photo d\'une case non ouverte refusée', async () => {
    const r = await req('/api/days/20/image');
    assert.equal(r.status, 403);
  });
});

describe('administration', () => {
  test('les routes admin exigent une session', async () => {
    assert.equal((await req('/api/admin/days')).status, 401);
    assert.equal((await req('/api/admin/days/2', { method: 'PUT', body: { title: 'x' } })).status, 401);
    assert.equal((await req('/api/admin/swap', { method: 'POST', body: { a: 2, b: 3 } })).status, 401);
    assert.equal((await req('/api/admin/days/5/early-unlock', { method: 'POST', body: { enabled: true } })).status, 401);
  });

  test('mauvais mot de passe refusé, puis blocage après 5 essais', async () => {
    for (let i = 0; i < 5; i++) {
      const r = await req('/api/admin/login', { method: 'POST', body: { password: 'nope' } });
      assert.equal(r.status, 401);
    }
    const blocked = await req('/api/admin/login', { method: 'POST', body: { password: PASSWORD } });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    clock += 16 * 60 * 1000;
    assert.equal((await req('/api/admin/login', { method: 'POST', body: { password: PASSWORD } })).status, 200);
  });

  test('cookie de session HttpOnly + SameSite=Strict, Secure derrière HTTPS', async () => {
    const r = await req('/api/admin/login', { method: 'POST', body: { password: PASSWORD }, headers: { 'X-Forwarded-Proto': 'https' } });
    const c = r.headers.get('set-cookie');
    assert.match(c, /HttpOnly/);
    assert.match(c, /SameSite=Strict/);
    assert.match(c, /Secure/);
  });

  test('une modification sans jeton CSRF est refusée', async () => {
    const { cookie } = await login();
    const r = await req('/api/admin/days/9', { method: 'PUT', body: { message: 'x' }, cookie });
    assert.equal(r.status, 403);
    assert.equal(r.json.error, 'csrf');
  });

  test('modification d\'un petit mot', async () => {
    const { cookie, csrf } = await login();
    const r = await req('/api/admin/days/13', { method: 'PUT', body: { message: 'Tu te souviens de Kyoto ?' }, cookie, csrf });
    assert.equal(r.status, 200);
    assert.equal(r.json.message, 'Tu te souviens de Kyoto ?');
    clock = brussels(13, 9);
    const open = await req('/api/days/13/open', { method: 'POST' });
    assert.equal(open.json.content.message, 'Tu te souviens de Kyoto ?');
  });

  test('validation des entrées', async () => {
    const { cookie, csrf } = await login();
    for (const body of [{ type: 'bijou' }, { title: '' }, { available: 'oui' }, { message: 'x'.repeat(5001) }, { inconnu: 1 }]) {
      assert.equal((await req('/api/admin/days/4', { method: 'PUT', body, cookie, csrf })).status, 400, JSON.stringify(body).slice(0, 40));
    }
  });

  test('interversion de deux cases non ouvertes', async () => {
    const { cookie, csrf } = await login();
    const r = await req('/api/admin/swap', { method: 'POST', body: { a: 10, b: 20 }, cookie, csrf });
    assert.equal(r.status, 200);
    assert.equal(r.json.a.title, 'Souvenir de voyage');
    assert.equal(r.json.a.festive, true);
    assert.equal(r.json.a.available, false);
    assert.equal(r.json.b.title, 'Bouillotte');
    assert.equal(r.json.b.festive, false);
    assert.equal(r.json.b.hint, 'Ton alliée contre les soirées glaciales.');
  });

  test('déplacement par réorganisation (glisser-déposer) : les cases intermédiaires se décalent', async () => {
    const { cookie, csrf } = await login();
    // Le contenu du 12 (Plaid) passe au 10 ; Bouillotte (10) et Livre au choix (11) reculent d'un jour.
    const order = Array.from({ length: 24 }, (_, i) => i + 1);
    order[9] = 12; order[10] = 10; order[11] = 11;
    const r = await req('/api/admin/reorder', { method: 'POST', body: { order }, cookie, csrf });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.days.slice(9, 12).map((d) => d.title), ['Plaid', 'Bouillotte', 'Livre au choix']);
    const after = (await req('/api/admin/days', { cookie })).json.days;
    assert.equal(after[9].hint, 'Attention, le chat risque de vouloir te le voler…');
  });

  test('réorganisation refusée si elle touche une case ouverte, ou si l\'ordre est invalide', async () => {
    await req('/api/days/1/open', { method: 'POST' });
    const { cookie, csrf } = await login();
    const order = Array.from({ length: 24 }, (_, i) => i + 1);
    order[0] = 2; order[1] = 1;
    assert.equal((await req('/api/admin/reorder', { method: 'POST', body: { order }, cookie, csrf })).status, 409);
    for (const bad of [[1, 2], Array(24).fill(3), [...Array.from({ length: 23 }, (_, i) => i + 1), 25]]) {
      assert.equal((await req('/api/admin/reorder', { method: 'POST', body: { order: bad }, cookie, csrf })).status, 400);
    }
    assert.equal((await req('/api/admin/days', { cookie })).json.days[0].title, 'Un roman');
  });

  test('une case ouverte est protégée contre les modifications accidentelles', async () => {
    await req('/api/days/1/open', { method: 'POST' });
    const { cookie, csrf } = await login();
    const blocked = await req('/api/admin/days/1', { method: 'PUT', body: { hint: 'autre chose' }, cookie, csrf });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.json.error, 'opened_locked');
    // Le suivi reste modifiable sans forcer.
    const status = await req('/api/admin/days/1', { method: 'PUT', body: { delivered: true }, cookie, csrf });
    assert.equal(status.status, 200);
    assert.equal(status.json.delivered, true);
    // Formulaire renvoyé tel quel (champs inchangés) : accepté.
    const same = await req('/api/admin/days/1', { method: 'PUT', body: { hint: status.json.hint, delivered: true }, cookie, csrf });
    assert.equal(same.status, 200);
    const forced = await req('/api/admin/days/1', { method: 'PUT', body: { hint: 'autre chose', force: true }, cookie, csrf });
    assert.equal(forced.status, 200);
    assert.equal(forced.json.hint, 'autre chose');
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
    const img = await fetch(`${base}/api/admin/days/1/image`, { method: 'PUT', body: png, headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'image/png' } });
    assert.equal(img.status, 409);
  });

  test('suivi d\'un bon : version papier et utilisation, invisibles pour elle', async () => {
    const { cookie, csrf } = await login();
    const r = await req('/api/admin/days/3', { method: 'PUT', body: { paperReady: true }, cookie, csrf });
    assert.equal(r.json.paperReady, true);
    clock = brussels(3, 9);
    const open = await req('/api/days/3/open', { method: 'POST' });
    assert.equal(open.status, 200);
    assert.equal(open.json.content.type, 'voucher');
    assert.match(open.json.content.message, /crêpes/);
    assert.ok(!('paperReady' in open.json.content));
  });

  test('interversion refusée si une case est déjà ouverte', async () => {
    await req('/api/days/1/open', { method: 'POST' });
    const { cookie, csrf } = await login();
    const r = await req('/api/admin/swap', { method: 'POST', body: { a: 1, b: 9 }, cookie, csrf });
    assert.equal(r.status, 409);
  });

  test('ouverture anticipée d\'une seule case', async () => {
    const { cookie, csrf } = await login();
    assert.equal((await req('/api/admin/days/7/early-unlock', { method: 'POST', body: { enabled: true }, cookie, csrf })).status, 200);
    assert.equal((await req('/api/days/7/open', { method: 'POST' })).status, 200);
    for (const d of [2, 3, 6, 8, 24]) assert.equal((await req(`/api/days/${d}/open`, { method: 'POST' })).status, 403, `case ${d}`);
  });

  test('aperçu sans modifier l\'historique', async () => {
    const { cookie } = await login();
    const r = await req('/api/admin/days/24/preview', { cookie });
    assert.equal(r.status, 200);
    assert.equal(r.json.content.festive, true);
    const cal = (await req('/api/calendar')).json;
    assert.equal(cal.days[23].status, 'locked');
    assert.equal(cal.openedCount, 0);
  });

  test('réinitialisation d\'une ouverture, après confirmation', async () => {
    await req('/api/days/1/open', { method: 'POST' });
    const { cookie, csrf } = await login();
    assert.equal((await req('/api/admin/days/1/reset', { method: 'POST', body: {}, cookie, csrf })).status, 400);
    const r = await req('/api/admin/days/1/reset', { method: 'POST', body: { confirm: true }, cookie, csrf });
    assert.equal(r.json.openedAt, null);
    assert.equal((await req('/api/calendar')).json.days[0].status, 'available');
  });

  test('photo : envoi, lecture admin, refus de format', async () => {
    const { cookie, csrf } = await login();
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
    let res = await fetch(`${base}/api/admin/days/15/image`, { method: 'PUT', body: png, headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'image/png' } });
    assert.equal(res.status, 200);
    res = await fetch(`${base}/api/days/15/image`, { headers: { Cookie: cookie } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
    res = await fetch(`${base}/api/admin/days/15/image`, { method: 'PUT', body: '<svg/>', headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'image/svg+xml' } });
    assert.equal(res.status, 415);
  });

  test('déconnexion : la session ne fonctionne plus', async () => {
    const { cookie, csrf } = await login();
    await req('/api/admin/logout', { method: 'POST', cookie, csrf });
    assert.equal((await req('/api/admin/days', { cookie })).status, 401);
  });
});

describe('persistance', () => {
  test('ouvertures, modifications et sessions survivent à un redémarrage', async () => {
    await req('/api/days/1/open', { method: 'POST' });
    const { cookie, csrf } = await login();
    await req('/api/admin/days/18', { method: 'PUT', body: { message: 'Ton rire.' }, cookie, csrf });
    await stop();
    await start(); // même fichier SQLite, comme un conteneur recréé
    const cal = (await req('/api/calendar')).json;
    assert.equal(cal.days[0].status, 'opened');
    assert.equal(cal.openedCount, 1);
    const admin = await req('/api/admin/days', { cookie });
    assert.equal(admin.status, 200);
    assert.equal(admin.json.days[17].message, 'Ton rire.');
    assert.equal(admin.json.days.length, 24);
  });
});

describe('contenu initial', () => {
  test('24 cases, planning et disponibilités conformes', async () => {
    const { cookie } = await login();
    const days = (await req('/api/admin/days', { cookie })).json.days;
    assert.equal(days.length, 24);
    assert.deepEqual(days.slice(0, 4).map((d) => d.title), ['Un roman', 'Masque hydratant', 'Soirée crêpes', 'Baume à lèvres']);
    assert.equal(new Set(days.map((d) => d.title)).size, 24, 'doublon');
    assert.ok(!days.some((d) => d.title === 'Petit mot d\'introduction'));
    const available = days.filter((d) => d.type === 'physical' && d.available).map((d) => d.day);
    assert.deepEqual(available, [1, 2, 4, 5, 7, 9]);
    assert.equal(days.filter((d) => d.type === 'voucher').length, 5);
    assert.equal(days.filter((d) => d.type === 'note').length, 3);
    assert.equal(days[23].title, 'Pyjama');
  });

  test('écran d\'accueil : affiché une fois, jamais consommé par une visite de Flo', async () => {
    let cal = (await req('/api/calendar')).json;
    assert.equal(cal.welcome.show, true);
    const welcome = (await req('/api/welcome')).json;
    assert.match(welcome.text, /calendrier de l'Avent/);
    assert.equal(welcome.from, 'Flo');
    const { cookie, csrf } = await login();
    assert.equal((await req('/api/welcome/seen', { method: 'POST', cookie })).json.recorded, false);
    assert.equal((await req('/api/calendar')).json.welcome.show, true);
    await req('/api/welcome/seen', { method: 'POST' });
    cal = (await req('/api/calendar')).json;
    assert.equal(cal.welcome.show, false);
    await req('/api/admin/welcome/reset', { method: 'POST', cookie, csrf });
    assert.equal((await req('/api/calendar')).json.welcome.show, true);
    const upd = await req('/api/admin/settings', { method: 'PUT', body: { welcomeText: 'Bonjour toi' }, cookie, csrf });
    assert.equal(upd.json.welcomeText, 'Bonjour toi');
    assert.equal((await req('/api/admin/settings', { method: 'PUT', body: { hintMode: 'parfois' }, cookie, csrf })).status, 400);
    assert.equal((await req('/api/admin/settings', { method: 'PUT', body: { hintMode: 'all' } })).status, 401);
  });

  test('le serveur refuse de démarrer sans mot de passe solide', () => {
    assert.throws(() => createApp({ db, calendar: CAL, dataDir: dir, publicDir: PUBLIC, adminPassword: 'court' }));
    assert.throws(() => createApp({ db, calendar: CAL, dataDir: dir, publicDir: PUBLIC }));
  });
});

describe('contenu personnel', () => {
  test('un seed.json placé à côté de la base remplace le contenu d\'exemple', async () => {
    const own = mkdtempSync(path.join(os.tmpdir(), 'avent-own-'));
    const surprises = SEED.map((x) => ({ ...x, title: `Perso ${x.day}` }));
    writeFileSync(path.join(own, 'seed.json'), JSON.stringify({ welcomeText: 'Coucou', surprises }));
    const mine = openDatabase(path.join(own, 'calendrier.sqlite'));
    assert.equal(mine.prepare('SELECT title FROM surprises WHERE day = 7').get().title, 'Perso 7');
    assert.equal(mine.prepare("SELECT value FROM settings WHERE key = 'welcome_text'").get().value, 'Coucou');
    mine.close();
    rmSync(own, { recursive: true, force: true });
  });

  test('un seed.json incomplet est refusé', () => {
    const own = mkdtempSync(path.join(os.tmpdir(), 'avent-bad-'));
    writeFileSync(path.join(own, 'seed.json'), JSON.stringify({ surprises: SEED.slice(0, 23) }));
    assert.throws(() => openDatabase(path.join(own, 'calendrier.sqlite')), /24 surprises/);
    rmSync(own, { recursive: true, force: true });
  });

  test('la signature est configurable', async () => {
    const handler = createApp({ db, calendar: { ...CAL, from: 'Max' }, dataDir: dir, publicDir: PUBLIC, adminPassword: PASSWORD });
    const srv = http.createServer(handler);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const cal = await (await fetch(`http://127.0.0.1:${srv.address().port}/api/calendar`)).json();
    assert.equal(cal.from, 'Max');
    await new Promise((r) => srv.close(r));
  });
});
