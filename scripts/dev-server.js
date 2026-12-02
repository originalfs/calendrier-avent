// Serveur de développement avec horloge simulée (jamais utilisé en production, non copié dans l'image).
// DEV_NOW=2026-12-10T10:00:00+01:00 DEV_OPEN=1,2,3 ADMIN_PASSWORD=... node scripts/dev-server.js
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.resolve(process.env.DATA_DIR ?? path.join(root, 'data-dev'));
const offset = process.env.DEV_NOW ? Date.parse(process.env.DEV_NOW) - Date.now() : 0;
const now = () => Date.now() + offset;
const db = openDatabase(path.join(dataDir, 'calendrier.sqlite'));
const handler = createApp({
  db, dataDir, publicDir: path.join(root, 'public'), now,
  calendar: { year: 2026, unlockHour: 9, timeZone: 'Europe/Brussels' },
  adminPassword: process.env.ADMIN_PASSWORD ?? 'developpement-local',
});
for (const d of (process.env.DEV_OPEN ?? '').split(',').filter(Boolean)) {
  db.prepare('UPDATE surprises SET opened_at = ? WHERE day = ? AND opened_at IS NULL').run(new Date(now()).toISOString(), Number(d));
}
const port = Number(process.env.PORT ?? 8080);
http.createServer(handler).listen(port, () => console.log(`dev :${port}, horloge ${new Date(now()).toISOString()}`));
