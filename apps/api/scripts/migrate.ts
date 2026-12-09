import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { closePool, getPool } from '../src/db.js';

const dir = fileURLToPath(new URL('../../../db/migrations/', import.meta.url));
const pool = await getPool();
await pool.request().query(`IF SCHEMA_ID('core') IS NULL EXEC('CREATE SCHEMA core');
  IF OBJECT_ID('core.schema_migration') IS NULL CREATE TABLE core.schema_migration (name nvarchar(200) PRIMARY KEY, applied_at datetime2 NOT NULL DEFAULT SYSUTCDATETIME())`);
const done = new Set((await pool.request().query('SELECT name FROM core.schema_migration')).recordset.map(r => r.name));
for (const f of readdirSync(dir).filter(f => /^V\d+__.*\.sql$/.test(f)).sort()) {
  if (done.has(f)) { console.log('skip', f); continue; }
  console.log('apply', f);
  const tx = pool.transaction(); await tx.begin();
  try {
    await tx.request().batch(readFileSync(dir + f, 'utf8'));
    await tx.request().input('n', f).query('INSERT INTO core.schema_migration (name) VALUES (@n)');
    await tx.commit();
  } catch (e) { await tx.rollback(); throw e; }
}
await closePool();
