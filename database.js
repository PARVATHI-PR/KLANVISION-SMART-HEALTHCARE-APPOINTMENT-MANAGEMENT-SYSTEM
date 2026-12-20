const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const isVercel = Boolean(process.env.VERCEL);
const databasePath = isVercel
  ? path.join(os.tmpdir(), 'mediconnect-demo.sqlite')
  : process.env.MEDICONNECT_DB_PATH || path.join(__dirname, 'data', 'mediconnect.sqlite');

if (!isVercel) fs.mkdirSync(path.dirname(databasePath), { recursive:true });

const connection = new DatabaseSync(databasePath);
connection.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

let operationQueue = Promise.resolve();

function serialize(operation) {
  const result = operationQueue.then(operation);
  operationQueue = result.catch(() => {});
  return result;
}

function bindValues(params) {
  return params.map(value => typeof value === 'boolean' ? Number(value) : value);
}

function addMissingUserColumns() {
  const columns = new Set(connection.prepare('PRAGMA table_info(users)').all().map(row => row.name));
  if (!columns.has('username')) connection.exec('ALTER TABLE users ADD COLUMN username TEXT');
  if (!columns.has('deleted_at')) connection.exec('ALTER TABLE users ADD COLUMN deleted_at TEXT');
}

function removeLegacyAppointmentUniqueness() {
  const table = connection.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='appointments'").get();
  if (!table?.sql || !/UNIQUE\s*\(\s*doctor_id\s*,\s*date\s*,\s*time\s*\)/i.test(table.sql)) return;

  connection.exec('PRAGMA foreign_keys = OFF; DROP TABLE IF EXISTS appointments_migrating; BEGIN IMMEDIATE;');
  try {
    connection.exec(`
      CREATE TABLE appointments_migrating (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL REFERENCES users(id),
        doctor_id INTEGER NOT NULL REFERENCES users(id),
        date TEXT NOT NULL,
        time TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'In person',
        status TEXT NOT NULL DEFAULT 'Scheduled'
          CHECK(status IN ('Scheduled','Completed','Cancelled','Rescheduled')),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO appointments_migrating(id,patient_id,doctor_id,date,time,type,status,created_at)
        SELECT id,patient_id,doctor_id,date,time,type,status,created_at FROM appointments;
      DROP TABLE appointments;
      ALTER TABLE appointments_migrating RENAME TO appointments;
      COMMIT;
    `);
  } catch (error) {
    try { connection.exec('ROLLBACK'); } catch {}
    throw error;
  } finally {
    connection.exec('PRAGMA foreign_keys = ON;');
  }
}

function passwordHash(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}

function seedDemoData() {
  const demoUsers = [
    { name:'MediConnect Demo Admin', email:'admin@mediconnect.test', phone:'+15555550101', password:'AdminDemo123!', role:'admin' },
    { name:'Dr. Amelia Hart', email:'doctor@mediconnect.test', phone:'+15555550102', password:'DoctorDemo123!', role:'doctor' },
    { name:'Dr. Jordan Lee', email:'specialist@mediconnect.test', phone:'+15555550103', password:'SpecialistDemo123!', role:'doctor' },
    { name:'Demo Patient', email:'patient@mediconnect.test', phone:'+15555550104', password:'PatientDemo123!', role:'patient' }
  ];
  const insertUser = connection.prepare(`
    INSERT OR IGNORE INTO users(name,email,phone,password_hash,role)
    VALUES(?,?,?,?,?)
  `);
  const findUser = connection.prepare('SELECT id,role FROM users WHERE email=?');
  const accounts = {};

  for (const user of demoUsers) {
    insertUser.run(user.name,user.email,user.phone,passwordHash(user.password),user.role);
    accounts[user.role === 'doctor' ? user.email : user.role] = findUser.get(user.email);
  }

  const insertDoctor = connection.prepare(`
    INSERT OR IGNORE INTO doctors(user_id,specialization,qualification,experience,fee,bio,days,slots)
    VALUES(?,?,?,?,?,?,?,?)
  `);
  const doctorProfiles = [
    { email:'doctor@mediconnect.test', specialization:'Family Medicine', qualification:'MD', experience:8, fee:90, name:'Dr. Amelia Hart' },
    { email:'specialist@mediconnect.test', specialization:'Cardiology', qualification:'MD, FACC', experience:12, fee:140, name:'Dr. Jordan Lee' }
  ];
  for (const profile of doctorProfiles) {
    const user = findUser.get(profile.email);
    if (user?.role === 'doctor') {
      insertDoctor.run(user.id,profile.specialization,profile.qualification,profile.experience,profile.fee,
        'Sample profile for local and hosted demonstrations.','Mon,Tue,Wed,Thu,Fri,Sat,Sun','09:00,10:00,11:00,14:00,15:00');
    }
  }

  const patient = accounts.patient;
  if (patient?.role === 'patient') {
    connection.prepare("INSERT OR IGNORE INTO patients(user_id,age,gender) VALUES(?,34,'Prefer not to say')").run(patient.id);
  }

  const demoAppointment = connection.prepare("SELECT 1 FROM demo_seed WHERE name='initial-appointment'").get();
  const doctor = accounts['doctor@mediconnect.test'];
  if (!demoAppointment && patient?.role === 'patient' && doctor?.role === 'doctor') {
    const sampleDate = connection.prepare("SELECT date('now','+2 days') AS value").get().value;
    const insertAppointment = connection.prepare(`
      INSERT OR IGNORE INTO appointments(patient_id,doctor_id,date,time,type,status)
      VALUES(?,?,?,?,'In person','Scheduled')
    `);
    for (const time of ['10:00','11:00','14:00']) {
      const conflict = connection.prepare(`
        SELECT 1 FROM appointments
        WHERE doctor_id=? AND date=? AND time=? AND status IN ('Scheduled','Rescheduled')
      `).get(doctor.id,sampleDate,time);
      if (conflict) continue;
      insertAppointment.run(patient.id,doctor.id,sampleDate,time);
      const inserted = connection.prepare(`
        SELECT id FROM appointments WHERE patient_id=? AND doctor_id=? AND date=? AND time=?
      `).get(patient.id,doctor.id,sampleDate,time);
      if (!inserted) continue;
      connection.prepare('INSERT INTO demo_seed(name,record_id) VALUES(?,?)').run('initial-appointment',inserted.id);
      connection.prepare(`
        INSERT INTO history(appointment_id,previous_status,new_status,changed_by)
        VALUES(?,NULL,'Scheduled',?)
      `).run(inserted.id,patient.id);
      break;
    }
  }
}

