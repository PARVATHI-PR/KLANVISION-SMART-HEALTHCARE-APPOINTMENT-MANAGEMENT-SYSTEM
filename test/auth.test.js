const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname,'..');
const databaseModule = path.join(root,'database.js');
const serverModule = path.join(root,'server.js');

function temporaryDirectory(t) {
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mediconnect-auth-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  return directory;
}

function runAuthScript(directory,environment,script) {
  const env={...process.env,...environment,TEMP:directory,TMP:directory};
  if(environment.SESSION_SECRET===null)delete env.SESSION_SECRET;
  if(!Object.hasOwn(environment,'VERCEL'))delete env.VERCEL;
  const source=`
    const db=require(${JSON.stringify(databaseModule)});
    const handler=require(${JSON.stringify(serverModule)});
    async function request(method,url,body,cookie){
      const req={method,url,headers:{cookie:cookie||''}};
      if(body!==undefined)req[Symbol.asyncIterator]=async function*(){yield Buffer.from(JSON.stringify(body))};
      const res={status:0,headers:{},body:'',writeHead(status,headers){this.status=status;this.headers=headers},end(body){this.body=body}};
      await handler(req,res);
      return {...res,json:JSON.parse(res.body||'{}')};
    }
    (async()=>{try{${script}}finally{await db.close()}})().catch(error=>{console.error(error);process.exitCode=1});
  `;
  return execFileSync(process.execPath,['-e',source],{cwd:root,env,encoding:'utf8'}).trim();
}

test('local login persists a session and logout invalidates it',t=>{
  const directory=temporaryDirectory(t);
  const databasePath=path.join(directory,'local.sqlite');
  const output=runAuthScript(directory,{MEDICONNECT_DB_PATH:databasePath},`
    let response=await request('POST','/api/login',{email:'patient@mediconnect.test',password:'incorrect'});
    if(response.status!==401)throw Error('Invalid credentials were accepted');
    response=await request('POST','/api/login',{email:'patient@mediconnect.test',password:'PatientDemo123!'});
    if(response.status!==200)throw Error('Valid login failed');
    const cookie=response.headers['Set-Cookie'];
    for(const flag of ['HttpOnly','SameSite=Lax','Path=/','Max-Age=2592000'])if(!cookie.includes(flag))throw Error('Missing local cookie flag: '+flag);
    if(cookie.includes('Secure'))throw Error('Local HTTP cookie should not require Secure');
    const token=cookie.split(';')[0];
    const me=await request('GET','/api/me',undefined,token);
    if(me.json.user?.email!=='patient@mediconnect.test')throw Error('Local session was not recognized');
    const sessions=await db.get('SELECT COUNT(*) AS count FROM sessions');
    if(sessions.count!==1)throw Error('Login did not persist a local session');
    const logout=await request('POST','/api/logout',{},token);
    if(logout.status!==200||!logout.headers['Set-Cookie'].includes('Max-Age=0'))throw Error('Logout did not clear the cookie');
    const blocked=await request('GET','/api/stats',undefined,token);
    const remaining=await db.get('SELECT COUNT(*) AS count FROM sessions');
    if(blocked.status!==401||remaining.count!==0)throw Error('Logout did not invalidate the local session');
    console.log('local-auth-pass');
  `);
  assert.equal(output,'local-auth-pass');
});

test('hosted accepts a session secret with exactly 32 bytes',t=>{
  const directory=temporaryDirectory(t);
  const output=runAuthScript(directory,{VERCEL:'1',VERCEL_ENV:'production',SESSION_SECRET:'s'.repeat(32)},`
    const login=await request('POST','/api/login',{email:'patient@mediconnect.test',password:'PatientDemo123!'});
    if(login.status!==200)throw Error('Exactly 32 secret bytes were rejected');
    const cookie=login.headers['Set-Cookie'].split(';')[0];
    const me=await request('GET','/api/me',undefined,cookie);
    if(me.json.user?.email!=='patient@mediconnect.test')throw Error('Session did not verify with the configured environment secret');
    console.log('32-byte-secret-pass');
  `);
  assert.equal(output,'32-byte-secret-pass');
});

test('hosted missing session secret is diagnosed when login is requested',t=>{
  const directory=temporaryDirectory(t);
  const output=runAuthScript(directory,{VERCEL:'1',VERCEL_ENV:'production',SESSION_SECRET:null},`
    const doctors=await request('GET','/api/doctors');
    const login=await request('POST','/api/login',{email:'patient@mediconnect.test',password:'PatientDemo123!'});
    if(doctors.status!==200)throw Error('Missing session configuration blocked the public API');
    if(login.status!==503||!login.json.error.includes('production deployment: missing'))throw Error('Missing secret was not diagnosed safely');
    console.log('missing-secret-diagnosed');
  `);
  assert.equal(output,'missing-secret-diagnosed');
});

