// Production-build gate: in a NORMAL build (no VITE_DASHBOARD_V2_PREVIEW) ?ui=v2 / #/dashboard-v2 must NOT mount V2; V1 boots as usual.
// Needs `npm run build` (no flag) served by `vite preview` on :4173. Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2-prodgate.e2e.cjs
const { chromium } = require('playwright'); let failed = 0; const check = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const u of ['/?ui=v2', '/#/dashboard-v2', '/?ui=v2#/dashboard-v2']) {
    const pg = await b.newPage(); const api = []; await pg.route('**/api/**', r => { api.push(new globalThis.URL(r.request().url()).pathname); return r.abort(); });
    const chunks = []; pg.on('request', r => /mount-.*\.js/.test(r.url()) && chunks.push(r.url()));
    await pg.goto('http://localhost:4173' + u); await pg.waitForTimeout(1500);
    check(`production build ${u}: V2 not mounted`, (await pg.locator('[data-testid=v2-root]').count()) === 0 && (await pg.locator('[data-testid=mock-badge]').count()) === 0);
    check(`production build ${u}: V1 booted (/api/me asked), V2 chunk never downloaded`, api.includes('/api/me') && chunks.length === 0, `api=${api.join(',')} chunks=${chunks.length}`);
    await pg.close();
  }
  await b.close(); process.exit(failed ? 1 : 0);
})();