async function get(sql, ...params) {
  return serialize(() => connection.prepare(sql).get(...bindValues(params)));
}

async function all(sql, ...params) {
  return serialize(() => connection.prepare(sql).all(...bindValues(params)));
}

async function run(sql, ...params) {
  return serialize(() => connection.prepare(sql).run(...bindValues(params)));
}

async function transaction(work) {
  return serialize(async () => {
    connection.exec('BEGIN IMMEDIATE');
    const tx = {
      get: async (sql,...params) => connection.prepare(sql).get(...bindValues(params)),
      all: async (sql,...params) => connection.prepare(sql).all(...bindValues(params)),
      run: async (sql,...params) => connection.prepare(sql).run(...bindValues(params))
    };
    try {
      const result = await work(tx);
      connection.exec('COMMIT');
      return result;
    } catch (error) {
      connection.exec('ROLLBACK');
      throw error;
    }
  });
}

async function ensureSchema() {
  return serialize(() => {
    connection.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        phone TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('admin','doctor','patient')),
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        username TEXT,
        deleted_at TEXT
      );
    `);
    addMissingUserColumns();
    connection.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(LOWER(email));
      CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique
        ON users(LOWER(username)) WHERE username IS NOT NULL AND username <> '';
      CREATE TABLE IF NOT EXISTS patients (
        user_id INTEGER PRIMARY KEY REFERENCES users(id), age INTEGER NOT NULL, gender TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS doctors (
        user_id INTEGER PRIMARY KEY REFERENCES users(id), specialization TEXT NOT NULL,
        qualification TEXT NOT NULL, experience INTEGER NOT NULL DEFAULT 0, fee INTEGER NOT NULL DEFAULT 0,
        bio TEXT NOT NULL DEFAULT '', days TEXT NOT NULL DEFAULT 'Mon,Tue,Wed,Thu,Fri',
        slots TEXT NOT NULL DEFAULT '09:00,10:00,11:00,14:00,15:00', image TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE IF NOT EXISTS appointments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL REFERENCES users(id), doctor_id INTEGER NOT NULL REFERENCES users(id),
        date TEXT NOT NULL, time TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'In person',
        status TEXT NOT NULL DEFAULT 'Scheduled'
          CHECK(status IN ('Scheduled','Completed','Cancelled','Rescheduled')),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
    removeLegacyAppointmentUniqueness();
    connection.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS appointments_active_doctor_slot_unique
        ON appointments(doctor_id,date,time) WHERE status IN ('Scheduled','Rescheduled');
      CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        appointment_id INTEGER NOT NULL REFERENCES appointments(id), previous_status TEXT,
        new_status TEXT NOT NULL, changed_by INTEGER NOT NULL REFERENCES users(id),
        changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS demo_seed (
        name TEXT PRIMARY KEY, record_id INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS appointments_patient_date_idx ON appointments(patient_id,date);
      CREATE INDEX IF NOT EXISTS appointments_doctor_date_idx ON appointments(doctor_id,date);
    `);
    seedDemoData();
  });
}

async function close() {
  await operationQueue;
  connection.close();
}

exports.all = all;
exports.close = close;
exports.databasePath = databasePath;
exports.ensureSchema = ensureSchema;
exports.get = get;
exports.isEphemeral = isVercel;
exports.run = run;
exports.transaction = transaction;
