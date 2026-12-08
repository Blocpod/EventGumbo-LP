const main = document.getElementById('main');
const dialog = document.getElementById('dialog');
const content = document.getElementById('dialog-content');
const arrow = '<svg class="inline-arrow" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13 13 3M3 3h10v10"/></svg>';
const calendarIcon = '<svg class="inline-arrow" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="11" rx="2"/><path d="M5 1v4m6-4v4M2 7h12"/></svg>';
const icons = { 'Live music':'♫', DJs:'◉', Photography:'◎', Food:'◒', Drinks:'♧', Venues:'⌂', Lighting:'✷', Rentals:'▱' };
const artNames = { 'Live music':'music', DJs:'dj', Photography:'photo', Food:'food', Drinks:'drinks', Venues:'venue', Lighting:'lighting', Rentals:'rentals' };
const state = { user:null, csrf:'', listings:[], saved:[], data:null, categories:[], view:'explore', category:'', onlySaved:false, q:'', city:'', max:'', sort:'recommended' };
const e = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = cents => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:cents % 100 ? 2 : 0}).format(cents / 100);
const niceDate = value => new Date(value + 'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
const today = () => new Date().toISOString().slice(0,10);
const nextDate = days => new Date(Date.now() + days * 86400000).toISOString().slice(0,10);
const amount = value => {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) throw new Error('Enter a price with up to two decimal places.');
  const [dollars,cents=''] = value.split('.'); return Number(dollars) * 100 + Number(cents.padEnd(2,'0'));
};
let notificationTimer, refreshId = 0, sessionReady = Promise.resolve();
state.loadingListings = true;
function notify(message) { const n = document.getElementById('notification'); n.textContent = message; n.classList.add('show'); clearTimeout(notificationTimer); notificationTimer = setTimeout(() => n.classList.remove('show'),5500); }
async function api(path, options = {}) {
  if (options.method && !['GET','HEAD'].includes(options.method)) await sessionReady;
  const response = await fetch(path,{ credentials:'same-origin',...options,headers:{ 'Content-Type':'application/json','X-CSRF-Token':state.csrf,...options.headers },body:options.body ? JSON.stringify(options.body) : undefined });
  const data = await response.json().catch(() => ({error:'The server returned an unexpected response.'}));
  if (!response.ok) throw new Error(data.error || 'Unable to complete this action.');
  return data;
}
function modal(html) { content.innerHTML = html; if (!dialog.open) dialog.showModal(); dialog.scrollTop = 0; }
function closeModal() { dialog.close(); }
function formModal(title, intro, fields, label, handler, extra = '') {
  modal(`<h2 id="dialog-title">${e(title)}</h2><p>${e(intro)}</p><form id="action-form"><div class="form-grid">${fields}</div><p class="form-error" role="alert"></p><div class="form-actions"><button class="btn" type="submit">${e(label)}</button>${extra}</div></form>`);
  const form = content.querySelector('form');
  form.addEventListener('submit',async event => {
    event.preventDefault(); if (!form.reportValidity()) return;
    const button = form.querySelector('[type=submit]'), original = button.textContent;
    const error = form.querySelector('.form-error'); error.textContent = ''; button.disabled = true; button.textContent = 'Working…';
    try { await handler(Object.fromEntries(new FormData(form))); }
    catch (err) { error.textContent = err.message; error.setAttribute('tabindex','-1'); error.focus(); }
    finally { button.disabled = false; button.textContent = original; }
  });
}
function field(label,name,type='text',value='',attributes='') {
  return `<label class="form-field ${type === 'textarea' ? 'full' : ''}">${e(label)}${type === 'textarea' ? `<textarea name="${e(name)}" ${attributes}>${e(value)}</textarea>` : `<input name="${e(name)}" type="${type}" value="${e(value)}" ${attributes}>`}</label>`;
}
function select(label,name,options,value='') { return `<label class="form-field">${e(label)}<select name="${e(name)}" aria-label="${e(label)}">${options.map(([v,t])=>`<option value="${e(v)}" ${v===value?'selected':''}>${e(t)}</option>`).join('')}</select></label>`; }
function art(category) {
  const scenes = {'Live music':'music',DJs:'music',Photography:'photo',Food:'food',Drinks:'food',Venues:'venue',Lighting:'venue',Rentals:'venue'};
  return `<span class="photo-scene photo-${scenes[category] || 'venue'}" role="img" aria-label="Illustrative ${e(category.toLowerCase())} scene; not a photo supplied by this provider"></span>`;
}
const searchIcon = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>';
const locationIcon = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
function categoryTiles() {
  return [['Live music','Live music','Find DJs, bands and live performers for any kind of event.'],['Venues','Venues','Discover the perfect space, from rooftops to private halls.'],['Photography','Photography','Find your photographer. Keep the moments that matter.'],['Food & drinks','Food','Bring everyone together over great food and drinks.']].map(([label,category,description])=>`<button class="discovery-tile" data-action="category" data-category="${e(label==='Food & drinks'?label:category)}" aria-pressed="${state.category===label}"><span class="tile-image">${art(category)}<span class="tile-open" aria-hidden="true">${arrow}</span></span><span class="tile-content"><strong>${e(label)}</strong><small>${e(description)}</small></span></button>`).join('');
}

