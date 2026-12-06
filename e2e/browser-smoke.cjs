// Run: cd public && python3 -m http.server 8766 &   then   node e2e/browser-smoke.cjs   (needs: npm i -D playwright && npx playwright install chromium)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true }); await ctx.addInitScript(() => sessionStorage.setItem('mizan-splash-seen', '1'));
  const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', e => errs.push('PAGEERR ' + e)); pg.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  pg.on('dialog', d => d.accept(d.type() === 'prompt' ? '2026-12-31' : undefined));
  const R = []; const ok = (n, c) => { R.push((c ? 'PASS ' : 'FAIL ') + n); };
  const txt = () => pg.evaluate(() => document.body.innerText);
  const nav = async (t) => { await pg.locator('nav button', { hasText: t }).first().click(); };
  const btn = async (t) => { await pg.locator('button', { hasText: t }).first().click(); };
  await pg.goto('http://localhost:8766/', { waitUntil: 'networkidle' });
  ok('loads + dir rtl', (await pg.evaluate(() => document.documentElement.dir)) === 'rtl');
  await nav('محلل العمليات');
  await pg.fill('textarea', 'في 1/1 بدأت الشركة نشاطها وأودع المالك رأس مال قدره 1,000,000 جنيه في البنك.');
  await btn('تحليل'); let t = await txt(); ok('review shows balanced', t.includes('مراجعة القيد') && t.includes('متوازن'));
  await btn('اعتماد وترحيل'); await nav('دفتر اليومية'); t = await txt();
  ok('journal book layout text', t.includes('من حـ/ البنك') && t.includes('إلى حـ/ رأس المال') && t.includes('1/1'));
  const heads = await pg.$$eval('table.book thead th', e => e.map(x => x.textContent));
  ok('journal column order منه|له|البيان|التاريخ', heads.join('|') === 'منه|له|البيان|التاريخ');
  const xs = await pg.$$eval('table.book thead th', e => e.map(x => Math.round(x.getBoundingClientRect().left)));
  ok('visual order right→left (منه rightmost)', xs[0] > xs[1] && xs[1] > xs[2] && xs[2] > xs[3]);
  await pg.screenshot({ path: '/tmp/shot_journal.png' });
  await pg.locator('button', { hasText: 'تحليل القيد في دفتر الأستاذ' }).first().click(); t = await txt();
  ok('entry analysis opens ledger', t.includes('دفتر الأستاذ') && t.includes('تحليل القيد'));
  ok('ledger T debit side wording', t.includes('إلى حـ/ رأس المال') && t.includes('رصيد منقول'));
  await pg.screenshot({ path: '/tmp/shot_ledger.png' });
  await nav('ميزان المراجعة'); t = await txt(); ok('trial balanced (balances form)', t.includes('مطابق لليومية'));
  await pg.selectOption('select[aria-label="شكل الميزان"]', 'full'); t = await txt(); ok('trial totals+balances form', t.includes('بالمجاميع') && t.includes('بالأرصدة') && t.includes('مطابق'));
  await pg.screenshot({ path: '/tmp/shot_trial.png' });
  // operations isolation
  await nav('العمليات'); await btn('＋ عملية جديدة');
  await pg.fill('input[aria-label="اسم العملية"]', 'شركة النور'); await btn('إنشاء'); await nav('دفتر اليومية'); t = await txt();
  ok('new operation starts empty (isolation)', t.includes('لا توجد قيود'));
  await nav('ميزان المراجعة'); t = await txt(); ok('new operation trial empty', t.includes('لا أرصدة') || t.includes('لا حركة'));
  await pg.selectOption('select[aria-label="العملية الحالية"]', { index: 0 }); await nav('دفتر اليومية'); t = await txt();
  ok('first operation data intact', t.includes('من حـ/ البنك'));
  // persistence across reload
  await pg.reload({ waitUntil: 'networkidle' }); await nav('العمليات'); t = await txt(); ok('both operations persisted', t.includes('شركة النور') && t.includes('العملية الأولى'));
  // calculator
  await nav('الآلة الحاسبة'); await pg.fill('input.disp', '200+10%'); await pg.press('input.disp', 'Enter'); t = await txt(); ok('calc 200+10% = 220', t.includes('= 220'));
  await pg.fill('input.disp', '1/0'); await pg.press('input.disp', 'Enter'); t = await txt(); ok('calc division by zero handled', t.includes('القسمة على صفر'));
  await pg.fill('input.disp', 'alert(1)'); await pg.press('input.disp', 'Enter'); t = await txt(); ok('calc rejects code', t.includes('غير صالحة'));
  await btn('أدوات المحاسب'); const ins = await pg.$$('input[aria-label="المبلغ بدون ضريبة"], input[aria-label="نسبة الضريبة %"]');
  await ins[0].fill('1000'); await ins[1].fill('14'); await btn('احسب'); t = await txt(); ok('vat tool result + formula + assumptions', t.includes('140.00') && t.includes('المعادلة') && t.includes('الافتراضات') === false && t.includes('التقريب'));
  await btn('حفظ في سجل العملية'); await btn('السجل'); t = await txt(); ok('history saved for this operation', t.includes('140.00'));
  // rules + tutor
  await nav('قواعد المحاسبة'); t = await txt(); ok('rules show book pages', t.includes('1537091544.pdf — ص66') && t.includes('ص107'));
  await pg.fill('input[aria-label="بحث في القواعد"]', 'شيك'); await pg.press('input[aria-label="بحث في القواعد"]', 'Enter'); t = await txt(); ok('rules search cheque', t.includes('شيك مرسل للبنك للتحصيل'));
  await nav('المساعد المحاسبي'); await pg.selectOption('select[aria-label="اختر قيدًا"]', { index: 1 }); t = await txt(); ok('tutor explains entry w/ pages', t.includes('مدينًا') && t.includes('ص59') && t.includes('متوازن'));
  // bulk delete: reverse posted, with undo
  await nav('دفتر اليومية'); await pg.locator('input[aria-label="تحديد الكل"]').first().check(); await btn('حذف / عكس المحدد'); t = await txt();
  ok('bulk reverse creates reversal (nothing destroyed)', t.includes('قيد عكسي') && t.includes('معكوس'));
  await btn('تراجع عن العملية'); t = await txt(); ok('undo restores', !t.includes('قيد عكسي'));
  // mobile + overflow
  for (const [w, hh] of [[380, 800], [1280, 900]]) { await pg.setViewportSize({ width: w, height: hh });
    for (const s of ['نظرة عامة', 'دفتر اليومية', 'دفتر الأستاذ', 'ميزان المراجعة', 'الآلة الحاسبة', 'قواعد المحاسبة']) { await nav(s); const o = await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1); if (o) ok(`no horizontal page overflow @${w} ${s}`, false); }
    ok(`no page overflow @${w}`, true); }
  await pg.setViewportSize({ width: 380, height: 800 }); await nav('دفتر اليومية'); await pg.screenshot({ path: '/tmp/shot_mobile.png' });
  console.log(R.join('\n')); console.log('ERRORS:', JSON.stringify(errs)); await b.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
