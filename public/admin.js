// Administration : suivi des colis, réorganisation (glisser-déposer), édition, aperçu, réglages.
// Tout est enregistré immédiatement en base : ni redéploiement ni redémarrage.
import { createFx, floatHearts } from './js/effects.js';
import { TYPE_LABEL, el, renderReveal, renderWelcome } from './js/reveal.js';

const PLACEHOLDER = 'à compléter';
const DAY_MS = 86400000;
const $ = (id) => document.getElementById(id);
let csrf = null;
let data = null;
let current = null;     // jour en cours d'édition
let forceEdit = false;  // correction volontaire d'une case ouverte
const fx = createFx($('fx'));

const fmt = new Intl.DateTimeFormat('fr-BE', {
  timeZone: 'Europe/Brussels', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});
const fmtDay = new Intl.DateTimeFormat('fr-BE', { timeZone: 'Europe/Brussels', weekday: 'short' });
const when = (iso) => fmt.format(new Date(iso));
const dayName = (d) => (d === 1 ? '1er' : String(d));
const isPending = (d) => d.type === 'physical' && !d.available;
const needsText = (d) => d.type === 'note' && d.message.toLowerCase().includes(PLACEHOLDER);

async function api(path, { method = 'GET', body, raw, contentType } = {}) {
  const headers = {};
  if (method !== 'GET') headers['X-CSRF-Token'] = csrf ?? '';
  let payload;
  if (raw) { payload = raw; headers['Content-Type'] = contentType; }
  else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
  const res = await fetch(path, { method, headers, body: payload, credentials: 'same-origin', cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.endsWith('/login')) showLogin();
  if (!res.ok) throw Object.assign(new Error(json.error || res.statusText), { status: res.status, body: json });
  return json;
}

const ERRORS = {
  bad_password: 'Mot de passe incorrect.',
  too_many_attempts: 'Trop de tentatives. Réessaie dans quelques minutes.',
  already_opened: 'Impossible : une case concernée vient d\'être ouverte. La liste est rechargée.',
  opened_locked: 'Case déjà ouverte : clique sur « Corriger quand même » pour modifier son contenu.',
  invalid_field: 'Un champ n\'est pas valide.',
  unsupported_image: 'Format d\'image non reconnu (JPEG, PNG ou WebP).',
  too_large: 'Fichier trop volumineux (10 Mo maximum).',
  csrf: 'Session expirée, recharge la page.',
  unauthorized: 'Session expirée, reconnecte-toi.',
};
const errText = (err) => ERRORS[err.message] ?? `Erreur : ${err.message}`;

// ---------- Connexion ----------

function showLogin() {
  $('login').hidden = false;
  $('dash').hidden = true;
  $('head-actions').hidden = true;
  $('password').focus();
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('login-error').textContent = '';
  try {
    const r = await api('/api/admin/login', { method: 'POST', body: { password: $('password').value } });
    csrf = r.csrf;
    $('password').value = '';
    await refresh();
    await loadSettings();
  } catch (err) {
    $('login-error').textContent = errText(err);
  }
});

$('logout').addEventListener('click', async () => {
  await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
  csrf = null;
  showLogin();
});

// ---------- Tableau de bord ----------

async function refresh() {
  data = await api('/api/admin/days');
  $('login').hidden = true;
  $('dash').hidden = false;
  $('head-actions').hidden = false;
  renderDash();
}

/** Première case non ouverte, plus tardive, sans souci de livraison : candidate à l'échange. */
function swapCandidate(d) {
  return data.days.find((o) => o.day > d.day && !o.openedAt && !isPending(o) && !needsText(o));
}

function daysFromNow(iso) {
  const ms = new Date(iso).getTime() - new Date(data.now).getTime();
  if (ms <= 0) return 'déjà disponible pour elle';
  const h = Math.round(ms / 3600000);
  if (h < 24) return `dans ${h} h`;
  return `dans ${Math.round(ms / DAY_MS)} j`;
}

function renderDash() {
  renderWatch();
  renderTodo();
  renderList();
  renderEvents();
}

