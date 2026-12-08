document.getElementById('year').textContent = new Date().getFullYear();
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
