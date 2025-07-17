const { Pool } = require('pg');

const soilPool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'soil_data',
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

async function getSoilData(lat, lon) {
  // TODO: Implement actual query to get soil data
  return { primaryType: 'clay' }; // Placeholder
}

async function evaluateSoilComposition(lat, lon, radiusMiles = 1.0) {
  try {
    const soilData = await getSoilData(lat, lon);
    const suitableSoilTypes = ['clay', 'loam', 'silt'];
    return suitableSoilTypes.includes(soilData.primaryType);
  } catch (error) {
    console.error('Soil composition evaluation failed:', error);
    return false;
  }
}

async function evaluateSoilCompositionWithDetails(lat, lon, radiusMiles = 1.0) {
  try {
    const soilData = await getSoilData(lat, lon);
    const suitableSoilTypes = ['clay', 'loam', 'silt'];
    return {
      passed: suitableSoilTypes.includes(soilData.primaryType),
      primaryType: soilData.primaryType
    };
  } catch (error) {
    console.error('Soil composition evaluation failed:', error);
    return { passed: false, primaryType: null };
  }
}

module.exports = {
  evaluateSoilComposition,
  getSoilData,
  soilPool,
  evaluateSoilCompositionWithDetails
}; 