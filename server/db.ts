import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export function createDatabase(path = process.env.DATABASE_PATH || 'data/roundup.sqlite') {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
      email_verified INTEGER NOT NULL DEFAULT 1 CHECK(email_verified IN (0, 1)),
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS auth_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL CHECK(purpose IN ('verify_email', 'reset_password')),
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS auth_tokens_user_purpose ON auth_tokens(user_id, purpose);
    CREATE TABLE IF NOT EXISTS venues (
      name TEXT PRIMARY KEY,
      neighborhood TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      landmark TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY,
      host_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memberships (
      plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK(status IN ('requested', 'approved')),
      PRIMARY KEY(plan_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS saved_plans (
      plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY(plan_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS checkins (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      venue_name TEXT NOT NULL REFERENCES venues(name),
      neighborhood TEXT NOT NULL,
      drink_order TEXT NOT NULL,
      share_intent TEXT NOT NULL,
      spot TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      UNIQUE(user_id)
    );
    CREATE INDEX IF NOT EXISTS checkins_expiry ON checkins(expires_at);
    CREATE TABLE IF NOT EXISTS drink_invites (
      id TEXT PRIMARY KEY,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      checkin_id TEXT NOT NULL REFERENCES checkins(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK(status IN ('pending', 'accepted', 'declined')),
      created_at TEXT NOT NULL,
      UNIQUE(sender_id, checkin_id)
    );
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS messages_thread ON messages(thread_id, created_at);
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      target_tab TEXT NOT NULL DEFAULT 'profile',
      target_thread_id TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, created_at);
    CREATE TABLE IF NOT EXISTS blocks (
      blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY(blocker_id, blocked_id)
    );
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'reviewing', 'resolved', 'dismissed')),
      created_at TEXT NOT NULL
    );
  `);
  migrateDatabase(db);
  return db;
}

export function migrateDatabase(db: DatabaseSync) {
  const columns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!columns.some((column) => column.name === 'status')) {
    db.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended'))");
  }
  if (!columns.some((column) => column.name === 'email_verified')) {
    db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1 CHECK(email_verified IN (0, 1))');
  }
}

export function seedVenues(db: DatabaseSync, venues: Array<{
  name: string;
  neighborhood: string;
  lat: number;
  lng: number;
  landmark: string;
}>) {
  const insert = db.prepare(
    'INSERT OR IGNORE INTO venues (name, neighborhood, lat, lng, landmark) VALUES (?, ?, ?, ?, ?)'
  );
  for (const venue of venues) {
    insert.run(venue.name, venue.neighborhood, venue.lat, venue.lng, venue.landmark);
  }
}

export function purgeExpiredCheckins(db: DatabaseSync, now = Date.now()) {
  db.prepare(`DELETE FROM messages WHERE thread_id IN (
    SELECT 'drink-' || drink_invites.id FROM drink_invites
    JOIN checkins ON checkins.id = drink_invites.checkin_id
    WHERE checkins.expires_at <= ?
  )`).run(now);
  db.prepare('DELETE FROM checkins WHERE expires_at <= ?').run(now);
}

export function newId(prefix: string) {
  return `${prefix}-${randomUUID()}`;
}
