import express from "express";

const app = express();
const PORT = 3000;

app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});

const doctors = [
  { id: 1, name: "Dr. Anita Sharma", specialization: "Cardiology", experience: 12, consultation_fee: 1500, availability: "available" },
  { id: 2, name: "Dr. Bikash Thapa", specialization: "Dermatology", experience: 7, consultation_fee: 1000, availability: "available" },
  { id: 3, name: "Dr. Sunita Rai", specialization: "Pediatrics", experience: 9, consultation_fee: 1200, availability: "unavailable" },
];

app.get("/api/doctors", (req, res) => {
  const { specialization } = req.query;
  if (specialization) {
    const matches = doctors.filter((d) =>
      d.specialization.toLowerCase().includes(specialization.toLowerCase())
    );
    return res.json(matches);
  }
  res.json(doctors);
});

app.get("/api/doctors/:id", (req, res) => {
  const doctor = doctors.find((d) => d.id === Number(req.params.id));
  if (!doctor) {
    return res.status(404).json({ error: "Doctor not found" });
  }
  res.json(doctor);
});

app.get("/api/departments", (req, res) => {
  const departments = [...new Set(doctors.map((d) => d.specialization))];
  res.json(departments);
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Backend running on http://127.0.0.1:${PORT}`);
});