function renderWatch() {
  const box = $('watch');
  box.replaceChildren(el('h2', null, 'Prochains cadeaux en attente de livraison'));
  const pending = data.days.filter((d) => isPending(d) && !d.openedAt);
  if (!pending.length) {
    box.append(el('p', 'ok-line', 'Tous les cadeaux à venir sont en ta possession ✓'));
    return;
  }
  const now = new Date(data.now).getTime();
  const list = el('ul', 'watch-list');
  for (const d of pending) {
    const ms = new Date(d.unlockAt).getTime() - now;
    const li = el('li', `watch-item${ms < 2 * DAY_MS ? ' urgent' : ms < 5 * DAY_MS ? ' soon' : ''}`);
    const text = el('div', 'watch-text');
    text.append(el('strong', null, `${fmtDay.format(new Date(d.unlockAt))} ${dayName(d.day)} déc. · ${d.title}`),
      el('span', 'watch-when', d.status === 'available' ? 'déjà disponible pour elle !' : daysFromNow(d.unlockAt)));
    const actions = el('div', 'watch-actions');
    const got = el('button', 'btn btn-small btn-gold', 'Reçu ✓');
    got.type = 'button';
    got.addEventListener('click', () => quickUpdate(d.day, { available: true }, `${d.title} : reçu`));
    actions.append(got);
    const cand = swapCandidate(d);
    if (cand) {
      const sw = el('button', 'btn btn-small', `Échanger avec le ${dayName(cand.day)} (${cand.title})`);
      sw.type = 'button';
      sw.addEventListener('click', () => doSwap(d.day, cand.day));
      actions.append(sw);
    }
    li.append(text, actions);
    list.append(li);
  }
  box.append(list);
}

function renderTodo() {
  const box = $('todo');
  box.replaceChildren();
  const items = [];
  for (const d of data.days) {
    if (needsText(d)) items.push(['warn', `${dayName(d.day)} déc. · ${d.title}`, d.openedAt ? 'texte provisoire, case déjà ouverte !' : `texte à écrire (ouverture ${daysFromNow(d.unlockAt)})`]);
    if (d.type === 'physical' && d.openedAt && !d.delivered) items.push(['info', `${dayName(d.day)} déc. · ${d.title}`, d.available ? 'ouvert, à lui remettre' : 'ouvert, toujours en attente de livraison']);
    if (d.type === 'voucher' && d.openedAt && !d.paperReady && !d.voucherUsed) items.push(['info', `${dayName(d.day)} déc. · ${d.title}`, 'bon ouvert, version papier à préparer']);
    if (d.earlyUnlock && !d.openedAt) items.push(['info', `${dayName(d.day)} déc.`, 'ouverture anticipée autorisée, pas encore ouverte']);
  }
  if (!items.length) { box.hidden = true; return; }
  box.hidden = false;
  box.append(el('h2', null, 'À faire'));
  for (const [cls, strong, text] of items) {
    const p = el('p', `alert ${cls}`);
    const span = el('span');
    span.append(el('b', null, strong), ` : ${text}`);
    p.append(span);
    box.append(p);
  }
}

function chipsFor(d) {
  const chips = el('span', 'chips');
  chips.append(el('span', 'chip type', TYPE_LABEL[d.type]));
  if (d.openedAt) chips.append(el('span', 'chip ok', `Ouverte ${when(d.openedAt)}`));
  else if (d.status === 'available') chips.append(el('span', 'chip', 'Disponible pour elle'));
  if (d.earlyUnlock) chips.append(el('span', 'chip', 'Anticipée'));
  if (d.type === 'physical') {
    chips.append(d.available ? el('span', 'chip ok', 'Reçu') : el('span', 'chip bad', 'En attente de livraison'));
    if (d.delivered) chips.append(el('span', 'chip ok', 'Remis'));
    if (d.revealGiftName) chips.append(el('span', 'chip', 'Nom révélé'));
  }
  if (d.type === 'voucher') {
    if (d.paperReady) chips.append(el('span', 'chip ok', 'Papier prêt'));
    if (d.voucherUsed) chips.append(el('span', 'chip ok', 'Utilisé'));
  }
  if (needsText(d)) chips.append(el('span', 'chip bad', 'Texte à écrire'));
  if (d.festive) chips.append(el('span', 'chip', 'Festif'));
  if (d.hasImage) chips.append(el('span', 'chip', 'Photo'));
  return chips;
}

const cards = new Map(); // jour d'origine du contenu -> élément carte

function renderList() {
  const list = $('day-list');
  list.replaceChildren();
  cards.clear();
  for (const d of data.days) {
    const li = el('li', `slot${d.openedAt ? ' is-opened' : ''}`);
    li.dataset.day = String(d.day);
    const date = el('span', 'slot-date');
    date.append(el('b', null, String(d.day)), el('small', null, fmtDay.format(new Date(d.unlockAt))));
    const holder = el('div', 'slot-card');
    holder.append(buildCard(d));
    li.append(date, holder);
    list.append(li);
  }
}

