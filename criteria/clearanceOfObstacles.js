const { Pool } = require('pg');

const obstaclePool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'app_data',
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

async function countObstacles(lat, lon, radiusMiles = 10.0) {
  const radiusMeters = radiusMiles * 1609.34;
  const res = await obstaclePool.query(
    'SELECT COUNT(*) FROM public.obstacles WHERE ST_DWithin(geometry::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)',
    [lon, lat, radiusMeters]
  );
  return parseInt(res.rows[0].count, 10);
}

async function evaluateClearanceOfObstacles(lat, lon, radiusMiles = 1.0) {
  try {
    const count = await countObstacles(lat, lon, radiusMiles);
    return count === 0;
  } catch (error) {
    console.error('Clearance of obstacles evaluation failed:', error);
    return false;
  }
}

async function evaluateClearanceOfObstaclesWithDetails(lat, lon, radiusMiles = 1.0) {
  try {
    const count = await countObstacles(lat, lon, radiusMiles);
    return {
      passed: count === 0,
      count
    };
  } catch (error) {
    console.error('Clearance of obstacles evaluation failed:', error);
    return { passed: false, count: null };
  }
}

module.exports = {
  evaluateClearanceOfObstacles,
  countObstacles,
  obstaclePool,
  evaluateClearanceOfObstaclesWithDetails
}; 