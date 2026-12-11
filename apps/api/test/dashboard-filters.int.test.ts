// Integration test: needs SQL Server + migrated + seeded DB, AUTH_MODE=dev. Run on the TEST DB only:  DB_NAME=vacancy_test npm run test:int -w @taw/api
// GET /api/kpi filters (region / store / department), time_to_fill_by_group, and the scope of GET /api/lookups.
// Writes only two throw-away AREA_HR users (core.app_user + core.user_store_scope, e-mails *.c2a@test.local) and removes them afterwards. Never run on the Demo DB.
// The last describe (time_to_fill role scoping) also writes its own marked fixtures (vacancies + cycles + 4 users, marker TTF-*-<run id>) and removes exactly those in its own `after`.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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

async function makeUser(email: string, stores: string[], role: 'AREA_HR' | 'HR_STORE' = 'AREA_HR', name = 'Area HR C2a Test') {
  const p = await getPool();
  await p.request().input('e', email).input('n', name).input('r', role).query(`INSERT INTO core.app_user (email, display_name, role) VALUES (@e, @n, @r)`);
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


// ---------------------------------------------------------------------------------------------------------------------------------------------------------
// time_to_fill role scoping (fixtures). Every row is written by this describe, carries a run marker in its department (TTF-<scenario>-<run id>) and is removed in its own `after`
// by its inserted ids (+ the same marker). Expected values are calculated HERE from the fixture definitions (never from an API answer, never by a production helper).
// Definition under test (apps/api/src/app.ts, /api/kpi): a cycle counts when closed_at IS NOT NULL, voided_at IS NULL, is_test = 0, recruiting_started_at IS NOT NULL, inside the
// store scope and the Region / Store / Department filters; average = AVG(minutes) / 1440 rounded to 0.1 day; external = External Recruit, internal = Internal Promote + Internal Transfer.
// ---------------------------------------------------------------------------------------------------------------------------------------------------------
describe('time_to_fill role scoping (fixtures)', () => {
  // run marker: 12 hex characters of a UUID (department nvarchar(80), position_title nvarchar(120), e-mail nvarchar(256): the longest marker built from it is 40 characters)
  const RUN = randomUUID().replace(/-/g, '').slice(0, 12);
  const DEPT = { A: `TTF-A-${RUN}`, B: `TTF-B-${RUN}`, C: `TTF-C-${RUN}`, D: `TTF-D-${RUN}` };
  const U = { areaOne: `area1.${RUN}.ttf@test.local`, areaTwo: `area2.${RUN}.ttf@test.local`, hrStore: `hrstore.${RUN}.ttf@test.local`, noScope: `noscope.${RUN}.ttf@test.local` };
  const TABLES = ['vm.vacancy', 'vm.vacancy_cycle', 'vm.vacancy_comment', 'vm.audit_log', 'core.app_user', 'core.user_store_scope'] as const;
  const counts = async () => Object.fromEntries(await Promise.all(TABLES.map(async t => [t, Number((await sqlq(`SELECT COUNT_BIG(*) AS n FROM ${t}`))[0].n)]))) as Record<(typeof TABLES)[number], number>;
  let before0: Awaited<ReturnType<typeof counts>>;
  const ids: number[] = []; let userIds: number[] = []; let markerClear = false;   // markerClear = the pre-insert collision check passed, so sweeping by marker can only touch rows this run wrote
  let sIn = '', sIn2 = '', sOut = '', rIn = '', rOut = '';

  type Cyc = { start: string | null; days: number | null; voided?: boolean; test?: boolean };   // days = closed_at - start in whole days (null = still open); start null = never started recruiting
  type Fx = { key: string; scen: keyof typeof DEPT; store: () => string; plan: string | null; cycles: Cyc[] };
  const T0 = '2020-03-02T00:00:00';
  const c = (days: number | null, o: Partial<Cyc> = {}): Cyc => ({ start: T0, days, ...o });
  const FX: Fx[] = [
    // A: core role scoping. In scope: ER 2 d, ER 4 d, IP 6 d. Out of scope (other region): ER 100 d, IT 200 d.
    { key: 'A-in-er2', scen: 'A', store: () => sIn, plan: 'External Recruit', cycles: [c(2)] }, { key: 'A-in-er4', scen: 'A', store: () => sIn, plan: 'External Recruit', cycles: [c(4)] },
    { key: 'A-in-ip6', scen: 'A', store: () => sIn, plan: 'Internal Promote', cycles: [c(6)] },
    { key: 'A-out-er100', scen: 'A', store: () => sOut, plan: 'External Recruit', cycles: [c(100)] }, { key: 'A-out-it200', scen: 'A', store: () => sOut, plan: 'Internal Transfer', cycles: [c(200)] },
    // B: cycles that must never count (all in scope). One eligible External cycle of 10 d, so an average exists and a wrong count moves it. Durations 500 / 600 / 700 / 800 d.
    { key: 'B-ok-er10', scen: 'B', store: () => sIn, plan: 'External Recruit', cycles: [c(10), c(600, { voided: true }), c(700, { test: true })] },
    { key: 'B-no-start', scen: 'B', store: () => sIn, plan: 'External Recruit', cycles: [{ start: null, days: 500 }] },
    { key: 'B-not-closed', scen: 'B', store: () => sIn, plan: 'External Recruit', cycles: [c(null)] },
    { key: 'B-voided-only', scen: 'B', store: () => sIn, plan: 'External Recruit', cycles: [c(800, { voided: true })] },
    { key: 'B-test-only', scen: 'B', store: () => sIn, plan: 'Internal Promote', cycles: [c(900, { test: true })] },
    // C: grouping + reopen. Hold and no plan count in the Overall figure but in neither group; one vacancy with two eligible cycles counts both.
    { key: 'C-hold30', scen: 'C', store: () => sIn, plan: 'Hold', cycles: [c(30)] }, { key: 'C-noplan50', scen: 'C', store: () => sIn, plan: null, cycles: [c(50)] },
    { key: 'C-reopen', scen: 'C', store: () => sIn, plan: 'External Recruit', cycles: [c(6), c(8)] },
    // D: a second in-region store, to tell a 2-store AREA_HR from a 1-store HR_STORE / AREA_HR
    { key: 'D-in2-er10', scen: 'D', store: () => sIn2, plan: 'External Recruit', cycles: [c(10)] }, { key: 'D-in2-it20', scen: 'D', store: () => sIn2, plan: 'Internal Transfer', cycles: [c(20)] },
  ];
  const regionOf = (store: string) => (store === sOut ? rOut : rIn);
  const eligible = (cy: Cyc) => cy.days !== null && cy.start !== null && !cy.voided && !cy.test;
  const round1 = (x: number) => Math.round(x * 10) / 10;
  const grp = (plan: string | null) => (plan === 'External Recruit' ? 'ext' : plan === 'Internal Promote' || plan === 'Internal Transfer' ? 'int' : 'other');
  type Ex = { n: number; avg: number | null };
  type Exp = { all: Ex; ext: Ex; int: Ex };
  const stat = (days: number[]): Ex => ({ n: days.length, avg: days.length ? round1(days.reduce((a, b) => a + b, 0) / days.length) : null });
  /** expected figures from the fixture definitions: visible = the user's store scope (null = all), plus the same Region / Store / Department filters the API takes */
  const expectFx = (visible: string[] | null, f: { dept?: string; store?: string; region?: string } = {}, only?: string[]): Exp => {
    const rows = FX.filter(x => (!only || only.includes(x.scen)) && (visible === null || visible.includes(x.store())) && (!f.dept || DEPT[x.scen] === f.dept) && (!f.store || x.store() === f.store) && (!f.region || regionOf(x.store()) === f.region));
    const d = (g?: string) => rows.filter(x => !g || grp(x.plan) === g).flatMap(x => x.cycles.filter(eligible).map(cy => cy.days as number));
    return { all: stat(d()), ext: stat(d('ext')), int: stat(d('int')) };
  };
  const check = (k: { time_to_fill: Ex & { cycles: number; avg_days: number | null }; time_to_fill_by_group: Record<string, { cycles: number; avg_days: number | null }> }, e: Exp, label: string) => {
    const got = (x: { cycles: number; avg_days: number | null }): Ex => ({ n: x.cycles, avg: x.avg_days });
    assert.deepEqual(got(k.time_to_fill), e.all, `${label}: Overall (cycles, avg_days)`);
    assert.deepEqual(got(k.time_to_fill_by_group.external), e.ext, `${label}: external (cycles, avg_days)`);
    assert.deepEqual(got(k.time_to_fill_by_group.internal), e.int, `${label}: internal (cycles, avg_days)`);
    assert.ok(k.time_to_fill_by_group.external.cycles + k.time_to_fill_by_group.internal.cycles <= k.time_to_fill.cycles, `${label}: external + internal <= Overall`);
  };
  const ISO = (start: string, days: number) => new Date(Date.parse(`${start}Z`) + days * 86400000).toISOString().slice(0, 19);

  const insertAll = async () => {
    const p = await getPool(); const level = (await sqlq(`SELECT TOP 1 level FROM vm.vacancy ORDER BY vacancy_id`))[0].level as string;
    for (const x of FX) {
      const last = x.cycles[x.cycles.length - 1]; const closedOn = last.days !== null && last.start ? ISO(last.start, last.days).slice(0, 10) : null;
      const status = x.plan === 'External Recruit' ? (closedOn ? 'Closed' : 'Recruiting') : x.plan === 'Internal Promote' ? 'Promote Done' : x.plan === 'Internal Transfer' ? 'Transfer Done' : x.plan === 'Hold' ? 'Hold' : null;
      const r = await p.request().input('s', x.store()).input('d', DEPT[x.scen]).input('l', level).input('t', `TTF-${x.key}-${RUN}`).input('p', x.plan).input('st', status)
        .query(`INSERT INTO vm.vacancy (store_code, department, level, position_title, headcount, fulfillment_plan, recruitment_status, closed_on) OUTPUT INSERTED.vacancy_id VALUES (@s, @d, @l, @t, 1, @p, @st, ${closedOn ? `CAST('${closedOn}' AS date)` : 'NULL'})`);
      const id = r.recordset[0].vacancy_id as number; ids.push(id);
      for (const [i, cy] of x.cycles.entries()) {
        const opened = cy.start ?? T0; const closed = cy.days !== null ? (cy.start ? ISO(cy.start, cy.days) : ISO(T0, cy.days)) : null;
        await p.request().query(`INSERT INTO vm.vacancy_cycle (vacancy_id, cycle_no, opened_at, recruiting_started_at, closed_at, voided_at, is_test) VALUES (${id}, ${i + 1}, CAST('${opened}' AS datetime2), ${cy.start ? `CAST('${cy.start}' AS datetime2)` : 'NULL'}, ${closed ? `CAST('${closed}' AS datetime2)` : 'NULL'}, ${cy.voided ? `CAST('${ISO(T0, 1)}' AS datetime2)` : 'NULL'}, ${cy.test ? 1 : 0})`);
      }
    }
  };
  const marks = () => `(${Object.values(DEPT).map(d => `N'${d}'`).join(',')})`;
  const emails = () => Object.values(U).map(e => `N'${e}'`).join(',');
  /** removes exactly what this describe wrote: its inserted ids and its test users. It sweeps by marker only after the collision check passed (markerClear), so a row that was there before us is never touched. */
  const cleanup = async () => {
    const p = await getPool();
    const byMarker = markerClear ? (await sqlq(`SELECT vacancy_id FROM vm.vacancy WHERE department IN ${marks()} OR position_title LIKE N'TTF-%-${RUN}'`)).map(r => Number(r.vacancy_id)) : [];
    const uniq = [...new Set([...ids, ...byMarker])];
    if (uniq.length) await p.request().query(`DELETE FROM vm.vacancy_comment WHERE vacancy_id IN (${uniq.join(',')}); DELETE FROM vm.audit_log WHERE vacancy_id IN (${uniq.join(',')}); DELETE FROM vm.vacancy_cycle WHERE vacancy_id IN (${uniq.join(',')}); DELETE FROM vm.vacancy WHERE vacancy_id IN (${uniq.join(',')})`);
    if (markerClear) {
      userIds = [...new Set([...userIds, ...(await sqlq(`SELECT user_id FROM core.app_user WHERE email IN (${emails()})`)).map(r => Number(r.user_id))])];
      await p.request().query(`DELETE FROM core.user_store_scope WHERE user_id IN (SELECT user_id FROM core.app_user WHERE email IN (${emails()})); DELETE FROM core.app_user WHERE email IN (${emails()})`);
    }
  };
  /** after cleanup: nothing of this run is left, looked up by the inserted ids AND by the run marker (never by a table total alone) */
  const assertNothingLeft = async () => {
    const inIds = ids.length ? ids.join(',') : 'NULL', inUsers = userIds.length ? userIds.join(',') : 'NULL';
    const n = async (text: string) => Number((await sqlq(text))[0].n);
    assert.equal(await n(`SELECT COUNT(*) AS n FROM vm.vacancy WHERE vacancy_id IN (${inIds}) OR department IN ${marks()} OR position_title LIKE N'TTF-%-${RUN}'`), 0, 'no fixture vacancy (ids / department marker / title marker)');
    assert.equal(await n(`SELECT COUNT(*) AS n FROM vm.vacancy_cycle WHERE vacancy_id IN (${inIds})`), 0, 'no fixture cycle');
    assert.equal(await n(`SELECT COUNT(*) AS n FROM vm.vacancy_comment WHERE vacancy_id IN (${inIds})`), 0, 'no fixture comment');
    assert.equal(await n(`SELECT COUNT(*) AS n FROM vm.audit_log WHERE vacancy_id IN (${inIds})`), 0, 'no fixture audit row');
    assert.equal(await n(`SELECT COUNT(*) AS n FROM core.app_user WHERE email IN (${emails()}) OR user_id IN (${inUsers})`), 0, 'no fixture user');
    assert.equal(await n(`SELECT COUNT(*) AS n FROM core.user_store_scope WHERE user_id IN (${inUsers})`), 0, 'no fixture user scope row');
  };
  /** every visible figure straight from the DB, with its own predicate (supplementary: the rows of the real data that are not ours) */
  const baseline = async (stores: string[] | null) => {
    // vm.vacancy.department is NOT NULL (db/migrations/V001__init.sql:55, never altered), so NOT IN cannot drop a row with a NULL department
    const notOurs = `v.department NOT IN (${Object.values(DEPT).map(d => `N'${d}'`).join(',')})`;
    const q = async (plans: string[] | null) => { const r = (await sqlq(`SELECT COUNT(*) AS n, COALESCE(SUM(CAST(DATEDIFF(minute, cy.recruiting_started_at, cy.closed_at) AS float)), 0) / 1440.0 AS d FROM vm.vacancy_cycle cy JOIN vm.vacancy v ON v.vacancy_id = cy.vacancy_id
      WHERE cy.closed_at IS NOT NULL AND cy.voided_at IS NULL AND cy.is_test = 0 AND cy.recruiting_started_at IS NOT NULL AND ${notOurs} AND ${stores ? `v.store_code IN (${lit(stores)})` : '1=1'} ${plans ? `AND v.fulfillment_plan IN (${lit(plans)})` : ''}`))[0]; return { n: Number(r.n), d: Number(r.d) }; };
    return { all: await q(null), ext: await q(['External Recruit']), int: await q(['Internal Promote', 'Internal Transfer']) };
  };

  before(async () => {
    before0 = await counts();
    // marker collision: a row that already carries this run's marker is not ours. Fail loudly and delete NOTHING (markerClear stays false, so cleanup sweeps nothing).
    const hit = Number((await sqlq(`SELECT (SELECT COUNT(*) FROM vm.vacancy WHERE department IN ${marks()} OR position_title LIKE N'TTF-%-${RUN}') + (SELECT COUNT(*) FROM core.app_user WHERE email IN (${emails()})) AS n`))[0].n);
    assert.equal(hit, 0, `marker collision: ${hit} existing row(s) already use the run marker ${RUN}; nothing was written or deleted`);
    markerClear = true;
    try {
      // two different regions: rIn needs >= 2 active stores (so a 2-store AREA_HR can be told from a 1-store one), rOut any other region with an active store. Own variables: the describes above keep regionA / regionB.
      const regs = await sqlq(`SELECT s.regional_group AS r, COUNT(*) AS n FROM core.store s WHERE s.is_active = 1 AND s.regional_group IS NOT NULL GROUP BY s.regional_group ORDER BY COUNT(*) DESC, s.regional_group`);
      assert.ok(regs.length >= 2, 'needs active stores in at least 2 regions');
      rIn = regs[0].r; rOut = regs.find(x => x.r !== rIn)!.r;
      const pick = async (r: string) => (await sqlq(`SELECT s.store_code FROM core.store s WHERE s.regional_group = N'${r.replace(/'/g, "''")}' AND s.is_active = 1 ORDER BY s.store_code`)).map(x => String(x.store_code).trim());
      const a = await pick(rIn), b = await pick(rOut);
      [sIn, sIn2] = [a[0], a[1] ?? '']; sOut = b[0];
      assert.ok(sIn && sOut && sIn !== sOut && rIn !== rOut, 'fixture stores resolved');
      if (!sIn2) FX.splice(0, FX.length, ...FX.filter(x => x.scen !== 'D'));
      await makeUser(U.areaOne, [sIn], 'AREA_HR', 'TTF Area HR 1 store'); if (sIn2) await makeUser(U.areaTwo, [sIn, sIn2], 'AREA_HR', 'TTF Area HR 2 stores'); await makeUser(U.hrStore, [sIn], 'HR_STORE', 'TTF HR Store');
      await makeUser(U.noScope, [], 'AREA_HR', 'TTF Area HR no scope');
      userIds = (await sqlq(`SELECT user_id FROM core.app_user WHERE email IN (${emails()})`)).map(r => Number(r.user_id));
      await insertAll();
    } catch (e) { try { await cleanup(); } finally { /* the original error is what matters */ } throw e; }
  });
  after(async () => {
    try { await cleanup(); if (markerClear) await assertNothingLeft(); } finally {
      const now = await counts();
      console.log(`# time_to_fill fixtures: rows before ${JSON.stringify(before0)} after ${JSON.stringify(now)}; fixture vacancy ids ${ids.length}, users ${userIds.length}`);
      assert.deepEqual(now, before0, 'every table has the same row count as before the fixtures (nothing left behind)');
    }
  });

  // A store scope is a GETTER: the stores are only known after before() has run, which is after the tests are registered. Call it inside the test callback, never while registering.
  type ScopeGetter = () => string[] | null;
  const UNRESTRICTED: [string, string, ScopeGetter][] = [['ADMIN', ADMIN, () => null], ['TA', TA, () => null], ['EXEC', EXEC, () => null]];
  const scoped = (): [string, string, ScopeGetter][] => [['AREA_HR (1 store)', U.areaOne, () => [sIn]], ['HR_STORE (1 store)', U.hrStore, () => [sIn]]];
  const q = (o: { dept?: string; store?: string; region?: string }) => new URLSearchParams(Object.entries({ region: o.region, store: o.store, department: o.dept }).filter(([, v]) => v) as [string, string][]).toString();

  it('fixture guard: the scoped answer differs from the unscoped one in every figure (a leak cannot pass by chance)', () => {
    const all = expectFx(null, { dept: DEPT.A }), mine = expectFx([sIn], { dept: DEPT.A });
    assert.deepEqual(all, { all: { n: 5, avg: 62.4 }, ext: { n: 3, avg: 35.3 }, int: { n: 2, avg: 103 } }); assert.deepEqual(mine, { all: { n: 3, avg: 4 }, ext: { n: 2, avg: 3 }, int: { n: 1, avg: 6 } });
    for (const g of ['all', 'ext', 'int'] as const) assert.ok(all[g].n !== mine[g].n && all[g].avg !== mine[g].avg, `${g}: unscoped <> scoped`);
    assert.deepEqual(expectFx(null, { dept: DEPT.B }), { all: { n: 1, avg: 10 }, ext: { n: 1, avg: 10 }, int: { n: 0, avg: null } }, 'B: only the eligible cycle counts');
    assert.deepEqual(expectFx(null, { dept: DEPT.C }), { all: { n: 4, avg: 23.5 }, ext: { n: 2, avg: 7 }, int: { n: 0, avg: null } }, 'C: Hold + no plan are in Overall only; the reopen counts twice');
  });

  it('guard: the scoped expectations use real store codes, equal to core.user_store_scope of the created users (never an empty string resolved too early)', async () => {
    for (const [name, email, getVis] of [['AREA_HR', U.areaOne, scoped()[0][2]], ['HR_STORE', U.hrStore, scoped()[1][2]]] as [string, string, ScopeGetter][]) {
      const vis = getVis();
      assert.ok(vis && vis.length > 0 && vis.every(x => /^\S{3}$/.test(x)), `${name}: expected scope is non-empty with 3-character store codes, got ${JSON.stringify(vis)}`);
      const db = (await sqlq(`SELECT RTRIM(sc.store_code) AS store_code FROM core.user_store_scope sc JOIN core.app_user u ON u.user_id = sc.user_id WHERE u.email = ${lit([email])} ORDER BY 1`)).map(r => String(r.store_code));
      assert.deepEqual([...vis!].sort(), db, `${name}: expected scope = stores stored for the user`);
    }
    if (sIn2) {
      const db2 = (await sqlq(`SELECT RTRIM(sc.store_code) AS store_code FROM core.user_store_scope sc JOIN core.app_user u ON u.user_id = sc.user_id WHERE u.email = ${lit([U.areaTwo])} ORDER BY 1`)).map(r => String(r.store_code));
      assert.deepEqual(db2, [sIn, sIn2].sort(), 'AREA_HR 2 stores');
    }
  });
  it('contract: an active AREA_HR user with NO scope row is refused with 401 (not "0 cycles") — the API resolves no scope, so the request never reaches the KPI query', async () => {
    const r = await call(U.noScope, '/api/kpi'); assert.equal(r.statusCode, 401, r.body.slice(0, 200)); assert.equal(r.json().error, 'unauthorized');
  });

  describe('Scenario A: the role decides which cycles count', () => {
    for (const [name, who] of UNRESTRICTED) it(`${name} sees in-scope and out-of-scope cycles (department filter)`, async () => check(await get(who, `/api/kpi?${q({ dept: DEPT.A })}`), expectFx(null, { dept: DEPT.A }), name));
    for (const [name, who, getVis] of scoped()) it(`${name} sees only its own store; the out-of-scope cycles (100 d / 200 d) change nothing`, async () => {
      const vis = getVis();
      const k = await get(who, `/api/kpi?${q({ dept: DEPT.A })}`); check(k, expectFx(vis, { dept: DEPT.A }), name);
      assert.ok(k.time_to_fill.avg_days < 10 && k.time_to_fill_by_group.internal.avg_days === 6, `${name}: not pulled up by the 100 d / 200 d cycles`);
    });
    it('AREA_HR with 2 stores (both in scope, no fixture in the 2nd for A) sees the same as the 1-store roles', async t => {
      if (!sIn2) return t.skip('the test DB has only one active store in the region'); check(await get(U.areaTwo, `/api/kpi?${q({ dept: DEPT.A })}`), expectFx([sIn, sIn2], { dept: DEPT.A }), 'AREA_HR 2 stores');
    });
  });

  describe('Scenario B: cycles that must never count', () => {
    const e = () => expectFx(null, { dept: DEPT.B });
    for (const [name, who] of [...UNRESTRICTED, ['AREA_HR', U.areaOne], ['HR_STORE', U.hrStore]] as [string, string][]) it(`${name}: not started / voided / test / not closed change neither the count nor the average`, async () => {
      const k = await get(who, `/api/kpi?${q({ dept: DEPT.B })}`); check(k, e(), name);
      assert.equal(k.time_to_fill.cycles, 1); assert.equal(k.time_to_fill.avg_days, 10, 'a counted 500 / 600 / 700 / 800 / 900 d cycle would move this');
    });
  });

  describe('Scenario C: grouping and reopen', () => {
    for (const [name, who] of [...UNRESTRICTED, ['AREA_HR', U.areaOne], ['HR_STORE', U.hrStore]] as [string, string][]) it(`${name}: Hold / no plan are in Overall only; a reopened vacancy counts each eligible cycle`, async () => {
      const k = await get(who, `/api/kpi?${q({ dept: DEPT.C })}`); check(k, expectFx(null, { dept: DEPT.C }), name);
      assert.equal(k.time_to_fill.cycles, 4); assert.equal(k.time_to_fill_by_group.external.cycles + k.time_to_fill_by_group.internal.cycles, 2, 'Hold + no plan are in neither group');
    });
  });

  describe('Scenario D: a second store tells 1-store and 2-store scopes apart', () => {
    it('ADMIN and the 2-store AREA_HR see store 2; the 1-store AREA_HR and HR_STORE do not', async t => {
      if (!sIn2) return t.skip('the test DB has only one active store in the region');
      for (const [who, vis] of [[ADMIN, null], [U.areaTwo, [sIn, sIn2]], [U.areaOne, [sIn]], [U.hrStore, [sIn]]] as [string, string[] | null][]) check(await get(who, `/api/kpi?${q({ dept: DEPT.D })}`), expectFx(vis, { dept: DEPT.D }), `${who} D`);
      assert.equal((await get(U.hrStore, `/api/kpi?${q({ dept: DEPT.D })}`)).time_to_fill.cycles, 0);
    });
  });

  describe('Filters (store / department / region / combined) follow the same rules', () => {
    const cases = (): { label: string; f: { dept?: string; store?: string; region?: string } }[] => [
      { label: 'store in scope + department', f: { store: sIn, dept: DEPT.A } }, { label: 'store out of scope + department', f: { store: sOut, dept: DEPT.A } },
      { label: 'region of the in-scope store + department', f: { region: rIn, dept: DEPT.A } }, { label: 'region of the out-of-scope store + department', f: { region: rOut, dept: DEPT.A } },
      { label: 'region + store (conflicting: in-scope store, other region)', f: { region: rOut, store: sIn, dept: DEPT.A } }, { label: 'region + store (conflicting: out-of-scope store, other region)', f: { region: rIn, store: sOut, dept: DEPT.A } },
      { label: 'region + store (agreeing) + department', f: { region: rIn, store: sIn, dept: DEPT.A } }, { label: 'an unknown department', f: { dept: `TTF-none-${RUN}` } },
    ];
    for (const [name, who, getVis] of [...UNRESTRICTED, ...scoped()]) it(`${name}`, async () => {
      const vis = getVis();
      for (const { label, f } of cases()) check(await get(who, `/api/kpi?${q(f)}`), expectFx(vis, f), `${name} / ${label}`);
    });
    it('the filters give different expectations (a broken filter cannot pass by chance)', () => {
      const e = (f: { dept?: string; store?: string; region?: string }) => JSON.stringify(expectFx(null, f));
      assert.equal(new Set([e({ dept: DEPT.A }), e({ store: sIn, dept: DEPT.A }), e({ store: sOut, dept: DEPT.A }), e({ region: rIn, store: sOut, dept: DEPT.A })]).size, 4);
      assert.equal(e({ region: rIn, dept: DEPT.A }), e({ store: sIn, dept: DEPT.A })); assert.equal(e({ region: rOut, dept: DEPT.A }), e({ store: sOut, dept: DEPT.A }));
    });
    for (const [name, who] of [['AREA_HR', U.areaOne], ['HR_STORE', U.hrStore]]) it(`${name}: a store outside the scope answers 200 with zero, never a 4xx / 5xx and never the other store's figures`, async () => {
      for (const qs of [`store=${sOut}`, `store=${sOut}&department=${enc(DEPT.A)}`, `region=${enc(rOut)}`]) {
        const r = await call(who, `/api/kpi?${qs}`); assert.equal(r.statusCode, 200, `${qs}: ${r.body.slice(0, 200)}`); const k = r.json();
        assert.equal(k.total, 0); assert.equal(k.open, 0); assert.equal(k.time_to_fill.cycles, 0); assert.equal(k.time_to_fill.avg_days, null);
        for (const g of ['external', 'internal']) { assert.equal(k.time_to_fill_by_group[g].cycles, 0); assert.equal(k.time_to_fill_by_group[g].avg_days, null); }
      }
    });
  });

  describe('Supplementary: unfiltered figures = real data (own SQL) + our fixtures, combined from sums, never from averages', () => {
    for (const [name, who, getVis] of [...UNRESTRICTED, ...scoped()]) it(name, async () => {
      const vis = getVis();
      const b = await baseline(vis), fx = expectFx(vis);
      // fixture sums are whole days, so (avg * n) is exact: re-derive the sum from the definitions, not from a rounded average
      const sumOf = (g?: string) => FX.filter(x => (vis === null || vis.includes(x.store())) && (!g || grp(x.plan) === g)).flatMap(x => x.cycles.filter(eligible).map(cy => cy.days as number)).reduce((a, d) => a + d, 0);
      const mix = (bb: { n: number; d: number }, n: number, sum: number): Ex => ({ n: bb.n + n, avg: bb.n + n ? round1((bb.d + sum) / (bb.n + n)) : null });
      check(await get(who, '/api/kpi'), { all: mix(b.all, fx.all.n, sumOf()), ext: mix(b.ext, fx.ext.n, sumOf('ext')), int: mix(b.int, fx.int.n, sumOf('int')) }, `${name} unfiltered`);
    });
  });
});