function buildCard(d) {
  const card = el('div', `card${isPending(d) && !d.openedAt ? ' pending' : ''}`);
  card.dataset.src = String(d.day);
  if (d.openedAt) {
    card.append(el('span', 'handle locked', '🔒'));
  } else {
    const handle = el('button', 'handle', '⠿');
    handle.type = 'button';
    handle.setAttribute('aria-label', `Déplacer « ${d.title} »`);
    handle.addEventListener('pointerdown', (e) => startDrag(e, d.day, card));
    card.append(handle);
  }
  const main = el('button', 'card-main');
  main.type = 'button';
  main.append(el('span', 'day-title', d.title), el('span', 'day-hint', d.hint), chipsFor(d));
  main.addEventListener('click', () => openEditor(d.day));
  card.append(main);
  if (d.type === 'physical' && !d.available) {
    const got = el('button', 'quick', 'Reçu ?');
    got.type = 'button';
    got.title = 'Marquer comme reçu';
    got.addEventListener('click', () => quickUpdate(d.day, { available: true }, `${d.title} : reçu`));
    card.append(got);
  }
  cards.set(d.day, card);
  return card;
}

function renderEvents() {
  const events = $('events');
  events.replaceChildren();
  const LABELS = {
    open: 'Case ouverte', reset: 'Ouverture réinitialisée', early_unlock: 'Ouverture anticipée autorisée',
    early_unlock_removed: 'Ouverture anticipée retirée', swap: 'Échange', reorder: 'Réorganisation', edit: 'Modification',
    edit_opened: 'Correction d\'une case ouverte', image: 'Photo ajoutée', image_removed: 'Photo retirée',
    login: 'Connexion admin', login_failed: 'Échec de connexion admin', seed: 'Initialisation',
    welcome_seen: 'Mot d\'accueil vu', welcome_reset: 'Mot d\'accueil réarmé', settings: 'Réglages',
  };
  for (const ev of data.events) {
    const li = el('li');
    li.append(el('time', null, when(ev.at)), `${LABELS[ev.action] ?? ev.action}${ev.day ? ` · case ${ev.day}` : ''}${ev.detail ? ` · ${ev.detail}` : ''}`);
    events.append(li);
  }
}

async function quickUpdate(day, body, message) {
  try {
    await api(`/api/admin/days/${day}`, { method: 'PUT', body });
    await refresh();
    toast(message);
  } catch (err) {
    toast(errText(err));
  }
}

// ---------- Réorganisation ----------

const identity = () => Array.from({ length: 24 }, (_, i) => i + 1);

/** Ordre complet à partir de l'ordre des contenus dans les cases non ouvertes. */
function fullOrder(slots, contents) {
  const order = identity();
  slots.forEach((slot, i) => { order[slot - 1] = contents[i]; });
  return order;
}

function inverse(order) {
  const inv = identity();
  order.forEach((src, k) => { inv[src - 1] = k + 1; });
  return inv;
}

/** Déplace le contenu du jour `from` vers le jour `to`, en décalant les cases non ouvertes entre les deux. */
function moveOrder(from, to) {
  const slots = data.days.filter((d) => !d.openedAt).map((d) => d.day);
  const contents = [...slots];
  contents.splice(contents.indexOf(from), 1);
  contents.splice(slots.indexOf(to), 0, from);
  return fullOrder(slots, contents);
}

async function applyOrder(order, message) {
  if (order.every((src, k) => src === k + 1)) return true;
  try {
    await api('/api/admin/reorder', { method: 'POST', body: { order } });
    await refresh();
    const undo = inverse(order);
    toast(message, 'Annuler', async () => {
      try { await api('/api/admin/reorder', { method: 'POST', body: { order: undo } }); await refresh(); toast('Annulé'); }
      catch (err) { toast(errText(err)); await refresh(); }
    });
    return true;
  } catch (err) {
    toast(errText(err));
    await refresh();
    return false;
  }
}

async function doSwap(a, b) {
  const da = data.days[a - 1];
  const db = data.days[b - 1];
  if (!confirm(`Échanger « ${da.title} » (${dayName(a)} déc.) et « ${db.title} » (${dayName(b)} déc.) ?\nIndices, contenus, animations et photos changent de date.`)) return false;
  const order = identity();
  order[a - 1] = b;
  order[b - 1] = a;
  return applyOrder(order, `Cases ${a} et ${b} échangées`);
}

