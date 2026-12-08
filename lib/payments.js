import { createHmac, timingSafeEqual } from 'node:crypto';
import { requireValue, HttpError } from './security.js';

// A pure integration boundary. No Stripe account is connected and this module never contacts Stripe.
export function checkoutParameters(booking, origin) {
  requireValue(Number.isSafeInteger(booking.amount_cents) && booking.amount_cents > 0 && booking.amount_cents <= 100000000, 'Invalid booking amount.');
  requireValue(booking.currency === 'usd' && booking.payment_status === 'unpaid' && booking.status !== 'cancelled', 'Booking cannot be paid.');
  const base = new URL(origin);
  requireValue(base.protocol === 'https:' || (base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname)), 'Invalid return origin.');
  return {
    mode: 'payment', client_reference_id: booking.id,
    metadata: { booking_id: booking.id }, payment_intent_data: { metadata: { booking_id: booking.id } },
    line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: booking.amount_cents, product_data: { name: booking.service_title } } }],
    success_url: `${base.origin}/app?view=bookings&checkout=return`,
    cancel_url: `${base.origin}/app?view=bookings&checkout=cancelled`
  };
}
export function verifyStripeEvent(raw, signature, secret, now = Date.now()) {
  requireValue(typeof secret === 'string' && secret.startsWith('whsec_'), 'Payment verification is not configured.', 503);
  requireValue(typeof signature === 'string' && signature.length < 2000, 'Invalid signature.', 400);
  const entries = signature.split(',').map(v => v.split('='));
  const timestamp = entries.find(([k]) => k === 't')?.[1];
  const digests = entries.filter(([k]) => k === 'v1').map(([, v]) => v);
  requireValue(/^\d+$/.test(timestamp || '') && Math.abs(now / 1000 - Number(timestamp)) <= 300, 'Expired signature.');
  const expected = createHmac('sha256', secret).update(timestamp + '.').update(raw).digest('hex');
  requireValue(digests.some(d => /^[a-f0-9]{64}$/.test(d) && timingSafeEqual(Buffer.from(d), Buffer.from(expected))), 'Invalid signature.');
  let event;
  try { event = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Invalid payment event.'); }
  requireValue(event.livemode === false && typeof event.id === 'string' && event.id.startsWith('evt_'), 'Only test-mode payment events are supported.');
  return event;
}
export function checkoutUnavailable() {
  throw new HttpError(503, 'Online checkout is not connected yet. Your booking is saved and no payment has been taken.');
}
