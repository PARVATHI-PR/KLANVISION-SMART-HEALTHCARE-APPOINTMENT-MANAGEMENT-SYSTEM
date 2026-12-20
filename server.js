const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('./database.js');
if (!db || typeof db.ensureSchema !== 'function') throw new TypeError('The database module does not expose ensureSchema.');

const SESSION_TTL_SECONDS = db.isEphemeral ? 8 * 60 * 60 : 30 * 24 * 60 * 60;
function hostedSessionSecret() {
  const secret = process.env['SESSION_SECRET'];
  const byteLength = typeof secret === 'string' ? Buffer.byteLength(secret, 'utf8') : 0;
  if (byteLength < 32) {
    const environment = process.env.VERCEL_ENV || 'unknown';
    const reason = byteLength === 0 ? 'missing' : `too short (${byteLength} bytes)`;
    throw Object.assign(
      new Error(`Invalid SESSION_SECRET for Vercel ${environment} deployment: ${reason}.`),
      { status:503 }
    );
  }
  return secret;
}

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const mime = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.svg':'image/svg+xml', '.ico':'image/x-icon' };

function hash(password, salt = crypto.randomBytes(16).toString('hex')) {
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}
function isUniqueConstraint(error) {
  return error?.code === 'ERR_SQLITE_ERROR' && [1555,2067].includes(error.errcode);
}
function send(res, status, data, headers = {}) {
  res.writeHead(status, {
    'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'strict-origin-when-cross-origin',
    'X-Frame-Options':'DENY',
    'X-Storage-Mode':db.isEphemeral?'temporary-demo':'local-persistent',
    ...headers
  });
  res.end(JSON.stringify(data));
}
function cookie(req, key) {
  const part = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(`${key}=`));
  return part ? part.slice(key.length + 1) : '';
}
function sessionCookie(token, maxAge = SESSION_TTL_SECONDS) {
  return `mc_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' || process.env.VERCEL ? '; Secure' : ''}`;
}
async function auth(req) {
  const token = cookie(req, 'mc_session');
  if (!token) return null;
  if (db.isEphemeral) {
    const claims = readHostedSession(token);
    if (!claims) return null;
    return db.get(`SELECT u.*,? AS token FROM users u
      WHERE LOWER(u.email)=LOWER(?) AND u.active=TRUE AND u.deleted_at IS NULL`,token,claims.email);
  }
  const session = await db.get(`SELECT u.*,s.token FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token=? AND s.expires_at>? AND u.active=TRUE AND u.deleted_at IS NULL`, token, Date.now());
  if (!session) await db.run('DELETE FROM sessions WHERE token=?', token);
  return session || null;
}
function safe(user) {
  return user && { id:user.id, name:user.name, email:user.email, phone:user.phone, role:user.role };
}
async function body(req) {
  let value = '';
  for await (const chunk of req) {
    value += chunk;
    if (value.length > 1_000_000) throw Object.assign(new Error('Request is too large.'), { status:413 });
  }
  if (!value) return {};
  try { return JSON.parse(value); } catch { return null; }
}
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value || '');
const validPhone = value => /^[+\d() .-]{7,24}$/.test(value || '');
const validDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0,10) === value;
};
const validTime = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value || '');
function createHostedSession(user) {
  const secret = hostedSessionSecret();
  const issuedAt = Math.floor(Date.now()/1000);
  const payload = Buffer.from(JSON.stringify({
    email:user.email,
    issuedAt,
    expiresAt:issuedAt+SESSION_TTL_SECONDS
  })).toString('base64url');
  const signature = crypto.createHmac('sha256',secret).update(payload).digest('base64url');
  return `v1.${payload}.${signature}`;
}
function readHostedSession(token) {
  const secret = hostedSessionSecret();
  const [version,payload,signature,...extra] = token.split('.');
  if (version!=='v1'||!payload||!signature||extra.length) return null;
  const expected = crypto.createHmac('sha256',secret).update(payload).digest();
  const actual = Buffer.from(signature,'base64url');
  if (actual.length!==expected.length||!crypto.timingSafeEqual(actual,expected)) return null;
  let claims;
  try { claims=JSON.parse(Buffer.from(payload,'base64url').toString('utf8')); }
  catch { return null; }
  const now = Math.floor(Date.now()/1000);
  if (!validEmail(claims?.email)||!Number.isSafeInteger(claims.issuedAt)||!Number.isSafeInteger(claims.expiresAt)
      ||claims.issuedAt>now+60||claims.expiresAt<=now
      ||claims.expiresAt-claims.issuedAt!==SESSION_TTL_SECONDS) return null;
  return claims;
}

