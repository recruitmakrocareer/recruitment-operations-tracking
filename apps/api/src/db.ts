import sql from 'mssql';
import { config } from './config.js';

let pool: sql.ConnectionPool | null = null;

export async function getPool(): Promise<sql.ConnectionPool> {
  if (pool) return pool;
  const c = config.db;
  const base: sql.config = {
    server: c.server,
    database: c.database,
    options: { encrypt: true, trustServerCertificate: c.trustCert },
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
    requestTimeout: 30000,
  };
  const cfg: sql.config =
    c.auth === 'msi'
      ? { ...base, authentication: { type: 'azure-active-directory-default', options: {} } }
      : { ...base, user: c.user, password: c.password };
  pool = await new sql.ConnectionPool(cfg).connect();
  return pool;
}

export async function closePool() { await pool?.close(); pool = null; }
export { sql };
