const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const img=(id,width=480)=>`https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=88`;
const photoSet=(i,widths)=>widths.map(width=>`${img(photos[i%photos.length],width)} ${width}w`).join(', ');
const photos=['photo-1559839734-2b71ea197ec2','photo-1612349317150-e413f6a5b16d','photo-1594824476967-48c8b964273f','photo-1622253692010-333f2da6031d'];
let user=null, doctors=[], currentPage='overview', selectedSlot='', selectedDate='';
const app=$('#app');
const DEMO_MODE=window.MEDICONNECT_DEMO_MODE!==false;
function showDemoNotice(){
  if(!DEMO_MODE)return;
  const demo=window.MediConnectDemo;
  let notice=$('#demo-note');
  if(!notice){
    notice=document.createElement('aside');
    notice.id='demo-note';
    notice.className='demo-note';
    notice.setAttribute('role','status');
    notice.innerHTML='<span></span>';
    if(demo){
      const reset=document.createElement('button');
      reset.type='button';
      reset.className='demo-reset';
      reset.id='reset-demo';
      reset.textContent='Reset demo data';
      notice.append(reset);
    }
    document.body.prepend(notice);
  }
  const label=notice.querySelector('span');
  if(!demo){
    label.textContent='Demo data unavailable. Refresh the page to retry. No backend requests were made.';
    return;
  }
  label.textContent=`Interactive demo · Fictional sample records; changes are saved in this browser only${demo.isPersistent()?'':'; browser storage is unavailable, so changes will reset when this tab closes'}. Not for real patient information.`;
}
async function api(path,opts={}){
  if(DEMO_MODE){
    if(!window.MediConnectDemo)throw Error('The frontend demo data could not be loaded. Refresh the page and try again.');
    const result=await window.MediConnectDemo.request(path,opts);
    showDemoNotice();
    return result;
  }
  const response=await fetch('/api'+path,{credentials:'same-origin',headers:{'Content-Type':'application/json',...(opts.headers||{})},...opts});
  let result={};try{result=await response.json()}catch{}
  if(!response.ok)throw Error(result.error||'Something went wrong.');
  return result;
}
function roleDashboardPath(role){return `/${role}/dashboard`}
function goToDashboard(role){history.replaceState(null,'',roleDashboardPath(role));currentPage='overview';render()}
function toast(s){const t=$('#toast');t.textContent=s;t.classList.add('show');clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>t.classList.remove('show'),2700)}
function icon(name){return ({home:'⌂',search:'⌕',calendar:'▣',history:'◷',user:'◉',settings:'⚙',logout:'↪',users:'♧',stethoscope:'✚',chart:'▥',bell:'♧',heart:'♡'})[name]||'•'}
function brand(){return `<a class="brand" href="/"><span class="brandmark">✚</span>Medi<b>Connect</b></a>`}
function photo(i=0,width=480){return img(photos[i%photos.length],width)}
function localDateKey(date){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`}
function formatHistoryDate(value){let timestamp=String(value||'');if(!/[zZ]|[+-]\d{2}:\d{2}$/.test(timestamp))timestamp=`${timestamp.replace(' ','T')}Z`;const date=new Date(timestamp);return Number.isNaN(date.valueOf())?'—':date.toLocaleString()}
function landing(){
  app.innerHTML=`<header class="topnav">${brand()}<nav class="navlinks"><a href="#home">Home</a><a href="#doctors">Find Doctors</a><a href="#how">How it works</a><a href="#about">About us</a><a href="#login" class="btn light small">Log in</a><a href="#register" class="btn small">Get started</a></nav></header><main id="home"><section class="hero"><div><div class="eyebrow">Care that keeps you moving</div><h1>Healthcare made simpler. <em>Appointments made smarter.</em></h1><p>Connect with healthcare professionals, book appointments, and manage your care journey in one place.</p><div class="actions"><a href="#doctors" class="btn">Find a doctor&nbsp; →</a><a href="#register" class="btn light">Get started</a></div></div><div class="heroart"><img class="doctor-photo" src="${photo(0, 480)}" srcset="${photoSet(0, [480, 768, 1200, 1600])}" sizes="(max-width: 680px) 245px, 300px" width="300" height="355" fetchpriority="high" decoding="async" alt="Healthcare professional"><div class="float one"><span class="float-icon">✓</span>Browse specialists<strong>Compare care options</strong></div><div class="float two"><span class="float-icon">▣</span>Appointment booking<strong>Choose an available time</strong></div></div></section><section class="section" id="doctors"><div class="sectionhead"><div><div class="eyebrow">Meet the care team</div><h2>Specialists available for booking</h2><p>Browse current profiles and appointment details.</p></div><a class="btn light small" href="#login">Log in to book →</a></div><div class="grid" id="featured"></div></section><section class="section"><div class="sectionhead"><div><div class="eyebrow">Find the right care</div><h2>Available specialties</h2></div></div><div class="specialties" id="specialties"></div></section><section class="section" id="how"><div class="how"><div><div class="stepnum">01 — DISCOVER</div><h3>Find your specialist</h3><p>Compare specialties, experience, availability and consultation fees.</p></div><div><div class="stepnum">02 — BOOK</div><h3>Choose a time that works</h3><p>Review available slots and book an appointment from your account.</p></div><div><div class="stepnum">03 — STAY INFORMED</div><h3>Manage your appointments</h3><p>Keep track of upcoming visits and appointment status changes.</p></div></div></section><section class="section" id="about"><div class="sectionhead"><div><div class="eyebrow">Why MediConnect</div><h2>Your health deserves a little more ease.</h2><p>Thoughtful care access, built around your schedule.</p></div></div></section></main><footer class="footer">${brand()}<span>Care, connected. &nbsp; • &nbsp; © 2026 MediConnect</span></footer>`;
  const featured=$('#featured'),specialties=$('#specialties');
  loadDoctors().then(()=>{
    if(!doctors.length){
      featured.innerHTML='<div class="empty"><b>No doctors are listed yet.</b>Please check back later.</div>';
      specialties.innerHTML='<div class="empty">Specialties will appear when doctors are listed.</div>';
      return;
    }
    featured.innerHTML=doctors.slice(0,4).map((doctor,index)=>`<article class="card doccard"><img src="${photo(index,160)}" srcset="${photoSet(index,[160,320,480])}" sizes="68px" width="68" height="68" loading="lazy" decoding="async" alt="${esc(doctor.name)}"><h3>${esc(doctor.name)}</h3><div class="spec">${esc(doctor.specialization)}</div><p>${esc(doctor.qualification)} · ${doctor.experience} years</p><div class="meta"><span>${doctor.days.slice(0,2).join(', ')}</span><b>$${doctor.fee}</b></div></article>`).join('');
    specialties.innerHTML=[...new Set(doctors.map(doctor=>doctor.specialization))].map(specialty=>`<div class="specialty"><span>♡</span><b>${esc(specialty)}</b></div>`).join('');
  }).catch(error=>{
    featured.innerHTML='<div class="empty"><b>Doctor profiles could not be loaded.</b>Please try again shortly.</div>';
    specialties.innerHTML='';
    toast(`Unable to load doctors: ${error.message}`);
  });
}
function esc(v=''){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function loadDoctors(){doctors=(await api('/doctors')).doctors}
function authPage(kind){
  const signup=kind==='register';
  const formContent=signup
    ? `<section class="formbox"><div class="eyebrow">Frontend demonstration</div><h2>Try MediConnect</h2><p>Account registration is not connected in this browser-only demo. No form data will be submitted or stored.</p><div class="demo-info">Choose a fictional demo account to explore the patient, doctor, or administrator workspace.</div><a class="btn wide" href="/login">View demo sign-in options</a></section>`
    : `<form class="formbox" id="authform"><div class="eyebrow">Welcome back</div><h2>Sign in to MediConnect</h2><p>Your next step toward better care.</p><div class="field"><label>Email address</label><input name="email" type="email" required autocomplete="username" placeholder="you@example.com"></div><div class="field"><label>Password</label><input name="password" type="password" required autocomplete="current-password" placeholder="Your password"></div><button class="btn wide" type="submit">Sign in →</button><details class="demo-accounts"><summary>Use a sample demo account</summary><div>${window.MediConnectDemo.credentials.map(account=>`<div class="demo-account"><div><b>${esc(account.role[0].toUpperCase()+account.role.slice(1))}</b><span>${esc(account.email)}</span><code>${esc(account.password)}</code></div><button type="button" class="btn light small" data-demo-login="${esc(account.email)}">Sign in</button></div>`).join('')}</div></details><div class="formfoot">Need an account? <a class="textbtn" href="/register">Registration information</a></div></form>`;
  app.innerHTML=`<div class="authwrap"><aside class="authvisual">${brand()}<div><div class="eyebrow">A healthier you starts here</div><h1>Good care begins with a simple connection.</h1><p>Find trusted professionals, book at your pace, and keep your care journey all in one place.</p></div><img src="${photo(1,480)}" srcset="${photoSet(1,[320,480,768])}" sizes="(max-width: 680px) 0px, min(340px, 40vw)" width="340" height="280" loading="lazy" decoding="async" alt="Healthcare professional"></aside><main class="authform">${formContent}</main></div>`;
  if(signup)return;
  const signIn=async(fields,submit)=>{
    submit.disabled=true;
    try{user=(await api('/login',{method:'POST',body:JSON.stringify(fields)})).user;goToDashboard(user.role)}
    catch(error){toast(error.message)}
    finally{submit.disabled=false}
  };
  $('#authform').onsubmit=event=>{
    event.preventDefault();
    signIn(Object.fromEntries(new FormData(event.target)),event.target.querySelector('[type="submit"]'));
  };
  $$('[data-demo-login]').forEach(button=>button.onclick=()=>{
    const account=window.MediConnectDemo.credentials.find(item=>item.email===button.dataset.demoLogin);
    if(account)signIn(account,button);
  });
}
function sidebar(){const items=user.role==='admin'?[['overview','Overview','home'],['doctors','Manage doctors','stethoscope'],['patients','Manage patients','users'],['appointments','Appointments','calendar'],['history','Appointment history','history'],['reports','Reports','chart']]:user.role==='doctor'?[['overview','Overview','home'],['appointments','My appointments','calendar'],['history','Appointment history','history'],['profile','My profile','user']]:[['overview','Overview','home'],['find','Find doctors','search'],['appointments','My appointments','calendar'],['history','Appointment history','history'],['profile','My profile','user']];return `<aside class="sidebar" id="sidebar"><div class="sidebrand">${brand()}</div><div class="side-label">Workspace</div>${items.map(([key,label,ico])=>`<a href="#${key}" class="sidelink ${currentPage===key?'active':''}" data-page="${key}"><span>${icon(ico)}</span>${label}</a>`).join('')}<div class="sidebottom"><div class="side-label">Account</div><a href="#profile" class="sidelink" data-page="profile"><span>${icon('settings')}</span>Settings</a><a href="#logout" class="sidelink" id="logout"><span>${icon('logout')}</span>Log out</a></div></aside>`}
async function dashboard(){
  const title={overview:'Overview',find:'Find doctors',appointments:'My appointments',history:'Appointment history',profile:'My profile',doctors:'Manage doctors',patients:'Manage patients',reports:'Reports'}[currentPage]||'Overview';
  app.innerHTML=`<div class="dashboard">${sidebar()}<main class="main"><header class="topbar"><div><button class="mobilemenu" id="menu">☰</button><div><h2>${title}</h2><p>${new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}</p></div></div><div class="userchip"><div class="avatar">${esc(user.name[0].toUpperCase())}</div><div><strong>${esc(user.name)}</strong><small>${user.role[0].toUpperCase()+user.role.slice(1)}</small></div></div></header><div id="pagecontent"></div></main></div>`;
  $('#menu').onclick=()=>$('#sidebar').classList.toggle('open');
  $('#logout').onclick=async event=>{
    event.preventDefault();
    try{await api('/logout',{method:'POST'});user=null;currentPage='overview';history.replaceState(null,'','/');render()}
    catch(error){toast(`Could not sign out: ${error.message}`)}
  };
  $$('[data-page]').forEach(link=>link.onclick=event=>{
    event.preventDefault();currentPage=link.dataset.page;location.hash='#'+currentPage;dashboard();
  });
  await content();
}
async function content(){const root=$('#pagecontent');if(!root)return;try{
 if(currentPage==='find'){await loadDoctors();root.innerHTML=`<div class="search"><input id="q" placeholder="Search doctors or specialties..." aria-label="Search doctors or specialties"><div class="filters"><select id="special" aria-label="Filter by specialty"><option value="">All specialties</option>${[...new Set(doctors.map(d=>d.specialization))].map(s=>`<option>${esc(s)}</option>`).join('')}</select><select id="exp" aria-label="Minimum experience"><option value="0">Any experience</option><option value="5">5+ years</option><option value="10">10+ years</option><option value="15">15+ years</option></select><select id="fee" aria-label="Maximum consultation fee"><option value="9999">Any fee</option><option value="90">Under $90</option><option value="120">Under $120</option></select></div></div><div class="doctorsgrid" id="docresults"></div>`;const update=()=>{const q=$('#q').value.toLowerCase(),s=$('#special').value,min=+$('#exp').value,max=+$('#fee').value;const ds=doctors.filter(d=>(!q||`${d.name} ${d.specialization}`.toLowerCase().includes(q))&&(!s||d.specialization===s)&&d.experience>=min&&d.fee<=max);$('#docresults').innerHTML=ds.length?ds.map(d=>`<article class="docresult"><div class="docresulttop"><img src="${photo(doctors.indexOf(d),160)}" srcset="${photoSet(doctors.indexOf(d),[160,320,480])}" sizes="62px" width="62" height="62" loading="lazy" decoding="async" alt="${esc(d.name)}"><div><h3>${esc(d.name)}</h3><p>${esc(d.specialization)}</p></div></div><div class="facts">${esc(d.qualification)}<br>${d.experience} years experience · $${d.fee} consultation<br>Available ${d.days.slice(0,3).join(', ')}</div><div class="doc-actions"><button class="btn light small" data-doctor-details="${d.id}">View details</button><button class="btn small" data-book="${d.id}">Book appointment</button></div></article>`).join(''):`<div class="empty"><b>No doctors match your search</b>Try a different name or filter.</div>`;$$('[data-book]').forEach(b=>b.onclick=()=>openBooking(doctors.find(d=>d.id===+b.dataset.book)));$$('[data-doctor-details]').forEach(b=>b.onclick=()=>openDoctorDetails(doctors.find(d=>d.id===+b.dataset.doctorDetails)))};['q','special','exp','fee'].forEach(id=>{const field=$('#'+id);field.oninput=update;field.onchange=update});update();return}
 if(currentPage==='appointments'){const {appointments}=await api(user.role==='admin'?'/admin/appointments':'/appointments');root.innerHTML=`<div class="panel"><div class="panelhead"><h3>${user.role==='patient'?'Your appointments':user.role==='doctor'?'Appointments assigned to you':'All demo appointments'}</h3>${user.role==='patient'?'<button class="btn small" id="finddoctors">Find a doctor</button>':''}</div>${appointmentTable(appointments,user.role)}</div>`;$('#finddoctors')?.addEventListener('click',()=>{currentPage='find';location.hash='#find';dashboard()});return}
 if(currentPage==='profile'){root.innerHTML=`<div class="panel"><h3>Profile details</h3><p>Signed in as ${esc(user.name)} · ${esc(user.email)}</p><p>Role: ${esc(user.role)}</p>${user.role==='doctor'?`<p>Update your public profile through the administrator.</p>`:''}</div>`;return}
 if(currentPage==='history'){const {history}=await api('/history');root.innerHTML=`<div class="panel"><div class="panelhead"><h3>Appointment status history</h3></div>${history.length?`<div class="tablewrap"><table><thead><tr><th>When</th><th>Patient</th><th>Doctor</th><th>Appointment</th><th>Status change</th></tr></thead><tbody>${history.map(h=>`<tr><td>${formatHistoryDate(h.changed_at)}</td><td>${esc(h.patient_name)}</td><td>${esc(h.doctor_name)}</td><td>${h.date} · ${h.time}</td><td>${h.previous_status||'New'} → <span class="pill ${h.new_status}">${h.new_status}</span></td></tr>`).join('')}</tbody></table></div>`:`<div class="empty">No appointment history yet.</div>`}</div>`;return}
 if(['doctors','patients','reports'].includes(currentPage)&&user.role==='admin'){await adminContent(root);return}
 const stats=(await api('/stats')).stats,ap=(await api(user.role==='admin'?'/admin/appointments':'/appointments')).appointments;const next=ap.find(a=>['Scheduled','Rescheduled'].includes(a.status)&&a.date>=localDateKey(new Date()));let statcards=user.role==='admin'?[['Registered patients',stats.patients,'♧'],['Doctors',stats.doctors,'✚'],['All appointments',stats.total,'▣'],['Completed',stats.completed,'✓']]:[['Total appointments',stats.total,'▣'],['Upcoming',stats.upcoming,'◷'],['Completed',stats.completed,'✓'],['Cancelled',stats.cancelled,'×']];root.innerHTML=`<section class="welcome"><div><div class="eyebrow">Your health, in good hands</div><h1>${user.role==='patient'?`Good ${new Date().getHours()<12?'morning':'afternoon'}, ${esc(user.name.split(' ')[0])}`:`Welcome, ${esc(user.name.split(' ')[0])}`}</h1><p>${user.role==='patient'?'Take control of your health journey.':'Here’s what’s happening with your care today.'}</p></div><div class="welcome-mark">✚</div></section><div class="stats">${statcards.map(s=>`<div class="stat"><span class="staticon">${s[2]}</span><small>${s[0]}</small><b>${s[1]??0}</b></div>`).join('')}</div>${user.role==='patient'?`<div class="panel"><div class="panelhead"><h3>Your next appointment</h3><button class="textbtn" data-nav="appointments">View all</button></div>${next?`<p><b>${esc(next.doctor_name)}</b> · ${esc(next.specialization)}<br>${next.date} at ${next.time} · <span class="pill ${next.status}">${next.status}</span></p>`:`<div class="empty">No appointments booked yet.<br><button class="btn small" id="findcta">Find a doctor</button></div>`}</div><div class="panel"><div class="panelhead"><h3>Quick actions</h3></div><div class="actions"><button class="btn small" data-nav="find">Find a doctor →</button><button class="btn light small" data-nav="appointments">My appointments</button><button class="btn light small" data-nav="history">Appointment history</button></div></div>`:''}<div class="panel"><div class="panelhead"><h3>${user.role==='doctor'?'Your upcoming appointments':'Recent appointments'}</h3>${user.role==='admin'?'<button class="textbtn" data-nav="appointments">Manage all →</button>':''}</div>${appointmentTable(ap.slice(0,6),user.role)}</div>${user.role==='admin'?`<div class="panel"><div class="panelhead"><h3>Appointment activity</h3></div>${chart(ap)}</div>`:''}`;$$('[data-nav]').forEach(b=>b.onclick=()=>{currentPage=b.dataset.nav;location.hash='#'+currentPage;dashboard()});$('#findcta')?.addEventListener('click',()=>{currentPage='find';location.hash='#find';dashboard()});
 }catch(e){root.innerHTML=`<div class="panel empty"><b>We couldn't load this page</b>${esc(e.message)}</div>`}}
function appointmentTable(ap,role){if(!ap.length)return `<div class="empty">No appointments yet.</div>`;return `<div class="tablewrap"><table><thead><tr><th>Date & time</th>${role!=='patient'?'<th>Patient</th>':'<th>Doctor</th>'}<th>Specialty</th><th>Status</th><th>Action</th></tr></thead><tbody>${ap.map(a=>`<tr><td>${a.date}<br>${a.time}</td><td>${esc(role==='patient'?a.doctor_name:a.patient_name)}</td><td>${esc(a.specialization||'—')}</td><td><span class="pill ${a.status}">${a.status}</span></td><td>${['Scheduled','Rescheduled'].includes(a.status)?role==='patient'?`<button class="textbtn" data-status="${a.id}" data-value="Cancelled">Cancel</button>`:role==='doctor'?`<button class="textbtn" data-status="${a.id}" data-value="Completed">Complete</button> <button class="textbtn" data-reschedule="${a.id}">Reschedule</button>`:`<button class="textbtn" data-status="${a.id}" data-value="Completed">Complete</button> <button class="textbtn" data-status="${a.id}" data-value="Cancelled">Cancel</button>`:'—'}</td></tr>`).join('')}</tbody></table></div>`}
function chart(ap){const months=[];for(let n=5;n>=0;n--){const d=new Date();d.setMonth(d.getMonth()-n);months.push({name:d.toLocaleDateString(undefined,{month:'short'}),n:ap.filter(a=>new Date(a.date).getMonth()===d.getMonth()&&new Date(a.date).getFullYear()===d.getFullYear()).length})}const max=Math.max(1,...months.map(m=>m.n));return `<div class="chartbars">${months.map(m=>`<div class="barcol"><div class="bar" style="height:${Math.max(7,m.n/max*92)}px"></div>${m.name}<br>${m.n}</div>`).join('')}</div>`}
async function adminContent(root){if(currentPage==='reports'){const a=(await api('/admin/appointments')).appointments;const by={};a.forEach(x=>by[x.specialization]=(by[x.specialization]||0)+1);root.innerHTML=`<div class="stats"><div class="stat"><small>Scheduled</small><b>${a.filter(x=>x.status==='Scheduled').length}</b></div><div class="stat"><small>Completed</small><b>${a.filter(x=>x.status==='Completed').length}</b></div><div class="stat"><small>Cancelled</small><b>${a.filter(x=>x.status==='Cancelled').length}</b></div><div class="stat"><small>Specialties</small><b>${Object.keys(by).length}</b></div></div><div class="panel"><h3>Appointments by specialty</h3>${Object.entries(by).map(([k,v])=>`<p>${esc(k)} <b style="float:right">${v}</b></p>`).join('')||'<div class="empty">Analytics will appear when appointments are booked.</div>'}</div>`;return}
if(currentPage==='doctors'){const ds=(await api('/doctors')).doctors;root.innerHTML=`<div class="panelhead"><h3>Care team</h3><button class="btn small" id="adddoc">+ Add doctor</button></div><div class="demo-info">Profiles added here are saved only in this browser and do not create login accounts.</div><div class="doctorsgrid">${ds.map((d,i)=>`<article class="docresult"><div class="docresulttop"><img src="${photo(i,160)}" srcset="${photoSet(i,[160,320,480])}" sizes="62px" width="62" height="62" loading="lazy" decoding="async" alt="${esc(d.name)}"><div><h3>${esc(d.name)}</h3><p>${esc(d.specialization)}</p></div></div><div class="facts">${esc(d.qualification)} · ${d.experience} years<br>$${d.fee} consultation</div></article>`).join('')}</div>`;$('#adddoc').onclick=()=>modal(`<div class="modalhead"><h3>Add a demo doctor profile</h3><button class="close" id="x">✕</button></div><form id="adddoctor"><div class="formrow"><div class="field"><label>Full name</label><input name="name" required maxlength="120" autocomplete="name"></div><div class="field"><label>Email</label><input name="email" type="email" required autocomplete="email"></div></div><div class="formrow"><div class="field"><label>Phone</label><input name="phone" required autocomplete="tel"></div><div class="field"><label>Specialization</label><input name="specialization" required></div></div><div class="formrow"><div class="field"><label>Qualification</label><input name="qualification" required></div><div class="field"><label>Years experience</label><input name="experience" type="number" min="0" required></div></div><div class="formrow"><div class="field"><label>Consultation fee ($)</label><input name="fee" type="number" min="0" required></div><div class="field"><label>Temporary password (not saved)</label><input name="password" type="password" minlength="10" autocomplete="new-password" required></div></div><button type="submit" class="btn wide">Add demo profile</button></form>`);$('#x').onclick=closeModal;$('#adddoctor').onsubmit=async e=>{e.preventDefault();const submit=e.target.querySelector('[type="submit"]');submit.disabled=true;try{await api('/doctors',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});closeModal();toast(DEMO_MODE?'Demo profile added locally; no login account was created.':'Doctor added');adminContent(root)}catch(x){toast(x.message);submit.disabled=false}};return}
if(currentPage==='patients'){const {patients}=await api('/patients');root.innerHTML=`<div class="panel"><div class="panelhead"><h3>Registered patients</h3><input id="patientq" placeholder="Search patients..." style="border:1px solid var(--line);padding:9px;border-radius:9px"></div><div class="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Joined</th></tr></thead><tbody id="patientrows"></tbody></table></div></div>`;const draw=()=>{$('#patientrows').innerHTML=patients.filter(p=>`${p.name} ${p.email}`.toLowerCase().includes($('#patientq').value.toLowerCase())).map(p=>`<tr><td>${esc(p.name)}</td><td>${esc(p.email)}</td><td>${esc(p.phone)}</td><td>${p.created_at}</td></tr>`).join('')||'<tr><td colspan="4">No patients match.</td></tr>'};$('#patientq').oninput=draw;draw();return}}
async function bindStatuses(){document.addEventListener('click',async e=>{const reschedule=e.target.closest('[data-reschedule]');if(reschedule){openReschedule(+reschedule.dataset.reschedule);return}const b=e.target.closest('[data-status]');if(!b)return;try{await api(`/appointments/${b.dataset.status}/status`,{method:'PATCH',body:JSON.stringify({status:b.dataset.value})});toast(`Appointment ${b.dataset.value.toLowerCase()}`);dashboard()}catch(err){toast(err.message)}})}
function modal(html){const x=document.createElement('div');x.className='modalback';x.id='modalback';x.innerHTML=`<div class="modal">${html}</div>`;x.onclick=e=>{if(e.target===x)closeModal()};document.body.append(x)}function closeModal(){$('#modalback')?.remove()}
function appointmentDates(days){
  const dates=[];
  for(let i=1;i<=21;i++){
    const date=new Date();date.setHours(12,0,0,0);date.setDate(date.getDate()+i);
    const key=localDateKey(date),weekday=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][date.getDay()];
    if(days.includes(weekday))dates.push({key,label:date.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})});
  }
  return dates;
}
function openDoctorDetails(doctor){
  if(!doctor)return;
  modal(`<div class="modalhead"><h3>Doctor profile</h3><button class="close" id="doctor-detail-close" aria-label="Close doctor profile">✕</button></div><div class="doctor-detail"><img src="${photo(doctors.indexOf(doctor),320)}" width="92" height="92" alt="${esc(doctor.name)}"><div><h2>${esc(doctor.name)}</h2><p class="spec">${esc(doctor.specialization)}</p><p>${esc(doctor.qualification)} · ${doctor.experience} years of experience</p></div></div><p>${esc(doctor.bio||'Sample doctor profile for the MediConnect demonstration.')}</p><p><b>Consultation:</b> $${doctor.fee} · <b>Availability:</b> ${doctor.days.slice(0,4).join(', ')}</p><button class="btn wide" id="doctor-detail-book">Book appointment</button>`);
  $('#doctor-detail-close').onclick=closeModal;
  $('#doctor-detail-book').onclick=()=>{closeModal();openBooking(doctor)};
}
function openBooking(doctor){
  if(!user){location.hash='#login';return}
  if(user.role!=='patient'){toast('Only patient accounts can book appointments.');return}
  selectedSlot='';selectedDate='';
  const dates=appointmentDates(doctor.days);
  modal(`<div class="modalhead"><h3>Book ${esc(doctor.name)}</h3><button class="close" id="x">✕</button></div><p class="rolehint">${esc(doctor.specialization)} · $${doctor.fee} consultation</p><div class="field"><label>Choose a date</label><select id="bookdate"><option value="">Select an available day</option>${dates.map(date=>`<option value="${date.key}">${date.label}</option>`).join('')}</select></div><div class="field"><label>Available time</label><div class="slots" id="bookslots"></div></div><div class="field"><label>Consultation type</label><select id="booktype"><option>In person</option><option>Video</option></select></div><button class="btn wide" id="confirmbook" disabled>Confirm appointment</button>`);
  $('#x').onclick=closeModal;
  $('#bookdate').onchange=async event=>{
    selectedDate=event.target.value;selectedSlot='';
    const confirm=$('#confirmbook');confirm.disabled=true;
    try{
      const taken=DEMO_MODE
        ? (await api(`/availability?doctorId=${doctor.id}&date=${encodeURIComponent(selectedDate)}`)).times
        : (await api('/appointments')).appointments.filter(item=>item.doctor_id===doctor.id&&item.date===selectedDate&&['Scheduled','Rescheduled'].includes(item.status)).map(item=>item.time);
      const choices=doctor.slots.filter(slot=>!taken.includes(slot));
      $('#bookslots').innerHTML=choices.length?choices.map(slot=>`<button class="slot" data-slot="${esc(slot)}">${esc(slot)}</button>`).join(''):'<div class="rolehint">No time slots left that day. Please choose another day.</div>';
      $$('[data-slot]').forEach(button=>button.onclick=()=>{
        selectedSlot=button.dataset.slot;$$('[data-slot]').forEach(item=>item.classList.toggle('selected',item===button));confirm.disabled=false;
      });
    }catch(error){$('#bookslots').innerHTML='<div class="rolehint">Availability could not be loaded. Please try again.</div>';toast(error.message)}
  };
  $('#confirmbook').onclick=async()=>{
    const button=$('#confirmbook');button.disabled=true;button.textContent='Booking…';
    try{
      await api('/appointments',{method:'POST',body:JSON.stringify({doctorId:doctor.id,date:selectedDate,time:selectedSlot,type:$('#booktype').value})});
      closeModal();
      modal(`<div class="success"><div class="check">✓</div><h3>You're all set!</h3><p>Your appointment with ${esc(doctor.name)} is booked for ${selectedDate} at ${selectedSlot}.</p><button class="btn" id="done">View my appointments</button></div>`);
      $('#done').onclick=()=>{closeModal();currentPage='appointments';location.hash='#appointments';dashboard()};
    }catch(error){toast(error.message);button.disabled=false;button.textContent='Confirm appointment'}
  };
}
async function openReschedule(id){
  try{
    const [{appointments},{doctors}]=await Promise.all([api('/appointments'),api('/doctors')]);
    const appointment=appointments.find(item=>item.id===id),doctor=doctors.find(item=>item.id===appointment?.doctor_id);
    if(!appointment||!doctor)throw Error('Appointment details are unavailable.');
    selectedDate='';selectedSlot='';
    const dates=appointmentDates(doctor.days);
    modal(`<div class="modalhead"><h3>Reschedule appointment</h3><button class="close" id="x">✕</button></div><p class="rolehint">Choose a new date and time for ${esc(appointment.patient_name)}.</p><div class="field"><label>New date</label><select id="rescheduledate"><option value="">Select a day</option>${dates.map(date=>`<option value="${date.key}">${date.label}</option>`).join('')}</select></div><div class="field"><label>Available time</label><div class="slots" id="rescheduleslots"></div></div><button class="btn wide" id="confirmreschedule" disabled>Confirm new time</button>`);
    $('#x').onclick=closeModal;
    $('#rescheduledate').onchange=async event=>{
      selectedDate=event.target.value;selectedSlot='';
      const confirm=$('#confirmreschedule');confirm.disabled=true;
      try{
        const {appointments:latest}=await api('/appointments');
        const taken=latest.filter(item=>item.id!==id&&item.doctor_id===doctor.id&&item.date===selectedDate&&['Scheduled','Rescheduled'].includes(item.status)).map(item=>item.time);
        const choices=doctor.slots.filter(slot=>!taken.includes(slot));
        $('#rescheduleslots').innerHTML=choices.length?choices.map(slot=>`<button class="slot" data-reslot="${esc(slot)}">${esc(slot)}</button>`).join(''):'<div class="rolehint">No time slots left that day. Please choose another day.</div>';
        $$('[data-reslot]').forEach(button=>button.onclick=()=>{
          selectedSlot=button.dataset.reslot;$$('[data-reslot]').forEach(item=>item.classList.toggle('selected',item===button));confirm.disabled=false;
        });
      }catch(error){$('#rescheduleslots').innerHTML='<div class="rolehint">Availability could not be loaded. Please try again.</div>';toast(error.message)}
    };
    $('#confirmreschedule').onclick=async()=>{
      const button=$('#confirmreschedule');button.disabled=true;
      try{
        await api(`/appointments/${id}/reschedule`,{method:'PATCH',body:JSON.stringify({date:selectedDate,time:selectedSlot})});
        closeModal();toast('Appointment rescheduled');dashboard();
      }catch(error){toast(error.message);button.disabled=false}
    };
  }catch(error){closeModal();toast(error.message)}
}
function routeRole(path){
  const match=path.match(/^\/(patient|doctor|admin)(?:\/dashboard)?$/);
  return match?.[1]||null;
}
async function render(){
  showDemoNotice();
  const path=location.pathname.replace(/\/+$/,'')||'/';
  const hash=location.hash.slice(1);
  if(path==='/login'||hash==='login'){authPage('login');return}
  if(path==='/register'||hash==='register'){authPage('register');return}
  if(path==='/about'||path==='/doctors'){
    landing();
    requestAnimationFrame(()=>document.getElementById(path.slice(1))?.scrollIntoView());
    return;
  }
  const requestedRole=routeRole(path);
  if(!user){try{user=(await api('/me')).user}catch(error){user=null;toast(`Demo session could not be restored: ${error.message}`)}}
  if(!user){
    if(requestedRole){authPage('login');return}
    landing();return;
  }
  if(requestedRole&&requestedRole!==user.role){
    history.replaceState(null,'',roleDashboardPath(user.role));
    toast(`Signed in to the ${user.role} demo workspace.`);
  }
  const pages=['overview','find','appointments','history','profile','doctors','patients','reports'];
  currentPage=pages.includes(hash)?hash:'overview';
  if(user.role==='patient'&&['doctors','patients','reports'].includes(currentPage))currentPage='overview';
  if(user.role==='doctor'&&['doctors','patients','reports','find'].includes(currentPage))currentPage='overview';
  await dashboard();
}
document.addEventListener('click',event=>{
  if(!DEMO_MODE||!event.target.closest('#reset-demo'))return;
  if(!window.confirm('Reset all browser-only demo changes to the original sample records?'))return;
  window.MediConnectDemo.reset();
  user=window.MediConnectDemo.currentUser();
  currentPage='overview';
  closeModal();
  if(user)history.replaceState(null,'',roleDashboardPath(user.role));
  else history.replaceState(null,'','/');
  render();
  toast('Demo records reset to the original samples.');
});
window.addEventListener('hashchange',render);
window.addEventListener('popstate',render);
bindStatuses();
showDemoNotice();
render();
