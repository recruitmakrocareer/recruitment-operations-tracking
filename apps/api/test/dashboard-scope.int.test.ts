// Integration test (read only): needs SQL Server + migrated + seeded DB, AUTH_MODE=dev. Run on the test DB:  DB_NAME=vacancy_test npm run test:int -w @taw/api
// What the Dashboard (Overview) of an AREA_HR user may see: only stores of their own scope. Nothing is written; nothing in apps/api/src is touched.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { createApp } from '../src/app.js';
import { closePool, getPool } from '../src/db.js';

const AREA = 'areahr@demo.local', ADMIN = 'admin@demo.local';
const as = (u: string) => ({ 'x-dev-user': u });
let app: FastifyInstance;
let mine: string[] = []; let myRegions = new Set<string>(); let otherRegion = '';
const q = async (text: string) => (await (await getPool()).request().query(text)).recordset;
const inList = (xs: string[]) => xs.map(x => `'${x.replace(/'/g, "''")}'`).join(',');
const get = async (who: string, url: string) => { const r = await app.inject({ url, headers: as(who) }); assert.equal(r.statusCode, 200, `${url} ${r.body.slice(0, 200)}`); return r.json(); };

before(async () => {
  app = await createApp();
  const me = (await app.inject({ url: '/api/me', headers: as(AREA) })).json();
  assert.equal(me.role, 'AREA_HR'); mine = (me.stores as string[]).map(s => s.trim()); assert.ok(mine.length >= 1, 'AREA_HR has a store scope');
  myRegions = new Set((await q(`SELECT DISTINCT regional_group FROM core.store WHERE store_code IN (${inList(mine)}) AND regional_group IS NOT NULL`)).map(r => String(r.regional_group)));
  const other = await q(`SELECT TOP 1 regional_group FROM core.store WHERE regional_group IS NOT NULL AND regional_group NOT IN (${inList([...myRegions])}) ORDER BY regional_group`);
  otherRegion = other[0]?.regional_group ?? '';
});
after(async () => { await app.close(); await closePool(); });

describe('Dashboard data of AREA_HR stays inside the AREA_HR scope (read only)', () => {
  it('GET /api/kpi: every breakdown is made of the scope stores only and adds up', async () => {
    const k = await get(AREA, '/api/kpi'); const admin = await get(ADMIN, '/api/kpi');
    const sum = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
    assert.equal(sum(k.by_region), k.total, 'regions add up to total'); assert.equal(sum(k.by_plan), k.total, 'plans (open groups + __closed__) add up to total');
    const { __closed__, ...openPlans } = k.by_plan as Record<string, number>; assert.equal(sum(openPlans), k.open, 'the open plan groups add up to open; __closed__ is separate');
    assert.ok(typeof __closed__ === 'number' && __closed__ >= 0);
    for (const r of Object.keys(k.by_region)) assert.ok(r === '-' || myRegions.has(r), `region ${r} is not a region of the scope stores (${[...myRegions].join(', ')})`);
    const dbBudget = Number((await q(`SELECT COALESCE(SUM(budget_hc), 0) AS n FROM core.manpower_budget WHERE store_code IN (${inList(mine)})`))[0].n);
    assert.equal(k.budget_positions_total, dbBudget, 'Budget positions are counted over the scope stores only');
    assert.ok(k.total <= admin.total && k.open <= admin.open, 'a scoped user never sees more than ADMIN');
    if (otherRegion) assert.ok(!(otherRegion in k.by_region), `no row of region ${otherRegion} (outside the scope)`);
    const wl = (k.workload as { open: number }[]).reduce((a, w) => a + w.open, 0); assert.equal(wl, k.open, 'workload adds up to open');
  });

  it('GET /api/vacancies: default, include_filled and region filters never return a store outside the scope', async () => {
    const inside = (rows: { store_code: string }[]) => rows.every(r => mine.includes(String(r.store_code).trim()));
    for (const qs of ['', 'include_filled=1', 'open=1', 'open=0', 'include_filled=1&open=1']) {
      const j = await get(AREA, `/api/vacancies${qs ? '?' + qs : ''}`); assert.ok(inside(j.rows), `outside rows for "${qs}"`);
    }
    for (const region of myRegions) { const j = await get(AREA, `/api/vacancies?include_filled=1&region=${encodeURIComponent(region)}`); assert.ok(inside(j.rows), `region ${region}`); }
    if (otherRegion) {
      for (const qs of [`region=${encodeURIComponent(otherRegion)}`, `region=${encodeURIComponent(otherRegion)}&include_filled=1`]) assert.equal((await get(AREA, `/api/vacancies?${qs}`)).rows.length, 0, `a Region outside the scope gives no rows (${qs})`);
    }
    // the Dashboard's drill-down links (plan / aging / group) stay inside the scope as well
    for (const qs of ['open=1&plan=External%20Recruit', 'open=1&plan=Hold', 'open=0', 'group=external&cycle=open']) assert.ok(inside((await get(AREA, `/api/vacancies?${qs}`)).rows), qs);
  });

  it('GET /api/budget/summary: Budget / Open HC / regions come from the scope stores only', async () => {
    const b = await get(AREA, '/api/budget/summary'); const admin = await get(ADMIN, '/api/budget/summary');
    const dbBudget = Number((await q(`SELECT COALESCE(SUM(budget_hc), 0) AS n FROM core.manpower_budget WHERE store_code IN (${inList(mine)})`))[0].n);
    assert.equal(b.budget_hc, dbBudget); assert.ok(b.budget_hc <= admin.budget_hc);
    for (const r of b.by_region as { key: string }[]) assert.ok(r.key === '-' || myRegions.has(r.key), `region ${r.key}`);
    const narrowed = await get(AREA, `/api/budget/summary?store=${encodeURIComponent(mine[0])}`); assert.ok(narrowed.budget_hc <= b.budget_hc);
    if (otherRegion) assert.equal((await get(AREA, `/api/budget/summary?region=${encodeURIComponent(otherRegion)}`)).budget_hc, 0, 'a Region outside the scope has no Budget in the result');
  });
});
