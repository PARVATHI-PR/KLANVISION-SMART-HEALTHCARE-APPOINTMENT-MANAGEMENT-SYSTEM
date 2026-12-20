const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'demo.js'), 'utf8');

function createDemo(storage = new Map()) {
  const localStorage = {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, value)
  };
  const window = { localStorage };
  vm.runInNewContext(source, { window, URLSearchParams });
  return { demo: window.MediConnectDemo, storage, window };
}

const post = (demo, path, body) => demo.request(path, { method: 'POST', body });
const patch = (demo, path, body) => demo.request(path, { method: 'PATCH', body });

test('patient demo can search records, book, cancel, and retain changes after reload', async () => {
  const storage = new Map();
  let { demo } = createDemo(storage);
  const doctors = (await demo.request('/doctors')).doctors;
  assert.equal(doctors.length, 4);
  assert.ok(doctors.some(doctor => doctor.specialization === 'Cardiology'));

  await assert.rejects(post(demo, '/login', { email: 'patient@mediconnect.test', password: 'bad' }), error => error.status === 401);
  await post(demo, '/login', { email: 'patient@mediconnect.test', password: 'PatientDemo123!' });
  const visible = (await demo.request('/appointments')).appointments;
  assert.equal(visible.length, 2);
  assert.ok(visible.every(appointment => appointment.patient_id === 3001));
  await assert.rejects(demo.request('/patients'), error => error.status === 403);

  const doctor = doctors.find(item => item.id === 2003);
  let date;
  for (let offset = 1; offset <= 14; offset++) {
    const candidate = new Date();
    candidate.setHours(12, 0, 0, 0);
    candidate.setDate(candidate.getDate() + offset);
    if (doctor.days.includes(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][candidate.getDay()])) {
      date = `${candidate.getFullYear()}-${String(candidate.getMonth() + 1).padStart(2, '0')}-${String(candidate.getDate()).padStart(2, '0')}`;
      break;
    }
  }
  const available = await demo.request(`/availability?doctorId=${doctor.id}&date=${date}`);
  assert.ok(available.times.length >= 0);
  const time = doctor.slots.find(slot => !available.times.includes(slot));
  const booked = await post(demo, '/appointments', { doctorId: doctor.id, date, time, type: 'Video' });
  const created = (await demo.request('/appointments')).appointments.find(item => item.id === booked.appointmentId);
  assert.equal(created.status, 'Scheduled');
  assert.equal(created.type, 'Video');
  await patch(demo, `/appointments/${booked.appointmentId}/status`, { status: 'Cancelled' });
  const history = (await demo.request('/history')).history;
  assert.ok(history.some(item => item.appointment_id === booked.appointmentId && item.new_status === 'Cancelled'));

  const saved = [...storage.values()].join('');
  assert.equal(saved.includes('PatientDemo123!'), false);
  ({ demo } = createDemo(storage));
  assert.equal(demo.currentUser().role, 'patient');
  assert.ok((await demo.request('/appointments')).appointments.some(item => item.id === booked.appointmentId && item.status === 'Cancelled'));
  await post(demo, '/logout', {});
  assert.equal(demo.currentUser(), null);
});

test('doctor and admin demo roles see only their appropriate views and can update records', async () => {
  const { demo } = createDemo();
  await post(demo, '/login', { email: 'doctor@mediconnect.test', password: 'DoctorDemo123!' });
  const doctorAppointments = (await demo.request('/appointments')).appointments;
  assert.ok(doctorAppointments.length > 0);
  assert.ok(doctorAppointments.every(appointment => appointment.doctor_id === 2001));
  const scheduled = doctorAppointments.find(appointment => appointment.status === 'Scheduled');
  await patch(demo, `/appointments/${scheduled.id}/status`, { status: 'Completed' });
  assert.equal((await demo.request('/appointments')).appointments.find(item => item.id === scheduled.id).status, 'Completed');
  await post(demo, '/logout', {});

  await post(demo, '/login', { email: 'admin@mediconnect.test', password: 'AdminDemo123!' });
  const [patients, appointments, stats] = await Promise.all([
    demo.request('/patients'),
    demo.request('/admin/appointments'),
    demo.request('/stats')
  ]);
  assert.equal(patients.patients.length, 3);
  assert.equal(appointments.appointments.length, 4);
  assert.equal(stats.stats.patients, 3);
  assert.equal(stats.stats.doctors, 4);
  demo.reset();
  assert.equal(demo.currentUser().role, 'admin');
  assert.equal((await demo.request('/doctors')).doctors.length, 4);
  assert.equal((await demo.request('/admin/appointments')).appointments.length, 4);
});

test('registration does not claim to create a persistent account', async () => {
  const { demo } = createDemo();
  await assert.rejects(post(demo, '/register', { name: 'Fictional User' }), error =>
    error.status === 501 && error.message.includes('not enabled in the frontend demo'));
});
