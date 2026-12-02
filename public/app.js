// Calendrier : affichage des portes, compte à rebours, ouverture et révélation.
// Le serveur décide seul de ce qui peut s'ouvrir ; l'heure du téléphone sert uniquement à l'affichage.
import { buildGarland, createFx, floatHearts, reducedMotion, startSnow } from './js/effects.js';
import { TYPE_ICON, TYPE_LABEL, dayLabel, el, icon, renderReveal, renderWelcome } from './js/reveal.js';

// Disposition « à l'ancienne » : numéros mélangés, le 1er en large, le 24 en grand.
const LAYOUT = [13, 2, 19, 8, 1, 22, 5, 16, 11, 3, 24, 9, 17, 6, 20, 14, 4, 10, 21, 7, 15, 12, 18, 23];
const MOTIFS = ['i-star', 'i-tree', 'i-flake', 'i-moon', 'i-bauble', 'i-holly', 'i-key', 'i-candle'];

const $ = (id) => document.getElementById(id);
const board = $('board');
const fx = createFx($('fx'));
let state = null;
let clockOffset = 0; // heure du serveur - heure du téléphone
let refreshing = false;
const cells = new Map();

const serverNow = () => Date.now() + clockOffset;

async function api(path, options = {}) {
  const res = await fetch(path, { cache: 'no-store', credentials: 'same-origin', ...options });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || res.statusText), { status: res.status, body });
  return body;
}

async function load() {
  if (refreshing) return;
  refreshing = true;
  try {
    const t0 = Date.now();
    const data = await api('/api/calendar');
    clockOffset = new Date(data.now).getTime() - (t0 + Date.now()) / 2;
    const firstLoad = !state;
    state = data;
    render();
    if (firstLoad && data.welcome?.show) showWelcome(true);
  } catch {
    toast('Impossible de joindre le calendrier. Vérifie ta connexion ♡');
  } finally {
    refreshing = false;
  }
}

// ---------- Rendu ----------

function buildBoard() {
  LAYOUT.forEach((day, i) => {
    const cell = el('div', `cell tone-${(day * 7 + i) % 4}`);
    if (day === 1) cell.classList.add('wide');
    if (day === 24) cell.classList.add('big');
    cell.setAttribute('role', 'listitem');
    const btn = el('button', 'door-btn');
    btn.type = 'button';
    const inside = el('span', 'inside');
    inside.append(icon('i-gift'), el('span', 'inside-num', String(day)));
    const door = el('span', 'door');
    door.append(icon(day === 24 ? 'i-star' : MOTIFS[day % MOTIFS.length], 'door-motif'), el('span', 'num', String(day)),
      el('span', 'door-knob'), icon('i-lock', 'door-lock'));
    btn.append(inside, door);
    btn.addEventListener('click', () => onDoor(day));
    cell.append(btn);
    board.append(cell);
    cells.set(day, { cell, btn, inside, door });
  });
}

function todayDay() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: state.timeZone, year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(new Date(serverNow()));
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return get('year') === state.year && get('month') === 12 ? get('day') : null;
}

function render() {
  const today = todayDay();
  for (const d of state.days) {
    const c = cells.get(d.day);
    c.cell.classList.remove('s-locked', 's-available', 's-opened', 'opening');
    c.cell.classList.add(`s-${d.status}`);
    c.door.querySelector('.today-tag')?.remove();
    if (d.day === today && d.status !== 'opened') c.door.append(el('span', 'today-tag', 'Aujourd\'hui'));
    c.door.querySelector('.door-lock').style.display = d.status === 'locked' ? '' : 'none';
    if (d.content) c.inside.firstChild.replaceWith(icon(TYPE_ICON[d.content.type]));
    const label = { locked: 'verrouillée', available: 'prête à être ouverte', opened: 'déjà ouverte' }[d.status];
    c.btn.setAttribute('aria-label', `Porte ${d.day}, ${label}`);
  }

  $('opened-count').textContent = state.openedCount;
  $('opened-plural').textContent = state.openedCount > 1 ? 's' : '';
  $('progress-fill').style.width = `${(state.openedCount / state.total) * 100}%`;
  $('progress').setAttribute('aria-valuenow', String(state.openedCount));
  $('unlock-hour').textContent = state.unlockHour;
  $('signature').textContent = `Avec tout mon amour, ${state.from}`;

  const n = state.daysUntilChristmas;
  if (n === 0) { $('christmas-days').textContent = 'Noël'; $('christmas-label').textContent = 'c\'est aujourd\'hui ♡'; }
  else if (n === 1) { $('christmas-days').textContent = 'Demain'; $('christmas-label').textContent = 'c\'est Noël'; }
  else { $('christmas-days').textContent = `J-${n}`; $('christmas-label').textContent = 'avant Noël'; }

  $('finale').hidden = !state.allOpened;
  renderDiscovered();
  tick();
}