test('hosted rejects a session secret shorter than 32 bytes',t=>{
  const directory=temporaryDirectory(t);
  const output=runAuthScript(directory,{VERCEL:'1',VERCEL_ENV:'preview',SESSION_SECRET:'s'.repeat(31)},`
    const login=await request('POST','/api/login',{email:'patient@mediconnect.test',password:'PatientDemo123!'});
    if(login.status!==503||!login.json.error.includes('preview deployment: too short (31 bytes)'))throw Error('Short secret was not rejected with a safe diagnostic');
    console.log('short-secret-rejected');
  `);
  assert.equal(output,'short-secret-rejected');
});

test('hosted reads the session secret from runtime environment after module load',t=>{
  const directory=temporaryDirectory(t);
  const output=runAuthScript(directory,{VERCEL:'1',VERCEL_ENV:'preview',SESSION_SECRET:null},`
    process.env.SESSION_SECRET='r'.repeat(32);
    const login=await request('POST','/api/login',{email:'patient@mediconnect.test',password:'PatientDemo123!'});
    if(login.status!==200)throw Error('Runtime environment secret was not loaded');
    const me=await request('GET','/api/me',undefined,login.headers['Set-Cookie'].split(';')[0]);
    if(me.json.user?.email!=='patient@mediconnect.test')throw Error('Runtime-loaded secret did not verify session');
    console.log('runtime-secret-pass');
  `);
  assert.equal(output,'runtime-secret-pass');
});

test('Vercel stateless sessions survive a different function instance and enforce expiry',t=>{
  const firstDirectory=temporaryDirectory(t);
  const secondDirectory=temporaryDirectory(t);
  const secret=crypto.randomBytes(32).toString('base64url');
  const firstOutput=runAuthScript(firstDirectory,{VERCEL:'1',SESSION_SECRET:secret},`
    let response=await request('POST','/api/login',{email:'patient@mediconnect.test',password:'incorrect'});
    if(response.status!==401)throw Error('Invalid credentials were accepted');
    response=await request('POST','/api/login',{email:'patient@mediconnect.test',password:'PatientDemo123!'});
    if(response.status!==200)throw Error('Valid login failed');
    const cookie=response.headers['Set-Cookie'];
    for(const flag of ['HttpOnly','Secure','SameSite=Lax','Path=/','Max-Age=28800'])if(!cookie.includes(flag))throw Error('Missing hosted cookie flag: '+flag);
    const token=cookie.split(';')[0];
    const me=await request('GET','/api/me',undefined,token);
    if(me.json.user?.role!=='patient')throw Error('Hosted session was not recognized');
    const blocked=await request('GET','/api/admin/users',undefined,token);
    if(blocked.status!==403)throw Error('Patient role was not enforced');
    const logout=await request('POST','/api/logout',{},token);
    const afterLogout=await request('GET','/api/stats');
    if(logout.status!==200||!logout.headers['Set-Cookie'].includes('Max-Age=0')||afterLogout.status!==401)throw Error('Hosted logout did not clear the browser session');
    const registration=await request('POST','/api/register',{});
    if(registration.status!==503)throw Error('Hosted registration should not claim temporary accounts are persistent');
    const claims={email:'patient@mediconnect.test',issuedAt:Math.floor(Date.now()/1000)-28810,expiresAt:Math.floor(Date.now()/1000)-10};
    const payload=Buffer.from(JSON.stringify(claims)).toString('base64url');
    const signature=require('node:crypto').createHmac('sha256',process.env.SESSION_SECRET).update(payload).digest('base64url');
    const expired=await request('GET','/api/stats',undefined,'mc_session=v1.'+payload+'.'+signature);
    if(expired.status!==401)throw Error('Expired hosted session was accepted');
    console.log(token);
  `);
  const token=firstOutput.split(/\r?\n/).pop();
  assert.match(token,/^mc_session=v1\./);

  const secondOutput=runAuthScript(secondDirectory,{VERCEL:'1',SESSION_SECRET:secret},`
    const me=await request('GET','/api/me',undefined,${JSON.stringify(token)});
    const appointments=await request('GET','/api/appointments',undefined,${JSON.stringify(token)});
    if(me.status!==200||me.json.user?.email!=='patient@mediconnect.test')throw Error('Session did not survive a fresh function instance');
    if(appointments.status!==200||appointments.json.appointments.length<1)throw Error('Cross-instance dashboard data failed');
    console.log('cross-instance-auth-pass');
  `);
  assert.equal(secondOutput,'cross-instance-auth-pass');

  const rejectedOutput=runAuthScript(secondDirectory,{VERCEL:'1',SESSION_SECRET:crypto.randomBytes(32).toString('base64url')},`
    const me=await request('GET','/api/me',undefined,${JSON.stringify(token)});
    const stats=await request('GET','/api/stats',undefined,${JSON.stringify(token)});
    if(me.json.user!==null||stats.status!==401)throw Error('Session signed with another secret was accepted');
    console.log('wrong-secret-rejected');
  `);
  assert.equal(rejectedOutput,'wrong-secret-rejected');
});
