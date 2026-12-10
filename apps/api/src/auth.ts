import type { FastifyRequest } from 'fastify';
import { config } from './config.js';
import { getPool, sql } from './db.js';
import type { Principal, Role } from './rbac.js';

/** Resolve the logged-in identity to role + store scope. null => not allowed in. */
export async function authenticate(req: FastifyRequest): Promise<Principal | null> {
  const id = readIdentity(req);
  if (!id) return null;
  const email = id.email.toLowerCase();
  const pool = await getPool();

  // 1. explicit users (TA / EXEC / ADMIN / AREA_HR / individual HR)
  const u = await pool.request().input('e', sql.NVarChar(256), email).query(
    `SELECT user_id, display_name, role FROM core.app_user WHERE email = @e AND is_active = 1`);
  let role: Role | null = u.recordset[0]?.role ?? null;
  const display = u.recordset[0]?.display_name ?? id.name ?? email;

  if (config.adminEmails.includes(email)) role = 'ADMIN';
  else if (config.authMode === 'easyauth') role = groupRole(id.groups) ?? role;

  if (role === 'TA' || role === 'EXEC' || role === 'ADMIN') return { email, displayName: display, role, stores: null };

  // 2. scoped HR: explicit scope rows, else the shared branch mailbox (core.store.hrm_email)
  const scoped = u.recordset[0]
    ? await pool.request().input('id', sql.Int, u.recordset[0].user_id).query(`SELECT store_code FROM core.user_store_scope WHERE user_id = @id`)
    : { recordset: [] as { store_code: string }[] };
  if (role && scoped.recordset.length) return { email, displayName: display, role, stores: scoped.recordset.map(r => r.store_code.trim()) };

  const mb = await pool.request().input('e', sql.NVarChar(256), email).query(
    `SELECT store_code FROM core.store WHERE hrm_email = @e AND is_active = 1`);
  if (mb.recordset.length) return { email, displayName: display, role: 'HR_STORE', stores: mb.recordset.map(r => r.store_code.trim()) };
  return null;
}

interface Identity { email: string; name?: string; groups: string[] }

function readIdentity(req: FastifyRequest): Identity | null {
  if (config.authMode === 'dev') {
    // EventSource cannot send headers: the live-update stream (/api/events) takes the dev user from the query string (dev mode only)
    const q = req.url.startsWith('/api/events') ? (new URL(req.url, 'http://x').searchParams.get('dev_user') ?? undefined) : undefined;
    const e = req.headers['x-dev-user'] ?? q;
    return typeof e === 'string' && e ? { email: e, name: e, groups: [] } : null;
  }
  // Azure App Service Authentication (Entra ID) injects and signs these headers; clients cannot forge them there.
  const raw = req.headers['x-ms-client-principal'];
  if (typeof raw !== 'string') return null;
  const p = JSON.parse(Buffer.from(raw, 'base64').toString('utf8')) as { claims?: { typ: string; val: string }[] };
  const claim = (t: string) => p.claims?.find(c => c.typ === t)?.val;
  const email = claim('preferred_username') ?? claim('http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress') ?? claim('upn');
  if (!email) return null;
  return { email, name: claim('name'), groups: (p.claims ?? []).filter(c => c.typ === 'groups').map(c => c.val) };
}

function groupRole(groups: string[]): Role | null {
  const g = config.groups;
  if (g.admin && groups.includes(g.admin)) return 'ADMIN';
  if (g.ta && groups.includes(g.ta)) return 'TA';
  if (g.exec && groups.includes(g.exec)) return 'EXEC';
  return null;
}
