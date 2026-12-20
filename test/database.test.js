const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const databaseModule = path.resolve(__dirname,'..','database.js');

function runDatabaseScript(databasePath,script) {
  const env = { ...process.env, MEDICONNECT_DB_PATH:databasePath };
  delete env.VERCEL;
  return execFileSync(process.execPath,['-e',`
    const db=require(${JSON.stringify(databaseModule)});
    (async()=>{${script}})().catch(error=>{console.error(error);process.exitCode=1});
  `],{cwd:path.dirname(databaseModule),env,encoding:'utf8'});
}

function temporaryDatabase(t) {
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mediconnect-test-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  return path.join(directory,'test.sqlite');
}

test('SQLite initializes idempotent demo data and preserves local records after restart',t=>{
  const databasePath=temporaryDatabase(t);
  runDatabaseScript(databasePath,`
    await db.ensureSchema();
    const users=await db.get('SELECT COUNT(*) AS count FROM users');
    const doctors=await db.get('SELECT COUNT(*) AS count FROM doctors');
    const appointments=await db.get('SELECT COUNT(*) AS count FROM appointments');
    const history=await db.get('SELECT COUNT(*) AS count FROM history');
    if(users.count!==4||doctors.count!==2||appointments.count!==1||history.count!==1)throw Error('Unexpected seeded row counts');
    await db.run("INSERT INTO users(name,email,phone,password_hash,role) VALUES('Local Test','persist@example.test','+15555550199','hash','patient')");
    await db.run('UPDATE users SET active=? WHERE email=?',false,'patient@mediconnect.test');
    await db.close();
  `);
  runDatabaseScript(databasePath,`
    await db.ensureSchema();
    const users=await db.get('SELECT COUNT(*) AS count FROM users');
    const appointments=await db.get('SELECT COUNT(*) AS count FROM appointments');
    const history=await db.get('SELECT COUNT(*) AS count FROM history');
    const local=await db.get("SELECT name FROM users WHERE email='persist@example.test'");
    const patient=await db.get("SELECT active FROM users WHERE email='patient@mediconnect.test'");
    if(users.count!==5||appointments.count!==1||history.count!==1||local?.name!=='Local Test'||patient?.active!==0)throw Error('SQLite data did not persist across initialization');
    await db.close();
  `);
});

test('SQLite initialization migrates legacy appointments without losing history or foreign keys',t=>{
  const databasePath=temporaryDatabase(t);
  const env={...process.env,MEDICONNECT_DB_PATH:databasePath};
  delete env.VERCEL;
  execFileSync(process.execPath,['-e',`
    const {DatabaseSync}=require('node:sqlite');
    const db=new DatabaseSync(${JSON.stringify(databasePath)});
    db.exec(\`
      PRAGMA foreign_keys=ON;
      CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE COLLATE NOCASE,phone TEXT NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE patients(user_id INTEGER PRIMARY KEY REFERENCES users(id),age INTEGER NOT NULL,gender TEXT NOT NULL);
      CREATE TABLE doctors(user_id INTEGER PRIMARY KEY REFERENCES users(id),specialization TEXT NOT NULL,qualification TEXT NOT NULL,experience INTEGER NOT NULL DEFAULT 0,fee INTEGER NOT NULL DEFAULT 0,bio TEXT NOT NULL DEFAULT '',days TEXT NOT NULL DEFAULT 'Mon,Tue,Wed,Thu,Fri',slots TEXT NOT NULL DEFAULT '09:00,10:00',image TEXT NOT NULL DEFAULT '');
      CREATE TABLE appointments(id INTEGER PRIMARY KEY AUTOINCREMENT,patient_id INTEGER NOT NULL REFERENCES users(id),doctor_id INTEGER NOT NULL REFERENCES users(id),date TEXT NOT NULL,time TEXT NOT NULL,type TEXT NOT NULL DEFAULT 'In person',status TEXT NOT NULL DEFAULT 'Scheduled',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(doctor_id,date,time));
      CREATE TABLE history(id INTEGER PRIMARY KEY AUTOINCREMENT,appointment_id INTEGER NOT NULL REFERENCES appointments(id),previous_status TEXT,new_status TEXT NOT NULL,changed_by INTEGER NOT NULL REFERENCES users(id),changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE sessions(token TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at INTEGER NOT NULL);
      INSERT INTO users(id,name,email,phone,password_hash,role) VALUES(10,'Old Patient','old-patient@example.test','+15555550110','hash','patient'),(11,'Old Doctor','old-doctor@example.test','+15555550111','hash','doctor');
      INSERT INTO patients(user_id,age,gender) VALUES(10,32,'Prefer not to say');
      INSERT INTO doctors(user_id,specialization,qualification) VALUES(11,'General Medicine','MD');
      INSERT INTO appointments(id,patient_id,doctor_id,date,time,status) VALUES(20,10,11,'2099-01-02','09:00','Scheduled');
      INSERT INTO history(appointment_id,previous_status,new_status,changed_by) VALUES(20,NULL,'Scheduled',10);
    \`);
    db.close();
  `],{cwd:path.dirname(databaseModule),env,stdio:'pipe'});
  runDatabaseScript(databasePath,`
    await db.ensureSchema();
    const appointment=await db.get('SELECT id,patient_id,doctor_id FROM appointments WHERE id=20');
    const history=await db.get('SELECT appointment_id,changed_by FROM history WHERE appointment_id=20');
    const columns=await db.all('PRAGMA table_info(users)');
    const foreignKeyErrors=await db.all('PRAGMA foreign_key_check');
    const migrationIndex=await db.get("SELECT 1 AS present FROM sqlite_master WHERE type='index' AND name='appointments_active_doctor_slot_unique'");
    if(appointment?.patient_id!==10||appointment?.doctor_id!==11||history?.changed_by!==10||!columns.some(column=>column.name==='username')||!columns.some(column=>column.name==='deleted_at')||foreignKeyErrors.length!==0||!migrationIndex)throw Error('Legacy SQLite migration did not preserve schema integrity');
    await db.close();
  `);
});
