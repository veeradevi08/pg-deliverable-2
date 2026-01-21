// backend/src/db/schema.ts

import { pool } from './connection';

console.log('=== FINAL SCHEMA CREATION SCRIPT (NO DROP) ===');

async function main() {
  const client = await pool.connect();
  console.log('1. CONNECTED to DB');

  try {
    await client.query('BEGIN');
    console.log('2. Transaction BEGIN');

    await client.query(`
      CREATE TABLE IF NOT EXISTS merchants (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email VARCHAR(255) UNIQUE NOT NULL,
        name VARCHAR(255) NOT NULL,
        api_key VARCHAR(64) UNIQUE NOT NULL,
        api_secret VARCHAR(64) NOT NULL,
        webhook_url TEXT,
        webhook_secret VARCHAR(64),
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('3. CREATE TABLE IF NOT EXISTS executed');

    await client.query(`
      INSERT INTO merchants (email, name, api_key, api_secret, webhook_secret)
      VALUES (
        'test@example.com',
        'Test Merchant',
        'key_test_abc123',
        'secret_test_xyz789',
        'whsec_test_abc123'
      )
      ON CONFLICT (email) DO UPDATE SET
        api_key = EXCLUDED.api_key,
        api_secret = EXCLUDED.api_secret,
        webhook_secret = EXCLUDED.webhook_secret;
    `);
    console.log('4. INSERT / UPDATE executed');

    await client.query('COMMIT');
    console.log('5. COMMIT successful');

    const result = await client.query('SELECT * FROM merchants');

    const rowCount = result.rowCount ?? 0;
    console.log(`6. Verification: Found ${rowCount} rows`);

    if (rowCount > 0) {
      console.log('Test merchant data:', result.rows[0]);
    }
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('ERROR during execution:', err);
  } finally {
    client.release();
    console.log('7. Connection RELEASED');
  }
}

main();
