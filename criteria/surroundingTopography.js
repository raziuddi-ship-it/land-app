const { Pool } = require('pg');

const topographyPool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'topography_data',
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

async function getTopographyData(lat, lon, radiusMiles) {
  // TODO: Implement actual query to get topography data
  return { elevationRange: 300 }; // Placeholder
}

async function evaluateSurroundingTopography(lat, lon, radiusMiles = 1.0) {
  try {
    const topographyData = await getTopographyData(lat, lon, radiusMiles);
    const maxElevationChange = 500;
    return topographyData.elevationRange <= maxElevationChange;
  } catch (error) {
    console.error('Surrounding topography evaluation failed:', error);
    return false;
  }
}

async function evaluateSurroundingTopographyWithDetails(lat, lon, radiusMiles = 1.0) {
  try {
    const topographyData = await getTopographyData(lat, lon, radiusMiles);
    const maxElevationChange = 500;
    return {
      passed: topographyData.elevationRange <= maxElevationChange,
      elevationRange: topographyData.elevationRange
    };
  } catch (error) {
    console.error('Surrounding topography evaluation failed:', error);
    return { passed: false, elevationRange: null };
  }
}

module.exports = {
  evaluateSurroundingTopography,
  getTopographyData,
  topographyPool,
  evaluateSurroundingTopographyWithDetails
}; 