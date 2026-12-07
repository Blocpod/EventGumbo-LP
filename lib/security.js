import { randomBytes, createHash, scrypt as derive, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(derive);
export const token = () => randomBytes(32).toString('hex');
export const hashToken = value => createHash('sha256').update(value).digest('hex');
export function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function requireValue(condition, message, status = 400) {
  if (!condition) throw new HttpError(status, message);
}
export function text(value, label, max = 200, min = 1) {
  requireValue(typeof value === 'string', `${label} is required.`);
  const clean = value.trim();
  requireValue(clean.length >= min && clean.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(clean), `${label} must contain ${min} to ${max} characters.`);
  return clean;
}
export function integer(value, label, min, max) {
  requireValue(Number.isSafeInteger(value) && value >= min && value <= max, `${label} must be a whole number between ${min} and ${max}.`);
  return value;
}
export function date(value, label = 'Event date') {
  requireValue(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), `${label} is invalid.`);
  const parsed = new Date(value + 'T12:00:00Z');
  requireValue(Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value, `${label} is invalid.`);
  requireValue(value >= new Date().toISOString().slice(0, 10) && value <= `${new Date().getUTCFullYear() + 3}-12-31`, `${label} must be today or within the next three years.`);
  return value;
}
let activeHashes = 0;
async function key(password, salt) {
  requireValue(activeHashes < 2, 'Sign-in is busy. Please try again shortly.', 429);
  activeHashes++;
  try { return await scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }); }
  finally { activeHashes--; }
}
export async function hashPassword(password) {
  requireValue(typeof password === 'string' && password.length >= 15 && password.length <= 128, 'Use a password with 15 to 128 characters.');
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await key(password, salt)).toString('hex')}`;
}
export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length > 128) return false;
  const [salt, expected] = (stored || '0123456789abcdef0123456789abcdef:' + '0'.repeat(128)).split(':');
  return same((await key(password, salt)).toString('hex'), expected);
}
export function createLimiter(limit, interval, maxKeys = 10000) {
  const buckets = new Map();
  return key => {
    const now = Date.now();
    if (buckets.size >= maxKeys) for (const [k, v] of buckets) if (v.until < now) buckets.delete(k);
    let bucket = buckets.get(key);
    if (!bucket || bucket.until < now) {
      requireValue(buckets.size < maxKeys || !!bucket, 'Please try again later.', 429);
      bucket = { count: 0, until: now + interval }; buckets.set(key, bucket);
    }
    requireValue(++bucket.count <= limit, 'Too many requests. Please try again later.', 429);
  };
}
