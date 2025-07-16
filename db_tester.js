const dotenv = require('dotenv');
const { Pool } = require('pg');

// Read environment variables.
dotenv.config();

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: { rejectUnauthorized: false }
});

async function listTablesAndColumns() {
  try {
    const tablesRes = await pool.query(`SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = 'public'`);
    if (tablesRes.rows.length === 0) {
      console.log('No tables found in the public schema.');
      return;
    }
    for (const row of tablesRes.rows) {
      const table = row.tablename;
      console.log(`\nTable: ${table}`);
      const columnsRes = await pool.query(`SELECT column_name, data_type FROM information_schema.columns WHERE table_name = $1`, [table]);
      for (const col of columnsRes.rows) {
        console.log(`  - ${col.column_name} (${col.data_type})`);
      }
    }
  } catch (err) {
    console.error('Error querying database:', err);
  } finally {
    await pool.end();
  }
}

listTablesAndColumns(); 
