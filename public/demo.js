(() => {
  const KEY = 'mediconnect.frontend-demo.v1';
  const DAY = 24 * 60 * 60 * 1000;
  const accounts = {
    'patient@mediconnect.test': {
      password: 'PatientDemo123!',
      user: { id: 3001, name: 'Taylor Morgan', email: 'patient@mediconnect.test', phone: '+15555550104', role: 'patient' }
    },
    'doctor@mediconnect.test': {
      password: 'DoctorDemo123!',
      user: { id: 2001, name: 'Dr. Amelia Hart', email: 'doctor@mediconnect.test', phone: '+15555550102', role: 'doctor' }
    },
    'specialist@mediconnect.test': {
      password: 'SpecialistDemo123!',
      user: { id: 2002, name: 'Dr. Jordan Lee', email: 'specialist@mediconnect.test', phone: '+15555550103', role: 'doctor' }
    },
    'admin@mediconnect.test': {
      password: 'AdminDemo123!',
      user: { id: 1, name: 'MediConnect Demo Admin', email: 'admin@mediconnect.test', phone: '+15555550101', role: 'admin' }
    }
  };

  const copy = value => JSON.parse(JSON.stringify(value));
  const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const offsetDate = offset => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + offset);
    return dateKey(date);
  };
  const timestamp = () => new Date().toISOString();
  const failure = (message, status = 400) => Object.assign(new Error(message), { status });
  let storageAvailable = true;

  function initialState() {
    const doctors = [
      { id: 2001, name: 'Dr. Amelia Hart', specialization: 'Family Medicine', qualification: 'MD', experience: 8, fee: 90, bio: 'A friendly primary-care physician focused on practical, patient-first care.', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], slots: ['09:00', '10:00', '11:00', '14:00', '15:00'] },
      { id: 2002, name: 'Dr. Jordan Lee', specialization: 'Cardiology', qualification: 'MD, FACC', experience: 12, fee: 140, bio: 'A cardiology specialist helping patients understand and manage heart health.', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], slots: ['09:00', '10:00', '11:00', '14:00', '15:00'] },
      { id: 2003, name: 'Dr. Sofia Patel', specialization: 'Dermatology', qualification: 'MD, FAAD', experience: 10, fee: 115, bio: 'A dermatologist with a focus on approachable, evidence-informed skin care.', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], slots: ['09:00', '10:00', '11:00', '14:00', '15:00'] },
      { id: 2004, name: 'Dr. Noah Williams', specialization: 'Pediatrics', qualification: 'MD', experience: 7, fee: 100, bio: 'A pediatrician committed to making care welcoming for children and families.', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], slots: ['09:00', '10:00', '11:00', '14:00', '15:00'] }
    ];
    const patients = [
      { id: 3001, name: 'Taylor Morgan', email: 'patient@mediconnect.test', phone: '+15555550104', created_at: '2026-01-12' },
      { id: 3002, name: 'Alex Rivera', email: 'alex.rivera@example.test', phone: '+15555550121', created_at: '2026-02-04' },
      { id: 3003, name: 'Jamie Chen', email: 'jamie.chen@example.test', phone: '+15555550137', created_at: '2026-03-19' }
    ];
    const appointments = [
      { id: 6001, patient_id: 3001, doctor_id: 2001, date: offsetDate(2), time: '10:00', type: 'In person', status: 'Scheduled', created_at: timestamp() },
      { id: 6002, patient_id: 3001, doctor_id: 2002, date: offsetDate(5), time: '11:00', type: 'Video', status: 'Scheduled', created_at: timestamp() },
      { id: 6003, patient_id: 3002, doctor_id: 2001, date: offsetDate(-3), time: '14:00', type: 'In person', status: 'Completed', created_at: timestamp() },
      { id: 6004, patient_id: 3003, doctor_id: 2001, date: offsetDate(7), time: '15:00', type: 'Video', status: 'Scheduled', created_at: timestamp() }
    ];
    const history = appointments.map(appointment => ({
      appointment_id: appointment.id,
      date: appointment.date,
      time: appointment.time,
      patient_name: patients.find(patient => patient.id === appointment.patient_id).name,
      doctor_name: doctors.find(doctor => doctor.id === appointment.doctor_id).name,
      previous_status: null,
      new_status: appointment.status,
      changed_at: appointment.created_at
    }));
    return { version: 1, nextDoctorId: 2005, nextAppointmentId: 6005, doctors, patients, appointments, history, session: null };
  }

  function loadState() {
    const seeded = initialState();
    try {
      const saved = window.localStorage.getItem(KEY);
      if (!saved) {
        window.localStorage.setItem(KEY, JSON.stringify(seeded));
        return seeded;
      }
      const parsed = JSON.parse(saved);
      if (parsed.version !== 1 || !Array.isArray(parsed.doctors) || !Array.isArray(parsed.appointments) || !Array.isArray(parsed.patients)) {
        window.localStorage.setItem(KEY, JSON.stringify(seeded));
        return seeded;
      }
      return parsed;
    } catch {
      storageAvailable = false;
      return seeded;
    }
  }

  let state = loadState();

  function save(next) {
    state = next;
    if (!storageAvailable) return;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      storageAvailable = false;
    }
  }

  function currentUser() {
    return state.session ? copy(state.session) : null;
  }

  function requireUser() {
    if (!state.session) throw failure('Please sign in with a demo account to continue.', 401);
    return state.session;
  }

  function enrich(appointment) {
    const patient = state.patients.find(item => item.id === appointment.patient_id);
    const doctor = state.doctors.find(item => item.id === appointment.doctor_id);
    return {
      ...copy(appointment),
      patient_name: patient?.name || 'Demo patient',
      patient_email: patient?.email || '',
      patient_phone: patient?.phone || '',
      doctor_name: doctor?.name || 'Demo doctor',
      specialization: doctor?.specialization || '',
      fee: doctor?.fee || 0
    };
  }

  function scopedAppointments(user) {
    return state.appointments.filter(appointment => user.role === 'admin'
      || (user.role === 'patient' && appointment.patient_id === user.id)
      || (user.role === 'doctor' && appointment.doctor_id === user.id));
  }

  function appendHistory(appointment, previousStatus, newStatus, user) {
    const patient = state.patients.find(item => item.id === appointment.patient_id);
    const doctor = state.doctors.find(item => item.id === appointment.doctor_id);
    state.history.unshift({
      appointment_id: appointment.id,
      date: appointment.date,
      time: appointment.time,
      patient_name: patient?.name || 'Demo patient',
      doctor_name: doctor?.name || 'Demo doctor',
      previous_status: previousStatus,
      new_status: newStatus,
      changed_at: timestamp(),
      changed_by: user.id
    });
  }

  function statsFor(user) {
    const appointments = scopedAppointments(user);
    const today = dateKey(new Date());
    const stats = {
      total: appointments.length,
      upcoming: appointments.filter(item => ['Scheduled', 'Rescheduled'].includes(item.status) && item.date >= today).length,
      completed: appointments.filter(item => item.status === 'Completed').length,
      cancelled: appointments.filter(item => item.status === 'Cancelled').length
    };
    if (user.role === 'admin') {
      stats.patients = state.patients.length;
      stats.doctors = state.doctors.length;
      stats.active = state.patients.length + state.doctors.length + 1;
      stats.inactive = 0;
    }
    return stats;
  }

  function parseBody(options) {
    if (!options.body) return {};
    try {
      return typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
    } catch {
      throw failure('Please check the form and try again.');
    }
  }

  function validDateAndSlot(doctor, date, time) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !doctor.slots.includes(time)) return false;
    const parsed = new Date(`${date}T12:00:00`);
    if (Number.isNaN(parsed.valueOf()) || dateKey(parsed) !== date || date < dateKey(new Date())) return false;
    const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][parsed.getDay()];
    return doctor.days.includes(weekday);
  }

  function setStatus(id, status, user) {
    const appointment = state.appointments.find(item => item.id === id);
    if (!appointment) throw failure('Appointment not found.', 404);
    if ((user.role === 'patient' && appointment.patient_id !== user.id)
      || (user.role === 'doctor' && appointment.doctor_id !== user.id)) {
      throw failure('You are not allowed to update this appointment.', 403);
    }
    if (!['Scheduled', 'Rescheduled'].includes(appointment.status)) throw failure('This appointment is no longer active.');
    if (user.role === 'patient' && status !== 'Cancelled') throw failure('Patients can only cancel appointments.', 403);
    if (user.role === 'doctor' && !['Completed', 'Cancelled'].includes(status)) throw failure('That status change is not available to doctors.', 403);
    if (user.role === 'admin' && !['Completed', 'Cancelled'].includes(status)) throw failure('That status change is not available to administrators.', 403);
    const previous = appointment.status;
    appointment.status = status;
    appendHistory(appointment, previous, status, user);
    save(state);
    return { ok: true };
  }

  async function request(path, options = {}) {
    const method = options.method || 'GET';
    const body = parseBody(options);
    if (method === 'POST' && path === '/login') {
      const email = String(body.email || '').trim().toLowerCase();
      const account = accounts[email];
      if (!account || body.password !== account.password) throw failure('Email or password is incorrect.', 401);
      state.session = copy(account.user);
      save(state);
      return { user: currentUser() };
    }
    if (method === 'POST' && path === '/register') {
      throw failure('Registration is not enabled in the frontend demo. Use one of the sample demo accounts to sign in.', 501);
    }
    if (method === 'POST' && path === '/logout') {
      state.session = null;
      save(state);
      return { ok: true };
    }
    if (method === 'GET' && path === '/me') return { user: currentUser() };
    if (method === 'GET' && path === '/doctors') return { doctors: copy(state.doctors) };
    if (method === 'GET' && path === '/health') return { ok: true, mode: 'frontend-demo' };
    if (method === 'GET' && path.startsWith('/availability?')) {
      const query = new URLSearchParams(path.slice(path.indexOf('?') + 1));
      const doctorId = Number(query.get('doctorId'));
      const date = query.get('date');
      const doctor = state.doctors.find(item => item.id === doctorId);
      if (!doctor) throw failure('Doctor not found.', 404);
      const times = state.appointments
        .filter(item => item.doctor_id === doctorId && item.date === date && ['Scheduled', 'Rescheduled'].includes(item.status))
        .map(item => item.time);
      return { times };
    }

    const user = requireUser();
    if (method === 'GET' && path === '/stats') return { stats: statsFor(user) };
    if (method === 'GET' && path === '/appointments') return { appointments: scopedAppointments(user).map(enrich) };
    if (method === 'GET' && path === '/history') {
      const appointments = scopedAppointments(user);
      const allowed = new Set(appointments.map(item => item.id));
      return { history: copy(state.history.filter(item => allowed.has(item.appointment_id))) };
    }
    if (method === 'GET' && path === '/admin/appointments') {
      if (user.role !== 'admin') throw failure('Administrator access required.', 403);
      return { appointments: state.appointments.map(enrich) };
    }
    if (method === 'GET' && path === '/patients') {
      if (user.role !== 'admin') throw failure('Administrator access required.', 403);
      return { patients: copy(state.patients) };
    }
    if (method === 'POST' && path === '/appointments') {
      if (user.role !== 'patient') throw failure('Only patient demo accounts can book appointments.', 403);
      const doctor = state.doctors.find(item => item.id === Number(body.doctorId));
      if (!doctor) throw failure('Doctor not found.', 404);
      if (!validDateAndSlot(doctor, body.date, body.time)) throw failure('That date or time is not available.');
      const busy = state.appointments.some(item => item.doctor_id === doctor.id && item.date === body.date && item.time === body.time && ['Scheduled', 'Rescheduled'].includes(item.status));
      const overlap = state.appointments.some(item => item.patient_id === user.id && item.date === body.date && item.time === body.time && ['Scheduled', 'Rescheduled'].includes(item.status));
      if (busy || overlap) throw failure('That time was just taken. Choose another available slot.', 409);
      const appointment = {
        id: state.nextAppointmentId++,
        patient_id: user.id,
        doctor_id: doctor.id,
        date: body.date,
        time: body.time,
        type: body.type === 'Video' ? 'Video' : 'In person',
        status: 'Scheduled',
        created_at: timestamp()
      };
      state.appointments.unshift(appointment);
      appendHistory(appointment, null, 'Scheduled', user);
      save(state);
      return { appointmentId: appointment.id };
    }
    const statusMatch = path.match(/^\/appointments\/(\d+)\/status$/);
    if (method === 'PATCH' && statusMatch) return setStatus(Number(statusMatch[1]), body.status, user);
    const rescheduleMatch = path.match(/^\/appointments\/(\d+)\/reschedule$/);
    if (method === 'PATCH' && rescheduleMatch) {
      const appointment = state.appointments.find(item => item.id === Number(rescheduleMatch[1]));
      if (!appointment) throw failure('Appointment not found.', 404);
      if (user.role !== 'doctor' || appointment.doctor_id !== user.id) throw failure('Only the assigned doctor can reschedule this appointment.', 403);
      const doctor = state.doctors.find(item => item.id === user.id);
      if (!['Scheduled', 'Rescheduled'].includes(appointment.status) || !validDateAndSlot(doctor, body.date, body.time)) throw failure('That date or time is not available.');
      const busy = state.appointments.some(item => item.id !== appointment.id && item.doctor_id === doctor.id && item.date === body.date && item.time === body.time && ['Scheduled', 'Rescheduled'].includes(item.status));
      if (busy) throw failure('That time is already booked.', 409);
      const previous = appointment.status;
      appointment.date = body.date;
      appointment.time = body.time;
      appointment.status = 'Rescheduled';
      appendHistory(appointment, previous, 'Rescheduled', user);
      save(state);
      return { ok: true };
    }
    if (method === 'POST' && path === '/doctors') {
      if (user.role !== 'admin') throw failure('Administrator access required.', 403);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const specialization = String(body.specialization || '').trim();
      const qualification = String(body.qualification || '').trim();
      if (!name || !email || !specialization || !qualification || !String(body.password || '').trim()) throw failure('Complete all required doctor details.');
      if (state.doctors.some(item => item.email?.toLowerCase() === email)) throw failure('A doctor with that email is already listed.', 409);
      const doctor = {
        id: state.nextDoctorId++,
        name,
        email,
        phone: String(body.phone || ''),
        specialization,
        qualification,
        experience: Number(body.experience) || 0,
        fee: Number(body.fee) || 0,
        bio: String(body.bio || 'Demo profile added locally.'),
        days: String(body.days || 'Mon,Tue,Wed,Thu,Fri').split(','),
        slots: String(body.slots || '09:00,10:00,11:00,14:00').split(','),
        created_at: dateKey(new Date())
      };
      state.doctors.push(doctor);
      save(state);
      return { ok: true, demoOnly: true };
    }
    throw failure('Not found.', 404);
  }

  function reset() {
    const session = state.session;
    state = initialState();
    state.session = session;
    save(state);
  }

  window.MEDICONNECT_DEMO_MODE = true;
  window.MediConnectDemo = {
    request,
    reset,
    currentUser,
    isPersistent: () => storageAvailable,
    credentials: Object.entries(accounts).map(([email, account]) => ({ email, password: account.password, role: account.user.role }))
  };
})();
