import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApplication } from '../server.js';

const directory = mkdtempSync(join(tmpdir(),'eventgumbo-test-'));
const origin = 'http://127.0.0.1:32000';
const app = createApplication({ directory, origin, seedDemo:true, authLimit:1000, rateLimit:10000 });
let base, planner, other, pro, otherPro;
const password = 'a synthetic test passphrase 42';
const future = days => new Date(Date.now()+86400000*days).toISOString().slice(0,10);
function client() {
  return { cookie:'', csrf:'', user:null, async request(path, method='GET', input, overrides={}) {
    const response = await fetch(base+path,{method,headers:{'Content-Type':'application/json',Origin:origin,Cookie:this.cookie,'X-CSRF-Token':this.csrf,...overrides},body:input===undefined?undefined:JSON.stringify(input)});
    const cookie=response.headers.get('set-cookie');if(cookie)this.cookie=cookie.split(';')[0];
    const result=await response.json().catch(()=>null);if(result?.csrf)this.csrf=result.csrf;if(result?.user)this.user=result.user;
    return {status:response.status,body:result,headers:response.headers};
  }};
}
async function account(name,role) {
  const c=client();assert.equal((await c.request('/api/session')).status,200);
  assert.equal((await c.request('/api/auth/register','POST',{name,email:name.toLowerCase().replaceAll(' ','')+'@example.test',password,role})).status,201);return c;
}
async function event(c=planner,day=30) { const r=await c.request('/api/events','POST',{title:'Synthetic courtyard dinner',city:'Miami, FL',date:future(day),guests:80,budget_cents:500000,notes:'Synthetic fixtures only'});assert.equal(r.status,201,JSON.stringify(r.body));return r.body.id; }
async function listing(c=pro) { const r=await c.request('/api/listings','POST',{title:'Synthetic Sound Collective',category:'Live music',city:'Miami, FL',description:'A synthetic service used only to verify the application journey.',price_cents:85000,unit:'event'});assert.equal(r.status,201,JSON.stringify(r.body));return r.body.id; }
async function requestFor(eventId,listingId,c=planner) { const r=await c.request('/api/requests','POST',{event_id:eventId,listing_id:listingId,message:'We would love a warm jazz set for dinner.'});assert.equal(r.status,201,JSON.stringify(r.body));return r.body.id; }
async function quote(requestId,c=pro,amount=85000) { const r=await c.request('/api/quotes','POST',{request_id:requestId,amount_cents:amount,details:'Three-piece ensemble, two sets, sound included. Synthetic terms.',expires:future(7)});assert.equal(r.status,201,JSON.stringify(r.body));return r.body.id; }
before(async()=>{
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));base=`http://127.0.0.1:${app.server.address().port}`;
  planner=await account('Planner A','planner');other=await account('Planner B','planner');pro=await account('Provider A','pro');otherPro=await account('Provider B','pro');
});
after(async()=>{await app.close();rmSync(directory,{recursive:true,force:true});});

