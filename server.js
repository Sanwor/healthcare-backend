import express from "express";
import db from "./db.js";

const app = express();
const PORT = 3000;

app.use(express.json());

// Turn the comma-separated text columns into arrays for the frontend
function formatDoctor(row) {
  return {
    ...row,
    available_days: row.available_days.split(","),
    time_slots: row.time_slots.split(","),
  };
}

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});

app.get("/api/doctors", (req, res) => {
  const { specialization } = req.query;
  const rows = specialization
    ? db.prepare("SELECT * FROM doctors WHERE specialization LIKE ?").all(`%${specialization}%`)
    : db.prepare("SELECT * FROM doctors").all();
  res.json(rows.map(formatDoctor));
});

app.get("/api/doctors/:id", (req, res) => {
  const row = db.prepare("SELECT * FROM doctors WHERE id = ?").get(Number(req.params.id));
  if (!row) {
    return res.status(404).json({ error: "Doctor not found" });
  }
  res.json(formatDoctor(row));
});

app.get("/api/departments", (req, res) => {
  const rows = db
    .prepare("SELECT DISTINCT specialization FROM doctors ORDER BY specialization")
    .all();
  res.json(rows.map((r) => r.specialization));
});

const STATUSES = ["Pending", "Confirmed", "Cancelled", "Completed"];
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// One reusable query: joins appointments with patient and doctor info
const APPOINTMENT_SELECT = `
  SELECT a.id, p.name AS patient_name, p.email, p.phone,
         a.doctor_id, d.name AS doctor, d.specialization,
         a.appointment_date AS date, a.appointment_time AS time,
         a.reason, a.status, a.created_at
  FROM appointments a
  JOIN patients p ON p.id = a.patient_id
  JOIN doctors d ON d.id = a.doctor_id
`;

const text = (v) => String(v ?? "").trim();

// Today's date as YYYY-MM-DD in Nepal time
function todayInNepal() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" });
}

app.post("/api/appointments", (req, res) => {
  const { patient_name, email, phone, doctor_id, appointment_date, appointment_time, reason } =
    req.body ?? {};

  // 1. Field validation
  const errors = {};
  if (!text(patient_name)) errors.patient_name = "Patient name is required";
  if (!/^\S+@\S+\.\S+$/.test(text(email))) errors.email = "A valid email is required";
  if (!/^\+?[0-9\s-]{7,15}$/.test(text(phone))) errors.phone = "A valid phone number is required";
  if (!doctor_id) errors.doctor_id = "Please select a doctor";
  if (!text(reason)) errors.reason = "Reason for appointment is required";
  if (!text(appointment_time)) errors.appointment_time = "Please select a time";

  const date = new Date(`${text(appointment_date)}T00:00:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text(appointment_date)) || isNaN(date.getTime())) {
    errors.appointment_date = "A valid date is required";
  } else if (appointment_date < todayInNepal()) {
    errors.appointment_date = "Appointments cannot be booked for a past date";
  }

  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ error: "Validation failed", errors });
  }

  // 2. Doctor checks
  const doctor = db.prepare("SELECT * FROM doctors WHERE id = ?").get(Number(doctor_id));
  if (!doctor) {
    return res.status(404).json({ error: "Doctor not found" });
  }
  if (doctor.availability !== "available") {
    return res.status(400).json({ error: `${doctor.name} is currently unavailable` });
  }
  const dayName = DAY_NAMES[date.getDay()];
  if (!doctor.available_days.split(",").includes(dayName)) {
    return res.status(400).json({ error: `${doctor.name} does not work on ${dayName}` });
  }
  if (!doctor.time_slots.split(",").includes(appointment_time)) {
    return res.status(400).json({ error: "That time is not one of the doctor's slots" });
  }

  // 3. Save. The database itself rejects a double booking.
  try {
    const patient = db
      .prepare(
        `INSERT INTO patients (name, email, phone) VALUES (?, ?, ?)
         ON CONFLICT(email) DO UPDATE SET name = excluded.name, phone = excluded.phone
         RETURNING id`
      )
      .get(text(patient_name), text(email).toLowerCase(), text(phone));

    const result = db
      .prepare(
        `INSERT INTO appointments (patient_id, doctor_id, appointment_date, appointment_time, reason)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(patient.id, doctor.id, appointment_date, appointment_time, text(reason));

    const created = db
      .prepare(`${APPOINTMENT_SELECT} WHERE a.id = ?`)
      .get(Number(result.lastInsertRowid));
    res.status(201).json(created);
  } catch (err) {
    if (String(err.message).includes("UNIQUE constraint failed")) {
      return res
        .status(409)
        .json({ error: "This time slot is already booked. Please choose another." });
    }
    console.error(err);
    res.status(500).json({ error: "Something went wrong on the server" });
  }
});

app.get("/api/appointments", (req, res) => {
  const { search, date, status } = req.query;
  const conditions = [];
  const params = [];

  if (search) {
    conditions.push("(p.name LIKE ? OR p.email LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }
  if (date) {
    conditions.push("a.appointment_date = ?");
    params.push(date);
  }
  if (status) {
    conditions.push("a.status = ?");
    params.push(status);
  }

  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  const rows = db
    .prepare(`${APPOINTMENT_SELECT} ${where} ORDER BY a.appointment_date DESC, a.appointment_time DESC`)
    .all(...params);
  res.json(rows);
});

app.get("/api/stats", (req, res) => {
  const totalDoctors = db.prepare("SELECT COUNT(*) AS n FROM doctors").get().n;
  const counts = { Pending: 0, Confirmed: 0, Cancelled: 0, Completed: 0 };
  const rows = db
    .prepare("SELECT status, COUNT(*) AS n FROM appointments GROUP BY status")
    .all();
  for (const r of rows) counts[r.status] = r.n;

  res.json({
    total_doctors: totalDoctors,
    total_appointments: Object.values(counts).reduce((a, b) => a + b, 0),
    ...counts,
  });
});

app.patch("/api/appointments/:id/status", (req, res) => {
  const { status } = req.body ?? {};
  if (!STATUSES.includes(status)) {
    return res.status(400).json({ error: `Status must be one of: ${STATUSES.join(", ")}` });
  }

  const id = Number(req.params.id);
  try {
    const result = db.prepare("UPDATE appointments SET status = ? WHERE id = ?").run(status, id);
    if (result.changes === 0) {
      return res.status(404).json({ error: "Appointment not found" });
    }
    res.json(db.prepare(`${APPOINTMENT_SELECT} WHERE a.id = ?`).get(id));
  } catch (err) {
    if (String(err.message).includes("UNIQUE constraint failed")) {
      return res
        .status(409)
        .json({ error: "Cannot restore: that slot has since been booked by someone else" });
    }
    console.error(err);
    res.status(500).json({ error: "Something went wrong on the server" });
  }
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Backend running on http://127.0.0.1:${PORT}`);
});