const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if ('IntersectionObserver' in window && !reducedMotion) {
  document.body.classList.add('motion-ready');
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
  }),{ threshold:0.1 });
  document.querySelectorAll('.reveal').forEach(el => observer.observe(el));
}
document.getElementById('year').textContent = new Date().getFullYear();
const glow = document.querySelector('.cursor-glow');
if (!reducedMotion && window.matchMedia('(pointer: fine)').matches) {
  let queued = false, x = 0, y = 0;
  window.addEventListener('pointermove',event => {
    x=event.clientX; y=event.clientY;
    if (!queued) { queued=true; requestAnimationFrame(()=>{glow.style.transform=`translate(${x-180}px,${y-180}px)`;queued=false;}); }
  },{passive:true});
}
const chips = [...document.querySelectorAll('.mix-chip')];
chips.forEach(chip=>{
  chip.classList.add('is-active');
  chip.addEventListener('click',()=>{
    const selected=chip.getAttribute('aria-pressed')!=='true';chip.setAttribute('aria-pressed',String(selected));chip.classList.toggle('is-active',selected);
    document.getElementById('mix-count').textContent=String(chips.filter(item=>item.getAttribute('aria-pressed')==='true').length).padStart(2,'0');
  });
});
document.getElementById('plan-form').addEventListener('submit',event=>{
  event.preventDefault();if(!event.target.reportValidity())return;
  const title=document.getElementById('event-type').value.trim();if(!title)return;
  const query=new URLSearchParams({view:'events',draft:'1',title,city:document.getElementById('location').value.trim()});
  window.location.assign('/app?'+query);
});
const signupForm=document.querySelector('.signup-form');
signupForm.addEventListener('submit',async event=>{
  event.preventDefault();if(!signupForm.reportValidity())return;
  const note=document.getElementById('form-note'),button=signupForm.querySelector('button');button.disabled=true;note.textContent='Saving your place…';
  try {
    const session=await fetch('/api/session').then(r=>{if(!r.ok)throw new Error();return r.json();});
    const result=await fetch('/api/waitlist',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify(Object.fromEntries(new FormData(signupForm)))});
    if(!result.ok)throw new Error();
    note.textContent='You’re on the early list. Welcome to the mix.';signupForm.reset();
  }catch{note.textContent='We could not save your place. Please try again when the application server is available.';}
  finally{button.disabled=false;}
});
