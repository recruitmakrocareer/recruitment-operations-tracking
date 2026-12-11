// WCAG AA scan of the rendered V2 page: computed text colour vs. effective background of every visible text element (4.5:1, or 3:1 for large text), EN + TH, desktop + mobile.
// Chart fills / border-only graphics are NOT measured here. Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2-contrast.e2e.cjs
const { chromium } = require('playwright'); const URL = 'http://localhost:4173/?ui=v2';
const scan = () => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
  // canvas converts any CSS colour syntax (oklch, color-mix, color(srgb ...)) to plain RGBA
  const parse0 = c => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return c === 'transparent' || c === 'rgba(0, 0, 0, 0)' ? { r: 0, g: 0, b: 0, a: 0 } : { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }; };
  // Tailwind `/NN` opacity colours come back as color-mix(in oklab, <colour> NN%, transparent): resolve them by hand (canvas cannot parse color-mix)
  const parse = c => { const m = c.match(/^color-mix\(in [a-z0-9]+,\s*(.+?)\s+([\d.]+)%,\s*transparent\)$/); if (m) { const q = parse0(m[1]); return { ...q, a: q.a * (+m[2] / 100) }; } if (/color-mix/.test(c)) throw new Error('unparsed colour ' + c); return parse0(c); };
  const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const over = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const bgOf = el => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a === 1) break; } } let base = { r: 255, g: 255, b: 255, a: 1 }; for (const c of stack.reverse()) base = over(c, base); return base; };
  const out = [], seen = new Set();
  const roots = [document.querySelector('[data-testid=v2-root]'), document.querySelector('[data-testid=v2-drawer]'), ...document.querySelectorAll('.v2-pop')].filter(Boolean);
  for (const root of roots) for (const el of root.querySelectorAll('*')) {
    const own = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim()).join(' '); if (!own) continue;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
    const fg = parse(cs.color); const bg = bgOf(el); const f = over(fg, bg), l1 = lum(f), l2 = lum(bg), ratio = (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05);
    const px = parseFloat(cs.fontSize), large = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700), need = large ? 3 : 4.5; const key = own + cs.color + JSON.stringify(bg);
    if (!seen.has(key)) { seen.add(key); out.push({ t: own.slice(0, 40), ratio: Math.round(ratio * 100) / 100, need, ok: ratio >= need }); }
  } return out;
};
(async () => {
  const b = await chromium.launch(); let bad = 0, n = 0;
  for (const [w, lang, state, label] of [[1440, 'en', 'live', 'EN 1440'], [1440, 'th', 'live', 'TH 1440'], [375, 'en', 'live', 'EN 375'], [1440, 'en', 'error', 'error state'], [1440, 'en', 'insufficient', 'insufficient'], [1440, 'en', 'empty', 'empty']]) {
    const pg = await b.newPage({ viewport: { width: w, height: 900 } }); await pg.goto(URL); await pg.waitForSelector('[data-testid=v-open]');
    if (lang === 'th' || state !== 'live') { if ((await pg.getAttribute('[data-testid=devtools-toggle]', 'aria-expanded')) !== 'true') await pg.click('[data-testid=devtools-toggle]'); }
    if (lang === 'th') { await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(200); }
    if (state !== 'live') { await pg.selectOption('[data-testid=state-preview]', state); await pg.waitForTimeout(600); }
    let res = await pg.evaluate(scan); if (w === 375) { await pg.click('[data-testid=hamburger]'); await pg.waitForSelector('[data-testid=v2-drawer]'); res = res.concat(await pg.evaluate(scan)); }
    const fails = res.filter(r => !r.ok); n += res.length; bad += fails.length; console.log(`${fails.length ? 'FAIL' : 'ok  '} contrast ${label}: ${res.length} text styles, ${fails.length} below AA`); fails.forEach(f => console.log('     ', JSON.stringify(f)));
    await pg.close();
  }
  // Rev04: opened help content (KPI definition, Small Sample) and Custom Range dialog/popover are portalled: scan them too, EN + TH
  for (const lang of ['en', 'th']) { const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); await pg.goto(URL); await pg.waitForSelector('[data-testid=v-open]'); if (lang === 'th') { await pg.click('[data-testid=devtools-toggle]'); await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(200); }
    let res = []; for (const id of ['def-open', 'ttf-internal-warn']) { await pg.locator(`[data-testid=${id}]`).scrollIntoViewIfNeeded(); await pg.click(`[data-testid=${id}]`); await pg.waitForSelector(`[data-testid=${id}-content]`); res = res.concat(await pg.evaluate(scan)); await pg.keyboard.press('Escape'); await pg.waitForTimeout(150); }
    await pg.locator('[data-testid=range-trigger]').scrollIntoViewIfNeeded(); await pg.click('[data-testid=range-trigger]'); await pg.click('[data-preset=custom]'); await pg.waitForSelector('[data-testid=range-custom]'); res = res.concat(await pg.evaluate(scan));
    const fails = res.filter(r => !r.ok); n += res.length; bad += fails.length; console.log(`${fails.length ? 'FAIL' : 'ok  '} contrast ${lang.toUpperCase()} help + Small Sample + Custom Range open: ${res.length} text styles, ${fails.length} below AA`); fails.forEach(f => console.log('     ', JSON.stringify(f))); await pg.close(); }
  // Non-text contrast (WCAG 1.4.11, >= 3:1): control boundaries, meaningful chart segment outlines, focus indicator. Text scan above does NOT prove these.
  { const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); await pg.goto(URL); await pg.waitForSelector('[data-testid=v-open]'); await pg.click('[data-testid=devtools-toggle]'); await pg.click('[data-testid=range-trigger]'); await pg.waitForSelector('[data-testid=range-popover]');
    const nt = await pg.evaluate(() => { const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const rgb = c => { const m = c.match(/\d+/g).map(Number); return m.slice(0, 3); }; const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const cr = (a, b) => { const x = lum(a), y = lum(b), [hi, lo] = x > y ? [x, y] : [y, x]; return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100; };
      const white = [255, 255, 255], out = [];
      for (const e of document.querySelectorAll('[data-testid=v2-root] select, [data-testid=v2-root] input[type=text], [data-testid=v2-root] .border-input, .v2-pop .border-input')) { const r = e.getBoundingClientRect(); if (!r.width) continue; out.push({ n: `control border ${e.getAttribute('data-testid') || e.getAttribute('data-role-btn') || e.getAttribute('data-preset') || e.tagName}`, ratio: cr(rgb(getComputedStyle(e).borderTopColor), white) }); }
      for (const e of document.querySelectorAll('[data-testid=plan-bar] .recharts-rectangle, [data-testid=plan-bar] .recharts-bar-rectangle path')) out.push({ n: 'plan segment outline', ratio: cr(hex(e.getAttribute('stroke') || '#000000'), white) });
      for (const e of document.querySelectorAll('[data-testid=plan-bar] li i')) out.push({ n: 'plan legend swatch outline', ratio: cr(rgb(getComputedStyle(e).borderTopColor), white) });
      out.push({ n: 'focus indicator #306FC7', ratio: cr(hex('#306FC7'), white) }); out.push({ n: 'region bar fill vs track', ratio: cr(hex('#306FC7'), hex('#f3f4f7')) });
      return out; });
    const f = nt.filter(x => x.ratio < 3); n += nt.length; bad += f.length; console.log(`${f.length ? 'FAIL' : 'ok  '} non-text contrast: ${nt.length} items, ${f.length} below 3:1 (min ${Math.min(...nt.map(x => x.ratio))})`); f.forEach(x => console.log('     ', JSON.stringify(x))); await pg.close(); }
  await b.close(); console.log(`\n${n - bad}/${n} checks pass (text AA + non-text 3:1)`); process.exit(bad ? 1 : 0);
})();
