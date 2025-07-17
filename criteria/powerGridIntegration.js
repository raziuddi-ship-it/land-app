const { Pool } = require('pg');

const powerGridPool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'power_grid_data',
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

async function getPowerGridData(lat, lon) {
  // TODO: Implement actual query to get power grid data
  return { availableCapacity: 1500 }; // Placeholder
}

async function evaluatePowerGridIntegration(lat, lon, radiusMiles = 1.0) {
  try {
    const gridData = await getPowerGridData(lat, lon);
    const minCapacityRequired = 1000;
    return gridData.availableCapacity >= minCapacityRequired;
  } catch (error) {
    console.error('Power grid integration evaluation failed:', error);
    return false;
  }
}

async function evaluatePowerGridIntegrationWithDetails(lat, lon, radiusMiles = 1.0) {
  try {
    const gridData = await getPowerGridData(lat, lon);
    const minCapacityRequired = 1000;
    return {
      passed: gridData.availableCapacity >= minCapacityRequired,
      availableCapacity: gridData.availableCapacity
    };
  } catch (error) {
    console.error('Power grid integration evaluation failed:', error);
    return { passed: false, availableCapacity: null };
  }
}

module.exports = {
  evaluatePowerGridIntegration,
  getPowerGridData,
  powerGridPool,
  evaluatePowerGridIntegrationWithDetails
}; 