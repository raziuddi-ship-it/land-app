const { Pool } = require('pg');

const pool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'app_data',
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

async function displayObstacleLayout() {
  try {
    const cols = await pool.query(`
      SELECT column_name, data_type
        FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'obstacles'
       ORDER BY ordinal_position`);
    console.log('Columns in public.obstacles:');
    cols.rows.forEach(r => {
      console.log(`- ${r.column_name} (${r.data_type})`);
    });

    const sample = await pool.query('SELECT * FROM public.obstacles LIMIT 5');
    if (sample.rows.length) {
      console.log('\nSample rows:');
      sample.rows.forEach((row, idx) => {
        console.log(`${idx + 1}:`, row);
      });
    } else {
      console.log('\nNo rows found in obstacles table.');
    }
  } catch (err) {
    console.error('Error reading obstacles table:', err);
  } finally {
    await pool.end();
  }
}

displayObstacleLayout();
