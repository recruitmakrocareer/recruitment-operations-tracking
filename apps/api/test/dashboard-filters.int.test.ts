// Integration test: needs SQL Server + migrated + seeded DB, AUTH_MODE=dev. Run on the TEST DB only:  DB_NAME=vacancy_test npm run test:int -w @taw/api
// GET /api/kpi filters (region / store / department), time_to_fill_by_group, and the scope of GET /api/lookups.
// Writes only two throw-away AREA_HR users (core.app_user + core.user_store_scope, e-mails *.c2a@test.local) and removes them afterwards. Never run on the Demo DB.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { createApp } from '../src/app.js';
import { closePool, getPool } from '../src/db.js';

const ADMIN = 'admin@demo.local', TA = 'ta@demo.local', EXEC = 'exec@demo.local', AREA_DEMO = 'areahr@demo.local';
const AREA1 = 'area1.c2a@test.local' /* 1 region */, AREA2 = 'area2.c2a@test.local' /* 2 regions */;
const as = (u: string) => ({ 'x-dev-user': u });
let app: FastifyInstance;
let regionA = '', regionB = ''; let storesA: string[] = []; let storesB: string[] = []; let deptOfA = '';
const sqlq = async (text: string) => (await (await getPool()).request().query(text)).recordset;
const lit = (xs: string[]) => xs.map(x => `N'${x.replace(/'/g, "''")}'`).join(',');
const enc = encodeURIComponent;
const NOT_VOID_ONLY = `NOT (EXISTS (SELECT 1 FROM vm.vacancy_cycle z WHERE z.vacancy_id = v.vacancy_id AND (z.voided_at IS NOT NULL OR z.is_test = 1)) AND NOT EXISTS (SELECT 1 FROM vm.vacancy_cycle z WHERE z.vacancy_id = v.vacancy_id AND z.voided_at IS NULL AND z.is_test = 0))`;
const call = async (who: string, url: string) => app.inject({ url, headers: as(who) });
const get = async (who: string, url: string) => { const r = await call(who, url); assert.equal(r.statusCode, 200, `${who} ${url} ${r.body.slice(0, 300)}`); return r.json(); };
const sum = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
const strip = (k: Record<string, unknown>) => { const { as_of, ...rest } = k; return rest; };
const OPEN_PLANS = ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold', '__none__'];

async function makeUser(email: string, stores: string[]) {
  const p = await getPool();
  await p.request().input('e', email).query(`INSERT INTO core.app_user (email, display_name, role) VALUES (@e, N'Area HR C2a Test', 'AREA_HR')`);
  const id = (await p.request().input('e', email).query(`SELECT user_id FROM core.app_user WHERE email = @e`)).recordset[0].user_id;
  for (const s of stores) await p.request().input('id', id).input('s', s).query(`INSERT INTO core.user_store_scope (user_id, store_code) VALUES (@id, @s)`);
}
async function dropUsers() {
  const p = await getPool();
  await p.request().query(`DELETE FROM core.user_store_scope WHERE user_id IN (SELECT user_id FROM core.app_user WHERE email IN (N'${AREA1}', N'${AREA2}')); DELETE FROM core.app_user WHERE email IN (N'${AREA1}', N'${AREA2}')`);
}

