const test = require('node:test');
const assert = require('node:assert/strict');
const vercelConfig = require('../vercel.json');

let currentUser = null;
let appointment = null;
let doctor = null;
const writes = [];
const queries = [];
const listQueries = [];
const database = {
  ensureSchema: async () => {},
  get: async (sql, tokenOrId) => {
    queries.push(sql);
    if (sql === 'SELECT 1 AS ok') return {ok:1};
    if (sql.includes('FROM sessions s JOIN users')) return currentUser && tokenOrId === 'test-token' ? { ...currentUser, token:tokenOrId } : null;
    if (sql === 'SELECT * FROM appointments WHERE id=?') return appointment;
    if (sql === 'SELECT * FROM doctors WHERE user_id=?') return doctor;
    return null;
  },
  all: async sql => {
    listQueries.push(sql);
    return sql.includes('JOIN doctors') ? [{
    id:7,name:'Doctor Example',
    specialization:'General',qualification:'MD',experience:4,fee:80,bio:'',
    days:'Mon,Tue,Wed,Thu,Fri,Sat,Sun',slots:'09:00',image:''
    }] : [];
  },
  run: async () => {},
  transaction: async work => work({
    get: async () => null,
    run: async (sql,...params) => { writes.push({sql,params}); }
  })
};
const databasePath = require.resolve('../database.js');
require.cache[databasePath] = {
  id:databasePath,filename:databasePath,loaded:true,exports:database,children:[],paths:[]
};
const handler = require('../server.js');
const vercelHandler = require('../api/index.js');

function request(method,url,{body,cookie,entry=handler}={}){
  const req={method,url,headers:{cookie:cookie||''}};
  if(body!==undefined)req[Symbol.asyncIterator]=async function*(){yield Buffer.from(JSON.stringify(body))};
  const res={
    status:0,headers:{},payload:'',
    writeHead(status,headers){this.status=status;this.headers=headers},
    end(payload){this.payload=payload}
  };
  return entry(req,res).then(()=>({status:res.status,headers:res.headers,body:JSON.parse(res.payload||'{}')}));
}

test.beforeEach(()=>{
  currentUser={id:42,role:'doctor'};
  appointment={id:5,patient_id:8,doctor_id:42,status:'Scheduled'};
  doctor={user_id:42,days:'Mon,Tue,Wed,Thu,Fri,Sat,Sun',slots:'09:00,10:00'};
  writes.length=0;
  queries.length=0;
  listQueries.length=0;
});

test('public doctor listing omits email and phone',async()=>{
  const result=await request('GET','/api/doctors');
  assert.equal(result.status,200);
  assert.equal('email' in result.body.doctors[0],false);
  assert.equal('phone' in result.body.doctors[0],false);
  assert.doesNotMatch(listQueries[0],/u\.(email|phone)/i);
});

test('Vercel rewrite router forwards the original API path',async()=>{
  const result=await request('GET','/api/index?path=doctors',{entry:vercelHandler});
  assert.equal(result.status,200);
  assert.equal(result.body.doctors[0].name,'Doctor Example');
});

test('Vercel serves the homepage through the public static entry point',()=>{
  assert.deepEqual(vercelConfig.rewrites[0],{source:'/',destination:'/index.html'});
});

test('Vercel serves public and role dashboard paths through the SPA entry point',()=>{
  const sources=vercelConfig.rewrites.map(route=>route.source);
  assert.equal(new Set(sources).size,sources.length,'Vercel rewrite sources should be unique');
  const rewrites=new Map(vercelConfig.rewrites.map(route=>[route.source,route.destination]));
  for(const path of ['/login','/register','/about','/doctors','/patient','/patient/:path*','/doctor','/doctor/:path*','/admin','/admin/:path*']) {
    assert.equal(rewrites.get(path),'/index.html',`${path} should resolve to the frontend`);
  }
  assert.equal(rewrites.get('/api/:path*'),'/api/index?path=:path*');
});

test('non-API paths never receive an authentication error from the API handler',async()=>{
  const result=await request('GET','/');
  assert.equal(result.status,404);
  assert.deepEqual(result.body,{error:'Not found.'});
});

test('database health endpoint reports connectivity without authentication',async()=>{
  const result=await request('GET','/api/health');
  assert.equal(result.status,200);
  assert.deepEqual(result.body,{ok:true,database:'connected',storage:'local-persistent'});
});

test('hosted health endpoint labels storage as temporary',async()=>{
  database.isEphemeral=true;
  try {
    const result=await request('GET','/api/health');
    assert.equal(result.status,200);
    assert.equal(result.headers['X-Storage-Mode'],'temporary-demo');
    assert.deepEqual(result.body,{ok:true,database:'connected',storage:'temporary-per-instance'});
  } finally {
    database.isEphemeral=false;
  }
});

test('protected appointment endpoint rejects requests without a session',async()=>{
  const result=await request('GET','/api/appointments');
  assert.equal(result.status,401);
});

test('doctor reschedule updates appointment time and records history',async()=>{
  const result=await request('PATCH','/api/appointments/5/reschedule',{
    cookie:'mc_session=test-token',body:{date:'2099-01-05',time:'10:00'}
  });
  assert.equal(result.status,200);
  assert.equal(writes.length,2);
  assert.match(writes[0].sql,/UPDATE appointments SET date=\?,time=\?,status='Rescheduled'/);
  assert.deepEqual(writes[0].params,['2099-01-05','10:00',5]);
  assert.match(writes[1].sql,/INSERT INTO history/);
});

test('rescheduling rejects impossible calendar dates',async()=>{
  const result=await request('PATCH','/api/appointments/5/reschedule',{
    cookie:'mc_session=test-token',body:{date:'2099-02-31',time:'10:00'}
  });
  assert.equal(result.status,400);
  assert.equal(writes.length,0);
});

test('only the assigned doctor can reschedule an appointment',async()=>{
  appointment={...appointment,doctor_id:43};
  const result=await request('PATCH','/api/appointments/5/reschedule',{
    cookie:'mc_session=test-token',body:{date:'2099-01-05',time:'10:00'}
  });
  assert.equal(result.status,403);
  assert.equal(writes.length,0);
});

test('upcoming statistics include rescheduled appointments',async()=>{
  const result=await request('GET','/api/stats',{cookie:'mc_session=test-token'});
  assert.equal(result.status,200);
  assert.ok(queries.some(sql=>sql.includes("status IN ('Scheduled','Rescheduled')")));
});

test('doctor creation requires an explicit password',async()=>{
  currentUser={id:1,role:'admin'};
  const result=await request('POST','/api/doctors',{
    cookie:'mc_session=test-token',
    body:{name:'New Doctor',email:'doctor@example.test',phone:'+15555550123',specialization:'General',qualification:'MD',experience:3,fee:80}
  });
  assert.equal(result.status,400);
  assert.equal(writes.length,0);
});