function renderDiscovered() {
  const list = $('discovered');
  list.replaceChildren();
  const opened = state.days.filter((d) => d.status === 'opened');
  $('discovered-empty').hidden = opened.length > 0;
  for (const d of opened) {
    const c = d.content;
    const btn = el('button', 'disc-item');
    btn.type = 'button';
    const ic = el('span', 'disc-icon');
    ic.append(icon(TYPE_ICON[c.type]));
    const text = el('span');
    text.append(el('span', 'disc-day', `${TYPE_LABEL[c.type]} · ${d.day === 1 ? '1er' : d.day} décembre`),
      el('span', 'disc-title', c.title ?? (c.delivered ? 'Une surprise' : 'Une surprise à réclamer')));
    let chip;
    if (c.type === 'physical') chip = c.delivered ? el('span', 'chip done', 'Reçu ♡') : el('span', 'chip wait', 'À réclamer');
    else if (c.type === 'voucher') chip = c.voucherUsed ? el('span', 'chip done', 'Savouré ♡') : el('span', 'chip', 'Quand tu veux');
    else chip = el('span', 'chip', 'À relire');
    btn.append(ic, text, chip);
    btn.addEventListener('click', () => showReveal(d.day, c, false));
    const li = el('li');
    li.append(btn);
    list.append(li);
  }
}

// ---------- Compte à rebours ----------

function formatDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (x) => String(x).padStart(2, '0');
  if (d > 0) return `${d} j ${pad(h)} h ${pad(m)} min`;
  return `${pad(h)} h ${pad(m)} min ${pad(sec)} s`;
}

function tick() {
  if (!state) return;
  if (!state.next) {
    $('next-label').textContent = state.allOpened ? 'Toutes les portes sont ouvertes' : 'Toutes les portes t\'attendent';
    $('countdown').textContent = '♡';
    return;
  }
  const remaining = new Date(state.next.at).getTime() - serverNow();
  $('next-label').textContent = `Porte n°${state.next.day} dans`;
  $('countdown').textContent = formatDuration(remaining);
  if (remaining <= 0) load();
}
setInterval(tick, 1000);

// ---------- Interactions ----------

const hintSheet = $('hint-sheet');

function openSheet({ kicker, title, hint, when, action }) {
  $('hint-kicker').textContent = kicker;
  $('hint-title').textContent = title;
  $('hint-text').textContent = hint ? `« ${hint} »` : 'L\'indice apparaîtra la veille…';
  $('hint-text').classList.toggle('is-secret', !hint);
  $('hint-when').textContent = when;
  const body = hintSheet.querySelector('.sheet-body');
  body.querySelector('.btn-gold')?.remove();
  const close = body.querySelector('[data-close]');
  close.textContent = action ? 'Plus tard' : 'Patience…';
  if (action) {
    const go = el('button', 'btn btn-gold', 'Ouvrir la porte');
    go.type = 'button';
    go.addEventListener('click', () => { hintSheet.close(); action(); });
    close.before(go);
  }
  hintSheet.showModal();
}

function onDoor(day) {
  const d = state?.days.find((x) => x.day === day);
  if (!d) return;
  if (d.status === 'opened') { showReveal(day, d.content, false); return; }
  if (d.status === 'locked') {
    openSheet({
      kicker: `Porte n°${day}`,
      title: 'Encore un peu de patience',
      hint: d.hint,
      when: `Elle s'ouvrira le ${dayLabel(day, state.year, state.timeZone)} à ${state.unlockHour} h.`,
    });
    return;
  }
  openSheet({
    kicker: `Porte n°${day} · ${dayLabel(day, state.year, state.timeZone)}`,
    title: 'Ta surprise t\'attend',
    hint: d.hint,
    when: 'Prête ? Ouvre doucement…',
    action: () => openDoor(day),
  });
}