before(async () => {
  app = await createApp(); await dropUsers();
  // two regions that have vacancies, and a department that exists in region A
  const regs = await sqlq(`SELECT s.regional_group AS r, COUNT(*) AS n FROM vm.vacancy v JOIN core.store s ON s.store_code = v.store_code WHERE s.regional_group IS NOT NULL GROUP BY s.regional_group ORDER BY n DESC, s.regional_group`);
  assert.ok(regs.length >= 2, 'the test DB needs vacancies in at least 2 regions'); regionA = regs[0].r; regionB = regs[1].r;
  const st = async (r: string) => (await sqlq(`SELECT DISTINCT s.store_code FROM core.store s JOIN vm.vacancy v ON v.store_code = s.store_code WHERE s.regional_group = N'${r.replace(/'/g, "''")}' ORDER BY s.store_code`)).map(x => String(x.store_code).trim());
  storesA = (await st(regionA)).slice(0, 3); storesB = (await st(regionB)).slice(0, 2);
  deptOfA = (await sqlq(`SELECT TOP 1 v.department FROM vm.vacancy v WHERE v.store_code IN (${lit(storesA)}) ORDER BY v.department`))[0].department;
  await makeUser(AREA1, storesA); await makeUser(AREA2, [...storesA.slice(0, 2), ...storesB]);
});
after(async () => { try { await dropUsers(); } finally { await app.close(); await closePool(); } });

const USERS: [string, string][] = [['ADMIN', ADMIN], ['TA', TA], ['EXEC', EXEC], ['AREA_HR demo', AREA_DEMO], ['AREA_HR 1 region', AREA1], ['AREA_HR 2 regions', AREA2]];

describe('fixtures', () => {
  it('AREA_HR test users have the intended scopes', async () => {
    const m1 = (await get(AREA1, '/api/me')), m2 = (await get(AREA2, '/api/me'));
    assert.equal(m1.role, 'AREA_HR'); assert.equal(m2.role, 'AREA_HR');
    const regionsOf = async (st: string[]) => new Set((await sqlq(`SELECT DISTINCT regional_group FROM core.store WHERE store_code IN (${lit(st)})`)).map(r => r.regional_group));
    assert.equal((await regionsOf(m1.stores.map((s: string) => s.trim()))).size, 1); assert.equal((await regionsOf(m2.stores.map((s: string) => s.trim()))).size, 2);
  });
});

describe('GET /api/kpi without a filter is unchanged and agrees with the list', () => {
  for (const [name, who] of USERS) it(name, async () => {
    const k = await get(who, '/api/kpi');
    assert.equal(k.total, (await get(who, '/api/vacancies')).total, 'total = every vacancy of the list');
    assert.equal(k.open, (await get(who, '/api/vacancies?open=1')).total, 'open = open rows of the list');
    assert.deepEqual(strip(await get(who, '/api/kpi')), strip(k), 'two calls give the same answer');
    const b = await get(who, '/api/budget/summary'); assert.equal(k.budget_positions_total, b.budget_hc, 'budget_positions_total = budget summary');
  });
});

