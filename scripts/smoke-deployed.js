const base=String(process.env.SMOKE_BASE_URL||'').replace(/\/$/,'');
if(!base)throw new Error('Set SMOKE_BASE_URL to the deployed MediConnect origin.');
const accounts=[
  ['admin',process.env.SMOKE_ADMIN_EMAIL,process.env.SMOKE_ADMIN_PASSWORD],
  ['doctor',process.env.SMOKE_DOCTOR_EMAIL,process.env.SMOKE_DOCTOR_PASSWORD],
  ['patient',process.env.SMOKE_PATIENT_EMAIL,process.env.SMOKE_PATIENT_PASSWORD],
];
if(accounts.some(([,email,password])=>!email||!password))throw new Error('Set SMOKE_*_EMAIL and SMOKE_*_PASSWORD for admin, doctor and patient test accounts.');

async function request(path,{method='GET',cookie,body}={}){
  const headers={};if(cookie)headers.Cookie=cookie;if(body)headers['Content-Type']='application/json';
  const response=await fetch(`${base}/api${path}`,{method,headers,body:body?JSON.stringify(body):undefined,redirect:'manual'});
  let data={};try{data=await response.json()}catch{}
  return {response,data};
}
async function main(){
  for(const [role,email,password] of accounts){
    const login=await request('/login',{method:'POST',body:{email,password}});
    if(login.response.status!==200)throw new Error(`${role} login failed (${login.response.status}): ${login.data.error||'no response message'}`);
    const setCookies=login.response.headers.getSetCookie?.()||[];
    const session=(setCookies.find(x=>x.startsWith('mc_session='))||'').split(';')[0];
    if(!session)throw new Error(`${role} login returned no mc_session cookie.`);
    const [me,stats,appointments]=await Promise.all([
      request('/me',{cookie:session}),request('/stats',{cookie:session}),
      request(role==='admin'?'/admin/appointments':'/appointments',{cookie:session})
    ]);
    if(me.response.status!==200||me.data.user?.role!==role)throw new Error(`${role} profile check failed (${me.response.status}).`);
    if(stats.response.status!==200)throw new Error(`${role} overview stats failed (${stats.response.status}): ${stats.data.error||''}`);
    if(appointments.response.status!==200)throw new Error(`${role} appointment overview failed (${appointments.response.status}): ${appointments.data.error||''}`);
    console.log(`${role}: login, profile, overview stats and appointment data passed`);
    const logout=await request('/logout',{method:'POST',cookie:session});
    const after=await request('/stats',{cookie:session});
    if(logout.response.status!==200||after.response.status!==401)throw new Error(`${role} logout/session invalidation failed.`);
    console.log(`${role}: logout and protected-route rejection passed`);
  }
  const expired=await request('/stats',{cookie:'mc_session=invalid-test-token'});
  if(expired.response.status!==401)throw new Error('Invalid session was not rejected.');
  console.log('invalid session: protected route returned 401 as expected');
}
main().catch(error=>{console.error('Deployed smoke test failed:',error.message);process.exitCode=1;});
