import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

// Where the database file lives. Production overrides this with DB_PATH.
const dbPath =
  process.env.DB_PATH ||
  path.resolve(import.meta.dirname, "..", "data", "healthcare.db");

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS doctors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    specialization TEXT NOT NULL,
    experience INTEGER NOT NULL,
    consultation_fee INTEGER NOT NULL,
    availability TEXT NOT NULL DEFAULT 'available',
    available_days TEXT NOT NULL,
    time_slots TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id),
    doctor_id INTEGER NOT NULL REFERENCES doctors(id),
    appointment_date TEXT NOT NULL,
    appointment_time TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_no_double_booking
    ON appointments (doctor_id, appointment_date, appointment_time)
    WHERE status != 'Cancelled';
`);

// Add sample doctors only if the table is empty (fictional data).
const { n } = db.prepare("SELECT COUNT(*) AS n FROM doctors").get();
if (n === 0) {
  const insert = db.prepare(
    `INSERT INTO doctors
     (name, specialization, experience, consultation_fee, availability, available_days, time_slots)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  insert.run("Dr. Anita Sharma", "Cardiology", 12, 1500, "available", "Mon,Tue,Wed,Thu", "09:00,10:00,11:00,14:00,15:00");
  insert.run("Dr. Bikash Thapa", "Dermatology", 7, 1000, "available", "Mon,Wed,Fri", "10:00,11:00,13:00,14:00");
  insert.run("Dr. Sunita Rai", "Pediatrics", 9, 1200, "unavailable", "Tue,Thu", "09:00,10:00,11:00");
  insert.run("Dr. Ramesh Karki", "Orthopedics", 15, 1800, "available", "Mon,Tue,Fri", "09:00,10:00,14:00,15:00,16:00");
}

export default db;