describe('GET /api/kpi filters narrow the answer and every figure follows', () => {
  const sets = (): { label: string; qs: string }[] => [
    { label: 'region', qs: `region=${enc(regionA)}` }, { label: 'store', qs: `store=${storesA[0]}` }, { label: 'department', qs: `department=${enc(deptOfA)}` },
    { label: 'region+department', qs: `region=${enc(regionA)}&department=${enc(deptOfA)}` }, { label: 'store+department', qs: `store=${storesA[0]}&department=${enc(deptOfA)}` },
    { label: 'region+store', qs: `region=${enc(regionA)}&store=${storesA[0]}` },
  ];
  for (const [name, who] of USERS) it(`${name}: total / open / by_region / budget follow the same filter as the list and the budget summary`, async () => {
    const all = await get(who, '/api/kpi');
    for (const { label, qs } of sets()) {
      const k = await get(who, `/api/kpi?${qs}`);
      assert.equal(k.total, (await get(who, `/api/vacancies?${qs}`)).total, `${label}: total`);
      assert.equal(k.open, (await get(who, `/api/vacancies?${qs}&open=1`)).total, `${label}: open`);
      assert.ok(k.total <= all.total && k.open <= all.open && k.budget_positions_total <= all.budget_positions_total, `${label}: a filter never raises a figure`);
      assert.equal(sum(k.by_region), k.total, `${label}: by_region adds up to total`);
      assert.equal(sum(k.aging), (await get(who, `/api/vacancies?${qs}&cycle=open`)).total, `${label}: aging = open cycles`);
      assert.equal((k.workload as { open: number }[]).reduce((a, w) => a + w.open, 0), k.open, `${label}: workload adds up to open`);
      assert.equal(k.budget_positions_total, (await get(who, `/api/budget/summary?${qs}`)).budget_hc, `${label}: budget_positions_total = /api/budget/summary with the same filter`);
      assert.ok(k.time_to_fill.cycles <= all.time_to_fill.cycles, `${label}: Time to Fill cycles`);
      assert.ok(k.dq_rows <= k.total && (k.total ? Math.abs(k.dq_rate - k.dq_rows / k.total) < 1e-9 : k.dq_rate === 0), `${label}: dq`);
      if (qs.startsWith('region=')) assert.ok(Object.keys(k.by_region).every(r => r === regionA), `${label}: by_region only has the chosen Region`);
    }
  });
  it('ADMIN: the Regions add up to the unfiltered figures (including "no region")', async () => {
    const all = await get(ADMIN, '/api/kpi'); const regions = [...Object.keys(all.by_region)];
    let t = 0, o = 0, bud = 0;
    for (const r of regions) { const k = await get(ADMIN, `/api/kpi?region=${enc(r === '-' ? '__none__' : r)}`); t += k.total; o += k.open; bud += k.budget_positions_total; }
    assert.equal(t, all.total); assert.equal(o, all.open); assert.equal(bud, all.budget_positions_total);
  });
  it('a Time to Fill figure of a filter equals the cycles counted straight from the DB', async () => {
    const n = Number((await sqlq(`SELECT COUNT(*) AS n FROM vm.vacancy_cycle cy JOIN vm.vacancy v ON v.vacancy_id = cy.vacancy_id JOIN core.store s ON s.store_code = v.store_code WHERE cy.closed_at IS NOT NULL AND cy.voided_at IS NULL AND cy.is_test = 0 AND cy.recruiting_started_at IS NOT NULL AND s.regional_group = N'${regionA.replace(/'/g, "''")}'`))[0].n);
    assert.equal((await get(ADMIN, `/api/kpi?region=${enc(regionA)}`)).time_to_fill.cycles, n);
  });
});

describe('AREA_HR: a filter only narrows inside the RBAC scope', () => {
  const ghost = { region: 'ZZ no such region', store: 'ZZZ', department: 'ZZ no such department' };
  it('a Region / store outside the scope gives zero, the same as a value that has no data at all', async () => {
    const mine = (await get(AREA1, '/api/me')).stores.map((s: string) => s.trim());
    const outside = (await sqlq(`SELECT TOP 1 s.store_code FROM core.store s JOIN vm.vacancy v ON v.store_code = s.store_code WHERE s.store_code NOT IN (${lit(mine)}) AND s.regional_group <> N'${regionA.replace(/'/g, "''")}' ORDER BY s.store_code`))[0].store_code.trim();
    for (const [what, real, none] of [['region', `region=${enc(regionB)}`, `region=${enc(ghost.region)}`], ['store', `store=${outside}`, `store=${ghost.store}`], ['department', `store=${outside}&department=${enc(deptOfA)}`, `store=${ghost.store}&department=${enc(deptOfA)}`]] as const) {
      const a = await get(AREA1, `/api/kpi?${real}`), b = await get(AREA1, `/api/kpi?${none}`);
      assert.equal(a.total, 0, `${what}: total 0`); assert.equal(a.open, 0); assert.equal(a.budget_positions_total, 0); assert.equal(a.time_to_fill.cycles, 0);
      assert.deepEqual(strip(a), strip(b), `${what}: an out-of-scope value looks exactly like a value with no data`);
    }
    assert.ok((await get(ADMIN, `/api/kpi?store=${outside}`)).total > 0, 'the control store really has data for ADMIN');
  });
  it('the 2-region AREA_HR sees both regions, the 1-region AREA_HR only its own', async () => {
    const k1 = await get(AREA1, '/api/kpi'), k2 = await get(AREA2, '/api/kpi');
    assert.deepEqual(Object.keys(k1.by_region).filter(r => r !== '-'), [regionA]); assert.ok(Object.keys(k2.by_region).includes(regionA) && Object.keys(k2.by_region).includes(regionB));
    assert.equal((await get(AREA1, `/api/kpi?region=${enc(regionB)}`)).total, 0); assert.ok((await get(AREA2, `/api/kpi?region=${enc(regionB)}`)).total > 0);
  });
});

