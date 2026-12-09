// Local/CI helper: create the database if missing (connects to master). Not for Azure SQL (create DB in portal/Bicep).
import sql from 'mssql';
import { config } from '../src/config.js';

const c = config.db;
const pool = await new sql.ConnectionPool({
  server: c.server, database: 'master', user: c.user, password: c.password,
  options: { encrypt: true, trustServerCertificate: c.trustCert },
}).connect();
const name = c.database.replace(/[^A-Za-z0-9_]/g, '');
await pool.request().query(`IF DB_ID('${name}') IS NULL CREATE DATABASE [${name}]`);
console.log(`database ${name} ready`);
await pool.close();