test('discovery is public, samples are labeled, search is literal, sensitive fields are absent',async()=>{
  const c=client(),r=await c.request('/api/listings');assert.equal(r.status,200);assert.equal(r.body.listings.filter(l=>l.demo).length,8);assert.ok(r.body.listings.every(l=>!('password' in l)&&!('email' in l)));
  const search=await c.request('/api/listings?category=Photography&city=Miami');assert.equal(search.body.listings.length,1);
  const injection=await c.request('/api/listings?q='+encodeURIComponent("' OR 1=1 --"));assert.deepEqual(injection.body.listings,[]);
});
test('anonymous private requests, cross-origin writes and missing CSRF are denied',async()=>{
  const c=client();assert.equal((await c.request('/api/dashboard')).status,401);await c.request('/api/session');
  assert.equal((await c.request('/api/events','POST',{}, {'X-CSRF-Token':''})).status,403);
  assert.equal((await planner.request('/api/events','POST',{}, {Origin:'https://untrusted.example'})).status,403);
  assert.equal((await planner.request('/api/events','POST',{}, {Origin:''})).status,403);
  assert.equal((await planner.request('/api/events','POST',{}, {'X-CSRF-Token':'é'.repeat(64)})).status,403);
});
test('sessions use protected cookies and store only token hashes; passwords use salted scrypt records',async()=>{
  const c=client(),r=await c.request('/api/session');assert.match(r.headers.get('set-cookie'),/HttpOnly/);assert.match(r.headers.get('set-cookie'),/SameSite=Lax/);
  const raw=c.cookie.split('=')[1];assert.equal(app.db.prepare('SELECT hash FROM sessions WHERE hash=?').get(raw),undefined);
  const users=app.db.prepare('SELECT password FROM users').all();assert.ok(users.every(u=>u.password!==password&&/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(u.password)));assert.notEqual(users[0].password,users[1].password);
});
test('authentication rejects bad passwords, rotates sessions and revokes logout and expired sessions',async()=>{
  const c=client();await c.request('/api/session');const old=c.cookie;
  assert.equal((await c.request('/api/auth/login','POST',{email:'plannera@example.test',password:'incorrect'})).status,401);
  assert.equal((await c.request('/api/auth/login','POST',{email:'absent@example.test',password:'incorrect'})).status,401);
  assert.equal((await c.request('/api/auth/login','POST',{email:'plannera@example.test',password})).status,200);assert.notEqual(c.cookie,old);
  const stale=client();stale.cookie=old;assert.equal((await stale.request('/api/dashboard')).status,401);
  const signedIn=c.cookie;await c.request('/api/auth/logout','POST');stale.cookie=signedIn;assert.equal((await stale.request('/api/dashboard')).status,401);
  const exp=client();await exp.request('/api/session');await exp.request('/api/auth/login','POST',{email:'plannera@example.test',password});app.db.prepare('UPDATE sessions SET expires=0 WHERE user_id=?').run(planner.user.id);
  assert.equal((await exp.request('/api/dashboard')).status,401);
  await planner.request('/api/session');assert.equal((await planner.request('/api/auth/login','POST',{email:'plannera@example.test',password})).status,200);
});
test('planner/provider role boundaries are enforced server-side',async()=>{
  assert.equal((await pro.request('/api/events','POST',{})).status,403);assert.equal((await planner.request('/api/listings','POST',{})).status,403);assert.equal((await other.request('/api/quotes','POST',{})).status,403);
});
test('malformed dates, impossible dates, unsafe money and oversized text are rejected with validation responses',async()=>{
  const valid={title:'Validation test',city:'Miami',date:future(30),guests:80,budget_cents:500000,notes:''};
  for(const d of ['not-a-date','2027-13-40','2027-02-30','1900-01-01'])assert.equal((await planner.request('/api/events','POST',{...valid,date:d})).status,400,d);
  for(const value of [-1,1.25,'100',Number.MAX_SAFE_INTEGER])assert.equal((await planner.request('/api/events','POST',{...valid,budget_cents:value})).status,400);
  assert.equal((await planner.request('/api/events','POST',{...valid,title:'x'.repeat(121)})).status,400);
  assert.equal((await planner.request('/api/requests','POST',{})).status,400);
});
test('events and tasks persist and cannot be read or edited by another planner',async()=>{
  const eventId=await event();const a=await planner.request('/api/dashboard'),b=await other.request('/api/dashboard');assert.ok(a.body.events.some(ev=>ev.id===eventId));assert.ok(!b.body.events.some(ev=>ev.id===eventId));
  const task=a.body.tasks.find(t=>t.event_id===eventId);assert.equal((await other.request(`/api/tasks/${task.id}`,'PATCH',{done:true})).status,404);
  assert.equal((await planner.request(`/api/tasks/${task.id}`,'PATCH',{done:true})).status,200);assert.equal((await planner.request('/api/dashboard')).body.tasks.find(t=>t.id===task.id).done,1);
});
test('requests reject samples, foreign events and duplicates; only participants can message or quote',async()=>{
  const eventId=await event(),serviceId=await listing(),sample=app.db.prepare('SELECT id FROM listings WHERE demo=1').get().id;
  assert.equal((await planner.request('/api/requests','POST',{event_id:eventId,listing_id:sample,message:'Sample request content'})).status,409);
  assert.equal((await other.request('/api/requests','POST',{event_id:eventId,listing_id:serviceId,message:'Foreign event request'})).status,404);
  const requestId=await requestFor(eventId,serviceId);
  assert.equal((await planner.request('/api/requests','POST',{event_id:eventId,listing_id:serviceId,message:'Duplicate request attempt'})).status,409);
  for(const outsider of [other,otherPro]){
    assert.equal((await outsider.request(`/api/requests/${requestId}/messages`)).status,404);
    assert.equal((await outsider.request(`/api/requests/${requestId}/messages`,'POST',{body:'Unauthorized message'})).status,404);
    assert.ok(!(await outsider.request('/api/dashboard')).body.requests.some(r=>r.id===requestId));
  }
  assert.equal((await otherPro.request('/api/quotes','POST',{request_id:requestId,amount_cents:1,details:'A quote from the wrong provider',expires:future(7)})).status,404);
  const payload='<img src=x onerror=alert(1)> literal message';assert.equal((await pro.request(`/api/requests/${requestId}/messages`,'POST',{body:payload})).status,201);
  const messages=await planner.request(`/api/requests/${requestId}/messages`);assert.equal(messages.body.messages.length,2);assert.equal(messages.body.messages[1].body,payload);
  assert.equal((await pro.request(`/api/listings/${serviceId}`,'DELETE')).status,409);
});
test('quote acceptance is owner-only, idempotent under repeats, and conflicts preserve the other booking',async()=>{
  const eventA=await event(planner,45),eventB=await event(other,45),serviceId=await listing();
  const requestA=await requestFor(eventA,serviceId),requestB=await requestFor(eventB,serviceId,other),quoteA=await quote(requestA),quoteB=await quote(requestB);
  assert.equal((await other.request(`/api/quotes/${quoteA}/accept`,'POST')).status,404);
  assert.equal((await pro.request(`/api/quotes/${quoteA}/accept`,'POST')).status,403);
  const accepted=await Promise.all([planner.request(`/api/quotes/${quoteA}/accept`,'POST'),planner.request(`/api/quotes/${quoteA}/accept`,'POST')]);
  assert.ok(accepted.every(r=>r.status===200));assert.equal(accepted[0].body.booking.id,accepted[1].body.booking.id);
  const booking=accepted[0].body.booking;assert.equal(booking.amount_cents,85000);assert.equal(booking.payment_status,'unpaid');assert.equal(booking.status,'reserved');
  assert.equal((await other.request(`/api/quotes/${quoteB}/accept`,'POST')).status,409);
  assert.equal((await planner.request(`/api/bookings/${booking.id}/confirm`,'POST')).status,403);assert.equal((await otherPro.request(`/api/bookings/${booking.id}/confirm`,'POST')).status,404);
  assert.equal((await pro.request(`/api/bookings/${booking.id}/confirm`,'POST')).status,200);
  assert.equal((await planner.request(`/api/bookings/${booking.id}/checkout`,'POST',{amount_cents:1,payment_status:'paid'})).status,503);
  assert.equal((await other.request(`/api/bookings/${booking.id}/checkout`,'POST')).status,404);
  assert.equal(app.db.prepare('SELECT payment_status FROM bookings WHERE id=?').get(booking.id).payment_status,'unpaid');
  assert.equal((await planner.request(`/api/bookings/${booking.id}/cancel`,'POST')).status,200);
  assert.equal((await pro.request(`/api/bookings/${booking.id}/confirm`,'POST')).status,409);
  assert.equal((await other.request(`/api/quotes/${quoteB}/accept`,'POST')).status,200);
});
test('concurrent competing quotes reserve at most one provider date',async()=>{
  const serviceId=await listing(),eventA=await event(planner,70),eventB=await event(other,70);
  const quoteA=await quote(await requestFor(eventA,serviceId)),quoteB=await quote(await requestFor(eventB,serviceId,other));
  const results=await Promise.all([planner.request(`/api/quotes/${quoteA}/accept`,'POST'),other.request(`/api/quotes/${quoteB}/accept`,'POST')]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal(app.db.prepare("SELECT count(*) AS n FROM bookings WHERE provider_id=? AND date=? AND status!='cancelled'").get(pro.user.id,future(70)).n,1);
});
test('expired and withdrawn quotes cannot be accepted and duplicate quotes are rejected',async()=>{
  const serviceId=await listing(),eventId=await event(planner,90),requestId=await requestFor(eventId,serviceId),quoteId=await quote(requestId);
  assert.equal((await pro.request('/api/quotes','POST',{request_id:requestId,amount_cents:12000,details:'Duplicate quote',expires:future(7)})).status,409);
  assert.equal((await otherPro.request(`/api/quotes/${quoteId}/withdraw`,'POST')).status,404);
  app.db.prepare("UPDATE quotes SET expires='2000-01-01' WHERE id=?").run(quoteId);assert.equal((await planner.request(`/api/quotes/${quoteId}/accept`,'POST')).status,409);
  app.db.prepare('UPDATE quotes SET expires=? WHERE id=?').run(future(7),quoteId);assert.equal((await pro.request(`/api/quotes/${quoteId}/withdraw`,'POST')).status,200);assert.equal((await planner.request(`/api/quotes/${quoteId}/accept`,'POST')).status,409);
});
test('favorites are per account and account exports contain no password/session or foreign events',async()=>{
  const sample=app.db.prepare('SELECT id FROM listings WHERE demo=1').get().id;
  assert.equal((await planner.request(`/api/listings/${sample}/save`,'POST',{saved:true})).status,200);
  assert.ok((await planner.request('/api/listings')).body.saved.includes(sample));assert.ok(!(await other.request('/api/listings')).body.saved.includes(sample));
  const result=await planner.request('/api/account/export');assert.equal(result.status,200);assert.ok(result.body.events.every(ev=>ev.owner_id===planner.user.id));assert.ok(!JSON.stringify(result.body).includes('password'));assert.ok(!JSON.stringify(result.body).includes('csrf'));
});
test('password-confirmed deletion removes private records and revokes all sessions',async()=>{
  const c=await account('Delete Test','planner'),eventId=await event(c,100),oldCookie=c.cookie;
  assert.equal((await c.request('/api/waitlist','POST',{email:'deletetest@example.test',role:'planning'})).status,201);
  const exported=await c.request('/api/account/export');assert.equal(exported.body.earlyList.length,1);assert.equal(exported.body.tasks.length,5);
  assert.equal((await c.request('/api/account','DELETE',{password:'wrong'})).status,401);
  assert.equal((await c.request('/api/account','DELETE',{password})).status,200);
  assert.equal(app.db.prepare('SELECT id FROM events WHERE id=?').get(eventId),undefined);
  assert.equal(app.db.prepare('SELECT email FROM waitlist WHERE email=?').get('deletetest@example.test'),undefined);
  const stale=client();stale.cookie=oldCookie;assert.equal((await stale.request('/api/dashboard')).status,401);
});
test('source/config/database paths are never served; headers restrict scripts, framing and caching',async()=>{
  for(const path of ['/server.js','/package.json','/lib/store.js','/.git/config','/.env','/.blocpod/build-record.json','/.blocpod/runtime/eventgumbo.sqlite','/assets/brand/../../server.js','/assets/brand/%2e%2e/%2e%2e/server.js'])assert.equal((await fetch(base+path)).status,404,path);
  const response=await fetch(base+'/app');assert.equal(response.status,200);assert.match(response.headers.get('content-security-policy'),/script-src 'self'/);assert.ok(!response.headers.get('content-security-policy').includes('unsafe-inline'));assert.equal(response.headers.get('x-frame-options'),'DENY');assert.equal(response.headers.get('cache-control'),'public, max-age=0, must-revalidate');
  for(const path of ['/','/app','/privacy','/terms','/styles.css','/app.css','/app.js','/script.js','/favicon.svg'])assert.equal((await fetch(base+path)).status,200,path);
});
test('database survives reopening without reseeding or losing records',async()=>{
  const count=app.db.prepare('SELECT count(*) AS n FROM events').get().n;
  const second=createApplication({directory,origin,seedDemo:true});assert.equal(second.db.prepare('SELECT count(*) AS n FROM events').get().n,count);assert.equal(second.db.prepare('SELECT count(*) AS n FROM listings WHERE demo=1').get().n,8);second.db.close();
});
test('public assets compress, revalidate and invalidate without caching account data',async()=>{
  const plain=await fetch(base+'/app.js',{headers:{'Accept-Encoding':'identity'}});
  const source=await plain.text(), etag=plain.headers.get('etag');
  const zipped=await fetch(base+'/app.js',{headers:{'Accept-Encoding':'gzip'}});
  assert.equal(zipped.headers.get('content-encoding'),'gzip');
  assert.equal(await zipped.text(),source);
  assert.ok(Number(zipped.headers.get('content-length'))<Buffer.byteLength(source)/2);
  assert.equal(zipped.headers.get('vary'),'Accept-Encoding');
  const unchanged=await fetch(base+'/app.js',{headers:{'If-None-Match':etag}});
  assert.equal(unchanged.status,304);assert.equal(await unchanged.text(),'');
  const changed=await fetch(base+'/app.js',{headers:{'If-None-Match':'W/"old-version"'}});
  assert.equal(changed.status,200);assert.equal(await changed.text(),source);
  const disabled=await fetch(base+'/app.js',{headers:{'Accept-Encoding':'gzip;q=0'}});
  assert.equal(disabled.headers.get('content-encoding'),null);
  const head=await fetch(base+'/app.js',{method:'HEAD',headers:{'Accept-Encoding':'gzip'}});
  assert.equal(head.headers.get('content-length'),zipped.headers.get('content-length'));assert.equal(await head.text(),'');
  for(const path of ['/api/session','/api/listings','/api/dashboard']) {
    const response=await planner.request(path);
    assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(response.headers.get('etag'),null);
  }
  for(const [path,mime] of [['/assets/fonts/manrope-latin.woff','font/woff'],['/assets/photos/rooftop-social-small.webp','image/webp']]) {
    const response=await fetch(base+path);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),mime);
  }
  assert.equal((await fetch(base+'/assets/fonts/OFL.txt')).status,404);
});
test('production rejects an insecure origin before accepting customer data',()=>{
  assert.throws(()=>createApplication({directory,origin:'http://localhost:4000',production:true}),/HTTPS/);
});
test('oversized bodies, non-JSON content and malformed JSON are rejected before sensitive actions',async()=>{
  const headers={Origin:origin,Cookie:planner.cookie,'X-CSRF-Token':planner.csrf,'Content-Type':'application/json'};
  assert.equal((await fetch(base+'/api/events',{method:'POST',headers,body:'{bad json'})).status,400);
  assert.equal((await fetch(base+'/api/events',{method:'POST',headers:{...headers,'Content-Type':'text/plain'},body:'{}'})).status,415);
  assert.equal((await fetch(base+'/api/events',{method:'POST',headers,body:JSON.stringify({notes:'x'.repeat(17000)})})).status,413);
});
test('waitlist persists real submissions and ignores honeypot spam without exposing the list',async()=>{
  const c=client();await c.request('/api/session');
  assert.equal((await c.request('/api/waitlist','POST',{email:'waitlist-fixture@example.test',role:'planning'})).status,201);
  assert.ok(app.db.prepare('SELECT email FROM waitlist WHERE email=?').get('waitlist-fixture@example.test'));
  assert.equal((await c.request('/api/waitlist','POST',{email:'spam-fixture@example.test',role:'planning','bot-field':'filled'})).status,201);
  assert.equal(app.db.prepare('SELECT email FROM waitlist WHERE email=?').get('spam-fixture@example.test'),undefined);
  assert.equal((await c.request('/api/waitlist')).status,404);
});
test('active bookings prevent account deletion and preserve the other participant records',async()=>{
  assert.equal((await pro.request('/api/account','DELETE',{password})).status,409);
  assert.ok(app.db.prepare('SELECT id FROM users WHERE id=?').get(pro.user.id));
});
test('server request throttles return 429 instead of accepting unbounded anonymous traffic',async()=>{
  const small=createApplication({directory,origin,seedDemo:false,rateLimit:2});
  await new Promise(resolve=>small.server.listen(0,'127.0.0.1',resolve));const endpoint=`http://127.0.0.1:${small.server.address().port}/api/health`;
  try{assert.equal((await fetch(endpoint)).status,200);assert.equal((await fetch(endpoint)).status,200);assert.equal((await fetch(endpoint)).status,429);}finally{await small.close();}
});