function navigation() {
  const nav = [['explore','Explore','◎'],['events',state.user?.role==='pro'?'My services':'My events','▱'],['inbox','Inbox',arrow],['bookings','Bookings',calendarIcon]];
  document.getElementById('navigation').innerHTML = nav.map(([view,label,icon])=>`<a class="nav-item ${state.view===view?'active':''}" href="/app?view=${view}" data-view="${view}" ${state.view===view?'aria-current="page"':''}><span class="nav-icon" aria-hidden="true">${icon}</span>${label}</a>`).join('');
  document.getElementById('account-actions').classList.toggle('signed-in', Boolean(state.user));
  const planAction = state.user?.role==='pro' ? 'new-listing' : 'new-event';
  const planLabel = state.user?.role==='pro' ? 'Add a service' : 'Plan an event';
  document.getElementById('account-actions').innerHTML = `${state.user?`<button class="text-button signout-link" data-action="logout">Sign out</button><button class="avatar" data-action="account" aria-label="Account settings for ${e(state.user.name)}">${e(state.user.name.split(' ').map(v=>v[0]).slice(0,2).join('').toUpperCase())}</button>`:'<button class="text-button signin-link" data-action="login">Sign in</button>'}<button class="btn plan-cta" data-action="${planAction}" aria-label="${planLabel}"><span class="join-full">${planLabel}</span><span class="join-short" aria-hidden="true">${state.user?.role==='pro'?'Add service':'Plan event'}</span></button>`;
}
function navigate(view) { state.view = ['explore','events','inbox','bookings'].includes(view) ? view : 'explore'; history.pushState({},'',`/app?view=${state.view}`); refresh(); window.scrollTo({top:0,behavior:'auto'}); }
async function refresh(preloadedListings = null) {
  const current = ++refreshId;
  navigation();
  main.classList.toggle('discovery-main', state.view === 'explore');
  try {
    if (state.view === 'explore') {
      const data = await (preloadedListings || api('/api/listings')); if (current !== refreshId) return;
      const keepInitialControls = state.loadingListings && main.querySelector('#search-form');
      state.loadingListings = false;
      state.listings = data.listings; state.saved = data.saved; state.categories = data.categories;
      if (keepInitialControls) renderResults(); else renderExplore();
    } else if (!state.user) renderAuthWall();
    else { const data = await api('/api/dashboard'); if (current !== refreshId) return; state.data = data; renderWorkspace(); }
    document.title = `${{explore:'Find your people',events:state.user?.role==='pro'?'Your services':'Your events',inbox:'Your conversations',bookings:'Your bookings'}[state.view]} | Event Gumbo`;
  } catch (error) { main.innerHTML = `<div class="empty-state"><h1>Let’s try that again.</h1><p role="alert">${e(error.message)}</p><button class="btn" data-action="refresh">Retry</button></div>`; }
}
function renderExplore() {
  main.innerHTML = `<section class="discovery-hero"><img class="hero-photo" src="/assets/photos/rooftop-social.webp" alt="" srcset="/assets/photos/rooftop-social-small.webp 800w, /assets/photos/rooftop-social.webp 1400w" sizes="100vw" width="1400" height="788" fetchpriority="high"><div class="hero-wash" aria-hidden="true"></div><div class="hero-inner"><div class="hero-copy"><h1>Your people.<br>Your kind of party.</h1><p class="hero-note">Discover venues and event pros.<br>Bring your perfect team together.</p><p class="hero-detail">From the first idea to the final detail. All in one place.</p></div><form class="search-bar hero-search" id="search-form" role="search"><label class="query-search"><span class="search-icon">${searchIcon}</span><span class="search-field"><span>What do you need?</span><input name="q" aria-label="Search services" placeholder="Music, food, photography…" value="${e(state.q)}" maxlength="100"></span></label><label class="city-search"><span class="search-icon">${locationIcon}</span><span class="search-field"><span>Where is your event?</span><input name="city" aria-label="Search city" placeholder="City or area" value="${e(state.city)}" maxlength="100"></span></label><button class="btn search-submit" type="submit">Find services</button></form></div></section>
    <section class="discovery-content" aria-label="Discover event services"><div class="section-topline"><h2>Bring your event to life.</h2><button class="text-button" data-action="all-services">View all services</button></div><div class="discovery-tiles">${categoryTiles()}</div><section class="providers-section" id="provider-section" aria-label="Service providers"><div class="results-heading"><div><p class="eyebrow">THE PEOPLE WHO MAKE IT HAPPEN</p><h2>${state.onlySaved?'Your shortlist':'Build your event team.'}</h2><p class="subtle" id="result-count" aria-live="polite"></p></div><div class="results-controls"><button class="text-button" data-action="saved" aria-pressed="${state.onlySaved}">${state.onlySaved?'See all services':'Your shortlist'}</button><select id="max-price" name="max" form="search-form" aria-label="Maximum starting price"><option value="">Any starting price</option>${[50000,100000,200000].map(v=>`<option value="${v}" ${String(v)===state.max?'selected':''}>Up to ${money(v)}</option>`).join('')}</select><select id="sort" aria-label="Sort services"><option value="recommended" ${state.sort==='recommended'?'selected':''}>Newest providers</option><option value="low" ${state.sort==='low'?'selected':''}>Starting price: low</option><option value="high" ${state.sort==='high'?'selected':''}>Starting price: high</option></select></div></div><div class="categories" aria-label="Filter service category">${['',...state.categories].map(c=>`<button class="category" data-action="category" data-category="${e(c)}" aria-pressed="${state.category===c}">${e(c || 'All services')}</button>`).join('')}</div><div id="service-results"></div></section>
    <aside class="sample-note"><p>Sample profiles are fictional examples and cannot receive requests. Photos illustrate service categories. Registered providers can publish services and receive in-app requests.</p><button class="text-button" data-action="become-pro">Bring your business</button></aside></section>`;
  document.getElementById('search-form').addEventListener('submit',event => {
    event.preventDefault(); const values = Object.fromEntries(new FormData(event.target)); Object.assign(state,{q:values.q,city:values.city,max:values.max || ''}); renderResults(); scrollToProviders();
  });
  document.getElementById('sort').addEventListener('change',event => { state.sort=event.target.value;renderResults(); });
  document.getElementById('max-price').addEventListener('change',event => { state.max=event.target.value;renderResults(); });
  renderResults();
}
function scrollToProviders() {
  document.getElementById('provider-section')?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
}
function renderResults() {
  if (state.loadingListings) {
    document.getElementById('result-count').textContent = 'Loading services…';
    document.getElementById('service-results').innerHTML = '<div class="loading-state" role="status">Finding your event team…</div>';
    return;
  }
  let listings = state.listings.filter(l => (!state.category || l.category===state.category || (state.category==='Food & drinks' && ['Food','Drinks'].includes(l.category))) && (!state.onlySaved || state.saved.includes(l.id)) && (!state.q || `${l.title} ${l.description} ${l.category}`.toLowerCase().includes(state.q.toLowerCase())) && (!state.city || l.city.toLowerCase().includes(state.city.toLowerCase())) && (!state.max || l.price_cents<=Number(state.max)));
  if (state.sort!=='recommended') listings.sort((a,b)=>state.sort==='low'?a.price_cents-b.price_cents:b.price_cents-a.price_cents);
  document.getElementById('result-count').textContent = `${listings.length} service${listings.length===1?'':'s'}${state.category?` · ${state.category}`:''} · Prices are starting estimates`;
  document.getElementById('service-results').innerHTML = listings.length ? `<div class="cards-grid">${listings.map(card).join('')}</div>` : `<div class="empty-state"><span class="empty-icon" aria-hidden="true">✷</span><h2>${state.onlySaved?'Your mix is still taking shape.':'A fresh mix is out there.'}</h2><p>${state.onlySaved?'Save the services you love with the heart on each card. They will be here when you are ready.':'Try another city or category, or clear your filters to see the whole mix.'}</p><button class="btn" data-action="clear-filters">Explore the whole mix</button></div>`;
}
function card(l) { return `<article class="service-card"><div class="card-image"><button class="detail-trigger" data-action="detail" data-id="${e(l.id)}" aria-label="View ${e(l.title)}"><span class="service-art art-${artNames[l.category]}">${art(l.category)}</span></button><span class="sample-tag">${l.demo?'Sample profile':'Independent provider'}</span><button class="save" data-action="save" data-id="${e(l.id)}" aria-pressed="${state.saved.includes(l.id)}" aria-label="Save ${e(l.title)}">${state.saved.includes(l.id)?'♥':'♡'}</button></div><div class="card-meta"><span>${e(l.category)}</span><span>${e(l.city)}</span></div><button class="card-title" data-action="detail" data-id="${e(l.id)}">${e(l.title)}</button><p>${e(l.description)}</p><div class="price-row"><span>From <strong>${money(l.price_cents)}</strong> / ${e(l.unit)}</span><button class="card-arrow" data-action="detail" data-id="${e(l.id)}" aria-label="View details for ${e(l.title)}">View service</button></div></article>`; }
function renderAuthWall() { main.innerHTML = `<section class="empty-state auth-wall"><p class="eyebrow">YOUR EVENT, ALL TOGETHER</p><h1>A little less chaos.<br>A lot more good times.</h1><p>Create an account to keep your events, conversations, quotes, and bookings in one place. Browsing is always open.</p><button class="btn" data-action="register">Make yourself at home ${arrow}</button><button class="btn secondary" data-action="login">Sign in</button></section>`; }
function renderWorkspace() {
  if (state.view==='events') return state.user.role==='pro'?renderPro():renderEvents();
  if (state.view==='inbox') return renderInbox();
  renderBookings();
}
function heading(eyebrow,title,subtitle,action='') { return `<header class="page-heading"><div><p class="eyebrow">${e(eyebrow)}</p><h1>${e(title)}</h1><p>${e(subtitle)}</p></div>${action}</header>`; }
function renderEvents() {
  const {events,tasks,bookings}=state.data;
  const allocation=bookings.filter(b=>b.status!=='cancelled').reduce((sum,b)=>sum+b.amount_cents,0);
  main.innerHTML = heading('MAKE ROOM FOR THE GOOD STUFF',`Your events, ${state.user.name.split(' ')[0]}.`,'A home for every plan, every person, and every little detail.','<button class="btn" data-action="new-event">+ Plan something good</button>')+
    `<div class="stat-strip"><div class="stat"><strong>${events.length}</strong><span>Events in the mix</span></div><div class="stat"><strong>${bookings.filter(b=>b.status!=='cancelled').length}</strong><span>Services reserved or confirmed</span></div><div class="stat"><strong>${money(allocation)}</strong><span>Booked value · not payments</span></div></div>`+
    (events.length ? `<div class="workspace-grid"><section>${events.map(ev=>{
      const spent=bookings.filter(b=>b.event_id===ev.id&&b.status!=='cancelled').reduce((sum,b)=>sum+b.amount_cents,0);
      return `<article class="panel"><div class="panel-heading"><div><div class="event-date">${niceDate(ev.date)}</div><h3>${e(ev.title)}</h3></div><button class="btn secondary small" data-action="browse-for-event" data-id="${e(ev.id)}">Find your people ${arrow}</button></div><div class="event-meta"><span>⌂ ${e(ev.city)}</span><span>◎ ${ev.guests} guests</span><span>Budget ${money(ev.budget_cents)}</span></div>${ev.notes?`<p class="detail-copy subtle">${e(ev.notes)}</p>`:''}<div class="budget-track"><progress aria-label="Booked value against budget" value="${spent}" max="${Math.max(ev.budget_cents,spent,1)}"></progress></div><div class="budget-caption"><span>${money(spent)} committed</span><span>${spent>ev.budget_cents?`${money(spent-ev.budget_cents)} over budget`:`${money(ev.budget_cents-spent)} left to plan`}</span></div><ul class="checklist">${tasks.filter(t=>t.event_id===ev.id).map(t=>`<li><label><input type="checkbox" data-task="${e(t.id)}" ${t.done?'checked':''}><span>${e(t.title)}</span></label></li>`).join('')}</ul></article>`;
    }).join('')}</section><aside class="workspace-aside"><div class="panel editorial-panel"><span class="big-spark" aria-hidden="true">✷</span><h2>Start with the feeling.</h2><p>A long table. A favorite song. Everybody you love in one place. Build your mix around what matters to you.</p><a class="text-button" href="/app" data-view="explore">Meet your next great team ${arrow}</a></div><div class="panel"><h3>One clear next step.</h3><p class="subtle">Browse services, request a quote, talk through the details, then reserve your date. Your provider confirms the booking. Payments remain separate until checkout is connected.</p></div></aside></div>` : empty('Your next good thing starts here.','A birthday, a launch, a just-because dinner. Tell us what you have in mind and keep the whole plan together.','Plan your first event','new-event'));
}
function renderPro() {
  const {listings,requests,bookings}=state.data;
  main.innerHTML = heading('YOU MAKE THE GOOD TIMES HAPPEN','Your business, in the mix.','Publish your service, meet event planners, and turn good conversations into great events.','<button class="btn" data-action="new-listing">+ Add a service</button>')+`<div class="stat-strip"><div class="stat"><strong>${listings.length}</strong><span>Published services</span></div><div class="stat"><strong>${requests.length}</strong><span>Event requests</span></div><div class="stat"><strong>${bookings.filter(b=>b.status!=='cancelled').length}</strong><span>Bookings in your calendar</span></div></div>`+
    (listings.length?`<div class="request-list">${listings.map(l=>`<article class="request-card"><div><span class="badge green">${e(l.category)}</span><h3>${e(l.title)}</h3><p>${e(l.city)} · From ${money(l.price_cents)} / ${e(l.unit)}</p><p>${e(l.description)}</p></div><div class="request-actions"><button class="btn secondary small" data-action="delete-listing" data-id="${e(l.id)}">Remove service</button><a class="btn small" href="/app?view=inbox" data-view="inbox">See requests ${arrow}</a></div></article>`).join('')}</div>`:empty('You bring something good.','Your next great client is looking for exactly what you do. Put your service in the mix with clear details and a starting price.','Publish your first service','new-listing'));
}
function empty(title,description,label,action) { return `<section class="empty-state"><span class="empty-icon" aria-hidden="true">✷</span><h2>${e(title)}</h2><p>${e(description)}</p><button class="btn" data-action="${e(action)}">${e(label)} ${arrow}</button></section>`; }
function renderInbox() {
  const {requests,quotes}=state.data;
  main.innerHTML = heading('GET THE DETAILS RIGHT','Good conversations start here.','Request details, compare quotes, and keep the conversation connected to the event.')+
    (requests.length?`<div class="request-list">${requests.map(r=>{ const q=quotes.find(q=>q.request_id===r.id);return `<article class="request-card"><div><span class="badge ${q?'green':''}">${q?e(q.status==='sent'?'Quote received':q.status):'Awaiting quote'}</span><h3>${e(r.service_title)}</h3><p>${e(r.event_title)} · ${niceDate(r.date)} · ${r.guests} guests · ${e(r.city)}</p><p>${state.user.role==='pro'?`Planner: ${e(r.planner_name)} · Budget: ${money(r.budget_cents)}`:`Provider: ${e(r.provider_name)}`}</p></div><div class="request-actions">${q?`<button class="btn secondary small" data-action="view-quote" data-id="${e(q.id)}">${money(q.amount_cents)} · View quote</button>`:state.user.role==='pro'?`<button class="btn small" data-action="new-quote" data-id="${e(r.id)}">Send a quote ${arrow}</button>`:''}<button class="btn secondary small" data-action="messages" data-id="${e(r.id)}">Conversation ${arrow}</button></div></article>`;}).join('')}</div>`:empty('All quiet, for now.',state.user.role==='pro'?'Publish a service to receive event requests. Your conversations with planners will appear here.':'Find a service you love and send your event details. The provider can reply here and send a quote.',state.user.role==='pro'?'Add a service':'Explore services',state.user.role==='pro'?'new-listing':'explore'));
}
function renderBookings() {
  const {bookings}=state.data;
  main.innerHTML=heading('THE PLAN IS COMING TOGETHER','Dates worth looking forward to.','Track reservations and provider confirmations. A confirmed booking does not mean a payment has been made.')+
    (bookings.length?`<div class="booking-grid">${bookings.map(b=>`<article class="booking-card"><div class="panel-heading"><span class="badge ${b.status==='confirmed'?'green':b.status==='cancelled'?'red':'yellow'}">${e(b.status==='reserved'?'Awaiting provider confirmation':b.status)}</span><span class="mono">${niceDate(b.date)}</span></div><h3>${e(b.service_title)}</h3><p class="subtle">${e(b.event_title)} · ${e(b.category)}</p><p class="booking-amount">${money(b.amount_cents)}</p><p class="booking-note">${b.payment_status==='unpaid'?'Unpaid · Online payments are not connected':e(b.payment_status)}</p><div class="request-actions">${b.status!=='cancelled'?`${state.user.role==='pro'&&b.status==='reserved'?`<button class="btn small" data-action="confirm-booking" data-id="${e(b.id)}">Confirm booking</button>`:''}${state.user.role==='planner'?`<button class="btn secondary small" data-action="checkout" data-id="${e(b.id)}">Payment details ${arrow}</button>`:''}<button class="text-button" data-action="cancel-booking" data-id="${e(b.id)}">Cancel booking</button>`:'<span class="subtle">This date has been released. No payment was taken.</span>'}</div></article>`).join('')}</div>`:empty('Your calendar has room for something good.','An accepted quote becomes a reservation. Your provider then confirms the booking, and you can keep track of it here.','See your conversations','inbox'));
}
function auth(register=false, role='planner') {
  const fields = `${register?field('Your name','name','text','', 'required minlength="2" maxlength="80" autocomplete="name"'):''}${field('Email address','email','email','','required maxlength="254" autocomplete="email"')}${field('Password','password','password','',`required ${register?'minlength="15"':''} maxlength="128" autocomplete="${register?'new-password':'current-password'}"`)}${register?select('I am here to…','role',[['planner','Plan an event'],['pro','Offer event services']],role):''}`;
  formModal(register?'Good people belong here.':'Welcome back.',register?'Create an account to plan an event or publish your services. Use a password with at least 15 characters.':'Sign in to pick up where the good things left off.',fields,register?'Create my account':'Sign in',async input=>{
    const result=await api(register?'/api/auth/register':'/api/auth/login',{method:'POST',body:input});state.user=result.user;state.csrf=result.csrf;closeModal();navigate('events');notify(register?'You’re in. Let’s make something good.':'Welcome back.');if(state.draftTitle&&state.user.role==='planner')newEvent();
  },`<button class="text-button" type="button" data-action="${register?'login':'register'}">${register?'Already have an account? Sign in':'New here? Join the mix'}</button>`);
}
async function ensureData() { state.data=await api('/api/dashboard'); return state.data; }
async function newEvent() {
  if (!state.user) return auth(true);
  if (state.user.role!=='planner') return notify('Use a planner account to create an event. Your professional account manages services.');
  formModal('What are we celebrating?','Start with the basics. You can organize your checklist and request services from your event workspace.',
    field('Event name','title','text',state.draftTitle || '', 'required minlength="2" maxlength="120" placeholder="A rooftop birthday for 80"')+field('City or area','city','text',state.city,'required minlength="2" maxlength="100" placeholder="Miami, FL"')+field('Event date','date','date',nextDate(30),`required min="${today()}"`)+field('Guests','guests','number','80','required min="1" max="100000" step="1"')+field('Total budget (USD)','budget','number','','required min="1" max="1000000" step="0.01" placeholder="5000"')+field('A little about the feeling','notes','textarea','','maxlength="2000" placeholder="Good food, warm light, and music everyone knows…"'),
    'Create my event',async input=>{ await api('/api/events',{method:'POST',body:{...input,guests:Number(input.guests),budget_cents:amount(input.budget)}});state.draftTitle='';closeModal();navigate('events');notify('Your event has a home. Let’s build your mix.'); });
}
function newListing() {
  if (!state.user) return auth(true,'pro');
  if (state.user.role!=='pro') return notify('Publish services with a professional account.');
  formModal('Bring your good thing.','Tell planners what you offer. Your profile is public, and quotes stay private between you and the planner.',
    field('Business or service name','title','text','','required minlength="2" maxlength="100"')+select('Your specialty','category',Object.keys(icons).map(c=>[c,c]))+field('City or service area','city','text','','required minlength="2" maxlength="100" placeholder="Miami, FL"')+field('Starting price (USD)','price','number','','required min="1" max="1000000" step="0.01"')+select('Price is per…','unit',[['event','Event'],['guest','Guest'],['hour','Hour'],['day','Day']])+field('What makes your service yours?','description','textarea','','required minlength="30" maxlength="2000"'),
    'Publish my service',async input=>{ await api('/api/listings',{method:'POST',body:{...input,price_cents:amount(input.price)}});closeModal();navigate('events');notify('Your service is in the mix.'); });
}
function details(listingId) {
  const l=state.listings.find(l=>l.id===listingId);if (!l) return;
  modal(`<p class="eyebrow">${e(l.category)} · ${e(l.city)}</p><h2 id="dialog-title">${e(l.title)}</h2><div class="detail-art">${art(l.category)}</div><p class="detail-copy">${e(l.description)}</p><p class="detail-price">From ${money(l.price_cents)} <small>/ ${e(l.unit)}</small></p><p>${l.demo?'Fictional sample profile. This service is here to demonstrate the marketplace and cannot receive requests.':`Offered by ${e(l.provider_name)}. Starting prices are estimates. Request a quote to agree on scope, availability, and the final amount.`}</p>${l.demo?'<div class="notice">Sample profile · No real availability, reviews, or booking guarantee is claimed.</div>':`<button class="btn" data-action="request" data-id="${e(l.id)}">Request a quote ${arrow}</button>`}`);
}
async function requestQuote(listingId) {
  if (!state.user) return auth(true);
  if (state.user.role!=='planner') return notify('Use a planner account to request a service.');
  const {events}=await ensureData();
  const future=events.filter(ev=>ev.date>=today());
  if (!future.length) return newEvent();
  const listing=state.listings.find(l=>l.id===listingId);
  formModal(`Meet ${listing?.title || 'your next provider'}.`,'Your provider receives your event name, date, area, guest count, budget, and this message. Your email is not shared.',
    select('Choose your event','event_id',future.map(ev=>[ev.id,`${ev.title} · ${niceDate(ev.date)}`]))+field('What should they know?','message','textarea','','required minlength="10" maxlength="2000" placeholder="Tell them about your plans and what you are looking for…"'),
    'Send my request',async input=>{await api('/api/requests',{method:'POST',body:{...input,listing_id:listingId}});closeModal();navigate('inbox');notify('Request sent. You can keep the conversation going here.');});
}
function quoteForm(requestId) {
  const request=state.data.requests.find(r=>r.id===requestId);
  if (!request) return;
  formModal('A clear quote. A good start.',`${request.event_title} · ${niceDate(request.date)} · ${request.guests} guests. Include the agreed scope and any cancellation terms.`,
    field('Total quote (USD)','amount','number','','required min="1" max="1000000" step="0.01"')+field('Valid through','expires','date',request.date<nextDate(7)?request.date:nextDate(7),`required min="${today()}" max="${e(request.date)}"`)+field('Included services and terms','details','textarea','','required minlength="10" maxlength="3000"'),
    'Send this quote',async input=>{await api('/api/quotes',{method:'POST',body:{...input,request_id:requestId,amount_cents:amount(input.amount)}});closeModal();await refresh();notify('Quote sent. The planner can review and reserve it.');});
}
function showQuote(quoteId) {
  const quote=state.data.quotes.find(q=>q.id===quoteId);if (!quote) return;
  const request=state.data.requests.find(r=>r.id===quote.request_id),available=quote.status==='sent'&&quote.expires>=today();
  modal(`<p class="eyebrow">THE DETAILS, AGREED UP FRONT</p><h2 id="dialog-title">${e(request.service_title)}</h2><p>${e(request.event_title)} · ${niceDate(request.date)}</p><div class="quote-summary"><span class="badge ${available?'green':''}">${quote.status==='sent'&&!available?'Expired':e(quote.status)}</span><p><strong>${money(quote.amount_cents)}</strong> total · USD</p><p class="detail-copy">${e(quote.details)}</p><p>Valid through ${niceDate(quote.expires)}.</p></div><div class="notice">Accepting reserves the date, subject to provider confirmation. No payment will be taken. Online checkout is not connected.</div><div class="inline-actions">${available?state.user.role==='planner'?`<button class="btn" data-action="accept-quote" data-id="${e(quote.id)}">Accept quote & reserve date</button>`:`<button class="btn secondary" data-action="withdraw-quote" data-id="${e(quote.id)}">Withdraw quote</button>`:''}<button class="text-button" data-action="messages" data-id="${e(request.id)}">Ask a question ${arrow}</button></div>`);
}
async function messages(requestId) {
  const request=state.data.requests.find(r=>r.id===requestId);if (!request) return;
  const result=await api(`/api/requests/${requestId}/messages`);
  modal(`<h2 id="dialog-title">${e(request.service_title)}</h2><p>${e(request.event_title)} · ${niceDate(request.date)} <button class="text-button" data-action="messages" data-id="${e(requestId)}">Refresh messages</button></p><div class="message-list" aria-label="Conversation">${result.messages.map(m=>`<div class="message ${m.sender_id===state.user.id?'own':''}"><small>${e(m.sender_name)} · ${e(new Date(m.created_at.replace(' ','T')+'Z').toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}))}</small><p>${e(m.body)}</p></div>`).join('')}</div><form id="message-form"><label class="form-field">Your message<textarea name="body" required maxlength="2000" placeholder="A little clarity goes a long way…"></textarea></label><p class="form-error" role="alert"></p><div class="form-actions"><span class="subtle">Private to this event conversation.</span><button type="submit" class="btn">Send message ${arrow}</button></div></form>`);
  const list=content.querySelector('.message-list');list.scrollTop=list.scrollHeight;
  content.querySelector('form').addEventListener('submit',async event=>{event.preventDefault();const f=event.target,b=f.querySelector('button');b.disabled=true;try{await api(`/api/requests/${requestId}/messages`,{method:'POST',body:{body:f.elements.body.value}});await messages(requestId);content.querySelector('textarea').focus();}catch(err){f.querySelector('.form-error').textContent=err.message;b.disabled=false;}});
}
function checkout(bookingId) {
  const b=state.data.bookings.find(b=>b.id===bookingId);if (!b) return;
  modal(`<p class="eyebrow">YOUR BOOKING DETAILS</p><h2 id="dialog-title">A clear plan.<br>No surprise charges.</h2><div class="quote-summary"><h3>${e(b.service_title)}</h3><p>${e(b.event_title)} · ${niceDate(b.date)}</p><strong>${money(b.amount_cents)}</strong><p>Total quoted · USD · Unpaid</p></div><div class="notice">Online payments are not connected yet. Your reservation is saved, and no payment has been taken. Confirm any payment arrangements directly with your provider.</div><button class="btn" disabled>Payments not connected</button><p class="subtle">Booking confirmation and payment status are tracked separately.</p>`);
}
function account() {
  if (!state.user) return auth();
  modal(`<p class="eyebrow">YOUR CORNER OF THE MIX</p><h2 id="dialog-title">${e(state.user.name)}</h2><p>${e(state.user.email)} · ${state.user.role==='pro'?'Event professional':'Event planner'}</p><div class="panel"><h3>Your information.</h3><p>Download your account information or delete your account. Active bookings must be cancelled before deletion.</p><div class="inline-actions"><a class="btn secondary small" href="/api/account/export" download>Download my data</a><button class="text-button" data-action="delete-account">Delete account</button></div></div><p class="subtle">Conversations stay in the app. Email notifications and password recovery are not available in this local release.</p>`);
}
function confirmAction(title,description,label,callback) { formModal(title,description,'',label,async()=>{await callback();closeModal();await refresh();}); }
document.addEventListener('click',async event=>{
  const link=event.target.closest('[data-view]');if(link){event.preventDefault();navigate(link.dataset.view);return;}
  const button=event.target.closest('[data-action]');if(!button)return;
  const {action,id:targetId}=button.dataset;
  try {
    if(action==='login')return auth();if(action==='register')return auth(true);if(action==='account')return account();
    if(action==='refresh')return refresh();if(['explore','events','inbox','bookings'].includes(action)){closeModal();return navigate(action);}
    if(action==='logout'){const result=await api('/api/auth/logout',{method:'POST'});state.user=null;state.csrf=result.csrf;state.data=null;closeModal();navigate('explore');return notify('Signed out. See you at the next good thing.');}
    if(action==='new-event')return newEvent();if(action==='new-listing')return newListing();
    if(action==='become-pro')return state.user?state.user.role==='pro'?newListing():notify('Create a professional account to publish services.'):auth(true,'pro');
    if(action==='category'){state.category=button.dataset.category;main.querySelectorAll('[data-action=category]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.category===state.category)));renderResults();scrollToProviders();return;}
    if(action==='all-services'){Object.assign(state,{q:'',city:'',max:'',category:'',onlySaved:false});renderExplore();scrollToProviders();return;}
    if(action==='clear-filters'){Object.assign(state,{q:'',city:'',max:'',category:'',onlySaved:false});return renderExplore();}
    if(action==='saved'){if(!state.user)return auth();state.onlySaved=!state.onlySaved;return renderExplore();}
    if(action==='detail')return details(targetId);
    if(action==='save'){
      if(!state.user)return auth();button.disabled=true;const saved=!state.saved.includes(targetId);
      await api(`/api/listings/${targetId}/save`,{method:'POST',body:{saved}});state.saved=saved?[...state.saved,targetId]:state.saved.filter(v=>v!==targetId);renderResults();notify(saved?'Added to your shortlist.':'Removed from your shortlist.');return;
    }
    if(action==='browse-for-event'){const ev=state.data.events.find(ev=>ev.id===targetId);state.city=ev?.city||'';state.category='';state.q='';state.onlySaved=false;return navigate('explore');}
    if(action==='request')return await requestQuote(targetId);if(action==='new-quote')return quoteForm(targetId);
    if(action==='view-quote')return showQuote(targetId);if(action==='messages')return await messages(targetId);if(action==='checkout')return checkout(targetId);
    if(action==='accept-quote'){
      button.disabled=true;await api(`/api/quotes/${targetId}/accept`,{method:'POST'});closeModal();navigate('bookings');return notify('Date reserved. Your provider can now confirm. No payment was taken.');
    }
    if(action==='withdraw-quote')return confirmAction('Withdraw this quote?','The planner will no longer be able to accept it. Your conversation stays available.','Withdraw quote',()=>api(`/api/quotes/${targetId}/withdraw`,{method:'POST'}));
    if(action==='confirm-booking')return confirmAction('Confirm this booking?','Confirm that you are available and will provide the quoted services. This does not collect payment.','Confirm booking',()=>api(`/api/bookings/${targetId}/confirm`,{method:'POST'}));
    if(action==='cancel-booking')return confirmAction('Release this date?','This cancels the reservation for both parties. No payment has been taken through Event Gumbo.','Cancel booking',()=>api(`/api/bookings/${targetId}/cancel`,{method:'POST'}));
    if(action==='delete-listing')return confirmAction('Remove this service?','Services with existing requests stay available for their conversations. You can remove a service that has no requests.','Remove service',()=>api(`/api/listings/${targetId}`,{method:'DELETE'}));
    if(action==='delete-account')return formModal('Delete your account?','This permanently removes your profile and associated app records. Cancel active bookings first. Enter your password to confirm.',field('Password','password','password','','required autocomplete="current-password"'),'Permanently delete my account',async input=>{const result=await api('/api/account',{method:'DELETE',body:input});state.user=null;state.csrf=result.csrf;state.data=null;closeModal();navigate('explore');notify('Your account has been deleted.');});
  }catch(error){button.disabled=false;notify(error.message);}
});
document.addEventListener('change',async event=>{
  const checkbox=event.target.closest('[data-task]');if(!checkbox)return;checkbox.disabled=true;
  try{await api(`/api/tasks/${checkbox.dataset.task}`,{method:'PATCH',body:{done:checkbox.checked}});}
  catch(error){checkbox.checked=!checkbox.checked;notify(error.message);}finally{checkbox.disabled=false;}
});
document.querySelector('.dialog-close').addEventListener('click',closeModal);
dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)closeModal();}});
document.getElementById('account-settings').addEventListener('click',account);
window.addEventListener('popstate',()=>{state.view=new URLSearchParams(location.search).get('view')||'explore';refresh();});
(async()=>{
  try {
    const params = new URLSearchParams(location.search);
    state.view = ['events','inbox','bookings'].includes(params.get('view')) ? params.get('view') : 'explore';
    state.q = params.get('q') || ''; state.city = params.get('city') || '';
    state.category = [...Object.keys(icons),'Food & drinks'].includes(params.get('category')) ? params.get('category') : '';
    state.draftTitle = params.get('draft') === '1' ? (params.get('title') || '').slice(0,120) : '';
    const initialView = state.view;
    const sessionPromise = api('/api/session').then(session => {state.user=session.user;state.csrf=session.csrf;return session;});
    sessionReady = sessionPromise;
    const listingsPromise = initialView === 'explore' ? api('/api/listings') : Promise.resolve(null);
    if (initialView === 'explore') {
      state.categories = Object.keys(icons); navigation(); main.classList.add('discovery-main'); renderExplore();
    }
    const [session,listings] = await Promise.all([sessionPromise,listingsPromise]);
    state.user = session.user; state.csrf = session.csrf;
    await refresh(state.view === initialView ? listings : null);
    if (state.user?.role === 'planner' && state.draftTitle) newEvent();
  }
  catch(error){main.innerHTML=`<section class="empty-state"><h1>The mix needs a moment.</h1><p role="alert">${e(error.message)}</p><p>Start the Event Gumbo application server, then reload this page.</p><a class="btn" href="/app">Try again</a></section>`;}
})();
