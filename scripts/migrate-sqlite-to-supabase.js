const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const db = require('../database');

const sourcePath = path.resolve(process.env.SQLITE_PATH || path.join(__dirname,'..','data','mediconnect.sqlite'));
const tables = ['users','patients','doctors','appointments','history','sessions'];

async function main() {
  if (!fs.existsSync(sourcePath)) throw new Error(`SQLite source file not found: ${sourcePath}`);
  const source = new DatabaseSync(sourcePath,{readOnly:true});
  await db.ensureSchema();
  for (const table of tables) {
    const existing = await db.get(`SELECT COUNT(*)::int AS n FROM ${table}`);
    if (existing.n) throw new Error(`Supabase table ${table} already contains ${existing.n} rows. Import stopped without changing data.`);
  }
  const sourceTables = source.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(x=>x.name);
  for (const table of tables) if (!sourceTables.includes(table)) throw new Error(`SQLite source is missing table ${table}.`);

  const read = table => source.prepare(`SELECT * FROM ${table}`).all();
  const rows = Object.fromEntries(tables.map(table=>[table,read(table)]));
  if (!rows.users.length) throw new Error('The SQLite source has no users.');
  const columns = Object.fromEntries(tables.map(table=>[table,new Set(source.prepare(`PRAGMA table_info(${table})`).all().map(c=>c.name))]));
  const insert = async (client,table,fields,values) => {
    const sql=`INSERT INTO ${table}(${fields.join(',')}) VALUES(${fields.map((_,i)=>`$${i+1}`).join(',')})`;
    await client.query(sql,values);
  };

  const client=await db.pool.connect();
  try {
    await client.query('BEGIN');
    for(const row of rows.users) await insert(client,'users',
      ['id','name','email','phone','password_hash','role','active','created_at','username','deleted_at'],
      [row.id,row.name,row.email,row.phone,row.password_hash,row.role,Boolean(row.active),row.created_at,
        columns.users.has('username')?row.username:null,columns.users.has('deleted_at')?row.deleted_at:null]);
    for(const row of rows.patients) await insert(client,'patients',['user_id','age','gender'],[row.user_id,row.age,row.gender]);
    for(const row of rows.doctors) await insert(client,'doctors',
      ['user_id','specialization','qualification','experience','fee','bio','days','slots','image'],
      [row.user_id,row.specialization,row.qualification,row.experience,row.fee,row.bio,row.days,row.slots,row.image]);
    for(const row of rows.appointments) await insert(client,'appointments',
      ['id','patient_id','doctor_id','date','time','type','status','created_at'],
      [row.id,row.patient_id,row.doctor_id,row.date,row.time,row.type,row.status,row.created_at]);
    for(const row of rows.history) await insert(client,'history',
      ['id','appointment_id','previous_status','new_status','changed_by','changed_at'],
      [row.id,row.appointment_id,row.previous_status,row.new_status,row.changed_by,row.changed_at]);
    for(const row of rows.sessions) await insert(client,'sessions',['token','user_id','expires_at'],[row.token,row.user_id,row.expires_at]);
    for(const table of ['users','appointments','history']) await client.query(
      `SELECT setval(pg_get_serial_sequence('${table}','id'),COALESCE((SELECT MAX(id) FROM ${table}),1),EXISTS(SELECT 1 FROM ${table}))`);
    await client.query('COMMIT');
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    source.close();
  }
  for(const table of tables) console.log(`${table}: ${rows[table].length} rows migrated`);
  console.log('SQLite to Supabase migration completed. Source SQLite file was left unchanged.');
  await db.pool.end();
}

main().catch(async error=>{console.error('Migration failed:',error.message);try{await db.pool.end();}catch{}process.exitCode=1;});
