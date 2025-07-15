const { Client } = require('pg');

const client = new Client({
  host: '34.56.147.86',
  port: 5432,
  database: 'app_data',
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

async function showObstacleTableInfo() {
  try {
    await client.connect();
    const cols = await client.query(
      `SELECT column_name, data_type
         FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'obstacles'
        ORDER BY ordinal_position`
    );
    console.log('Columns in public.obstacles:');
    cols.rows.forEach(r => {
      console.log(`- ${r.column_name}: ${r.data_type}`);
    });

    const sample = await client.query('SELECT * FROM public.obstacles LIMIT 5');
    if (sample.rows.length) {
      console.log('\nSample rows:');
      sample.rows.forEach((row, i) => {
        console.log(`${i + 1}:`, row);
      });
    } else {
      console.log('\nNo rows found in obstacles table.');
    }
  } catch (err) {
    console.error('Error inspecting obstacles table:', err);
  } finally {
    await client.end();
  }
}

showObstacleTableInfo();
