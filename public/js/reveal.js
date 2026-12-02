// Rendu d'une surprise ouverte (utilisé par le calendrier et par l'aperçu de l'administration).
// Tout le texte est inséré avec textContent : aucun HTML venant de la base n'est interprété.

export const TYPE_ICON = { physical: 'i-gift', voucher: 'i-ticket', note: 'i-letter' };
export const TYPE_LABEL = { physical: 'Cadeau', voucher: 'Bon cadeau', note: 'Petit mot' };

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}

export function icon(id, cls) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  if (cls) svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
}

/** Paragraphes séparés par une ligne vide ; retours à la ligne simples conservés. */
export function paragraphs(text, cls) {
  const wrap = el('div', cls);
  for (const block of String(text ?? '').split(/\n\s*\n/)) {
    if (!block.trim()) continue;
    const p = el('p');
    block.split('\n').forEach((line, i) => {
      if (i) p.append(document.createElement('br'));
      p.append(line);
    });
    wrap.append(p);
  }
  return wrap;
}

export function dayLabel(day, year, timeZone = 'Europe/Brussels') {
  const d = new Date(Date.UTC(year, 11, day, 12));
  const weekday = new Intl.DateTimeFormat('fr-BE', { weekday: 'long', timeZone }).format(d);
  return `${weekday} ${day === 1 ? '1er' : day} décembre`;
}

/**
 * Construit la révélation dans `stage`.
 * @returns {{ kind: string, festive: boolean }} pour déclencher les effets adaptés.
 */
export function renderReveal(stage, { day, year, content, imageUrl, from = 'Flo' }) {
  stage.replaceChildren();
  const kicker = `Porte n°${day} · ${dayLabel(day, year)}`;
  const isNoel = day === 24;

  if (isNoel) stage.append(el('p', 'noel-banner', 'Joyeux Noël'));

  if (content.type === 'note') {
    const env = el('div', 'envelope');
    env.append(el('div', 'env-body'), el('div', 'env-flap'), icon('i-heart', 'env-seal'));
    const letter = el('article', 'letter');
    letter.append(el('p', 'kicker', kicker), el('h2', 'rv-title', content.title), paragraphs(content.message, 'letter-text'),
      el('p', 'letter-sign', from));
    stage.append(env, letter);
    if (content.hasImage) stage.append(image(imageUrl, 2));
    return { kind: 'note', festive: content.festive };
  }

  if (content.type === 'voucher') {
    const ticket = el('div', 'ticket');
    const main = el('div', 'ticket-main');
    const k = el('p', 'ticket-kicker');
    k.append(icon('i-star'), 'Bon cadeau', icon('i-star'));
    main.append(k, el('h2', 'rv-title', content.title), paragraphs(content.message, 'ticket-desc'),
      el('p', 'ticket-valid', 'Valable quand tu veux · sans date d\'expiration'));
    const stub = el('div', 'ticket-stub', `N° ${String(day).padStart(2, '0')} · Décembre ${year}`);
    ticket.append(main, stub);
    if (content.voucherUsed) ticket.append(el('div', 'stamp', 'Savouré ♡'));
    // Le bon est affiché tout de suite, utilisable même sans sa version papier.
    const cta = el('p', 'cta', `Demande la version papier de ton bon à ${from} ♡`);
    stage.append(el('p', 'kicker', kicker), ticket, cta);
    if (content.hasImage) stage.append(image(imageUrl, 0.3));
    return { kind: 'voucher', festive: content.festive };
  }

  // Cadeau physique
  const gift = el('div', 'giftbox');
  const box = el('div', 'box');
  const lid = el('div', 'box-lid');
  lid.append(el('div', 'bow'));
  box.append(el('div', 'box-body'), lid);
  gift.append(el('div', 'rays'), box);
  stage.append(el('p', 'kicker appear', kicker), gift);

  // Toujours le même message : rien ne laisse deviner qu'un colis serait en retard.
  const after = [el('h2', 'rv-title', 'Ta surprise est prête !')];
  if (content.title) after.push(el('p', 'gift-name', content.giftName ? `${content.title} — ${content.giftName}` : content.title));
  if (content.delivered) after.push(el('span', 'chip done gift-received', 'Reçu ♡'));
  else after.push(el('p', 'cta', `Demande ton cadeau à ${from} ♡`));
  if (content.message) after.push(paragraphs(content.message, 'rv-message'));
  if (content.hasImage) after.push(image(imageUrl, 0));
  const wrap = el('div', 'appear');
  wrap.style.setProperty('--delay', '1.5s');
  wrap.append(...after);
  stage.append(wrap);
  return { kind: 'physical', festive: content.festive };
}

function image(src, delay) {
  const img = el('img', 'rv-image appear');
  img.src = src;
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.style.setProperty('--delay', `${delay}s`);
  return img;
}

/** Écran d'accueil (mot d'introduction), affiché à la première visite et relisible ensuite. */
export function renderWelcome(stage, { text, year, from = 'Flo' }) {
  stage.replaceChildren();
  const env = el('div', 'envelope');
  env.append(el('div', 'env-body'), el('div', 'env-flap'), icon('i-heart', 'env-seal'));
  const letter = el('article', 'letter');
  letter.append(el('p', 'kicker', `Décembre ${year}`), el('h2', 'rv-title', 'Pour toi'), paragraphs(text, 'letter-text'),
    el('p', 'letter-sign', from));
  stage.append(el('p', 'welcome-title', '24 surprises pour toi'), env, letter);
}
