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

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Backend running on http://127.0.0.1:${PORT}`);
});