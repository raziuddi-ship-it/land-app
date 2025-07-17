const { Pool } = require('pg');

const parcelSizePool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'app_data',
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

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

async function evaluateParcelSize(lat, lon) {
  try {
    const parcelData = await getParcelSizeData(lat, lon);
    if (!parcelData) {
      return false;
    }
    const minAcresRequired = 1.0;
    return parcelData.acres >= minAcresRequired;
  } catch (error) {
    console.error('Parcel size evaluation failed:', error);
    return false;
  }
}

async function evaluateParcelSizeWithDetails(lat, lon) {
  try {
    const parcelData = await getParcelSizeData(lat, lon);
    if (!parcelData) {
      return { passed: false, acres: null };
    }
    const minAcresRequired = 1.0;
    return {
      passed: parcelData.acres >= minAcresRequired,
      acres: parcelData.acres
    };
  } catch (error) {
    console.error('Parcel size evaluation failed:', error);
    return { passed: false, acres: null };
  }
}

module.exports = {
  evaluateParcelSize,
  getParcelSizeData,
  parcelSizePool,
  evaluateParcelSizeWithDetails
}; 