describe('by_plan', () => {
  const check = async (who: string, qs: string) => {
    const k = await get(who, `/api/kpi${qs ? '?' + qs : ''}`); const bp = k.by_plan as Record<string, number>;
    const { __closed__, ...open } = bp;
    assert.deepEqual(Object.keys(open).sort(), [...OPEN_PLANS].sort(), `${who} ${qs}: the open groups are exactly the 5 groups`);
    assert.equal(sum(open), k.open, `${who} ${qs}: (a) the 5 open groups add up to open`);
    assert.ok(typeof __closed__ === 'number' && __closed__ >= 0, '(b) __closed__ is its own number'); assert.equal(sum(bp), sum(open) + __closed__, '(b) __closed__ is kept apart from the open sum');
    // (c) open + closed against total: a mismatch is a data finding (a row whose plan is not in ref.lookup is dropped by /api/kpi), never adjusted here
    const closedN = (await get(who, `/api/vacancies?${qs}${qs ? '&' : ''}open=0`)).total;
    assert.equal(__closed__, closedN, `${who} ${qs}: __closed__ = closed rows of the list`);
    if (k.open + __closed__ !== k.total) assert.fail(`DATA: open (${k.open}) + __closed__ (${__closed__}) != total (${k.total}) for ${who} ${qs}; ${k.total - k.open - __closed__} row(s) fall outside the plan list`);
    return k;
  };
  for (const [name, who] of USERS) it(`${name}: without filter and with region / store / department`, async () => {
    await check(who, ''); await check(who, `region=${enc(regionA)}`); await check(who, `store=${storesA[0]}`); await check(who, `department=${enc(deptOfA)}`); await check(who, `region=${enc(regionA)}&department=${enc(deptOfA)}`);
  });
});

describe('time_to_fill_by_group', () => {
  for (const [name, who] of USERS) it(`${name}: same definition, no SLA, groups never exceed the total`, async () => {
    for (const qs of ['', `region=${enc(regionA)}`, `store=${storesA[0]}`]) {
      const k = await get(who, `/api/kpi${qs ? '?' + qs : ''}`); const g = k.time_to_fill_by_group;
      assert.deepEqual(Object.keys(g).sort(), ['external', 'internal']);
      for (const x of [g.external, g.internal]) { assert.deepEqual(Object.keys(x).sort(), ['avg_days', 'cycles']); assert.ok(Number.isInteger(x.cycles) && x.cycles >= 0); assert.equal(x.cycles === 0, x.avg_days === null); }
      assert.ok(g.external.cycles + g.internal.cycles <= k.time_to_fill.cycles, `${qs}: groups <= total`);
      assert.doesNotMatch(JSON.stringify(k), /sla|threshold|pass|fail/i, 'no SLA / threshold / pass-fail anywhere in the answer');
      if (!qs && who === ADMIN) console.log(`# ADMIN time_to_fill cycles ${k.time_to_fill.cycles} = external ${g.external.cycles} + internal ${g.internal.cycles} + other (Hold / no plan) ${k.time_to_fill.cycles - g.external.cycles - g.internal.cycles}`);
    }
  });
  it('cycle counts match the DB (External Recruit; Internal Promote + Internal Transfer)', async () => {
    const c = async (plans: string[]) => Number((await sqlq(`SELECT COUNT(*) AS n FROM vm.vacancy_cycle cy JOIN vm.vacancy v ON v.vacancy_id = cy.vacancy_id WHERE cy.closed_at IS NOT NULL AND cy.voided_at IS NULL AND cy.is_test = 0 AND cy.recruiting_started_at IS NOT NULL AND v.fulfillment_plan IN (${lit(plans)})`))[0].n);
    const g = (await get(ADMIN, '/api/kpi')).time_to_fill_by_group;
    assert.equal(g.external.cycles, await c(['External Recruit'])); assert.equal(g.internal.cycles, await c(['Internal Promote', 'Internal Transfer']));
  });
});

