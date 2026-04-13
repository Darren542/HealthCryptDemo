const express = require("express");
const cors = require("cors");
const pinoHttp = require("pino-http");
const mysql = require("mysql2/promise");
require("dotenv").config();

const app = express();

app.use(cors());
app.use(express.json());
app.use(pinoHttp());

const pool = mysql.createPool({
  host: process.env.CRYPTDB_HOST || "cryptdb",
  port: Number(process.env.CRYPTDB_PORT || 3307),
  user: process.env.CRYPTDB_USER || "root",
  password: process.env.CRYPTDB_PASSWORD || "letmein",
  database: process.env.CRYPTDB_DATABASE || "healthcryptdemo",
  waitForConnections: true,
  connectionLimit: 10
});

function checkPolicy(sql, role) {
  const text = sql.toLowerCase();

  if (role !== "Doctor" && text.includes("clinicalnotes")) {
    return { allowed: false, reason: "Only Doctor can query ClinicalNotes." };
  }

  if (role === "Researcher" && text.includes("firstname")) {
    return { allowed: false, reason: "Researcher cannot access direct identifiers." };
  }

  return { allowed: true };
}

app.get("/health", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT 1 AS ok");
    res.json({ ok: true, db: rows[0].ok === 1 });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/query/run", async (req, res) => {
  const { actor, role, sql, params } = req.body;

  if (!sql) {
    return res.status(400).json({ ok: false, error: "sql is required" });
  }

  const policy = checkPolicy(sql, role || "Unknown");
  if (!policy.allowed) {
    return res.status(403).json({
      ok: false,
      actor,
      role,
      sql,
      policy
    });
  }

  try {
    const [rows] = await pool.query(sql, params || []);
    res.json({
      ok: true,
      actor,
      role,
      sql,
      cryptdbAction: "Query sent through CryptDB proxy",
      rows
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      actor,
      role,
      sql,
      error: err.message
    });
  }
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => {
  console.log(`Policy proxy listening on port ${port}`);
});