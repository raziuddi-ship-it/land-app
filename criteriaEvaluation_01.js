// ========================================
// CRITERIA EVALUATION SYSTEM
// ========================================
const { Pool } = require('pg');

// ========================================
// PARCEL SIZE CRITERIA
// ========================================
// Database connection for parcel size
const parcelSizePool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'app_data',
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

// Helper function for parcel size evaluation
// Returns the parcel size in acres for the parcel containing the given point
async function getParcelSizeData(lat, lon) {
  const query = `
    SELECT ST_Area(geom::geography) / 4046.86 AS acres
      FROM public.parcels
     WHERE ST_Contains(geom, ST_SetSRID(ST_MakePoint($1, $2), 4326))
     LIMIT 1`;
  const res = await parcelSizePool.query(query, [lon, lat]);
  if (!res.rows.length) {
    return null;
  }
  return { acres: parseFloat(res.rows[0].acres) };
}

// Main evaluation function for parcel size
async function evaluateParcelSize(lat, lon) {
  try {
    const parcelData = await getParcelSizeData(lat, lon);
    if (!parcelData) {
      return false;
    }
    const minAcresRequired = 1.0; // minimum parcel size in acres
    return parcelData.acres >= minAcresRequired;
  } catch (error) {
    console.error('Parcel size evaluation failed:', error);
    return false;
  }
}

// ========================================
// PARCEL CONTOUR CRITERIA
// ========================================
// Database connection for parcel contour
const parcelContourPool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'topography_data', // TODO: Update with actual database
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

// Helper function for parcel contour evaluation
async function getElevationData(lat, lon) {
  // TODO: Implement actual query to get elevation/slope data
  // const res = await parcelContourPool.query(
  //   'SELECT average_slope FROM elevation WHERE ST_Contains(geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326))',
  //   [lon, lat]
  // );
  // return res.rows[0];
  return { averageSlope: 8 }; // Placeholder
}

// Main evaluation function for parcel contour
async function evaluateParcelContour(lat, lon, radiusMiles = 1.0) {
  try {
    const elevationData = await getElevationData(lat, lon);
    const maxSlopeAllowed = 15; // 15% maximum slope
    return elevationData.averageSlope <= maxSlopeAllowed;
  } catch (error) {
    console.error('Parcel contour evaluation failed:', error);
    return false;
  }
}

// ========================================
// ZONING COMPLIANCE CRITERIA
// ========================================
// Database connection for zoning compliance
const zoningPool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'zoning_data', // TODO: Update with actual database
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

// Helper function for zoning compliance evaluation
async function getZoningData(lat, lon) {
  // TODO: Implement actual query to get zoning data
  // const res = await zoningPool.query(
  //   'SELECT zone_type FROM zoning WHERE ST_Contains(geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326))',
  //   [lon, lat]
  // );
  // return res.rows[0];
  return { zoneType: 'industrial' }; // Placeholder
}

// Main evaluation function for zoning compliance
async function evaluateZoningCompliance(lat, lon, radiusMiles = 1.0) {
  try {
    const zoningData = await getZoningData(lat, lon);
    const allowedZones = ['industrial', 'commercial', 'mixed-use'];
    return allowedZones.includes(zoningData.zoneType);
  } catch (error) {
    console.error('Zoning compliance evaluation failed:', error);
    return false;
  }
}

// ========================================
// CLEARANCE OF OBSTACLES CRITERIA
// ========================================
// Database connection for obstacles
const obstaclePool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'app_data',
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

// Helper function for obstacle evaluation
async function countObstacles(lat, lon, radiusMiles = 10.0) {
  const radiusMeters = radiusMiles * 1609.34;
  const res = await obstaclePool.query(
    'SELECT COUNT(*) FROM public.obstacles WHERE ST_DWithin(geometry::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)',
    [lon, lat, radiusMeters]
  );
  return parseInt(res.rows[0].count, 10);
}

// Main evaluation function for clearance of obstacles
async function evaluateClearanceOfObstacles(lat, lon, radiusMiles = 1.0) {
  try {
    const count = await countObstacles(lat, lon, radiusMiles);
    return count === 0; // Pass if no obstacles found
  } catch (error) {
    console.error('Clearance of obstacles evaluation failed:', error);
    return false;
  }
}

// ========================================
// SURROUNDING TOPOGRAPHY CRITERIA
// ========================================
// Database connection for surrounding topography
const topographyPool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'topography_data', // TODO: Update with actual database
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

