import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { requireValue } from './security.js';

export const categories = ['Live music', 'DJs', 'Photography', 'Food', 'Drinks', 'Venues', 'Lighting', 'Rentals'];
export const id = () => randomUUID();
export function openStore(directory, seedDemo = false) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const filename = join(directory, 'eventgumbo.sqlite');
  const db = new DatabaseSync(filename);
  chmodSync(filename, 0o600);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('planner','pro')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, csrf TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS listings(id TEXT PRIMARY KEY, owner_id TEXT REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, category TEXT NOT NULL, city TEXT NOT NULL, description TEXT NOT NULL, price_cents INTEGER NOT NULL CHECK(price_cents>0), unit TEXT NOT NULL, demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS saved(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE, PRIMARY KEY(user_id,listing_id));
    CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, city TEXT NOT NULL, date TEXT NOT NULL, guests INTEGER NOT NULL, budget_cents INTEGER NOT NULL, notes TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE, title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE, listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE, planner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, provider_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, message TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(event_id,listing_id));
    CREATE TABLE IF NOT EXISTS quotes(id TEXT PRIMARY KEY, request_id TEXT UNIQUE NOT NULL REFERENCES requests(id) ON DELETE CASCADE, amount_cents INTEGER NOT NULL, details TEXT NOT NULL, expires TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'sent' CHECK(status IN ('sent','accepted','withdrawn')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, quote_id TEXT UNIQUE NOT NULL REFERENCES quotes(id) ON DELETE CASCADE, planner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, provider_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE, listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE, date TEXT NOT NULL, amount_cents INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'usd', status TEXT NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','confirmed','cancelled')), payment_status TEXT NOT NULL DEFAULT 'unpaid', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE, sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS waitlist(email TEXT PRIMARY KEY, role TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS requests_planner ON requests(planner_id); CREATE INDEX IF NOT EXISTS requests_provider ON requests(provider_id);
    CREATE INDEX IF NOT EXISTS bookings_dates ON bookings(provider_id,date,status); CREATE INDEX IF NOT EXISTS messages_request ON messages(request_id);
    CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
  `);
  if (seedDemo && !db.prepare('SELECT id FROM listings WHERE demo=1 LIMIT 1').get()) {
    const insert = db.prepare('INSERT INTO listings(id,title,category,city,description,price_cents,unit,demo) VALUES(?,?,?,?,?,?,?,1)');
    const examples = [
      ['The Golden Hour Collective', 'Live music', 'Miami, FL', 'A warm mix of soul, jazz, and the songs everybody knows. A three-piece ensemble for dinners that turn into dance floors.', 85000, 'event'],
      ['Afterlight Studio', 'Photography', 'Miami, FL', 'Candid moments, thoughtful portraits, and the little details you spent months imagining. Event photography with an editorial eye.', 65000, 'event'],
      ['Little Havana Table', 'Food', 'Miami, FL', 'Colorful, generous, family-style menus inspired by South Florida. From a welcome bite to one last plate.', 4800, 'guest'],
      ['Good Company Bar', 'Drinks', 'Miami, FL', 'A beautiful mobile bar, seasonal cocktails, and a team that makes everyone feel like a regular.', 55000, 'event'],
      ['Casa Sol Courtyard', 'Venues', 'Miami Beach, FL', 'An open-air courtyard for long tables and late conversations. A sunny setting for up to 120 guests.', 180000, 'day'],
      ['Night School', 'DJs', 'Orlando, FL', 'The right record at exactly the right moment. A curated soundtrack, professional sound, and an instinct for the room.', 70000, 'event'],
      ['Soft Light Social', 'Lighting', 'Cocoa Beach, FL', 'Warm architectural light, string-light canopies, and subtle color that brings your space to life.', 45000, 'event'],
      ['Gathered Goods', 'Rentals', 'Melbourne, FL', 'Considered table settings, comfortable corners, and pieces with personality for celebrations big and small.', 25000, 'event']
    ];
    for (const item of examples) insert.run(id(), ...item);
  }
  return db;
}
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const value = fn(); db.exec('COMMIT'); return value; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}
export function acceptQuote(db, quoteId, userId) {
  return transaction(db, () => {
    const quote = db.prepare(`SELECT q.*,r.planner_id,r.provider_id,r.event_id,r.listing_id,e.date FROM quotes q JOIN requests r ON r.id=q.request_id JOIN events e ON e.id=r.event_id WHERE q.id=?`).get(quoteId);
    requireValue(quote && quote.planner_id === userId, 'Quote not found.', 404);
    const existing = db.prepare('SELECT * FROM bookings WHERE quote_id=?').get(quoteId);
    if (existing) return existing;
    const today = new Date().toISOString().slice(0, 10);
    requireValue(quote.status === 'sent' && quote.expires >= today && quote.date >= today, 'This quote is no longer available.', 409);
    const busy = db.prepare("SELECT id FROM bookings WHERE provider_id=? AND date=? AND status!='cancelled'").get(quote.provider_id, quote.date);
    requireValue(!busy, 'This provider already has a booking on that date. Ask for another date.', 409);
    const bookingId = id();
    db.prepare('INSERT INTO bookings(id,quote_id,planner_id,provider_id,event_id,listing_id,date,amount_cents) VALUES(?,?,?,?,?,?,?,?)').run(bookingId,quote.id,quote.planner_id,quote.provider_id,quote.event_id,quote.listing_id,quote.date,quote.amount_cents);
    db.prepare("UPDATE quotes SET status='accepted' WHERE id=?").run(quote.id);
    return db.prepare('SELECT * FROM bookings WHERE id=?').get(bookingId);
  });
}