describe('invalid filters answer 422 with error_details[]', () => {
  const bad: [string, string, string][] = [
    ['store too short', 'store=AB', 'store'], ['store too long', 'store=ABCD', 'store'], ['store empty', 'store=', 'store'], ['store twice', 'store=AAA&store=BBB', 'store'],
    ['department empty', 'department=', 'department'], ['department blank', `department=${enc('   ')}`, 'department'], ['department too long', `department=${'x'.repeat(81)}`, 'department'], ['department twice', 'department=a&department=b', 'department'],
    ['region empty', 'region=', 'region'], ['region blank', `region=${enc('  ')}`, 'region'], ['region twice', 'region=a&region=b', 'region'],
  ];
  for (const [what, qs, field] of bad) it(what, async () => {
    const r = await call(ADMIN, `/api/kpi?${qs}`); assert.equal(r.statusCode, 422, r.body); const j = r.json();
    assert.equal(j.error, 'validation'); assert.ok(Array.isArray(j.errors) && j.errors.length >= 1); assert.equal(j.error_details.length, j.errors.length);
    assert.ok(j.error_details.some((d: { field?: string }) => d.field === field), JSON.stringify(j.error_details));
  });
  it('a valid but unknown value is 200 with zeros, and a store of 3 characters with spaces is just a miss', async () => {
    for (const qs of ['store=ZZZ', 'region=nope', 'department=nope']) { const k = await get(ADMIN, `/api/kpi?${qs}`); assert.equal(k.total, 0); assert.equal(k.budget_positions_total, 0); }
  });
});

describe('GET /api/lookups follows the scope', () => {
  const inScopeDepts = async (stores: string[] | null) => (await sqlq(`SELECT DISTINCT v.department FROM vm.vacancy v WHERE ${stores ? `v.store_code IN (${lit(stores)}) AND` : ''} ${NOT_VOID_ONLY}`)).map(r => r.department).sort();
  const inScopeLevels = async (stores: string[] | null) => (await sqlq(`SELECT DISTINCT v.level FROM vm.vacancy v WHERE ${stores ? `v.store_code IN (${lit(stores)}) AND` : ''} ${NOT_VOID_ONLY}`)).map(r => r.level).sort();
  it('departments and levels come from the data the user may see (no void-only rows)', async () => {
    const admin = await get(ADMIN, '/api/lookups'); assert.deepEqual(admin.departments, await inScopeDepts(null)); assert.deepEqual(admin.levels, await inScopeLevels(null));
    for (const who of [AREA_DEMO, AREA1, AREA2]) {
      const st = (await get(who, '/api/me')).stores.map((s: string) => s.trim()); const lk = await get(who, '/api/lookups');
      assert.deepEqual(lk.departments, await inScopeDepts(st), `${who} departments`); assert.deepEqual(lk.levels, await inScopeLevels(st), `${who} levels`);
      assert.ok(lk.departments.every((d: string) => admin.departments.includes(d)));
      assert.ok(lk.stores.every((s: { code: string }) => st.includes(s.code)), `${who} stores`);
    }
    const demo = await get(AREA_DEMO, '/api/lookups');
    assert.ok(demo.departments.length < admin.departments.length, 'the Demo AREA_HR sees fewer departments than ADMIN');
    console.log(`# departments: ADMIN ${admin.departments.length}, areahr@demo.local ${demo.departments.length} (the Demo DB is expected to show 21 and 9)`);
  });
  it('facets (levels / regions / recruiters) and stores stay inside the scope', async () => {
    for (const who of [AREA1, AREA2]) {
      const st = (await get(who, '/api/me')).stores.map((s: string) => s.trim()); const lk = await get(who, '/api/lookups');
      const regs = new Set((await sqlq(`SELECT DISTINCT regional_group FROM core.store WHERE store_code IN (${lit(st)})`)).map(r => r.regional_group));
      assert.ok(lk.facets.regions.every((r: string) => regs.has(r)), `${who} regions`);
      const lv = new Set((await sqlq(`SELECT DISTINCT level FROM vm.vacancy WHERE store_code IN (${lit(st)})`)).map(r => r.level)); assert.ok(lk.facets.levels.every((l: string) => lv.has(l)), `${who} levels facet`);
      const rc = new Set((await sqlq(`SELECT DISTINCT recruiter FROM vm.vacancy WHERE store_code IN (${lit(st)})`)).map(r => r.recruiter)); assert.ok(lk.facets.recruiters.every((r: string) => rc.has(r)), `${who} recruiters facet`);
    }
  });
});