// Helper function for surrounding topography evaluation
async function getTopographyData(lat, lon, radiusMiles) {
  // TODO: Implement actual query to get topography data
  // const radiusMeters = radiusMiles * 1609.34;
  // const res = await topographyPool.query(
  //   'SELECT MAX(elevation) - MIN(elevation) as elevation_range FROM elevation WHERE ST_DWithin(geometry::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)',
  //   [lon, lat, radiusMeters]
  // );
  // return res.rows[0];
  return { elevationRange: 300 }; // Placeholder
}

// Main evaluation function for surrounding topography
async function evaluateSurroundingTopography(lat, lon, radiusMiles = 1.0) {
  try {
    const topographyData = await getTopographyData(lat, lon, radiusMiles);
    const maxElevationChange = 500; // 500 ft maximum elevation change
    return topographyData.elevationRange <= maxElevationChange;
  } catch (error) {
    console.error('Surrounding topography evaluation failed:', error);
    return false;
  }
}

// ========================================
// ENERGY COST EFFICIENCY CRITERIA
// ========================================
// Database connection for energy cost efficiency
const energyPool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'energy_data', // TODO: Update with actual database
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

// Helper function for energy cost efficiency evaluation
async function getEnergyCostData(lat, lon) {
  // TODO: Implement actual query to get energy cost data
  // const res = await energyPool.query(
  //   'SELECT average_cost_per_kwh FROM energy_rates WHERE ST_Contains(geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326))',
  //   [lon, lat]
  // );
  // return res.rows[0];
  return { averageCost: 0.12 }; // Placeholder
}

// Main evaluation function for energy cost efficiency
async function evaluateEnergyCostEfficiency(lat, lon, radiusMiles = 1.0) {
  try {
    const energyData = await getEnergyCostData(lat, lon);
    const maxCostPerKwh = 0.15; // $0.15 per kWh maximum
    return energyData.averageCost <= maxCostPerKwh;
  } catch (error) {
    console.error('Energy cost efficiency evaluation failed:', error);
    return false;
  }
}

// ========================================
// POWER GRID INTEGRATION CRITERIA
// ========================================
// Database connection for power grid integration
const powerGridPool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'power_grid_data', // TODO: Update with actual database
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

// Helper function for power grid integration evaluation
async function getPowerGridData(lat, lon) {
  // TODO: Implement actual query to get power grid data
  // const res = await powerGridPool.query(
  //   'SELECT available_capacity FROM power_grid WHERE ST_Contains(geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326))',
  //   [lon, lat]
  // );
  // return res.rows[0];
  return { availableCapacity: 1500 }; // Placeholder
}

// Main evaluation function for power grid integration
async function evaluatePowerGridIntegration(lat, lon, radiusMiles = 1.0) {
  try {
    const gridData = await getPowerGridData(lat, lon);
    const minCapacityRequired = 1000; // 1000 kW minimum capacity
    return gridData.availableCapacity >= minCapacityRequired;
  } catch (error) {
    console.error('Power grid integration evaluation failed:', error);
    return false;
  }
}

// ========================================
// SOIL COMPOSITION CRITERIA
// ========================================
// Database connection for soil composition
const soilPool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'soil_data', // TODO: Update with actual database
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

// Helper function for soil composition evaluation
async function getSoilData(lat, lon) {
  // TODO: Implement actual query to get soil data
  // const res = await soilPool.query(
  //   'SELECT primary_type FROM soil_composition WHERE ST_Contains(geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326))',
  //   [lon, lat]
  // );
  // return res.rows[0];
  return { primaryType: 'clay' }; // Placeholder
}

// Main evaluation function for soil composition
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

// ========================================
// CRITERIA EVALUATION MAP
// ========================================
const evaluationCriteria = {
  'Parcel Size': evaluateParcelSize,
  'Parcel Contour': evaluateParcelContour,
  'Zoning Compliance': evaluateZoningCompliance,
  'Clearance of Obstacles': evaluateClearanceOfObstacles,
  'Surrounding Topography': evaluateSurroundingTopography,
  'Energy Cost Efficiency': evaluateEnergyCostEfficiency,
  'Power Grid Integration': evaluatePowerGridIntegration,
  'Soil Composition': evaluateSoilComposition
};

module.exports = {
  evaluateParcelSize,
  evaluateParcelContour,
  evaluateZoningCompliance,
  evaluateClearanceOfObstacles,
  evaluateSurroundingTopography,
  evaluateEnergyCostEfficiency,
  evaluatePowerGridIntegration,
  evaluateSoilComposition,
  countObstacles,
  evaluationCriteria,
  // Export pools for external use if needed
  obstaclePool,
  parcelSizePool,
  parcelContourPool,
  zoningPool,
  topographyPool,
  energyPool,
  powerGridPool,
  soilPool
}; 
