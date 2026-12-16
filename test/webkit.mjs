import { webkit, devices } from 'playwright';
const base = process.argv[2] || 'http://localhost:8770/';
const b = await webkit.launch();
let pass = 0, fail = 0;
const ok = (n, c, i='') => { c ? pass++ : fail++; console.log((c?'ok   ':'FAIL ') + '- ' + n + (i ? ' (' + i + ')' : '')); };
async function page(setup) {
  const c = await b.newContext({ ...devices['iPhone 13'] });
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  if (setup) await setup(p);
  return { c, p, errs };
}
const state = (p) => p.evaluate(() => ({ ready: window.meolloReady === true, splash: !!document.getElementById('launch-splash'), cats: document.querySelectorAll('#catBar .cat-pill').length, pills: document.querySelectorAll('#pillGrid .tag-pill').length, banner: !document.getElementById('bootError').hidden, text: document.getElementById('bootErrorText').textContent, onboard: document.getElementById('onboardOverlay').classList.contains('open') }));
async function enter(p) {
  await p.waitForTimeout(1500);
  if (await p.evaluate(() => !!document.getElementById('launch-splash'))) await p.tap('#launch-splash').catch(() => {});
  await p.waitForTimeout(4500);
}

// 1. fresh profile, full flow
{
  const { c, p, errs } = await page();
  await p.goto(base + 'index.html', { waitUntil: 'load' });
  await enter(p);
  let s = await state(p);
  ok('fresh: app ready, splash gone, Quick tour shown', s.ready && !s.splash && s.onboard, JSON.stringify(s));
  for (let i = 0; i < 5; i++) { const t = await p.evaluate(() => document.getElementById('onboardNext').textContent); await p.tap('#onboardNext'); await p.waitForTimeout(250); if (t !== 'Next') break; }
  await p.waitForTimeout(500);
  s = await state(p);
  ok('fresh: after the tour the main UI is drawn (cat pill, 5 dock pills), no banner', !s.onboard && s.cats === 1 && s.pills === 5 && !s.banner, JSON.stringify(s));
  await p.tap('#micToggleBtn'); await p.waitForTimeout(2000);
  const mic = await p.evaluate(() => ({ on: isMicActive === true, help: document.getElementById('micHelp').classList.contains('open') }));
  ok('fresh: Listen either starts or explains the microphone problem (no freeze)', mic.on || mic.help, JSON.stringify(mic));
  await p.screenshot({ path: 'webkit-fixed.png' });
  ok('fresh: no page errors', errs.length === 0, errs.join('|'));
  await c.close();
}

// 2. Meyda hangs forever
{
  const { c, p } = await page(async (p) => { await p.route(/meyda/, () => {}); });
  await p.goto(base + 'index.html', { waitUntil: 'commit' });
  await enter(p);
  await p.waitForTimeout(6000);
  const s = await state(p);
  ok('Meyda hanging: UI still renders and is usable, banner explains listening is off', s.ready && s.cats === 1 && s.pills === 5 && s.banner && /analyser/.test(s.text), JSON.stringify(s));
  await c.close();
}
// 3. Meyda fails
{
  const { c, p } = await page(async (p) => { await p.route(/meyda/, r => r.abort()); });
  await p.goto(base + 'index.html', { waitUntil: 'load' });
  await enter(p);
  const s = await state(p);
  ok('Meyda blocked: UI still renders', s.ready && s.cats === 1 && s.pills === 5, JSON.stringify(s));
  await c.close();
}
// 4. IndexedDB never answers
{
  const { c, p } = await page(async (p) => { await p.addInitScript(() => { indexedDB.open = function () { return {}; }; }); });
  await p.goto(base + 'index.html', { waitUntil: 'load' });
  await enter(p);
  const s = await state(p);
  ok('IndexedDB open hangs: timeout, UI renders', s.ready && s.cats === 1 && s.pills === 5, JSON.stringify(s));
  await c.close();
}
// 5. app script never arrives
{
  const { c, p } = await page(async (p) => { await p.route(/meollo-app/, () => {}); });
  await p.goto(base + 'index.html', { waitUntil: 'commit' });
  await enter(p);
  await p.waitForTimeout(3000);
  const s = await state(p);
  ok('app script hangs: splash removed and error banner with Reset app shown', !s.splash && s.banner && await p.evaluate(() => !document.getElementById('bootResetBtn').hidden), JSON.stringify(s));
  await c.close();
}
// 6. damaged saved data
for (const [name, code] of Object.entries({
  'cat without a name': `localStorage.setItem('meollo_settings_v2', JSON.stringify({version:2, cats:[{id:'c1'}], activeCatId:'c1'}))`,
  'custom meaning null': `localStorage.setItem('meollo_settings_v2', JSON.stringify({version:2, cats:[{id:'c1', name:'Artie', customIntents:{a:null}}], activeCatId:'c1'}))`,
  'cats list null entry': `localStorage.setItem('meollo_settings_v2', JSON.stringify({version:2, cats:[null], activeCatId:'x'}))`,
})) {
  const { c, p, errs } = await page();
  await p.goto(base + 'index.html', { waitUntil: 'load' });
  await p.evaluate(code);
  await p.evaluate(() => localStorage.setItem('meollo_onboarded_v1', '1'));
  await p.reload({ waitUntil: 'load' });
  await enter(p);
  const s = await state(p);
  ok('damaged data (' + name + '): UI renders, no page error', s.ready && s.cats === 1 && s.pills >= 5 && errs.length === 0, JSON.stringify(s) + errs.join('|'));
  await c.close();
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
await b.close();
process.exit(fail ? 1 : 0);