async function openDoor(day) {
  const c = cells.get(day);
  c.cell.classList.add('opening');
  const wait = new Promise((r) => setTimeout(r, reducedMotion() ? 0 : 950));
  try {
    const [result] = await Promise.all([api(`/api/days/${day}/open`, { method: 'POST' }), wait]);
    const d = state.days.find((x) => x.day === day);
    if (d.status !== 'opened') state.openedCount += 1;
    d.status = 'opened';
    d.content = result.content;
    state.allOpened = state.openedCount === state.total;
    render();
    showReveal(day, result.content, result.firstOpening);
  } catch (err) {
    c.cell.classList.remove('opening');
    if (err.status === 403) toast('Cette porte n\'est pas encore prête… patience ♡');
    else toast('Oups, la porte résiste. Réessaie dans un instant.');
    load();
  }
}

const reveal = $('reveal');
let settleTimer;

/** Ouvre la révélation en haut du contenu, avec un filet de sécurité pour les animations. */
function openReveal() {
  reveal.classList.remove('settled');
  reveal.showModal();
  reveal.querySelector('.reveal-scroll').scrollTop = 0;
  // Si un navigateur fige une animation d'entrée, tout passe à l'état final au bout de 4 s.
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => reveal.classList.add('settled'), 4000);
}

function showReveal(day, content, first) {
  const stage = $('reveal-stage');
  const { kind, festive } = renderReveal(stage, {
    day, year: state.year, content, imageUrl: `/api/days/${day}/image`, from: state.from,
  });
  reveal.classList.toggle('is-noel', day === 24);
  openReveal();

  const cx = window.innerWidth / 2;
  const cy = window.innerHeight * 0.36;
  if (kind === 'note') floatHearts(reveal, first ? 18 : 10);
  if (kind === 'physical') setTimeout(() => fx.burst({ x: cx, y: cy, count: festive ? 120 : 70, festive, power: festive ? 1.25 : 1 }), 1150);
  if (kind === 'voucher') setTimeout(() => fx.burst({ x: cx, y: cy, count: 60 }), 600);
  if (festive && kind !== 'physical') setTimeout(() => fx.burst({ x: cx, y: cy, count: 90, festive: true }), 900);
  if (day === 24) {
    fx.starRain(first ? 6000 : 3500);
    setTimeout(() => fx.burst({ x: cx * 0.5, y: cy * 0.8, count: 80, festive: true }), 1800);
    setTimeout(() => fx.burst({ x: cx * 1.5, y: cy * 0.7, count: 80, festive: true }), 2500);
    setTimeout(() => floatHearts(reveal, 16), 2000);
  }
}

// ---------- Écran d'accueil ----------

async function showWelcome(first) {
  let w;
  try { w = await api('/api/welcome'); } catch { return; }
  renderWelcome($('reveal-stage'), w);
  reveal.classList.remove('is-noel');
  reveal.classList.add('is-welcome');
  reveal.querySelector('.reveal-close').textContent = first ? 'Découvrir mon calendrier' : 'Refermer';
  openReveal();
  floatHearts(reveal, first ? 16 : 8);
  if (first) {
    reveal.addEventListener('close', () => { api('/api/welcome/seen', { method: 'POST' }).catch(() => {}); }, { once: true });
  }
}
$('reread-welcome').addEventListener('click', () => showWelcome(false));

for (const dlg of [hintSheet, reveal]) {
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-close]')) dlg.close();
  });
}
reveal.addEventListener('close', () => {
  reveal.classList.remove('is-welcome');
  reveal.querySelector('.reveal-close').textContent = 'Refermer';
  fx.clear();
  reveal.querySelectorAll('.floating-heart').forEach((h) => h.remove());
  $('reveal-stage').replaceChildren();
});

let toastTimer;
function toast(message) {
  const t = $('toast');
  t.textContent = message;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
}

// ---------- Démarrage ----------

buildGarland(document.querySelector('.garland'));
buildBoard();
startSnow($('snow'));
load();
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