let drag = null;

function startDrag(e, src, card) {
  if (drag || e.button > 0) return;
  e.preventDefault();
  const slots = data.days.filter((d) => !d.openedAt).map((d) => d.day);
  const rect = card.getBoundingClientRect();
  const placeholder = el('div', 'card-placeholder');
  placeholder.style.height = `${rect.height}px`;
  card.after(placeholder);
  card.classList.add('dragging');
  card.style.width = `${rect.width}px`;
  card.style.left = `${rect.left}px`;
  card.style.top = `${rect.top}px`;
  drag = { src, card, placeholder, slots, contents: [...slots], startY: e.clientY, top: rect.top, y: e.clientY, x: e.clientX, raf: 0 };
  e.target.setPointerCapture(e.pointerId);
  e.target.addEventListener('pointermove', onDragMove);
  e.target.addEventListener('pointerup', endDrag, { once: true });
  e.target.addEventListener('pointercancel', cancelDrag, { once: true });
  drag.raf = requestAnimationFrame(autoScroll);
}

function onDragMove(e) {
  drag.x = e.clientX;
  drag.y = e.clientY;
  drag.card.style.top = `${drag.top + (e.clientY - drag.startY)}px`;
  retarget();
}

function retarget() {
  const under = document.elementFromPoint(drag.x, drag.y)?.closest('.slot');
  if (!under || under.classList.contains('is-opened')) return;
  const targetIdx = drag.slots.indexOf(Number(under.dataset.day));
  const fromIdx = drag.contents.indexOf(drag.src);
  if (targetIdx < 0 || targetIdx === fromIdx) return;
  drag.contents.splice(fromIdx, 1);
  drag.contents.splice(targetIdx, 0, drag.src);
  // Redistribue les cartes dans les cases (la carte tenue reste en position fixe).
  drag.slots.forEach((slot, i) => {
    const holder = document.querySelector(`.slot[data-day="${slot}"] .slot-card`);
    const src = drag.contents[i];
    holder.append(src === drag.src ? drag.placeholder : cards.get(src));
  });
}

function autoScroll() {
  if (!drag) return;
  const edge = 70;
  let dy = 0;
  if (drag.y < edge) dy = -Math.ceil((edge - drag.y) / 6);
  else if (drag.y > window.innerHeight - edge) dy = Math.ceil((drag.y - (window.innerHeight - edge)) / 6);
  if (dy) { window.scrollBy(0, dy); retarget(); }
  drag.raf = requestAnimationFrame(autoScroll);
}

function stopDrag(e) {
  cancelAnimationFrame(drag.raf);
  e.target.removeEventListener('pointermove', onDragMove);
  const d = drag;
  drag = null;
  return d;
}

async function endDrag(e) {
  const d = stopDrag(e);
  const order = fullOrder(d.slots, d.contents);
  renderList();
  const target = order.indexOf(d.src) + 1;
  if (target !== d.src) await applyOrder(order, `« ${data.days[d.src - 1].title} » déplacé au ${dayName(target)} décembre`);
}

function cancelDrag(e) {
  stopDrag(e);
  renderList();
}

// ---------- Éditeur ----------

const editor = $('editor');
const form = $('edit-form');
const CONTENT = ['type', 'title', 'hint', 'message', 'giftName'];
const FLAGS = ['festive', 'available', 'delivered', 'revealGiftName', 'voucherUsed', 'paperReady'];

