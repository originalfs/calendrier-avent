// Base SQLite (module node:sqlite intégré à Node 24, aucune dépendance native).
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SEED, WELCOME_TEXT } from './seed.js';

const SCHEMA_VERSION = 2;

export function openDatabase(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  migrate(db);
  seedIfEmpty(db, () => loadSeed(path.join(path.dirname(file), 'seed.json')));
  return db;
}

/**
 * Contenu initial : `seed.json` à côté de la base s'il existe (ton propre calendrier),
 * sinon le contenu d'exemple de `seed.js`. N'est utilisé qu'à la création de la base.
 */
export function loadSeed(file) {
  if (!existsSync(file)) return { welcomeText: WELCOME_TEXT, surprises: SEED };
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const days = (data.surprises ?? []).map((s) => s.day).sort((a, b) => a - b);
  const valid = days.length === 24 && days.every((d, i) => d === i + 1)
    && data.surprises.every((s) => ['physical', 'voucher', 'note'].includes(s.type) && s.title && s.hint);
  if (!valid) throw new Error(`${file} : il faut exactement 24 surprises (jours 1 à 24) avec type, title et hint.`);
  return { welcomeText: data.welcomeText || WELCOME_TEXT, surprises: data.surprises };
}

function migrate(db) {
  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  if (version >= SCHEMA_VERSION) return;
  db.exec('BEGIN');
  if (version < 1) {
    db.exec(`
      CREATE TABLE surprises (
        day              INTEGER PRIMARY KEY CHECK (day BETWEEN 1 AND 24),
        type             TEXT    NOT NULL CHECK (type IN ('physical', 'voucher', 'note')),
        title            TEXT    NOT NULL,
        hint             TEXT    NOT NULL,
        message          TEXT    NOT NULL DEFAULT '',
        gift_name        TEXT    NOT NULL DEFAULT '',
        reveal_gift_name INTEGER NOT NULL DEFAULT 0,
        available        INTEGER NOT NULL DEFAULT 0,
        delivered        INTEGER NOT NULL DEFAULT 0,
        voucher_used     INTEGER NOT NULL DEFAULT 0,
        festive          INTEGER NOT NULL DEFAULT 0,
        image_path       TEXT,
        opened_at        TEXT,
        early_unlock     INTEGER NOT NULL DEFAULT 0,
        updated_at       TEXT    NOT NULL
      );
      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        csrf       TEXT    NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE events (
        id     INTEGER PRIMARY KEY AUTOINCREMENT,
        at     TEXT    NOT NULL,
        day    INTEGER,
        action TEXT    NOT NULL,
        detail TEXT    NOT NULL DEFAULT ''
      );
    `);
  }
  if (version < 2) {
    db.exec(`
      ALTER TABLE surprises ADD COLUMN paper_ready INTEGER NOT NULL DEFAULT 0;
      CREATE TABLE settings (
        key   TEXT PRIMARY KEY,
        value TEXT
      );
    `);
  }
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}; COMMIT;`);
}

function seedIfEmpty(db, getSeed) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM surprises').get();
  const hasWelcome = db.prepare("SELECT 1 FROM settings WHERE key = 'welcome_text'").get();
  if (n > 0 && hasWelcome) return; // base déjà initialisée : le contenu initial n'est plus jamais relu
  const seed = getSeed();
  const setDefault = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  setDefault.run('welcome_text', seed.welcomeText);
  setDefault.run('welcome_seen_at', null);
  setDefault.run('hint_mode', 'eve');
  if (n > 0) return;
  const insert = db.prepare(`
    INSERT INTO surprises (day, type, title, hint, message, gift_name, available, festive, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const now = new Date().toISOString();
  db.exec('BEGIN');
  for (const s of seed.surprises) {
    insert.run(s.day, s.type, s.title, s.hint, s.message ?? '', s.giftName ?? '',
      s.available ? 1 : 0, s.festive ? 1 : 0, now);
  }
  db.prepare('INSERT INTO events (at, action, detail) VALUES (?, ?, ?)').run(now, 'seed', '24 surprises initiales');
  db.exec('COMMIT');
}

/** Exécute `fn` dans une transaction. */
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
