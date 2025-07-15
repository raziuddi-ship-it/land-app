const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

const pool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'user_data',
  user: 'postgres',
  password: 'LandHere',
  ssl: { rejectUnauthorized: false }
});

function generateRandomId() {
  return Math.floor(100000 + Math.random() * 900000); // 6-digit random integer
}

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'test_address_bar.html'));
});

app.post('/submit', async (req, res) => {
  const { address, email } = req.body;
  if (!address || !email) {
    return res.status(400).json({ error: 'Address and email are required.' });
  }
  const ip =
    req.headers['x-forwarded-for']?.split(',').shift() ||
    req.headers['x-real-ip'] ||
    req.connection?.remoteAddress ||
    req.socket?.remoteAddress ||
    req.ip ||
    null;
  try {
    const randomId = generateRandomId().toString(); // <<<<<< change here
    const query = `
      INSERT INTO users (id, address, email, ip) VALUES ($1, $2, $3, $4) RETURNING id, timestamp
    `;
    const result = await pool.query(query, [randomId, address, email, ip]);
    res.status(200).json({
      success: true,
      id: result.rows[0].id,
      timestamp: result.rows[0].timestamp
    });
  } catch (err) {
    console.error('Database error:', err);
    res.status(500).json({ error: err.message, details: err });
  }
});

const PORT = process.env.PORT || 8000;
const HOST = process.env.HOST || 'localhost';

app.listen(PORT, HOST, () => {
  console.log(`Server running on http://${HOST}:${PORT}`);
});