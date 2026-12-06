// Run: serve public/ on :8766, then  node e2e/splash.cjs   (needs playwright + chromium)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const R = []; const ok = (n, c) => R.push((c ? 'PASS ' : 'FAIL ') + n);
  const errs = [];
  const mk = async (opts = {}) => { const c = await b.newContext({ viewport: { width: 1280, height: 800 }, ...opts }); const p = await c.newPage();
    p.on('pageerror', e => errs.push('PAGEERR ' + e)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); return p; };
  const vis = (p) => p.evaluate(() => { const s = document.getElementById('splash'); return !s.hidden && !s.classList.contains('out'); });

  // 1) first visit: splash shows branding + lasts ~10 s
  let pg = await mk(); const t0 = Date.now();
  await pg.goto('http://localhost:8766/', { waitUntil: 'load' });
  ok('splash visible on first load', await vis(pg));
  const txt = await pg.evaluate(() => document.getElementById('splash').innerText);
  ok('welcome message present', txt.includes('أهلًا بك في الميزان') && txt.includes('Welcome'));
  ok('creator handle "Freelancer _ A7hmed" + R mark', txt.includes('Freelancer _ A7hmed') && (await pg.textContent('#splash .rmark')).trim() === 'R');
  ok('creator Arabic name kept as subline', txt.includes('أحمد رمضان'));
  ok('no AI wording anywhere in splash', !/ذكاء|اصطناع|\bAI\b/.test(txt));
  ok('app behind splash is inert', await pg.evaluate(() => document.getElementById('root').inert === true));
  await pg.waitForTimeout(3300); await pg.screenshot({ path: '/tmp/splash_desktop.png' });
  const mid = parseFloat((await pg.textContent('#sp-amt')).replace(/,/g, ''));
  ok(`money counter is growing mid-way (${mid})`, mid > 1000 && mid < 900000);
  const pct1 = parseInt(await pg.textContent('#sp-pct'));
  ok(`progress % in sync (${pct1}%)`, pct1 > 5 && pct1 < 90 && Number(await pg.getAttribute('#sp-track', 'aria-valuenow')) === pct1);
  await pg.waitForTimeout(1500); const mid2 = parseFloat((await pg.textContent('#sp-amt')).replace(/,/g, '')); ok('counter keeps increasing', mid2 > mid);
  ok('coin particles rise', (await pg.$$eval('#sp-coins .pc', e => e.length)) > 0);
  // interactivity
  const before = await pg.evaluate(() => document.getElementById('logo').style.getPropertyValue('--a'));
  await pg.click('#logo'); await pg.waitForTimeout(150);
  const a1 = await pg.evaluate(() => document.getElementById('logo').style.getPropertyValue('--a'));
  ok('click tilts the scale', a1 !== '' && a1 !== '0deg' && a1 !== before);
  ok('click message shown', (await pg.textContent('#sp-hint')).includes('تثقل'));
  await pg.waitForTimeout(1100);
  ok('scale settles balanced + منه = له message', (await pg.evaluate(() => document.getElementById('logo').style.getPropertyValue('--a'))) === '0deg' && (await pg.textContent('#sp-hint')).includes('منه = له'));
  await pg.mouse.move(1200, 400); await pg.waitForTimeout(150);
  const a2 = await pg.evaluate(() => parseFloat(document.getElementById('logo').style.getPropertyValue('--a')));
  ok('pointer move tilts toward cursor', Math.abs(a2) > 3);
  await pg.focus('#logo'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(120);
  ok('keyboard (Enter) works on logo', (await pg.textContent('#sp-hint')).includes('تثقل'));
  await pg.waitForFunction(() => document.getElementById('sp-amt').textContent === '1,000,000.00', null, { timeout: 12000 });
  ok('counter ends at 1,000,000.00 with "balanced" stage', (await pg.textContent('#sp-stage')).includes('متوازن') && (await pg.textContent('#sp-pct')) === '100%');
  await pg.screenshot({ path: '/tmp/splash_done.png' });
  // wait for auto end
  await pg.waitForFunction(() => document.getElementById('splash').hidden, null, { timeout: 12000 });
  const secs = (Date.now() - t0) / 1000;
  ok(`auto-closes at ~10 s (measured ${secs.toFixed(1)} s)`, secs >= 9.6 && secs <= 11.8);
  ok('app interactive after splash', await pg.evaluate(() => document.getElementById('root').inert === false));
  ok('creator handle + R in app sidebar', (await pg.textContent('nav .credit')).includes('Freelancer _ A7hmed') && (await pg.textContent('nav .credit .rmark')).trim() === 'R');
  ok('"جاهز" status removed from header', !(await pg.textContent('header.top')).includes('جاهز'));
  ok('no AI wording in app pages', await pg.evaluate(async () => { const bad = /ذكاء|اصطناع/; for (const i of [0, 2, 12]) { document.querySelectorAll('nav button')[i].click(); await new Promise(r => setTimeout(r, 50)); if (bad.test(document.body.innerText)) return false; } return true; }));
  ok('logo in nav', await pg.evaluate(() => !!document.querySelector('nav .brand img[src="logo.svg"]')));
  // 2) reload same session → not shown again
  await pg.reload({ waitUntil: 'load' }); ok('not repeated in same session', !(await vis(pg)));
  // 3) replay via nav logo, then skip
  await pg.click('nav .brand'); ok('replay via nav logo', await vis(pg));
  await pg.click('#sp-skip'); await pg.waitForTimeout(900); ok('skip button closes immediately', !(await vis(pg)));
  await pg.click('nav .brand'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(900); ok('Escape closes', !(await vis(pg)));
  ok('app functional after (navigate)', await pg.evaluate(() => { document.querySelectorAll('nav button')[3].click(); return document.body.innerText.includes('دفتر اليومية'); }));
  await pg.close();

  // 4) mobile layout + no overflow
  pg = await mk({ viewport: { width: 380, height: 700 } }); await pg.goto('http://localhost:8766/', { waitUntil: 'load' }); await pg.waitForTimeout(3200);
  ok('mobile: no horizontal overflow', !(await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
  ok('mobile: money counter visible', await pg.isVisible('#sp-amt'));
  await pg.screenshot({ path: '/tmp/splash_mobile.png' }); await pg.close();

  // 5) reduced motion: still works, skip available
  pg = await mk({ reducedMotion: 'reduce' }); await pg.goto('http://localhost:8766/', { waitUntil: 'load' });
  ok('reduced-motion: splash + skip usable', (await vis(pg)) && await pg.isVisible('#sp-skip'));
  await pg.click('#sp-skip'); await pg.waitForTimeout(900); ok('reduced-motion: closes', !(await vis(pg))); await pg.close();

  console.log(R.join('\n')); console.log('ERRORS:', JSON.stringify(errs)); await b.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
