import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore, id, categories, transaction, acceptQuote } from './lib/store.js';
import { token, hashToken, same, HttpError, requireValue, text, integer, date, hashPassword, verifyPassword, createLimiter } from './lib/security.js';
import { checkoutUnavailable } from './lib/payments.js';

const root = dirname(fileURLToPath(import.meta.url));
const json = (res, status, value) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); };
const publicUser = user => user ? { id: user.id, name: user.name, email: user.email, role: user.role } : null;
const email = value => {
  const result = text(value, 'Email', 254).toLowerCase();
  requireValue(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result), 'Enter a valid email address.'); return result;
};
async function body(req) {
  requireValue(req.headers['content-type']?.split(';')[0] === 'application/json', 'Send a JSON request.', 415);
  let size = 0; const chunks = [];
  for await (const chunk of req) { size += chunk.length; requireValue(size <= 16384, 'Request is too large.', 413); chunks.push(chunk); }
  try { const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); requireValue(parsed && typeof parsed === 'object' && !Array.isArray(parsed), 'Invalid request.'); return parsed; }
  catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(400, 'Invalid JSON.'); }
}
export function createApplication(options = {}) {
  const origin = options.origin || process.env.APP_ORIGIN || 'http://127.0.0.1:3000';
  const originUrl = new URL(origin);
  const production = options.production ?? process.env.NODE_ENV === 'production';
  requireValue(originUrl.origin === origin && !originUrl.username && !originUrl.password, 'APP_ORIGIN must be an origin without a path.');
  requireValue(!production || originUrl.protocol === 'https:', 'Production requires an HTTPS APP_ORIGIN.');
  requireValue(process.env.PAYMENTS_ENABLED !== 'true', 'Payments are intentionally disconnected in this version.');
  const db = openStore(options.directory || process.env.DATA_DIR || join(root, '.blocpod/runtime'), options.seedDemo ?? (!production && process.env.SEED_DEMO !== 'false'));
  const limit = createLimiter(options.rateLimit || 300, 60000);
  const authLimit = createLimiter(options.authLimit || 12, 15 * 60000);
  const writeLimit = createLimiter(90, 60000);
  const sessionCookie = production ? '__Host-eg_session' : 'eg_session';
  function session(req) {
    const value = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(sessionCookie + '='))?.slice(sessionCookie.length + 1);
    if (!value || !/^[a-f0-9]{64}$/.test(value)) return null;
    return db.prepare('SELECT s.*,u.name,u.email,u.role FROM sessions s LEFT JOIN users u ON s.user_id=u.id WHERE s.hash=? AND s.expires>?').get(hashToken(value), Date.now());
  }
  function newSession(res, userId = null, old = null) {
    const value = token(), csrf = token();
    if (old) db.prepare('DELETE FROM sessions WHERE hash=?').run(old.hash);
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
    db.prepare('INSERT INTO sessions(hash,user_id,csrf,expires) VALUES(?,?,?,?)').run(hashToken(value), userId, csrf, Date.now() + 8 * 3600000);
    res.setHeader('Set-Cookie', `${sessionCookie}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800${production ? '; Secure' : ''}`);
    return csrf;
  }
  function requireUser(s, role) {
    requireValue(s?.user_id, 'Sign in to continue.', 401);
    requireValue(!role || s.role === role, `This action requires an ${role === 'pro' ? 'event professional' : 'event planner'} account.`, 403);
    return s.user_id;
  }
  function ownEvent(eventId, userId) {
    text(eventId, 'Event ID', 36);
    const event = db.prepare('SELECT * FROM events WHERE id=? AND owner_id=?').get(eventId, userId);
    requireValue(event, 'Event not found.', 404); return event;
  }
  function ownRequest(requestId, userId) {
    text(requestId, 'Request ID', 36);
    const request = db.prepare('SELECT * FROM requests WHERE id=? AND (planner_id=? OR provider_id=?)').get(requestId, userId, userId);
    requireValue(request, 'Conversation not found.', 404); return request;
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
    res.setHeader('Cache-Control', 'no-store');
    if (production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    try {
      const url = new URL(req.url, origin); const path = url.pathname;
      if (path.startsWith('/api/')) {
        limit(req.socket.remoteAddress || 'unknown');
        const s = session(req);
        if (!['GET', 'HEAD'].includes(req.method)) {
          requireValue(req.headers.origin === origin, 'Request origin is not allowed.', 403);
          requireValue(s && same(req.headers['x-csrf-token'], s.csrf), 'Your session changed. Refresh and try again.', 403);
          writeLimit(s.hash);
        }
        if (req.method === 'GET' && path === '/api/session') {
          const csrf = s?.csrf || newSession(res);
          return json(res, 200, { user: s?.user_id ? { id: s.user_id, name: s.name, email: s.email, role: s.role } : null, csrf, payments: { connected: false }, demo: !production });
        }
        if (req.method === 'GET' && path === '/api/health') return json(res, 200, { ok: true, paymentsConnected: false });
        if (req.method === 'POST' && ['/api/auth/register', '/api/auth/login'].includes(path)) {
          authLimit(req.socket.remoteAddress || 'unknown');
          const input = await body(req); const address = email(input.email);
          if (path.endsWith('register')) {
            const name = text(input.name, 'Name', 80, 2);
            requireValue(['planner', 'pro'].includes(input.role), 'Choose an account type.');
            const password = await hashPassword(input.password);
            requireValue(!db.prepare('SELECT id FROM users WHERE email=?').get(address), 'Unable to create this account. Try signing in or use another email.', 409);
            const userId = id(); db.prepare('INSERT INTO users(id,email,name,password,role) VALUES(?,?,?,?,?)').run(userId,address,name,password,input.role);
            const csrf = newSession(res, userId, s);
            return json(res, 201, { user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(userId)), csrf });
          }
          const user = db.prepare('SELECT * FROM users WHERE email=?').get(address);
          const valid = await verifyPassword(input.password, user?.password);
          requireValue(valid && user, 'Email or password is incorrect.', 401);
          return json(res, 200, { user: publicUser(user), csrf: newSession(res, user.id, s) });
        }
        if (req.method === 'POST' && path === '/api/auth/logout') {
          requireUser(s); return json(res, 200, { user: null, csrf: newSession(res, null, s) });
        }
        if (req.method === 'POST' && path === '/api/waitlist') {
          const input = await body(req);
          requireValue(['planning', 'pro', 'venue'].includes(input.role), 'Choose a role.');
          if (!input['bot-field']) db.prepare('INSERT OR IGNORE INTO waitlist(email,role) VALUES(?,?)').run(email(input.email),input.role);
          return json(res, 201, { message: 'You are on the early list.' });
        }
        if (req.method === 'GET' && path === '/api/listings') {
          const query = (url.searchParams.get('q') || '').slice(0, 100).toLowerCase();
          const city = (url.searchParams.get('city') || '').slice(0, 100).toLowerCase();
          const category = url.searchParams.get('category') || '';
          const max = Number(url.searchParams.get('max') || 0);
          const rows = db.prepare(`SELECT l.*,u.name AS provider_name FROM listings l LEFT JOIN users u ON l.owner_id=u.id ORDER BY l.demo ASC,l.created_at DESC,l.title ASC LIMIT 500`).all();
          const listings = rows.filter(l => (!query || `${l.title} ${l.description} ${l.category}`.toLowerCase().includes(query)) && (!city || l.city.toLowerCase().includes(city)) && (!category || l.category === category) && (!max || l.price_cents <= max));
          const saved = s?.user_id ? db.prepare('SELECT listing_id FROM saved WHERE user_id=?').all(s.user_id).map(v => v.listing_id) : [];
          return json(res, 200, { listings, saved, categories });
        }
        if (req.method === 'POST' && path === '/api/listings') {
          const userId = requireUser(s, 'pro'), input = await body(req);
          requireValue(categories.includes(input.category), 'Choose a service category.');
          requireValue(['event','guest','hour','day'].includes(input.unit), 'Choose a price unit.');
          const listingId = id();
          db.prepare('INSERT INTO listings(id,owner_id,title,category,city,description,price_cents,unit) VALUES(?,?,?,?,?,?,?,?)').run(listingId,userId,text(input.title,'Business name',100,2),input.category,text(input.city,'City',100,2),text(input.description,'Description',2000,30),integer(input.price_cents,'Starting price',100,100000000),input.unit);
          return json(res, 201, { id: listingId });
        }
        let match;
        if ((match = path.match(/^\/api\/listings\/([a-f0-9-]+)\/save$/)) && req.method === 'POST') {
          const userId = requireUser(s), input = await body(req);
          requireValue(typeof input.saved === 'boolean', 'Choose a saved state.');
          requireValue(db.prepare('SELECT id FROM listings WHERE id=?').get(match[1]), 'Service not found.', 404);
          if (input.saved) db.prepare('INSERT OR IGNORE INTO saved(user_id,listing_id) VALUES(?,?)').run(userId,match[1]);
          else db.prepare('DELETE FROM saved WHERE user_id=? AND listing_id=?').run(userId,match[1]);
          return json(res, 200, { saved: input.saved });
        }
        if ((match = path.match(/^\/api\/listings\/([a-f0-9-]+)$/)) && req.method === 'DELETE') {
          const userId = requireUser(s, 'pro');
          const listing = db.prepare('SELECT id FROM listings WHERE id=? AND owner_id=?').get(match[1],userId);
          requireValue(listing, 'Service not found.', 404);
          requireValue(!db.prepare('SELECT id FROM requests WHERE listing_id=? LIMIT 1').get(match[1]), 'This service has requests. Keep it available for the existing conversations.', 409);
          db.prepare('DELETE FROM listings WHERE id=?').run(match[1]); return json(res, 200, { deleted: true });
        }
        if (req.method === 'GET' && path === '/api/dashboard') {
          const userId = requireUser(s);
          const events = db.prepare('SELECT * FROM events WHERE owner_id=? ORDER BY date,title').all(userId);
          const tasks = db.prepare('SELECT t.* FROM tasks t JOIN events e ON t.event_id=e.id WHERE e.owner_id=? ORDER BY t.rowid').all(userId);
          const requests = db.prepare(`SELECT r.*,e.title AS event_title,e.date,e.city,e.guests,e.budget_cents,l.title AS service_title,l.category,u.name AS planner_name,p.name AS provider_name FROM requests r JOIN events e ON e.id=r.event_id JOIN listings l ON l.id=r.listing_id JOIN users u ON u.id=r.planner_id JOIN users p ON p.id=r.provider_id WHERE r.planner_id=? OR r.provider_id=? ORDER BY r.created_at DESC,r.rowid DESC`).all(userId,userId);
          const quotes = db.prepare('SELECT q.* FROM quotes q JOIN requests r ON r.id=q.request_id WHERE r.planner_id=? OR r.provider_id=? ORDER BY q.rowid DESC').all(userId,userId);
          const bookings = db.prepare('SELECT b.*,e.title AS event_title,l.title AS service_title,l.category FROM bookings b JOIN events e ON b.event_id=e.id JOIN listings l ON b.listing_id=l.id WHERE b.planner_id=? OR b.provider_id=? ORDER BY b.date').all(userId,userId);
          const listings = db.prepare('SELECT * FROM listings WHERE owner_id=?').all(userId);
          return json(res, 200, { events, tasks, requests, quotes, bookings, listings });
        }
        if (req.method === 'POST' && path === '/api/events') {
          const userId = requireUser(s,'planner'), input = await body(req), eventId = id();
          const values = [eventId,userId,text(input.title,'Event name',120,2),text(input.city,'City',100,2),date(input.date),integer(input.guests,'Guest count',1,100000),integer(input.budget_cents,'Budget',100,100000000),text(input.notes || '', 'Notes',2000,0)];
          transaction(db, () => {
            db.prepare('INSERT INTO events(id,owner_id,title,city,date,guests,budget_cents,notes) VALUES(?,?,?,?,?,?,?,?)').run(...values);
            const add = db.prepare('INSERT INTO tasks(id,event_id,title) VALUES(?,?,?)');
            for (const title of ['Choose the venue','Build your service shortlist','Request and compare quotes','Confirm your event team','Share the final schedule']) add.run(id(),eventId,title);
          });
          return json(res, 201, { id: eventId });
        }
        if ((match = path.match(/^\/api\/tasks\/([a-f0-9-]+)$/)) && req.method === 'PATCH') {
          const userId = requireUser(s,'planner'), input = await body(req);
          requireValue(typeof input.done === 'boolean', 'Choose a task state.');
          const task = db.prepare('SELECT t.id FROM tasks t JOIN events e ON t.event_id=e.id WHERE t.id=? AND e.owner_id=?').get(match[1],userId);
          requireValue(task, 'Task not found.', 404);
          db.prepare('UPDATE tasks SET done=? WHERE id=?').run(input.done ? 1 : 0,match[1]); return json(res,200,{ done:input.done });
        }
        if (req.method === 'POST' && path === '/api/requests') {
          const userId = requireUser(s,'planner'), input = await body(req), event = ownEvent(input.event_id,userId);
          requireValue(event.date >= new Date().toISOString().slice(0,10), 'This event date has passed.',409);
          const listing = db.prepare('SELECT * FROM listings WHERE id=?').get(text(input.listing_id,'Service ID',36));
          requireValue(listing, 'Service not found.',404);
          requireValue(!listing.demo && listing.owner_id, 'This is an example service. Requests are available for registered providers.',409);
          requireValue(listing.owner_id !== userId, 'You cannot request your own service.');
          requireValue(!db.prepare('SELECT id FROM requests WHERE event_id=? AND listing_id=?').get(event.id,listing.id), 'You already requested this service for this event. Open the conversation.',409);
          const requestId = id(), message = text(input.message,'Message',2000,10);
          transaction(db, () => {
            db.prepare('INSERT INTO requests(id,event_id,listing_id,planner_id,provider_id,message) VALUES(?,?,?,?,?,?)').run(requestId,event.id,listing.id,userId,listing.owner_id,message);
            db.prepare('INSERT INTO messages(id,request_id,sender_id,body) VALUES(?,?,?,?)').run(id(),requestId,userId,message);
          });
          return json(res,201,{ id:requestId });
        }
        if ((match = path.match(/^\/api\/requests\/([a-f0-9-]+)\/messages$/))) {
          const userId = requireUser(s); ownRequest(match[1],userId);
          if (req.method === 'GET') return json(res,200,{ messages:db.prepare('SELECT m.*,u.name AS sender_name FROM messages m JOIN users u ON m.sender_id=u.id WHERE m.request_id=? ORDER BY m.created_at,m.rowid LIMIT 1000').all(match[1]) });
          if (req.method === 'POST') {
            const input = await body(req); db.prepare('INSERT INTO messages(id,request_id,sender_id,body) VALUES(?,?,?,?)').run(id(),match[1],userId,text(input.body,'Message',2000));
            return json(res,201,{ sent:true });
          }
        }
        if (req.method === 'POST' && path === '/api/quotes') {
          const userId = requireUser(s,'pro'), input = await body(req), request = ownRequest(input.request_id,userId);
          requireValue(request.provider_id === userId,'Only the requested provider can quote.',403);
          const event = db.prepare('SELECT date FROM events WHERE id=?').get(request.event_id);
          requireValue(event.date >= new Date().toISOString().slice(0,10), 'This event date has passed.',409);
          requireValue(!db.prepare('SELECT id FROM quotes WHERE request_id=?').get(request.id), 'A quote has already been sent for this request.',409);
          const expiry = date(input.expires,'Quote expiry'); requireValue(expiry <= event.date,'Quote expiry must be on or before the event date.');
          const quoteId = id(); db.prepare('INSERT INTO quotes(id,request_id,amount_cents,details,expires) VALUES(?,?,?,?,?)').run(quoteId,request.id,integer(input.amount_cents,'Quote amount',100,100000000),text(input.details,'Quote details',3000,10),expiry);
          return json(res,201,{ id:quoteId });
        }
        if ((match = path.match(/^\/api\/quotes\/([a-f0-9-]+)\/accept$/)) && req.method === 'POST') {
          const userId = requireUser(s,'planner'); return json(res,200,{ booking:acceptQuote(db,match[1],userId) });
        }
        if ((match = path.match(/^\/api\/quotes\/([a-f0-9-]+)\/withdraw$/)) && req.method === 'POST') {
          const userId = requireUser(s,'pro');
          const quote = db.prepare('SELECT q.* FROM quotes q JOIN requests r ON q.request_id=r.id WHERE q.id=? AND r.provider_id=?').get(match[1],userId);
          requireValue(quote,'Quote not found.',404); requireValue(quote.status === 'sent','Only an unaccepted quote can be withdrawn.',409);
          db.prepare("UPDATE quotes SET status='withdrawn' WHERE id=?").run(quote.id); return json(res,200,{ withdrawn:true });
        }
        if ((match = path.match(/^\/api\/bookings\/([a-f0-9-]+)\/(confirm|cancel|checkout)$/)) && req.method === 'POST') {
          const userId = requireUser(s), booking = db.prepare('SELECT * FROM bookings WHERE id=? AND (planner_id=? OR provider_id=?)').get(match[1],userId,userId);
          requireValue(booking,'Booking not found.',404);
          if (match[2] === 'checkout') {
            requireValue(booking.planner_id === userId,'Only the planner can start checkout.',403);
            requireValue(booking.status !== 'cancelled','This booking was cancelled.',409); checkoutUnavailable();
          }
          if (match[2] === 'confirm') {
            requireValue(booking.provider_id === userId,'Only the provider can confirm.',403);
            requireValue(booking.status === 'reserved','This booking cannot be confirmed.',409);
          } else requireValue(booking.status !== 'cancelled','This booking is already cancelled.',409);
          db.prepare('UPDATE bookings SET status=? WHERE id=?').run(match[2] === 'confirm' ? 'confirmed' : 'cancelled',booking.id);
          return json(res,200,{ updated:true });
        }
        if (req.method === 'GET' && path === '/api/account/export') {
          const userId = requireUser(s);
          const data = { user:publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(userId)),events:db.prepare('SELECT * FROM events WHERE owner_id=?').all(userId),tasks:db.prepare('SELECT t.* FROM tasks t JOIN events e ON e.id=t.event_id WHERE e.owner_id=?').all(userId),listings:db.prepare('SELECT * FROM listings WHERE owner_id=?').all(userId),messages:db.prepare('SELECT * FROM messages WHERE sender_id=?').all(userId),requests:db.prepare('SELECT * FROM requests WHERE planner_id=? OR provider_id=?').all(userId,userId),quotes:db.prepare('SELECT q.* FROM quotes q JOIN requests r ON r.id=q.request_id WHERE r.planner_id=? OR r.provider_id=?').all(userId,userId),bookings:db.prepare('SELECT * FROM bookings WHERE planner_id=? OR provider_id=?').all(userId,userId),saved:db.prepare('SELECT listing_id FROM saved WHERE user_id=?').all(userId),earlyList:db.prepare('SELECT email,role,created_at FROM waitlist WHERE email=?').all(s.email) };
          res.setHeader('Content-Disposition','attachment; filename="eventgumbo-account.json"'); return json(res,200,data);
        }
        if (req.method === 'DELETE' && path === '/api/account') {
          const userId = requireUser(s), input = await body(req), user = db.prepare('SELECT * FROM users WHERE id=?').get(userId);
          requireValue(await verifyPassword(input.password,user.password),'Password is incorrect.',401);
          requireValue(!db.prepare("SELECT id FROM bookings WHERE (planner_id=? OR provider_id=?) AND status!='cancelled'").get(userId,userId),'Cancel active bookings before deleting your account.',409);
          transaction(db,()=>{db.prepare('DELETE FROM waitlist WHERE email=?').run(user.email);db.prepare('DELETE FROM users WHERE id=?').run(userId);}); return json(res,200,{ deleted:true,csrf:newSession(res) });
        }
        throw new HttpError(404,'Page or action not found.');
      }
      requireValue(['GET','HEAD'].includes(req.method),'Method not allowed.',405);
      const routes = new Map([['/','index.html'],['/app','app.html'],['/app/','app.html'],['/privacy','privacy.html'],['/terms','terms.html'],['/styles.css','styles.css'],['/app.css','app.css'],['/script.js','script.js'],['/app.js','app.js'],['/favicon.svg','favicon.svg'],['/robots.txt','robots.txt'],['/assets/photos/rooftop-social.webp','assets/photos/rooftop-social.webp'],['/assets/photos/service-scenes.webp','assets/photos/service-scenes.webp']]);
      let file = routes.get(path);
      if (/^\/assets\/brand\/[a-z0-9-]+\.svg$/.test(path)) file = path.slice(1);
      requireValue(file,'Page not found.',404);
      const content = await readFile(join(root,file)).catch(() => { throw new HttpError(404,'Page not found.'); });
      const ext = file.split('.').pop(), mime = {html:'text/html',js:'text/javascript',css:'text/css',svg:'image/svg+xml',webp:'image/webp',txt:'text/plain'}[ext];
      res.writeHead(200,{'Content-Type':`${mime}; charset=utf-8`}); res.end(req.method === 'HEAD' ? undefined : content);
    } catch (error) {
      if (res.headersSent) return res.end();
      if (!(error instanceof HttpError)) console.error('Request failed:',error.name);
      json(res,error.status || 500,{ error:error instanceof HttpError ? error.message : 'Something went wrong. Please try again.' });
    }
  });
  server.requestTimeout = 15000; server.headersTimeout = 10000; server.maxHeadersCount = 50;
  return { server, db, close: () => new Promise(resolve => { server.close(() => { db.close(); resolve(); }); server.closeIdleConnections(); }) };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000), host = process.env.HOST || '127.0.0.1';
  const app = createApplication();
  app.server.listen(port,host,() => console.log(`Event Gumbo running at ${process.env.APP_ORIGIN || `http://${host}:${port}`}. Payments disconnected.`));
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,async () => { await app.close(); process.exit(0); });
}
