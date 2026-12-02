// Calculs de dates dans le fuseau du calendrier (Europe/Brussels par défaut).
// Tout est fait côté serveur : l'heure du téléphone n'intervient jamais dans les règles.

const formatters = new Map();

function partsFormatter(timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(timeZone, new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    }));
  }
  return formatters.get(timeZone);
}

/** Date et heure murales dans `timeZone` pour l'instant `ms`. */
export function wallClock(ms, timeZone) {
  const p = {};
  for (const { type, value } of partsFormatter(timeZone).formatToParts(new Date(ms))) p[type] = value;
  return {
    year: Number(p.year), month: Number(p.month), day: Number(p.day),
    hour: Number(p.hour), minute: Number(p.minute), second: Number(p.second),
  };
}

function offsetAt(ms, timeZone) {
  const w = wallClock(ms, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** Instant UTC (ms) correspondant à `year-month-day hour:00` dans `timeZone`. */
export function zonedInstant(year, month, day, hour, timeZone) {
  const guess = Date.UTC(year, month - 1, day, hour);
  let ms = guess - offsetAt(guess, timeZone);
  // Second passage pour les jours de changement d'heure.
  ms = guess - offsetAt(ms, timeZone);
  return ms;
}

/** Instant d'ouverture de la case `day` (1–24). */
export function unlockInstant(cfg, day) {
  return zonedInstant(cfg.year, 12, day, cfg.unlockHour, cfg.timeZone);
}

/** Nombre de jours (calendaires, dans le fuseau) avant le 25 décembre ; 0 le jour même et après. */
export function daysUntilChristmas(cfg, nowMs) {
  const w = wallClock(nowMs, cfg.timeZone);
  const today = Date.UTC(w.year, w.month - 1, w.day);
  const christmas = Date.UTC(cfg.year, 11, 25);
  return Math.max(0, Math.round((christmas - today) / 86400000));
}
