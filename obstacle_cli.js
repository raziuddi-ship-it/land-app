const { Client } = require('pg');

const DB_CONFIG = {
  host: '34.56.147.86',
  port: 5432,
  database: 'app_data',
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
};

async function geocode(address) {
  const params = new URLSearchParams({ format: 'json', limit: 5, q: address });
  const res = await fetch('https://nominatim.openstreetmap.org/search?' + params.toString(), {
    headers: { 'User-Agent': 'LandAppTest CLI' }
  });
  const data = await res.json();
  if (!data.length) {
    throw new Error('Address not found');
  }
  let chosen = data.find(d => {
    const name = (d.display_name || '').toLowerCase();
    return name.includes('new york') || name.endsWith(', ny');
  });
  if (!chosen) chosen = data[0];
  return { lat: parseFloat(chosen.lat), lon: parseFloat(chosen.lon) };
}

async function countObstacles(lat, lon, radiusMiles = 10.0) {
  const radiusMeters = radiusMiles * 1609.34;
  const client = new Client(DB_CONFIG);
  await client.connect();
  const res = await client.query(
    'SELECT COUNT(*) FROM public.obstacles WHERE ST_DWithin(geometry::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)',
    [lon, lat, radiusMeters]
  );
  await client.end();
  return parseInt(res.rows[0].count, 10);
}

(async () => {
  const args = process.argv.slice(2);
  let radius = 10.0;
  const addressParts = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--radius' && i + 1 < args.length) {
      radius = parseFloat(args[i + 1]);
      i++;
    } else if (arg.startsWith('--radius=')) {
      radius = parseFloat(arg.split('=')[1]);
    } else {
      addressParts.push(arg);
    }
  }
  const address = addressParts.join(' ');
  if (!address) {
    console.error('Usage: node obstacle_cli.js <address> [--radius miles]');
    process.exit(1);
  }
  try {
    const { lat, lon } = await geocode(address);
    console.log(`Latitude: ${lat}, Longitude: ${lon}`);
    const count = await countObstacles(lat, lon, radius);
    console.log(`Obstacles within ${radius} mile(s): ${count}`);
  } catch (err) {
    if (err.message && err.message.includes('fetch failed')) {
      console.error('Failed to fetch data. Check your network connection.');
    } else {
      console.error('Error:', err.message);
    }
    process.exit(1);
  }
})();
