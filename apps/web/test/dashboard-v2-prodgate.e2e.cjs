// Production-build gate: in a NORMAL build (no VITE_DASHBOARD_V2_PREVIEW) ?ui=v2 / #/dashboard-v2 must NOT mount V2; V1 boots as usual.
// Needs `npm run build` (no flag) served by `vite preview` on :4173. Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2-prodgate.e2e.cjs
const { chromium } = require('playwright'); let failed = 0; const check = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const u of ['/?ui=v2', '/#/dashboard-v2', '/?ui=v2#/dashboard-v2', '/?ui=v2&page=pipeline&role=AREA_HR', '/?ui=v2&page=drill&region=South&store=171', '/?ui=v2&page=workload', '/?ui=v2&page=aging&role=AREA_HR', '/?ui=v2&page=quality', '/?ui=v2&page=position&role=AREA_HR', '/#/dashboard-v2?page=quality']) {
    const pg = await b.newPage(); const api = []; await pg.route('**/api/**', r => { api.push(new globalThis.URL(r.request().url()).pathname); return r.abort(); });
    const chunks = []; pg.on('request', r => /mount-.*\.js/.test(r.url()) && chunks.push(r.url()));
    await pg.goto('http://localhost:4173' + u); await pg.waitForTimeout(1500);
    check(`production build ${u}: V2 not mounted`, (await pg.locator('[data-testid=v2-root]').count()) === 0 && (await pg.locator('[data-testid=mock-badge]').count()) === 0);
    check(`production build ${u}: V1 booted (/api/me asked), V2 chunk never downloaded`, api.includes('/api/me') && chunks.length === 0, `api=${api.join(',')} chunks=${chunks.length}`);
    check(`production build ${u}: test hooks window.__v2Pipeline, window.__v2P3 and window.__v2P4 do not exist, no V2 DOM at all (no page, no mock controls)`, (await pg.evaluate(() => typeof window.__v2Pipeline + typeof window.__v2P3 + typeof window.__v2P4)) === 'undefinedundefinedundefined' && (await pg.locator('[data-testid=v2-main], [data-testid=recon-body], [data-testid=drill-count], [data-testid=w-table], [data-testid=dist-body], [data-testid=dq-table-body], [data-testid=pos-table-body], [data-testid=devtools-toggle], [data-testid=state-preview]').count()) === 0);
    await pg.close();
  }
  // static check of the normal build output: neither the hook nor its methods are shipped in any file
  { const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..', 'dist'); const files = []; const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.(js|html|css)$/.test(e.name) && files.push(path.join(d, e.name)))); walk(dir);
    const hit = files.filter(x => /__v2Pipeline/.test(fs.readFileSync(x, 'utf8'))); check('normal build output: no file contains "__v2Pipeline"', files.length > 0 && hit.length === 0, `files=${files.length} hits=${hit.length}`);
    const hit3 = files.filter(x => /__v2P3/.test(fs.readFileSync(x, 'utf8'))); check('normal build output: no file contains "__v2P3"', files.length > 0 && hit3.length === 0, `files=${files.length} hits=${hit3.length}`);
    const hit4 = files.filter(x => /__v2P4/.test(fs.readFileSync(x, 'utf8'))); check('normal build output: no file contains "__v2P4"', files.length > 0 && hit4.length === 0, `files=${files.length} hits=${hit4.length}`);
    const entry = files.filter(x => !/mount-[^/\\]*\.(js|css)$/.test(x)), hitP3 = entry.filter(x => /Recruiter Leaderboard|Top 5 Longest Aging|Avg Open per Recruiter/.test(fs.readFileSync(x, 'utf8'))); check('normal build output: P3 page wording is absent from the entry bundle / html (it lives only in the lazy mount-* chunk, never requested)', entry.length > 0 && hitP3.length === 0, `entryFiles=${entry.length} hits=${hitP3.length}`);
    const hitP4 = entry.filter(x => /Budgeted Vacancy Headcount|One entry per open vacancy record|Select a position/.test(fs.readFileSync(x, 'utf8'))); check('normal build output: P4 page wording is absent from the entry bundle / html (it lives only in the lazy mount-* chunk, never requested)', entry.length > 0 && hitP4.length === 0, `entryFiles=${entry.length} hits=${hitP4.length}`); }
  await b.close(); process.exit(failed ? 1 : 0);
})();
