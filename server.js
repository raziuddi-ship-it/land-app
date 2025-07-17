const dotenv = require('dotenv');
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const path = require('path');
const criteriaEvaluation = require('./criteriaEvaluation');

// Read environment variables.
dotenv.config();

// Destructure all exported functions
const {
  evaluationCriteria,
  countObstacles,
  evaluateParcelSize,
  evaluateParcelContour,
  evaluateZoningCompliance,
  evaluateClearanceOfObstacles,
  evaluateSurroundingTopography,
  evaluateEnergyCostEfficiency,
  evaluatePowerGridIntegration,
  evaluateSoilComposition
} = criteriaEvaluation;

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: { rejectUnauthorized: false }
});

function generateRandomId() {
  return Math.floor(100000 + Math.random() * 900000).toString(); // 6-digit random integer as string
}



app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'test_address_bar.html'));
});

// This is a test function that returns the listening port.
// This is used to verify that we are seeing results which are served by the expected environment.
app.get('/port', (req, res) => {
  res.status(200).json({ port: port });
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
    const randomId = generateRandomId();
    const timestamp = new Date(); // Current timestamp
    const query = `
      INSERT INTO users (id, address, email, ip, timestamp)
      VALUES ($1, $2, $3, $4, $5)
    `;
    await pool.query(query, [randomId, address, email, ip, timestamp]);
    res.status(200).json({
      success: true,
      id: randomId
    });
  } catch (err) {
    console.error('Database error:', err);
    res.status(500).json({ error: err.message, details: err });
  }
});

// Endpoint to count obstacles only
app.get('/obstacles/count', async (req, res) => {
  const { lat, lon, radius_miles } = req.query;
  const latNum = parseFloat(lat);
  const lonNum = parseFloat(lon);
  const radius = radius_miles !== undefined ? parseFloat(radius_miles) : 10.0;
  if (Number.isNaN(latNum) || Number.isNaN(lonNum)) {
    return res.status(400).json({ error: 'lat and lon required' });
  }
  if (Number.isNaN(radius)) {
    return res.status(400).json({ error: 'radius_miles must be a number' });
  }
  try {
    const count = await countObstacles(latNum, lonNum, radius);
    res.json({ count });
  } catch (err) {
    console.error('Count failed:', err);
    res.status(500).json({ error: 'Database query failed', details: err.message });
  }
});

// ========================================
// MAIN EVALUATION FUNCTION
// ========================================
async function runFullEvaluation(lat, lon, radiusMiles = 1.0) {
  const results = {};
  const details = {};

  for (const [criteria, evaluationFunction] of Object.entries(evaluationCriteria)) {
    try {
      // Each evaluationFunction now returns an object with all relevant values
      const resultObj = await evaluationFunction(lat, lon, radiusMiles);
      results[criteria] = resultObj.passed;
      details[criteria] = resultObj;
    } catch (error) {
      console.error(`Evaluation failed for ${criteria}:`, error);
      results[criteria] = false;
      details[criteria] = { error: error.message };
    }
  }
  return { results, details };
}

// Full evaluation endpoint
app.get('/evaluate', async (req, res) => {
  const { lat, lon, radius_miles } = req.query;
  const latNum = parseFloat(lat);
  const lonNum = parseFloat(lon);
  const radius = radius_miles !== undefined ? parseFloat(radius_miles) : 1.0;
  
  if (Number.isNaN(latNum) || Number.isNaN(lonNum)) {
    return res.status(400).json({ error: 'lat and lon required' });
  }
  if (Number.isNaN(radius)) {
    return res.status(400).json({ error: 'radius_miles must be a number' });
  }
  
  try {
    const { results, details } = await runFullEvaluation(latNum, lonNum, radius);
    const obstacleCount = details['Clearance of Obstacles']?.count || 0;
    const parcelAcreage = details['Parcel Size']?.acres || null;
    res.json({ 
      lat: latNum, 
      lon: lonNum, 
      radius_miles: radius, 
      obstacles_count: obstacleCount, 
      results,
      details,
      parcel_acreage: parcelAcreage
    });
  } catch (err) {
    console.error('Evaluation failed:', err);
    res.status(500).json({ error: 'Evaluation failed', details: err.message });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, '0.0.0.0', () => {
  console.log(`Server running on port ${port}`);
});