async function doctorRows() {
  const rows = await db.all(`SELECT u.id,u.name,d.specialization,d.qualification,d.experience,
    d.fee,d.bio,d.days,d.slots,d.image FROM users u JOIN doctors d ON d.user_id=u.id
    WHERE u.active=TRUE AND u.deleted_at IS NULL ORDER BY u.name`);
  return rows.map(row => ({ ...row, days:row.days.split(','), slots:row.slots.split(',') }));
}

async function api(req, res, url) {
  const { method } = req, p = url.pathname;
  let b;
  if (method === 'POST' || method === 'PATCH') b = await body(req);
  if (method === 'GET' && p === '/api/health') {
    const result = await db.get('SELECT 1 AS ok');
    return send(res,200,{
      ok:result?.ok===1,
      database:'connected',
      storage:db.isEphemeral?'temporary-per-instance':'local-persistent'
    });
  }
  if (method === 'GET' && p === '/api/doctors') return send(res,200,{doctors:await doctorRows()});

  if (method === 'POST' && p === '/api/register') {
    if (db.isEphemeral) return send(res,503,{error:'Registration is unavailable in the hosted demo. Use a demonstration account.'});
    if (!b || !String(b.name||'').trim() || String(b.name).trim().length>120 || !validEmail(b.email) || String(b.password||'').length < 8 || !validPhone(b.phone) || !Number.isInteger(+b.age) || +b.age < 1 || +b.age > 120 || !['Female','Male','Non-binary','Prefer not to say'].includes(b.gender)) return send(res,400,{error:'Please complete every field. Password must be at least 8 characters.'});
    try {
      const created = await db.transaction(async tx => {
        const result = await tx.get(`INSERT INTO users(name,email,phone,password_hash,role) VALUES(?,?,?,?,'patient') RETURNING *`,String(b.name).trim(),String(b.email).trim(),String(b.phone).trim(),hash(b.password));
        await tx.run('INSERT INTO patients(user_id,age,gender) VALUES(?,?,?)',result.id,+b.age,b.gender);
        return result;
      });
      const token = crypto.randomBytes(32).toString('hex');
      await db.run('INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)',token,created.id,Date.now()+SESSION_TTL_SECONDS*1000);
      return send(res,201,{user:safe(created)},{'Set-Cookie':sessionCookie(token)});
    } catch (error) { return send(res,409,{error:isUniqueConstraint(error)?'An account with this email already exists.':'Could not create account.'}); }
  }
  if (method === 'POST' && p === '/api/login') {
    if (!b?.email || !b?.password) return send(res,400,{error:'Enter your email and password.'});
    if (db.isEphemeral) hostedSessionSecret();
    const user = await db.get('SELECT * FROM users WHERE LOWER(email)=LOWER(?) AND active=TRUE AND deleted_at IS NULL',b.email);
    if (!user) return send(res,401,{error:'Email or password is incorrect.'});
    const [salt,expected] = user.password_hash.split(':');
    const actual = crypto.scryptSync(String(b.password),salt,64);
    if (!crypto.timingSafeEqual(actual,Buffer.from(expected,'hex'))) return send(res,401,{error:'Email or password is incorrect.'});
    const token = db.isEphemeral ? createHostedSession(user) : crypto.randomBytes(32).toString('hex');
    if (!db.isEphemeral) await db.run('INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)',token,user.id,Date.now()+SESSION_TTL_SECONDS*1000);
    return send(res,200,{user:safe(user)},{'Set-Cookie':sessionCookie(token)});
  }
  const current = await auth(req);
  if (method === 'POST' && p === '/api/logout') {
    if (current && !db.isEphemeral) await db.run('DELETE FROM sessions WHERE token=?',current.token);
    return send(res,200,{ok:true},{'Set-Cookie':sessionCookie('',0)});
  }
  if (method === 'GET' && p === '/api/me') return send(res,200,{user:safe(current)});
  if (!current) return send(res,401,{error:'Please sign in to continue.'});

  if (p.startsWith('/api/admin/users')) {
    if (current.role !== 'admin') return send(res,403,{error:'Administrator access required.'});
    if (method === 'GET' && p === '/api/admin/users') return send(res,200,{users:await db.all('SELECT id,name,email,phone,username,role,active,created_at FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC,id DESC')});
    if (method === 'POST' && p === '/api/admin/users') {
      const role=b?.role,name=String(b?.name||'').trim(),email=String(b?.email||'').trim(),phone=String(b?.phone||'').trim(),username=String(b?.username||'').trim()||null,password=String(b?.password||'');
      if (!name || name.length>120 || !validEmail(email) || !validPhone(phone) || !['admin','doctor','patient'].includes(role) || password.length<10) return send(res,400,{error:'Enter a name, valid email and phone, supported role, and password of at least 10 characters.'});
      if (username && (username.length<3 || username.length>40 || !/^[\w.-]+$/.test(username))) return send(res,400,{error:'Username must be 3–40 letters, numbers, dots, underscores or hyphens.'});
      if (role==='doctor' && (!String(b.specialization||'').trim() || !String(b.qualification||'').trim() || !Number.isInteger(+b.experience) || +b.experience<0 || !Number.isInteger(+b.fee) || +b.fee<0)) return send(res,400,{error:'Complete the doctor specialization, qualification, experience and fee.'});
      if (role==='patient' && (!Number.isInteger(+b.age) || +b.age<1 || +b.age>120 || !['Female','Male','Non-binary','Prefer not to say'].includes(b.gender))) return send(res,400,{error:'Enter valid patient age and gender.'});
      try {
        const user = await db.transaction(async tx => {
          const created = await tx.get('INSERT INTO users(name,email,phone,password_hash,role,active,username) VALUES(?,?,?,?,?,?,?) RETURNING *',name,email,phone,hash(password),role,b.active!==false,username);
          if (role==='doctor') await tx.run('INSERT INTO doctors(user_id,specialization,qualification,experience,fee,bio) VALUES(?,?,?,?,?,?)',created.id,String(b.specialization).trim(),String(b.qualification).trim(),+b.experience,+b.fee,String(b.bio||'').trim());
          if (role==='patient') await tx.run('INSERT INTO patients(user_id,age,gender) VALUES(?,?,?)',created.id,+b.age,b.gender);
          return created;
        });
        return send(res,201,{user:{id:user.id,name:user.name,email:user.email,phone:user.phone,username:user.username,role:user.role,active:user.active,created_at:user.created_at}});
      } catch (error) { return send(res,409,{error:isUniqueConstraint(error)?'That email or username is already in use.':'Could not create the account.'}); }
    }
    const match=p.match(/^\/api\/admin\/users\/(\d+)(?:\/(status))?$/);
    if (match) {
      const id=+match[1],target=await db.get('SELECT * FROM users WHERE id=? AND deleted_at IS NULL',id);
      if (!target) return send(res,404,{error:'User not found.'});
      if (id===current.id && match[2]) return send(res,400,{error:'You cannot deactivate your own administrator account.'});
      if (method==='PATCH' && match[2]) {
        if (![true,false].includes(b?.active)) return send(res,400,{error:'Choose an account status.'});
        await db.transaction(async tx=>{await tx.run('UPDATE users SET active=? WHERE id=?',b.active,id);if(!b.active)await tx.run('DELETE FROM sessions WHERE user_id=?',id);});
        return send(res,200,{ok:true});
      }
      if (method==='PATCH' && !match[2]) {
        const name=String(b?.name||'').trim(),email=String(b?.email||'').trim(),phone=String(b?.phone||'').trim(),username=String(b?.username||'').trim()||null,role=b?.role;
        if (!name || name.length>120 || !validEmail(email) || !validPhone(phone) || !['admin','doctor','patient'].includes(role)) return send(res,400,{error:'Enter valid name, email, phone and account type.'});
        if (target.role!==role && target.role==='admin') return send(res,400,{error:'Administrator accounts cannot be changed to another role.'});
        try {
          const user=await db.transaction(async tx=>{
            await tx.run('UPDATE users SET name=?,email=?,phone=?,username=?,role=? WHERE id=?',name,email,phone,username,role,id);
            if(target.role!==role){await tx.run('DELETE FROM sessions WHERE user_id=?',id);if(target.role==='doctor')await tx.run('DELETE FROM doctors WHERE user_id=?',id);if(target.role==='patient')await tx.run('DELETE FROM patients WHERE user_id=?',id);if(role==='doctor')await tx.run("INSERT INTO doctors(user_id,specialization,qualification) VALUES(?,?,'Not specified')",id,String(b.specialization||'General').trim());if(role==='patient')await tx.run("INSERT INTO patients(user_id,age,gender) VALUES(?,18,'Prefer not to say')",id);} else if(role==='doctor') await tx.run("UPDATE doctors SET specialization=?,qualification=?,experience=?,fee=? WHERE user_id=?",String(b.specialization||'General').trim(),String(b.qualification||'Not specified').trim(),Math.max(0,+b.experience||0),Math.max(0,+b.fee||0),id);
            return tx.get('SELECT id,name,email,phone,username,role,active,created_at FROM users WHERE id=?',id);
          });
          return send(res,200,{user});
        } catch(error) { return send(res,409,{error:isUniqueConstraint(error)?'That email or username is already in use.':'Could not update this account.'}); }
      }
      if (method==='DELETE' && !match[2]) {
        if (id===current.id || target.role==='admin') return send(res,403,{error:'Administrator accounts are protected from deletion.'});
        await db.transaction(async tx=>{await tx.run('UPDATE users SET active=FALSE,deleted_at=CURRENT_TIMESTAMP WHERE id=?',id);await tx.run('DELETE FROM sessions WHERE user_id=?',id);});
        return send(res,200,{ok:true});
      }
    }
    return send(res,404,{error:'Not found.'});
  }

  if (method==='GET' && p==='/api/stats') {
    if (current.role==='admin') {
      const [counts,appt]=await Promise.all([
        db.get("SELECT COUNT(*) FILTER(WHERE role='patient') AS patients,COUNT(*) FILTER(WHERE role='doctor') AS doctors,COUNT(*) FILTER(WHERE active) AS active,COUNT(*) FILTER(WHERE NOT active) AS inactive FROM users WHERE deleted_at IS NULL"),
        db.get("SELECT COUNT(*) AS total,COUNT(*) FILTER(WHERE status IN ('Scheduled','Rescheduled') AND date>=CURRENT_DATE) AS upcoming,COUNT(*) FILTER(WHERE status='Completed') AS completed,COUNT(*) FILTER(WHERE status='Cancelled') AS cancelled FROM appointments")
      ]);
      return send(res,200,{stats:{...counts,...appt}});
    }
    const column=current.role==='doctor'?'doctor_id':'patient_id';
    const stats=await db.get(`SELECT COUNT(*) AS total,COUNT(*) FILTER(WHERE status IN ('Scheduled','Rescheduled') AND date>=CURRENT_DATE) AS upcoming,COUNT(*) FILTER(WHERE status='Completed') AS completed,COUNT(*) FILTER(WHERE status='Cancelled') AS cancelled FROM appointments WHERE ${column}=?`,current.id);
    return send(res,200,{stats});
  }
  if (method==='GET' && p==='/api/appointments') {
    let sql=`SELECT a.*,p.name patient_name,p.email patient_email,p.phone patient_phone,d.name doctor_name,dr.specialization,dr.fee FROM appointments a JOIN users p ON p.id=a.patient_id JOIN users d ON d.id=a.doctor_id JOIN doctors dr ON dr.user_id=d.id`;
    const params=[];if(current.role==='patient'){sql+=' WHERE a.patient_id=?';params.push(current.id);}else if(current.role==='doctor'){sql+=' WHERE a.doctor_id=?';params.push(current.id);}sql+=' ORDER BY a.date DESC,a.time DESC';
    return send(res,200,{appointments:await db.all(sql,...params)});
  }
  if (method==='POST' && p==='/api/appointments') {
    if (current.role!=='patient') return send(res,403,{error:'Only patients can book appointments.'});
    if(!validDate(b?.date)||!validTime(b?.time))return send(res,400,{error:'That date or time is not available.'});
    const doc=await db.get('SELECT d.*,u.active FROM doctors d JOIN users u ON u.id=d.user_id WHERE d.user_id=? AND u.deleted_at IS NULL',+b?.doctorId);
    const dt=new Date(`${b?.date}T${b?.time}:00`);
    if(!doc||!doc.active)return send(res,404,{error:'Doctor not found.'});
    if(!/^\d{4}-\d{2}-\d{2}$/.test(b?.date||'')||Number.isNaN(dt.valueOf())||dt<=new Date()||!doc.slots.split(',').includes(b.time)||!doc.days.split(',').includes(['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(`${b.date}T12:00`).getDay()]))return send(res,400,{error:'That date or time is not available.'});
    try {
      const appointment=await db.transaction(async tx=>{
        const conflict=await tx.get("SELECT 1 FROM appointments WHERE doctor_id=? AND date=? AND time=? AND status IN ('Scheduled','Rescheduled')",doc.user_id,b.date,b.time);
        if(conflict)throw Object.assign(new Error('This slot was just booked. Choose another time.'),{status:409});
        const mine=await tx.get("SELECT 1 FROM appointments WHERE patient_id=? AND date=? AND time=? AND status IN ('Scheduled','Rescheduled')",current.id,b.date,b.time);
        if(mine)throw Object.assign(new Error('You already have an appointment at that time.'),{status:409});
        const created=await tx.get('INSERT INTO appointments(patient_id,doctor_id,date,time,type) VALUES(?,?,?,?,?) RETURNING id',current.id,doc.user_id,b.date,b.time,b.type==='Video'?'Video':'In person');
        await tx.run('INSERT INTO history(appointment_id,previous_status,new_status,changed_by) VALUES(?,NULL,?,?)',created.id,'Scheduled',current.id);
        return created;
      });
      return send(res,201,{appointmentId:appointment.id});
    } catch(error) {
      if(error.status)return send(res,error.status,{error:error.message});
      if(isUniqueConstraint(error))return send(res,409,{error:'This slot was just booked. Choose another time.'});
      console.error('Appointment booking failed:',error);
      return send(res,500,{error:'Could not book this appointment.'});
    }
  }
  const rescheduleMatch=p.match(/^\/api\/appointments\/(\d+)\/reschedule$/);
  if(method==='PATCH'&&rescheduleMatch){
    const appt=await db.get('SELECT * FROM appointments WHERE id=?',+rescheduleMatch[1]);
    if(!appt)return send(res,404,{error:'Appointment not found.'});
    if(current.role!=='doctor'||appt.doctor_id!==current.id)return send(res,403,{error:'Only the assigned doctor can reschedule this appointment.'});
    if(!['Scheduled','Rescheduled'].includes(appt.status))return send(res,400,{error:'Only upcoming appointments can be rescheduled.'});
    const doctor=await db.get('SELECT * FROM doctors WHERE user_id=?',current.id);
    const date=String(b?.date||''),time=String(b?.time||'');
    const dateValue=validDate(date)?new Date(`${date}T12:00:00Z`):null;
    const isValidDate=!!dateValue;
    const day=isValidDate?['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][dateValue.getUTCDay()]:null;
    const at=new Date(`${date}T${time}:00`);
    if(!doctor||!isValidDate||!validTime(time)||Number.isNaN(at.valueOf())||at<=new Date()||!doctor.slots.split(',').includes(time)||!doctor.days.split(',').includes(day))return send(res,400,{error:'That date or time is not available.'});
    try {
      await db.transaction(async tx=>{
        const conflict=await tx.get("SELECT 1 FROM appointments WHERE doctor_id=? AND date=? AND time=? AND id<>? AND status IN ('Scheduled','Rescheduled')",current.id,date,time,appt.id);
        if(conflict)throw Object.assign(new Error('This slot is already booked. Choose another time.'),{status:409});
        await tx.run("UPDATE appointments SET date=?,time=?,status='Rescheduled' WHERE id=?",date,time,appt.id);
        await tx.run("INSERT INTO history(appointment_id,previous_status,new_status,changed_by) VALUES(?,?,?,?)",appt.id,appt.status,'Rescheduled',current.id);
      });
      return send(res,200,{ok:true});
    } catch(error) {
      if(error.status)return send(res,error.status,{error:error.message});
      if(isUniqueConstraint(error))return send(res,409,{error:'This slot is already booked. Choose another time.'});
      console.error('Appointment rescheduling failed:',error);
      return send(res,500,{error:'Could not reschedule this appointment.'});
    }
  }
  const statusMatch=p.match(/^\/api\/appointments\/(\d+)\/status$/);
  if(method==='PATCH'&&statusMatch){
    const appt=await db.get('SELECT * FROM appointments WHERE id=?',+statusMatch[1]);if(!appt)return send(res,404,{error:'Appointment not found.'});
    if((current.role==='patient'&&appt.patient_id!==current.id)||(current.role==='doctor'&&appt.doctor_id!==current.id))return send(res,403,{error:'Not authorized.'});
    const allowed=['Completed','Cancelled'];if(!['Scheduled','Rescheduled'].includes(appt.status)||!allowed.includes(b?.status)||(current.role==='patient'&&b.status!=='Cancelled')||(current.role==='doctor'&&!allowed.includes(b.status)))return send(res,400,{error:'That status change is not allowed.'});
    await db.transaction(async tx=>{await tx.run('UPDATE appointments SET status=? WHERE id=?',b.status,appt.id);await tx.run('INSERT INTO history(appointment_id,previous_status,new_status,changed_by) VALUES(?,?,?,?)',appt.id,appt.status,b.status,current.id);});
    return send(res,200,{ok:true});
  }
  if(method==='GET'&&p==='/api/history'){
    let sql='SELECT h.*,a.date,a.time,p.name patient_name,d.name doctor_name FROM history h JOIN appointments a ON a.id=h.appointment_id JOIN users p ON p.id=a.patient_id JOIN users d ON d.id=a.doctor_id';const params=[];if(current.role==='patient'){sql+=' WHERE a.patient_id=?';params.push(current.id);}else if(current.role==='doctor'){sql+=' WHERE a.doctor_id=?';params.push(current.id);}sql+=' ORDER BY h.changed_at DESC';return send(res,200,{history:await db.all(sql,...params)});
  }
  if(current.role==='admin'&&method==='GET'&&p==='/api/patients')return send(res,200,{patients:await db.all("SELECT id,name,email,phone,created_at FROM users WHERE role='patient' AND deleted_at IS NULL ORDER BY created_at DESC")});
  if(current.role==='admin'&&method==='POST'&&p==='/api/doctors'){
    const name=String(b?.name||'').trim(),email=String(b?.email||'').trim(),phone=String(b?.phone||'').trim(),specialization=String(b?.specialization||'').trim(),qualification=String(b?.qualification||'').trim(),password=String(b?.password||'');
    if(!name||name.length>120||!validEmail(email)||!validPhone(phone)||!specialization||!qualification||!Number.isInteger(+b?.experience)||+b?.experience<0||!Number.isInteger(+b?.fee)||+b?.fee<0||password.length<10)return send(res,400,{error:'Enter valid doctor details and a password of at least 10 characters.'});
    try { await db.transaction(async tx=>{const created=await tx.get("INSERT INTO users(name,email,phone,password_hash,role) VALUES(?,?,?,?,'doctor') RETURNING id",name,email,phone,hash(password));await tx.run('INSERT INTO doctors(user_id,specialization,qualification,experience,fee,bio,days,slots) VALUES(?,?,?,?,?,?,?,?)',created.id,specialization,qualification,+b.experience,+b.fee,String(b.bio||'').trim(),b.days||'Mon,Tue,Wed,Thu,Fri',b.slots||'09:00,10:00,11:00,14:00');});return send(res,201,{ok:true}); }
    catch(error) {
      if(isUniqueConstraint(error))return send(res,409,{error:'Could not add doctor. That email is already in use.'});
      console.error('Doctor creation failed:',error);
      return send(res,500,{error:'Could not add doctor.'});
    }
  }
  if(current.role==='admin'&&method==='GET'&&p==='/api/admin/appointments')return send(res,200,{appointments:await db.all('SELECT a.*,p.name patient_name,d.name doctor_name,dr.specialization FROM appointments a JOIN users p ON p.id=a.patient_id JOIN users d ON d.id=a.doctor_id JOIN doctors dr ON dr.user_id=d.id ORDER BY a.date DESC,a.time DESC')});
  return send(res,404,{error:'Not found.'});
}

let schemaPromise;
function ensureSchema(){
  if(!schemaPromise)schemaPromise=db.ensureSchema().catch(error=>{schemaPromise=null;throw error;});
  return schemaPromise;
}

async function apiHandler(req,res){
  const url=new URL(req.url,'http://localhost');
  if(!url.pathname.startsWith('/api/'))return send(res,404,{error:'Not found.'});
  try{await ensureSchema();await api(req,res,url);}
  catch(error){console.error('API request failed:',req.method,url.pathname,error);send(res,error.status||500,{error:error.status?error.message:'Something went wrong.'});}
}

const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname.startsWith('/api/')){await apiHandler(req,res);return;}
  let file;try{file=path.resolve(PUBLIC_DIR,url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1)));}catch{return send(res,400,{error:'Invalid path.'});}
  if(file!==PUBLIC_DIR&&!file.startsWith(PUBLIC_DIR+path.sep))return send(res,403,{error:'Forbidden'});
  if(!fs.existsSync(file)||fs.statSync(file).isDirectory())file=path.join(PUBLIC_DIR,'index.html');
  res.writeHead(200,{
    'Content-Type':mime[path.extname(file)]||'application/octet-stream',
    'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'strict-origin-when-cross-origin',
    'X-Frame-Options':'DENY'
  });fs.createReadStream(file).pipe(res);
});

if(require.main===module){
  ensureSchema().then(()=>server.listen(PORT,'0.0.0.0',()=>console.log(`MediConnect connected to ${db.isEphemeral?'temporary demo':'local persistent'} SQLite and listening on ${PORT}`)))
    .catch(error=>{console.error('Database initialization failed:',error);process.exitCode=1;});
}

module.exports=apiHandler;
