// Point d'entrée : lit la configuration (variables d'environnement) et démarre le serveur.
import { mkdirSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDatabase } from './db.js';

const env = process.env;
const dataDir = path.resolve(env.DATA_DIR ?? './data');
const publicDir = path.resolve(env.PUBLIC_DIR ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public'));
mkdirSync(dataDir, { recursive: true });

const calendar = {
  year: Number(env.CALENDAR_YEAR ?? 2026),
  unlockHour: Number(env.UNLOCK_HOUR ?? 9),
  timeZone: env.CALENDAR_TZ ?? 'Europe/Brussels',
  from: (env.FROM_NAME ?? 'Flo').trim().slice(0, 40) || 'Flo', // signature affichée dans le calendrier
};
if (!Number.isInteger(calendar.year) || !Number.isInteger(calendar.unlockHour)
  || calendar.unlockHour < 0 || calendar.unlockHour > 23) {
  throw new Error('CALENDAR_YEAR ou UNLOCK_HOUR invalide.');
}
new Intl.DateTimeFormat('fr', { timeZone: calendar.timeZone }); // lève une erreur si le fuseau est inconnu

const db = openDatabase(path.join(dataDir, 'calendrier.sqlite'));
const handler = createApp({
  db, calendar, dataDir, publicDir,
  adminPassword: env.ADMIN_PASSWORD,
  cookieSecure: env.COOKIE_SECURE ?? 'auto',
  trustProxy: (env.TRUST_PROXY ?? 'true') === 'true',
});

const port = Number(env.PORT ?? 8080);
const server = http.createServer(handler);
server.requestTimeout = 30_000;
server.listen(port, env.HOST ?? '0.0.0.0', () => {
  console.log(`Calendrier de l'Avent prêt sur :${port} (${calendar.timeZone}, ouverture à ${calendar.unlockHour} h)`);
});

function shutdown() {
  server.close(() => { db.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
