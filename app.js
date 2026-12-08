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
let notificationTimer, refreshId = 0;
function notify(message) { const n = document.getElementById('notification'); n.textContent = message; n.classList.add('show'); clearTimeout(notificationTimer); notificationTimer = setTimeout(() => n.classList.remove('show'),5500); }
async function api(path, options = {}) {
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
  const drawings = {
    'Live music': `<ellipse cx="170" cy="228" rx="115" ry="14" fill="#203b2b" opacity=".14"/><path d="M89 222V77M79 78h20M89 133l-24 88m24-88 24 88" stroke="#23342b" stroke-width="5" stroke-linecap="round"/><rect x="77" y="44" width="24" height="50" rx="12" fill="#f5eee0" stroke="#23342b" stroke-width="4"/><path d="M203 80v72" stroke="#574327" stroke-width="13"/><path d="M194 58h18v30h-18z" fill="#574327"/><path d="M202 139c-22-30-58-1-37 24-38 38-16 66 36 66s75-31 35-67c21-26-12-52-34-23" fill="#d88e42" stroke="#574327" stroke-width="4"/><circle cx="202" cy="181" r="13" fill="#574327"/><path d="M201 80v131m7-131v131" stroke="#efe2bd" stroke-width="1.7"/><path d="M182 211h42" stroke="#574327" stroke-width="7"/>`,
    Photography: `<ellipse cx="170" cy="222" rx="105" ry="12" fill="#282633" opacity=".15"/><path d="m74 110 20-30h50l14 24h77c13 0 21 10 21 22v70c0 13-8 22-21 22H91c-14 0-22-9-22-22v-70c0-7 2-12 5-16" fill="#29302e"/><rect x="81" y="116" width="168" height="85" rx="10" fill="#494e46"/><circle cx="170" cy="159" r="51" fill="#171f22" stroke="#b2a996" stroke-width="7"/><circle cx="170" cy="159" r="34" fill="#436366"/><circle cx="170" cy="159" r="23" fill="#1d363d"/><circle cx="158" cy="147" r="11" fill="#a9c9be" opacity=".7"/><rect x="204" y="91" width="29" height="12" rx="4" fill="#171f22"/><rect x="91" y="120" width="24" height="11" rx="3" fill="#f4e6bb"/><path d="M252 126c47 18 45-62 7-51" fill="none" stroke="#72656c" stroke-width="9"/>`,
    Food: `<ellipse cx="164" cy="228" rx="117" ry="12" fill="#5a3022" opacity=".13"/><ellipse cx="164" cy="159" rx="108" ry="74" fill="#fff4db" stroke="#f0d9ac" stroke-width="5"/><ellipse cx="164" cy="158" rx="88" ry="55" fill="#f3dfb8"/><ellipse cx="164" cy="157" rx="68" ry="40" fill="#598156"/><path d="M109 153c22-48 92-43 111-4-18 47-84 52-111 4" fill="#d87c41"/><path d="m123 143 72 33m-68-16 66-24" stroke="#f5c369" stroke-width="8"/><circle cx="205" cy="144" r="16" fill="#e2583b"/><circle cx="137" cy="177" r="13" fill="#e2583b"/><path d="M178 136c-17-17-26-13-30 3 19 3 29 6 30-3m-4 30c21-9 32-3 26 10-19 7-23 5-26-10" fill="#2c694b"/><path d="M37 91v125m-7-125v29q7 12 14 0V91m260 0v125m0-125q-18 37 0 53" fill="none" stroke="#6a5943" stroke-width="4" stroke-linecap="round"/>`,
    Drinks: `<ellipse cx="172" cy="232" rx="105" ry="12" fill="#234b52" opacity=".13"/><path d="m89 80 112 1-55 77z" fill="#fff6d8" stroke="#344943" stroke-width="3"/><path d="m99 97 92 1-45 61z" fill="#ed9069"/><path d="M146 158v66m-29 3h58" stroke="#344943" stroke-width="4" stroke-linecap="round"/><ellipse cx="147" cy="80" rx="57" ry="8" fill="#f8f4db" stroke="#344943" stroke-width="3"/><circle cx="190" cy="73" r="24" fill="#eec652" stroke="#faf0c7" stroke-width="4"/><path d="M190 53v40m-20-20h40m-34-14 28 28m-28 0 28-28" stroke="#faf0c7" stroke-width="2"/><rect x="224" y="122" width="40" height="99" rx="8" fill="#54745a"/><rect x="234" y="91" width="20" height="39" rx="5" fill="#54745a"/><rect x="229" y="157" width="30" height="37" rx="3" fill="#f4db99"/>`,
    Venues: `<path d="M45 238V59h245v179" fill="#d5ad77"/><path d="M64 238V82h209v156" fill="#f0d1a0"/><path d="M116 238V145a52 52 0 0 1 104 0v93" fill="#667e6d"/><path d="M131 238v-93a37 37 0 0 1 74 0v93" fill="#314d43"/><path d="M45 59h245M36 238h263" stroke="#9d754e" stroke-width="8"/><rect x="73" y="105" width="24" height="45" rx="12" fill="#b38258"/><rect x="239" y="105" width="24" height="45" rx="12" fill="#b38258"/><path d="M28 52q141 72 284-6" fill="none" stroke="#5b4a36" stroke-width="2"/><g fill="#fff0b0"><circle cx="54" cy="65" r="5"/><circle cx="97" cy="81" r="5"/><circle cx="145" cy="88" r="5"/><circle cx="194" cy="87" r="5"/><circle cx="242" cy="74" r="5"/><circle cx="284" cy="59" r="5"/></g><path d="M79 232v-39m0 14c-40-25-36-40-13-32 8-33 26-27 22 5 35-24 42-4-9 27" fill="#5c7750"/><path d="m61 221 7 26h23l8-26z" fill="#b66f45"/>`,
    DJs: `<ellipse cx="170" cy="229" rx="122" ry="13" fill="#24344d" opacity=".15"/><path d="m48 116 232-5 17 94-241 8z" fill="#293435" stroke="#1a2729" stroke-width="4"/><ellipse cx="113" cy="156" rx="47" ry="32" fill="#19252b" stroke="#7e8b88" stroke-width="4"/><ellipse cx="113" cy="156" rx="32" ry="22" fill="none" stroke="#45575a" stroke-width="2"/><ellipse cx="113" cy="156" rx="13" ry="9" fill="#edb847"/><ellipse cx="233" cy="155" rx="36" ry="25" fill="#19252b" stroke="#7e8b88" stroke-width="4"/><ellipse cx="233" cy="155" rx="10" ry="7" fill="#d2805b"/><path d="m174 137 3 51m11-52 3 51" stroke="#7e8b88" stroke-width="4"/><path d="M159 89a53 53 0 0 0-106 0" stroke="#2a3635" stroke-width="14" fill="none"/><rect x="46" y="74" width="23" height="41" rx="10" fill="#2a3635"/><rect x="143" y="74" width="23" height="41" rx="10" fill="#2a3635"/>`,
    Lighting: `<path d="M83 43v195m155-195v195M76 43h170" stroke="#34363c" stroke-width="5"/><path d="m100 84-50 153h124z" fill="#f8e3a0" opacity=".55"/><path d="m219 88-38 149h112z" fill="#e8ac8b" opacity=".4"/><g fill="#34363c"><path d="m83 64 30 8-5 34-41-12z"/><path d="m220 65 30 9-8 33-40-12z"/></g><path d="M30 97q137 95 270-10" fill="none" stroke="#574745" stroke-width="2"/><g fill="#fff3b8"><ellipse cx="54" cy="115" rx="7" ry="9"/><ellipse cx="100" cy="137" rx="7" ry="9"/><ellipse cx="151" cy="143" rx="7" ry="9"/><ellipse cx="201" cy="137" rx="7" ry="9"/><ellipse cx="254" cy="113" rx="7" ry="9"/></g><path d="m64 238 19-36 20 36m115 0 20-36 19 36" stroke="#34363c" stroke-width="4" fill="none"/>`,
    Rentals: `<ellipse cx="167" cy="232" rx="126" ry="12" fill="#49382e" opacity=".12"/><path d="M62 152v80m206-80v80" stroke="#735d3e" stroke-width="6"/><path d="m41 143 231-7 28 24-241 7z" fill="#efe6cb" stroke="#b6a184" stroke-width="3"/><path d="M65 167v27h204v-33" fill="#f4ead2"/><ellipse cx="138" cy="144" rx="28" ry="10" fill="#fff9e9" stroke="#b6a184" stroke-width="2"/><ellipse cx="230" cy="142" rx="26" ry="9" fill="#fff9e9" stroke="#b6a184" stroke-width="2"/><path d="M183 105v38m-8 0h16m-14-38 2 17h8l3-17" stroke="#86775b" stroke-width="2" fill="none"/><path d="m103 136-4-44h16l-4 44z" fill="#a96d42"/><path d="M107 94V68m0 18c-18-19-26-15-18-4 6 9 12 8 18 4m0-5c7-25 25-31 21-12-3 15-14 15-21 12" fill="#5f7a4d"/><path d="M41 191v-21H19v65m0-23h40v23m240-45v-22h22v67m-40-23h40" fill="none" stroke="#735d3e" stroke-width="5"/>`
  };
  return `<svg viewBox="0 0 340 270" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M0 235h340v35H0z" fill="#fff" opacity=".13"/>${drawings[category] || drawings.Rentals}</svg>`;
}
function navigation() {
  const nav = [['explore','Explore','◎'],['events',state.user?.role==='pro'?'My services':'My events','▱'],['inbox','Inbox',arrow],['bookings','Bookings',calendarIcon]];
  document.getElementById('navigation').innerHTML = nav.map(([view,label,icon])=>`<a class="nav-item ${state.view===view?'active':''}" href="/app?view=${view}" data-view="${view}" ${state.view===view?'aria-current="page"':''}><span class="nav-icon" aria-hidden="true">${icon}</span>${label}</a>`).join('');
  document.getElementById('account-actions').innerHTML = state.user
    ? `<button class="text-button" data-action="logout">Sign out</button><button class="avatar" data-action="account" aria-label="Account settings for ${e(state.user.name)}">${e(state.user.name.split(' ').map(v=>v[0]).slice(0,2).join('').toUpperCase())}</button>`
    : `<button class="text-button" data-action="login">Sign in</button><button class="btn small" data-action="register" aria-label="Join the mix"><span class="join-full">Join the mix</span><span class="join-short" aria-hidden="true">Join</span></button>`;
}
function navigate(view) { state.view = ['explore','events','inbox','bookings'].includes(view) ? view : 'explore'; history.pushState({},'',`/app?view=${state.view}`); refresh(); window.scrollTo({top:0,behavior:'auto'}); }
async function refresh() {
  const current = ++refreshId;
  navigation();
  try {
    if (state.view === 'explore') {
      const data = await api('/api/listings'); if (current !== refreshId) return;
      state.listings = data.listings; state.saved = data.saved; state.categories = data.categories;
      renderExplore();
    } else if (!state.user) renderAuthWall();
    else { const data = await api('/api/dashboard'); if (current !== refreshId) return; state.data = data; renderWorkspace(); }
    document.title = `${{explore:'Find your people',events:state.user?.role==='pro'?'Your services':'Your events',inbox:'Your conversations',bookings:'Your bookings'}[state.view]} | Event Gumbo`;
  } catch (error) { main.innerHTML = `<div class="empty-state"><h1>Let’s try that again.</h1><p role="alert">${e(error.message)}</p><button class="btn" data-action="refresh">Retry</button></div>`; }
}
function renderExplore() {
  main.innerHTML = `<section class="discovery-hero"><div><p class="eyebrow">YOUR EVENT STARTS WITH GOOD PEOPLE</p><h1>Find your people.<br><em>Make your moment.</em></h1><p class="hero-note">Bring the right people, places, and details together. Discover event services, compare clear quotes, and build a plan that feels like you.</p></div><aside class="hero-art" aria-label="Explore services for your event"><div class="hero-art-heading"><strong>A few good ingredients.</strong><span>Build your mix</span></div><div class="mix-preview">${[['Live music','Set the mood'],['Food','Bring everyone together'],['Photography','Keep the good memories']].map(([category,description])=>`<button class="mix-preview-item" data-action="category" data-category="${e(category)}" aria-label="Explore ${e(category)}"><span class="mix-preview-thumb art-${artNames[category]}">${art(category)}</span><span class="mix-preview-copy"><strong>${e(category)}</strong><small>${e(description)}</small></span>${arrow}</button>`).join('')}</div><p class="hero-art-note">Your celebration. Your people. All together.</p></aside></section>
    <form class="search-bar" id="search-form" role="search"><label class="query-search">What do you need?<input name="q" aria-label="Search services" placeholder="Music, food, photography…" value="${e(state.q)}" maxlength="100"></label><label class="city-search">Where is your event?<input name="city" aria-label="Search city" placeholder="City or area" value="${e(state.city)}" maxlength="100"></label><label class="price-search">Starting price<select name="max" aria-label="Maximum starting price"><option value="">Any budget</option>${[50000,100000,200000].map(v=>`<option value="${v}" ${String(v)===state.max?'selected':''}>Up to ${money(v)}</option>`).join('')}</select></label><button class="btn" type="submit">Find services</button></form>
    <div class="categories" aria-label="Filter service category">${['',...state.categories].map(c=>`<button class="category" data-action="category" data-category="${e(c)}" aria-pressed="${state.category===c}"><span aria-hidden="true">${icons[c] || '✷'}</span>${e(c || 'The whole mix')}</button>`).join('')}</div>
    <div class="results-heading"><div><h2>${state.onlySaved?'Your shortlist':'Good people for your next event.'}</h2><p class="subtle" id="result-count" aria-live="polite"></p></div><div class="results-controls"><button class="text-button" data-action="saved" aria-pressed="${state.onlySaved}">${state.onlySaved?'See all services':'♡ Your shortlist'}</button><select id="sort" aria-label="Sort services"><option value="recommended" ${state.sort==='recommended'?'selected':''}>Newest providers</option><option value="low" ${state.sort==='low'?'selected':''}>Starting price: low</option><option value="high" ${state.sort==='high'?'selected':''}>Starting price: high</option></select></div></div><div id="service-results"></div>
    <aside class="sample-note"><p>Sample profiles show how the marketplace works. They represent fictional businesses and cannot receive requests. Registered providers can publish services and receive real in-app requests.</p><button class="text-button" data-action="become-pro">Bring your business ${arrow}</button></aside>`;
  document.getElementById('search-form').addEventListener('submit',event => {
    event.preventDefault(); const values = Object.fromEntries(new FormData(event.target)); Object.assign(state,{q:values.q,city:values.city,max:values.max || ''}); renderResults();
  });
  document.getElementById('sort').addEventListener('change',event => { state.sort=event.target.value;renderResults(); });
  renderResults();
}
function renderResults() {
  let listings = state.listings.filter(l => (!state.category || l.category===state.category) && (!state.onlySaved || state.saved.includes(l.id)) && (!state.q || `${l.title} ${l.description} ${l.category}`.toLowerCase().includes(state.q.toLowerCase())) && (!state.city || l.city.toLowerCase().includes(state.city.toLowerCase())) && (!state.max || l.price_cents<=Number(state.max)));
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
  modal(`<p class="eyebrow">${e(l.category)} · ${e(l.city)}</p><h2 id="dialog-title">${e(l.title)}</h2><div class="detail-art art-${artNames[l.category]}">${art(l.category)}</div><p class="detail-copy">${e(l.description)}</p><p class="detail-price">From ${money(l.price_cents)} <small>/ ${e(l.unit)}</small></p><p>${l.demo?'Fictional sample profile. This service is here to demonstrate the marketplace and cannot receive requests.':`Offered by ${e(l.provider_name)}. Starting prices are estimates. Request a quote to agree on scope, availability, and the final amount.`}</p>${l.demo?'<div class="notice">Sample profile · No real availability, reviews, or booking guarantee is claimed.</div>':`<button class="btn" data-action="request" data-id="${e(l.id)}">Request a quote ${arrow}</button>`}`);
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
    if(action==='category'){state.category=button.dataset.category;renderExplore();[...main.querySelectorAll('.category')].find(b=>b.dataset.category===state.category)?.focus();return;}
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
  try{const session=await api('/api/session');state.user=session.user;state.csrf=session.csrf;const params=new URLSearchParams(location.search);state.view=['events','inbox','bookings'].includes(params.get('view'))?params.get('view'):'explore';state.q=params.get('q')||'';state.city=params.get('city')||'';state.draftTitle=params.get('draft')==='1'?(params.get('title')||'').slice(0,120):'';await refresh();if(state.user?.role==='planner'&&state.draftTitle)newEvent();}
  catch(error){main.innerHTML=`<section class="empty-state"><h1>The mix needs a moment.</h1><p role="alert">${e(error.message)}</p><p>Start the Event Gumbo application server, then reload this page.</p><a class="btn" href="/app">Try again</a></section>`;}
})();