describe('GET /api/lookups stores[]: name_en added, scope unchanged (C2b.1)', () => {
  const norm = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  it('every store has the keys code / name / name_en / last_confirmed_on; name_en is a trimmed string or null, never the Thai name', async () => {
    for (const [name, who] of USERS) {
      const lk = await get(who, '/api/lookups'); assert.ok(lk.stores.length >= 1, `${name}: has stores`);
      const db = new Map((await sqlq(`SELECT store_code, name_th, name_en FROM core.store`)).map(r => [String(r.store_code).trim(), r]));
      for (const s of lk.stores as { code: string; name: string; name_en: string | null; last_confirmed_on: string | null }[]) {
        assert.ok('code' in s && 'name' in s && 'name_en' in s && 'last_confirmed_on' in s, `${name} ${s.code}: keys`);
        assert.ok(s.name_en === null || (typeof s.name_en === 'string' && s.name_en === s.name_en.trim() && s.name_en !== ''), `${name} ${s.code}: name_en`);
        const row = db.get(s.code)!; assert.equal(s.name, row.name_th, `${name} ${s.code}: the Thai name is unchanged`);
        assert.equal(s.name_en, norm(row.name_en), `${name} ${s.code}: name_en = core.store.name_en (NULL / blank -> null)`);
        if (s.name_en === null) assert.notEqual(s.name_en, s.name, 'no Thai fallback');
      }
    }
    const blanks = (await sqlq(`SELECT COUNT(*) AS n FROM core.store WHERE name_en IS NULL OR LTRIM(RTRIM(name_en)) = N''`))[0].n;
    console.log(`# stores with NULL / blank name_en in this DB: ${blanks} (the null case is only exercised when there is such a row; nothing is written to create one)`);
  });
  it('the set of store codes is exactly the store scope (ADMIN / TA / EXEC: every active store; AREA_HR: its own stores), the same as the SQL scope', async () => {
    const active = (await sqlq(`SELECT store_code FROM core.store WHERE is_active = 1`)).map(r => String(r.store_code).trim()).sort();
    for (const [name, who] of USERS) {
      const me = await get(who, '/api/me'); const lk = await get(who, '/api/lookups');
      const expected = me.stores === null ? active : active.filter(c => (me.stores as string[]).map(x => x.trim()).includes(c));
      assert.deepEqual((lk.stores as { code: string }[]).map(s => s.code).sort(), expected, `${name}: store codes = scope`);
    }
    const a1 = (await get(AREA1, '/api/lookups')).stores.map((s: { code: string }) => s.code), a2 = (await get(AREA2, '/api/lookups')).stores.map((s: { code: string }) => s.code);
    assert.ok(a1.length > 0 && a2.length > a1.length - 1);
  });
});