function openEditor(day) {
  current = day;
  forceEdit = false;
  const d = data.days[day - 1];
  $('editor-title').textContent = `Case du ${dayName(day)} décembre`;
  $('editor-status').textContent = d.openedAt
    ? `Ouverte le ${when(d.openedAt)}.`
    : d.status === 'available' ? 'Disponible pour elle, pas encore ouverte.' : `S'ouvre le ${when(d.unlockAt)}.`;
  for (const name of CONTENT) form.elements[name].value = d[name];
  for (const name of FLAGS) form.elements[name].checked = d[name];
  syncType();
  setContentLocked(Boolean(d.openedAt));
  $('edit-error').textContent = '';

  const img = $('image-preview');
  img.hidden = !d.hasImage;
  if (d.hasImage) img.src = `/api/days/${day}/image?t=${Date.now()}`;
  $('image-remove').hidden = !d.hasImage;
  $('image-input').value = '';

  const others = data.days.filter((o) => o.day !== day && !o.openedAt);
  for (const id of ['swap-target', 'move-target']) {
    const sel = $(id);
    sel.replaceChildren();
    for (const o of others) {
      const opt = el('option', null, `${dayName(o.day)} déc. · ${o.title}${isPending(o) ? ' (en attente)' : ''}`);
      opt.value = String(o.day);
      sel.append(opt);
    }
    sel.disabled = Boolean(d.openedAt) || others.length === 0;
  }
  $('btn-swap').disabled = $('swap-target').disabled;
  $('btn-move').disabled = $('move-target').disabled;

  const early = $('btn-early');
  early.textContent = d.earlyUnlock ? 'Retirer l\'ouverture anticipée' : 'Autoriser l\'ouverture anticipée de cette case';
  early.disabled = d.status !== 'locked' && !d.earlyUnlock;
  $('btn-reset').disabled = !d.openedAt;
  if (!editor.open) editor.showModal();
}

function setContentLocked(locked) {
  $('lock-banner').hidden = !locked;
  $('content-fields').disabled = locked;
}

$('unlock-edit').addEventListener('click', () => {
  if (!confirm('Elle a déjà ouvert cette case. Modifier son contenu changera ce qu\'elle voit en la relisant.\nContinuer ?')) return;
  forceEdit = true;
  setContentLocked(false);
});

function syncType() {
  const type = form.elements.type.value;
  editor.dataset.type = type;
  $('message-label').textContent = { physical: 'Message accompagnant le cadeau (facultatif)', voucher: 'Description du bon', note: 'Texte du petit mot' }[type];
}
form.elements.type.addEventListener('change', syncType);

function formValues() {
  const v = {};
  for (const name of CONTENT) v[name] = form.elements[name].value;
  for (const name of FLAGS) v[name] = form.elements[name].checked;
  return v;
}

async function act(fn, success) {
  $('edit-error').textContent = '';
  try {
    await fn();
    await refresh();
    if (success) toast(success);
    return true;
  } catch (err) {
    $('edit-error').textContent = errText(err);
    if (err.message === 'already_opened') await refresh();
    return false;
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!form.elements.title.value.trim() || !form.elements.hint.value.trim()) {
    $('edit-error').textContent = 'Le titre et l\'indice sont obligatoires.';
    return;
  }
  const body = formValues();
  if (forceEdit) body.force = true;
  if (await act(() => api(`/api/admin/days/${current}`, { method: 'PUT', body }), 'Enregistré ♡')) editor.close();
});

$('btn-preview').addEventListener('click', async () => {
  // L'aperçu reflète le formulaire en cours, sans rien enregistrer ni toucher à l'historique.
  const res = await api(`/api/admin/days/${current}/preview`).catch(() => null);
  if (!res) return;
  const v = formValues();
  const revealed = v.type !== 'physical' || v.revealGiftName || v.delivered;
  const content = {
    ...res.content,
    type: v.type, message: v.message.trim(),
    title: revealed ? v.title : null,
    giftName: v.type === 'physical' && revealed ? v.giftName : null,
    delivered: v.type === 'physical' && v.delivered,
    voucherUsed: v.type === 'voucher' && v.voucherUsed,
    festive: v.festive || current === 24,
  };
  const reveal = $('reveal');
  const { kind, festive } = renderReveal($('reveal-stage'), { day: current, year: data.year, from: data.from, content, imageUrl: `/api/days/${current}/image?t=${Date.now()}` });
  reveal.classList.toggle('is-noel', current === 24);
  reveal.showModal();
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight * 0.36;
  if (kind === 'note') floatHearts(reveal, 12);
  else setTimeout(() => fx.burst({ x: cx, y: cy, count: festive ? 110 : 60, festive }), kind === 'physical' ? 1150 : 300);
  if (current === 24) fx.starRain(3500);
});

$('btn-swap').addEventListener('click', async () => {
  const target = Number($('swap-target').value);
  if (target && await doSwap(current, target)) openEditor(current);
});

$('btn-move').addEventListener('click', async () => {
  const target = Number($('move-target').value);
  if (!target) return;
  const title = data.days[current - 1].title;
  if (!confirm(`Déplacer « ${title} » au ${dayName(target)} décembre ?\nLes cases non ouvertes entre les deux sont décalées d'un jour.`)) return;
  if (await applyOrder(moveOrder(current, target), `« ${title} » déplacé au ${dayName(target)} décembre`)) editor.close();
});

