const { Pool } = require('pg');

const energyPool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'energy_data',
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

async function getEnergyCostData(lat, lon) {
  // TODO: Implement actual query to get energy cost data
  return { averageCost: 0.12 }; // Placeholder
}

async function evaluateEnergyCostEfficiency(lat, lon, radiusMiles = 1.0) {
  try {
    const energyData = await getEnergyCostData(lat, lon);
    const maxCostPerKwh = 0.15;
    return energyData.averageCost <= maxCostPerKwh;
  } catch (error) {
    console.error('Energy cost efficiency evaluation failed:', error);
    return false;
  }
}

async function evaluateEnergyCostEfficiencyWithDetails(lat, lon, radiusMiles = 1.0) {
  try {
    const energyData = await getEnergyCostData(lat, lon);
    const maxCostPerKwh = 0.15;
    return {
      passed: energyData.averageCost <= maxCostPerKwh,
      averageCost: energyData.averageCost
    };
  } catch (error) {
    console.error('Energy cost efficiency evaluation failed:', error);
    return { passed: false, averageCost: null };
  }
}

module.exports = {
  evaluateEnergyCostEfficiency,
  getEnergyCostData,
  energyPool,
  evaluateEnergyCostEfficiencyWithDetails
}; 