$('btn-early').addEventListener('click', async () => {
  const d = data.days[current - 1];
  const enable = !d.earlyUnlock;
  if (enable && !confirm(`Autoriser l'ouverture du ${dayName(current)} décembre dès maintenant ?\nSeule cette case sera déverrouillée.`)) return;
  if (await act(() => api(`/api/admin/days/${current}/early-unlock`, { method: 'POST', body: { enabled: enable } }),
    enable ? 'Ouverture anticipée autorisée' : 'Ouverture anticipée retirée')) openEditor(current);
});

$('btn-reset').addEventListener('click', async () => {
  if (!confirm(`Réinitialiser l'ouverture du ${dayName(current)} décembre ?\nLa porte redeviendra fermée et l'heure d'ouverture sera effacée.`)) return;
  if (await act(() => api(`/api/admin/days/${current}/reset`, { method: 'POST', body: { confirm: true } }), 'Ouverture réinitialisée')) openEditor(current);
});

const imageQuery = () => (forceEdit ? '?force=1' : '');

$('image-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) { $('edit-error').textContent = ERRORS.too_large; return; }
  const keep = forceEdit;
  if (await act(() => api(`/api/admin/days/${current}/image${imageQuery()}`, { method: 'PUT', raw: file, contentType: file.type || 'application/octet-stream' }), 'Photo ajoutée')) {
    openEditor(current);
    if (keep) { forceEdit = true; setContentLocked(false); }
  }
});

$('image-remove').addEventListener('click', async () => {
  if (!confirm('Retirer la photo de cette case ?')) return;
  if (await act(() => api(`/api/admin/days/${current}/image${imageQuery()}`, { method: 'DELETE' }), 'Photo retirée')) openEditor(current);
});

// ---------- Réglages ----------

const settingsForm = $('settings-form');

async function loadSettings() {
  const s = await api('/api/admin/settings');
  settingsForm.elements.welcomeText.value = s.welcomeText;
  settingsForm.elements.hintMode.value = s.hintMode;
  $('welcome-status').textContent = s.welcomeSeenAt
    ? `Elle l'a vu le ${when(s.welcomeSeenAt)}. (Tes visites connecté à l'admin ne comptent pas.)`
    : 'Pas encore vu : il s\'affichera à sa prochaine visite. (Tes visites connecté à l\'admin ne comptent pas.)';
}

settingsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  $('settings-error').textContent = '';
  try {
    await api('/api/admin/settings', { method: 'PUT', body: { welcomeText: settingsForm.elements.welcomeText.value, hintMode: settingsForm.elements.hintMode.value } });
    await loadSettings();
    await refresh();
    toast('Réglages enregistrés');
  } catch (err) {
    $('settings-error').textContent = errText(err);
  }
});

$('welcome-reset').addEventListener('click', async () => {
  if (!confirm('Réafficher le mot d\'accueil à sa prochaine visite ?')) return;
  await api('/api/admin/welcome/reset', { method: 'POST' }).catch((err) => toast(errText(err)));
  await loadSettings();
  toast('Le mot d\'accueil s\'affichera à sa prochaine visite');
});

$('welcome-preview').addEventListener('click', () => {
  renderWelcome($('reveal-stage'), { text: settingsForm.elements.welcomeText.value, year: data.year, from: data.from });
  $('reveal').classList.remove('is-noel');
  $('reveal').showModal();
  floatHearts($('reveal'), 10);
});

// ---------- Divers ----------

for (const dlg of [editor, $('reveal')]) {
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-close]')) dlg.close();
  });
}
$('reveal').addEventListener('close', () => { fx.clear(); $('reveal').querySelectorAll('.floating-heart').forEach((h) => h.remove()); });

let toastTimer;
function toast(message, actionLabel, action) {
  const t = $('toast');
  t.replaceChildren(message);
  if (actionLabel) {
    const b = el('button', 'toast-action', actionLabel);
    b.type = 'button';
    b.addEventListener('click', () => { t.hidden = true; action(); });
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, actionLabel ? 8000 : 3000);
}

// ---------- Démarrage ----------

(async () => {
  const s = await api('/api/admin/session').catch(() => ({ authenticated: false }));
  if (s.authenticated) { csrf = s.csrf; await refresh(); await loadSettings(); } else showLogin();
})();
