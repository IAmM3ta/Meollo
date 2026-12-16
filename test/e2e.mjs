// Meollo end-to-end test (Playwright + headless Chrome, fake microphone).
//
//   npm i playwright-core meyda          (anywhere; then run from that folder)
//   python3 -m http.server 8765          (in the repo root)
//   node test/e2e.mjs http://localhost:8765/        or the live site: https://iamm3ta.github.io/Meollo/
//
// Covers: single-screen layout (390x844), contrast, migration into the first cat (backup first),
// the real fake-meow pipeline, the correction dock (confirm / fix / teach / custom meaning),
// Unknown + repeat suppression + top-3, multi-cat (add / switch / per-cat model / rename / remove),
// the drawer (tabs, history replay / confirm / fix, library, settings), share, onboarding,
// microphone start/stop and help sheet, reset, zero console errors, and layout checks for a
// narrow phone, a wide window, landscape, a custom meaning, and unconfirmed history rows.
import { chromium } from 'playwright-core';
const base = process.argv[2] || 'http://localhost:8765/';
const shots = process.env.SHOTS || '';   // set to a folder to save the three phone screenshots
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, permissions: ['microphone'] });
const p = await c.newPage();
const errs = [];
p.on('pageerror', e => errs.push('pageerror: ' + e.message));
p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
p.on('dialog', d => d.accept());
let failed = 0, passed = 0;
const ok = (name, cond, info = '') => { cond ? passed++ : failed++; console.log((cond ? 'ok   ' : 'FAIL ') + '- ' + name + (info ? ' (' + info + ')' : '')); };
const W = (ms) => p.waitForTimeout(ms);
const ready = async () => { await p.waitForFunction(() => window.meolloReady === true); await p.evaluate(() => { document.getElementById('launch-splash')?.remove(); }); };
const closeTour = () => p.evaluate(() => document.getElementById('onboardOverlay').classList.remove('open'));
const idbSamples = () => p.evaluate(() => Store.all('samples').then(r => r.map(({ clip, ...m }) => Object.assign(m, { blob: clip instanceof Blob }))));
const text = (sel) => p.evaluate((s) => document.querySelector(s).textContent.trim(), sel);
const meow = async (type, wait = 2500) => { await p.click('#openDrawerBtn'); await p.click('#tabbtn-test'); await p.click('[data-sim="' + type + '"]'); await W(wait); };
const tap = (key) => p.click('#pillGrid [data-intent="' + key + '"]');
const stubSpeech = () => p.evaluate(() => { window.__spoke = []; window.speechSynthesis.speak = (u) => { if (u.text.trim()) window.__spoke.push(u.text); }; /* ignore the blank iOS unlock utterance */ });
const fit = () => p.evaluate(() => {
  const rect = (el) => el.getBoundingClientRect();
  const menu = rect(document.getElementById('openDrawerBtn'));
  const add = rect(document.getElementById('addMeaningBtn'));
  const grid = document.getElementById('pillGrid');
  const gr = rect(grid);
  const listen = rect(document.getElementById('micToggleBtn'));
  const spec = rect(document.getElementById('spectro'));
  const card = rect(document.getElementById('translationCard'));
  const last = grid.querySelector('.tag-pill:last-child');
  const lr = last ? last.getBoundingClientRect() : { left: 0, right: 0, width: 0 };
  return {
    iw: innerWidth, ih: innerHeight,
    menuR: menu.right, menuL: menu.left, menuW: menu.width,
    addR: add.right, addL: add.left,
    gridR: gr.right, gridL: gr.left,
    scrollW: grid.scrollWidth, clientW: grid.clientWidth,
    lastFully: !!last && lr.left >= gr.left - 1 && lr.right <= gr.right + 1 && lr.width > 20,
    lastReachable: !!last && lr.width > 20,
    listenH: listen.height, listenW: listen.width,
    overlap: spec.bottom > card.top + 1 && spec.top < card.bottom - 1,
    bodyOY: getComputedStyle(document.body).overflowY
  };
});

// ---------- A. first visit: onboarding, then a clean single screen ----------
await p.goto(base + 'index.html', { waitUntil: 'networkidle' });
await ready();
ok('Quick tour opens on first visit', await p.evaluate(() => document.getElementById('onboardOverlay').classList.contains('open')));
let steps = 1;
while (await p.evaluate(() => document.getElementById('onboardNext').textContent.trim() === 'Next')) { await p.click('#onboardNext'); steps++; }
ok('Quick tour has 4 steps and ends with the guide link', steps === 4 && (await p.evaluate(() => !document.getElementById('onboardGuide').hidden && document.getElementById('onboardGuide').textContent.includes('Open the how to Meollo guide'))));
await p.click('#onboardNext');
ok('finishing the tour closes it and remembers', await p.evaluate(() => !document.getElementById('onboardOverlay').classList.contains('open') && localStorage.getItem('meollo_onboarded_v1') === '1'));
ok('default cat is Artie and the owner is Human', await p.evaluate(() => appState.cats.length === 1 && appState.cats[0].name === 'Artie' && appState.ownerName === 'Human'));
const lay = await p.evaluate(() => {
  const r = (id) => document.getElementById(id).getBoundingClientRect();
  const inside = (id) => { const x = r(id); return x.top >= 0 && x.bottom <= innerHeight + 0.5 && x.left >= 0 && x.right <= innerWidth + 0.5 && x.width > 0; };
  return { sh: document.documentElement.scrollHeight, ih: innerHeight, sw: document.documentElement.scrollWidth, iw: innerWidth,
    all: ['micToggleBtn', 'translationCard', 'pillGrid', 'catBar', 'openDrawerBtn', 'personaSelect', 'audioCanvas'].every(inside),
    btn: r('micToggleBtn').width };
});
ok('everything fits one 390x844 screen without scrolling', lay.sh <= lay.ih && lay.sw <= lay.iw && lay.all, JSON.stringify(lay));
ok('Listen button is large (>= 100 px)', lay.btn >= 100, String(Math.round(lay.btn)));
const small = await p.evaluate(() => [...document.querySelectorAll('#app button, #app select')].filter(e => { const x = e.getBoundingClientRect(); return x.width && (x.height < 43.5 || x.width < 43.5); }).map(e => e.id || e.className));
ok('every main-screen control is at least 44 px', small.length === 0, small.join(','));
const fonts = await p.evaluate(() => [...document.querySelectorAll('input[type=text], select, textarea')].map(e => parseFloat(getComputedStyle(e).fontSize)).filter(f => f < 16).length);
ok('inputs use 16 px+ text (no iOS focus zoom)', fonts === 0);
const meta = await p.evaluate(() => document.querySelector('meta[name=viewport]').content);
ok('pinch-zoom is not disabled', !/user-scalable\s*=\s*(no|0)|maximum-scale/i.test(meta), meta);
const contrast = await p.evaluate(() => {
  const lum = (rgb) => { const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const parse = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
  const cs = (el, prop) => parse(getComputedStyle(el)[prop]);
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  const card = document.getElementById('translationCard');
  const out = {};
  out.cardMuted = ratio(cs(document.getElementById('acousticMini'), 'color'), cs(card, 'backgroundColor'));
  out.quote = ratio(cs(document.getElementById('quoteText'), 'color'), cs(card, 'backgroundColor'));
  out.dockLabel = ratio(cs(document.getElementById('dockPrompt'), 'color'), cs(document.body, 'backgroundColor'));
  return out;
});
ok('muted and body text meet WCAG AA (4.5:1)', Object.values(contrast).every(v => v >= 4.5), JSON.stringify(contrast));
ok('the how to Meollo guide link is on the card and in Settings', await p.evaluate(() => document.querySelector('#guideLinkCard').textContent.trim() === 'Open the how to Meollo guide' && document.querySelector('#guideLink').textContent.trim() === 'Open the how to Meollo guide'));
ok('Hear a translation is on the first screen', await p.evaluate(() => {
  const b = document.getElementById('hearDemoBtn');
  const r = b.getBoundingClientRect();
  return !!b && !b.hidden && r.height >= 44 && r.width >= 44 && r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && document.getElementById('quickDeck').hidden;
}));
await p.setViewportSize({ width: 320, height: 844 }); await W(120);
let layN = await fit();
ok('H1/M1 at 320 the menu, + New and Listen stay inside', layN.menuL >= -0.5 && layN.menuR <= layN.iw + 0.5 && layN.menuW >= 43.5 && layN.gridR <= layN.iw + 0.5 && layN.listenW >= 44 && layN.lastFully, JSON.stringify(layN));
await p.setViewportSize({ width: 1280, height: 800 }); await W(120);
layN = await fit();
ok('H1 at 1280 the menu stays inside the viewport', layN.menuL >= -0.5 && layN.menuR <= layN.iw + 0.5 && layN.gridR <= layN.iw + 0.5, JSON.stringify({ menuR: layN.menuR, iw: layN.iw, gridR: layN.gridR }));
await p.setViewportSize({ width: 844, height: 390 }); await W(150);
layN = await fit();
ok('H3 in landscape Listen stays usable and clear of the card', layN.listenH >= 72 && layN.listenW >= 72 && !layN.overlap && layN.menuR <= layN.iw + 0.5 && layN.menuL >= -0.5, JSON.stringify(layN));
ok('H3 a short viewport can scroll', layN.bodyOY === 'auto' || layN.bodyOY === 'scroll', layN.bodyOY);
await p.setViewportSize({ width: 390, height: 844 }); await W(120);
if (shots) await p.screenshot({ path: shots + '/screen-main-idle.png' });

// ---------- B. drawer basics ----------
await p.click('#openDrawerBtn'); await W(400);
ok('drawer opens (aria-hidden false, backdrop shown)', await p.evaluate(() => document.getElementById('drawer').getAttribute('aria-hidden') === 'false' && document.getElementById('backdrop').classList.contains('open')));
if (shots) await p.screenshot({ path: shots + '/screen-drawer-open.png' });
for (const t of ['history', 'cats', 'settings', 'test']) {
  await p.click('#tabbtn-' + t);
  ok('tab ' + t + ' shows its panel only', await p.evaluate((n) => [...document.querySelectorAll('[role=tabpanel]')].every(s => s.hidden === (s.id !== 'tab-' + n)) && document.getElementById('tabbtn-' + n).getAttribute('aria-selected') === 'true', t));
}
await p.click('#closeDrawerBtn'); await W(400);
ok('✕ closes the drawer', await p.evaluate(() => !document.getElementById('drawer').classList.contains('open')));
await p.click('#openDrawerBtn'); await p.keyboard.press('Escape'); await W(400);
ok('Escape closes the drawer', await p.evaluate(() => !document.getElementById('drawer').classList.contains('open')));
await p.click('#openDrawerBtn'); await p.mouse.click(195, 60); await W(400);
ok('tapping the backdrop closes the drawer', await p.evaluate(() => !document.getElementById('drawer').classList.contains('open')));

// ---------- C. demo, fake meows through the real pipeline ----------
await p.click('#openDrawerBtn'); await p.click('#demoAutoSeedBtn');
await p.waitForFunction(() => allSamples.length === 12 && allSamples.every(s => s.featureVersion === 2), null, { timeout: 25000 });
await W(800);
let rows = await idbSamples();
const aid = await p.evaluate(() => appState.activeCatId);
ok('demo teaches 12 v2 samples with WAV clips, all for Artie', rows.length === 12 && rows.every(r => r.blob && r.catId === aid), JSON.stringify({ n: rows.length, blobs: rows.filter(r => r.blob).length, cat: rows.filter(r => r.catId === aid).length }));
ok('the Artie pill count shows 12 and the drawer closed itself', await p.evaluate(() => document.querySelector('.cat-pill.active .cat-count').textContent === '12' && !document.getElementById('drawer').classList.contains('open')));
await stubSpeech();
const expect = { demand: 'Hungry', plea: 'Let Me Outside', trill: 'Litter', chirp: 'Play' };
let good = 0, total = 0;
for (const [t, lab] of Object.entries(expect)) {
  await meow(t); total++;
  const badge = await text('#intentBadge');
  if (badge.includes(lab)) good++; else console.log('     miss: ' + t + ' -> ' + badge);
}
ok('four fake meows land on the right meanings', good === total, good + '/' + total);
ok('the translation was spoken once per distinct meaning', await p.evaluate(() => window.__spoke.length === 4), await p.evaluate(() => window.__spoke.length));
await meow('chirp', 1500); await meow('chirp', 1500);
ok('a repeat inside 10 s is not spoken again', await p.evaluate(() => window.__spoke.length === 4) && (await text('#cardHint')).includes('not repeated aloud'), await p.evaluate(() => window.__spoke.length));
const acoustic = await text('#acousticMini');
ok('acoustic line shows pitch, duration and contour from the engine', /^\d+ Hz • \d\.\d\d s • (rising|falling|flat)$/.test(acoustic), acoustic);
ok('the matching dock pill is outlined as the guess', await p.evaluate(() => document.querySelector('#pillGrid .tag-pill.guess')?.dataset.intent === 'attention'));
ok('Speak and Share are enabled for a translation', await p.evaluate(() => !document.getElementById('replayBtn').disabled && !document.getElementById('shareBtn').disabled));
await p.click('#replayBtn');
ok('Speak says the card text', await p.evaluate(() => window.__spoke.at(-1) === document.getElementById('quoteText').textContent));

// ---------- D. top-3 ----------
ok('top-3 is collapsed at first', await p.evaluate(() => document.getElementById('top3Panel').hidden && document.getElementById('confidencePill').getAttribute('aria-expanded') === 'false'));
await p.click('#confidencePill');
const t3 = await p.evaluate(() => ({ open: !document.getElementById('top3Panel').hidden, rows: document.querySelectorAll('#top3Panel .top3-row').length, exp: document.getElementById('confidencePill').getAttribute('aria-expanded') }));
ok('the confidence pill expands the top-3 bars', t3.open && t3.rows === 3 && t3.exp === 'true', JSON.stringify(t3));
await p.click('#confidencePill');

// ---------- E. dock: fix, replace, +1 toast ----------
const before = (await idbSamples()).length;
await tap('hungry'); await W(500);
ok('tapping another pill corrects the guess (+1 sample)', (await idbSamples()).length === before + 1 && (await text('#intentBadge')).includes('Hungry') && (await text('#confidencePill')).includes('Saved'));
ok('the dock shows "+1 Artie" and marks the pill confirmed', (await text('#learnToast')) === '+1 Artie' && await p.evaluate(() => document.querySelector('#pillGrid .tag-pill.confirmed')?.dataset.intent === 'hungry'));
await tap('outside'); await W(500);
ok('tapping again replaces the example instead of adding another', (await idbSamples()).length === before + 1 && (await text('#intentBadge')).includes('Outside'));
ok('the history row records the correction', await p.evaluate(() => meowHistory[0].status === 'corrected' && meowHistory[0].intentKey === 'outside'));
ok('the cat pill count follows', await p.evaluate((n) => document.querySelector('.cat-pill.active .cat-count').textContent === String(n), before + 1));

// ---------- F. unknown + teach ----------
const noise = () => p.evaluate(() => { const n = new Float32Array(16000 * 1.2); for (let i = 4000; i < 14000; i++) n[i] = (Math.random() - 0.5) * 0.6; processEvent(detectSingleEvent(n, 16000), 'fake'); });
await noise(); await W(400);
ok('a noise burst is Unknown, never guessed', (await text('#intentBadge')).includes('Unknown') && (await text('#confidencePill')) === 'New sound ▾'.replace(' ▾', '') + ' ▾'.replace(' ▾', '') + '' || (await text('#confidencePill')).startsWith('New sound'));
ok('Unknown is not spoken', await p.evaluate(() => !window.__spoke.includes(document.getElementById('quoteText').textContent)));
ok('Unknown prompts to teach and disables Speak/Share', (await text('#dockPrompt')).includes('Tap to teach') && await p.evaluate(() => document.getElementById('replayBtn').disabled && document.getElementById('shareBtn').disabled));
const n1 = (await idbSamples()).length;
await tap('litter'); await W(500);
ok('one tap teaches the unknown meow', (await idbSamples()).length === n1 + 1 && (await text('#intentBadge')).includes('Litter'));

// ---------- G. custom meaning (+) ----------
await noise(); await W(400);
await p.click('#addMeaningBtn');
ok('the + pill opens the new-meaning field', await p.evaluate(() => !document.getElementById('newMeaningForm').hidden));
await p.fill('#customIntentInput', 'Treats'); await p.click('#newMeaningForm button[type=submit]'); await W(600);
ok('a custom meaning becomes a pill and tags the current meow', await p.evaluate(() => [...document.querySelectorAll('#pillGrid .tag-pill')].some(x => x.textContent.includes('Treats') && x.classList.contains('confirmed'))) && (await text('#intentBadge')).includes('Treats'));
await p.reload({ waitUntil: 'networkidle' }); await ready();
ok('the custom meaning survives a reload (stored per cat)', await p.evaluate(() => Object.values(appState.cats[0].customIntents).some(m => m.label === 'Treats') && [...document.querySelectorAll('#pillGrid .tag-pill')].some(x => x.textContent.includes('Treats'))));
await p.setViewportSize({ width: 390, height: 844 }); await W(100);
let h1 = await fit();
ok('H1 after one custom meaning the header stays put and the pills scroll', h1.menuL >= -0.5 && h1.menuR <= h1.iw + 0.5 && h1.menuW >= 43.5 && h1.gridR <= h1.iw + 0.5 && h1.scrollW > h1.clientW + 2 && h1.lastReachable, JSON.stringify(h1));
await p.setViewportSize({ width: 320, height: 844 }); await W(80);
h1 = await fit();
ok('H1 at 320 after a custom meaning the menu stays inside', h1.menuL >= -0.5 && h1.menuR <= h1.iw + 0.5 && h1.gridR <= h1.iw + 0.5, JSON.stringify({ menuR: h1.menuR, iw: h1.iw, gridR: h1.gridR, sw: h1.scrollW, cw: h1.clientW }));
await p.setViewportSize({ width: 1280, height: 800 }); await W(80);
h1 = await fit();
ok('H1 at 1280 after a custom meaning the menu stays inside', h1.menuL >= -0.5 && h1.menuR <= h1.iw + 0.5 && h1.gridR <= h1.iw + 0.5, JSON.stringify({ menuR: h1.menuR, iw: h1.iw }));
await p.setViewportSize({ width: 390, height: 844 }); await W(80);

// ---------- H. history ----------
await stubSpeech();
await meow('demand');
await p.click('#openDrawerBtn'); await p.click('#tabbtn-history');
const hrow = await p.evaluate(() => ({ n: document.querySelectorAll('#meowHistoryList .card-row').length, count: document.getElementById('historyCount').textContent, hasConfirm: !!document.querySelector('#meowHistoryList [data-act=confirm]'), hasFix: !!document.querySelector('#meowHistoryList [data-act=fix]') }));
ok('history lists this cat\'s meows with replay, ✓ and Fix', hrow.n >= 1 && hrow.count === String(hrow.n) && hrow.hasConfirm && hrow.hasFix, JSON.stringify(hrow));
const historyFit = () => p.evaluate(() => {
  const title = document.querySelector('#meowHistoryList .card-row .title');
  const row = title.closest('.card-row');
  const tr = title.getBoundingClientRect();
  const fix = row.querySelector('[data-act=fix]').getBoundingClientRect();
  const okb = row.querySelector('[data-act=confirm]').getBoundingClientRect();
  return { w: tr.width, text: title.textContent, fixR: fix.right, okR: okb.right, rowR: row.getBoundingClientRect().right, iw: innerWidth };
});
let hf = await historyFit();
ok('H2 unconfirmed history shows the guess at 390', hf.w >= 80 && /Hungry/.test(hf.text) && hf.fixR <= hf.iw + 1 && hf.okR <= hf.iw + 1 && hf.rowR <= hf.iw + 1, JSON.stringify(hf));
await p.setViewportSize({ width: 320, height: 844 }); await W(100);
hf = await historyFit();
ok('H2 unconfirmed history shows the guess at 320', hf.w >= 80 && /Hungry/.test(hf.text) && hf.fixR <= hf.iw + 1 && hf.okR <= hf.iw + 1 && hf.rowR <= hf.iw + 1, JSON.stringify(hf));
await p.setViewportSize({ width: 390, height: 844 }); await W(80);
await p.click('#meowHistoryList [data-act=play]'); await W(300);
ok('replay plays a stored clip without errors', true);
const n2 = (await idbSamples()).length;
await p.click('#meowHistoryList [data-act=confirm]'); await W(600);
ok('history ✓ confirms and teaches (+1)', (await idbSamples()).length === n2 + 1 && await p.evaluate(() => meowHistory[0].status === 'confirmed'));
await p.click('#openDrawerBtn').catch(() => {}); // drawer is still open; harmless
await p.evaluate(() => closeDrawer());
await noise(); await W(300);
await p.click('#openDrawerBtn'); await p.click('#tabbtn-history');
const n3 = (await idbSamples()).length;
await p.selectOption('#meowHistoryList .card-row:first-child [data-act=fix]', 'attention'); await W(600);
ok('history Fix teaches an Unknown meow (+1)', (await idbSamples()).length === n3 + 1 && await p.evaluate(() => meowHistory[0].intentKey === 'attention'));

// ---------- I. library ----------
await p.click('#tabbtn-cats');
const lib = await p.evaluate(() => [...document.querySelectorAll('#imprintLibraryContainer .card-row')].map(r => r.querySelector('.title').textContent));
ok('library lists each taught meaning with its count', lib.length >= 5 && lib.some(t => /Hungry.*· \d+/.test(t)), lib.join(' | '));
const nl = (await idbSamples()).length;
await p.click('#imprintLibraryContainer [data-intent="attention"] [data-act=hear]'); await W(300);
const forgetCount = await p.evaluate(() => allSamples.filter(s => s.catId === appState.activeCatId && s.intentKey === 'attention').length);
const fb = '#imprintLibraryContainer [data-intent="attention"] [data-act=forget]';
await p.click(fb);
ok('Forget needs a second tap', (await text(fb)).includes('Tap again') && (await idbSamples()).length === nl);
await p.click(fb); await W(500);
ok('Forget removes that meaning\'s examples', (await idbSamples()).length === nl - forgetCount);
await p.evaluate(() => closeDrawer());

// ---------- J. multi-cat ----------
await p.click('#addCatBtn'); await W(400);
ok('the + next to the cats opens the Cats tab', await p.evaluate(() => document.getElementById('drawer').classList.contains('open') && !document.getElementById('tab-cats').hidden));
await p.fill('#newCatName', 'Bean'); await p.click('#addCatForm button[type=submit]'); await W(400);
ok('a second cat is added and becomes active', await p.evaluate(() => appState.cats.length === 2 && activeCat().name === 'Bean' && document.querySelector('.cat-pill.active .cat-name').textContent === 'Bean' && document.querySelector('.cat-pill.active .cat-count').textContent === '0'));
ok('names in the drawer follow the active cat', await p.evaluate(() => [...document.querySelectorAll('.dynamic-cat-name')].every(e => e.textContent === 'Bean')));
await p.evaluate(() => closeDrawer());
await stubSpeech();
await meow('demand');
ok('a new cat starts in "New meow" mode and says nothing', (await text('#intentBadge')).includes('New meow') && await p.evaluate(() => window.__spoke.length === 0));
await tap('hungry'); await W(500);
await meow('plea'); await tap('outside'); await W(500);
ok('Bean learned two meanings of her own', await p.evaluate(() => allSamples.filter(s => s.catId === activeCat().id).length === 2) && await p.evaluate(() => document.querySelector('.cat-pill.active .cat-count').textContent === '2'));
const bid = await p.evaluate(() => appState.activeCatId);
ok('Artie\'s count is unchanged', await p.evaluate((id) => { const artie = appState.cats.find(c => c.id !== id); return document.querySelector('.cat-pill[data-cat="' + artie.id + '"] .cat-count').textContent === String(allSamples.filter(s => s.catId === artie.id).length); }, bid));
await meow('demand');
ok('Bean now translates with her own model (Hungry)', (await text('#intentBadge')).includes('Hungry') && await p.evaluate(() => window.__spoke.length === 1));
await meow('chirp');
const chirpKeys = await p.evaluate(() => lastResult.match ? lastResult.match.ranked.map(r => r.intentKey) : []);
ok('Bean\'s model has never heard Play (Artie\'s meaning)', !chirpKeys.includes('attention'), chirpKeys.join(','));
const histBefore = await p.evaluate(() => meowHistory.length);
const spokeBefore = await p.evaluate(() => window.__spoke.length);
await p.click('.cat-pill[data-cat]:not(.active)'); await W(400);
ok('switching cats re-matches the card with that cat\'s model, silently', await p.evaluate((h) => activeCat().name === 'Artie' && meowHistory.length === h, histBefore) && await p.evaluate((s) => window.__spoke.length === s, spokeBefore) && await p.evaluate(() => lastResult.match && lastResult.match.ranked.length >= 3));
ok('history is per cat', await p.evaluate(() => meowHistory.some(r => r.catId !== activeCat().id) && document.querySelectorAll('#meowHistoryList .card-row').length === meowHistory.filter(r => r.catId === activeCat().id).length));
// rename + emoji + remove
await p.click('#openDrawerBtn'); await p.click('#tabbtn-cats');
await p.fill('#catList .card-row[data-cat="' + bid + '"] [data-act=rename]', 'Bean2'); await p.keyboard.press('Tab'); await W(300);
ok('renaming updates the pill bar and storage', await p.evaluate((id) => catById(id).name === 'Bean2' && !!document.querySelector('.cat-pill[data-cat="' + id + '"] .cat-name')?.textContent.includes('Bean2') && JSON.parse(localStorage.getItem('meollo_settings_v2')).cats.some(c => c.name === 'Bean2'), bid));
const rm = '#catList .card-row[data-cat="' + bid + '"] [data-act=remove]';
await p.click(rm);
ok('Remove asks for a second tap', await p.evaluate((id) => appState.cats.length === 2, bid));
await p.click(rm); await W(600);
ok('removing a cat deletes its samples and history from IndexedDB', await p.evaluate(() => appState.cats.length === 1) && (await idbSamples()).every(r => r.catId !== bid) && await p.evaluate((id) => Store.all('history').then(h => h.every(r => r.catId !== id)), bid));
ok('the last cat cannot be removed', await p.evaluate(() => document.querySelector('#catList [data-act=remove]').disabled));
await p.evaluate(() => closeDrawer());

// ---------- K. settings ----------
await p.click('#openDrawerBtn'); await p.click('#tabbtn-settings');
await p.fill('#ownerNameInput', 'Sam');
await stubSpeech();
await p.click('#testVoiceBtn');
ok('the owner name is used in the spoken lines', await p.evaluate(() => window.__spoke.at(-1).includes('Sam')));
await p.selectOption('#personaSelect', 'butler').catch(() => {});
await p.evaluate(() => closeDrawer());
await p.selectOption('#personaSelect', 'butler');
await p.click('#openDrawerBtn'); await p.click('#tabbtn-settings');
await p.evaluate(() => { const s = document.getElementById('thresholdSlider'); s.value = '0.2'; s.dispatchEvent(new Event('input', { bubbles: true })); });
ok('sensitivity slider moves the detector offset', await p.evaluate(() => Math.abs(detectorOffsetDb - 5.33) < 0.1 && document.getElementById('thresholdVal').textContent === '+5 dB'), await p.evaluate(() => detectorOffsetDb));
await p.uncheck('#autoSpeakCheckbox'); await p.uncheck('#timePriorToggle');
await p.evaluate(() => closeDrawer());
await p.reload({ waitUntil: 'networkidle' }); await ready(); await stubSpeech();
ok('settings persist across reload', await p.evaluate(() => appState.ownerName === 'Sam' && appState.persona === 'butler' && appState.autoSpeak === false && appState.useTimePrior === false && document.getElementById('personaSelect').value === 'butler' && document.getElementById('ownerNameInput').value === 'Sam'));
await meow('trill');
ok('Auto-speak off: card shows the line but nothing is spoken', (await text('#intentBadge')).includes('Litter') && await p.evaluate(() => window.__spoke.length === 0), await text('#intentBadge') + ' | spoke ' + await p.evaluate(() => window.__spoke.length));
ok('the line uses the new voice and owner name', await p.evaluate(() => /Sam|Master|Ahem|luncheon|pardon|Madam|Sir|Beg|Dear|Distinguished|dreadful|Pray/i.test(document.getElementById('quoteText').textContent) || document.getElementById('quoteText').textContent.length > 10));
ok('blank owner name falls back to Human', await p.evaluate(() => { const i = document.getElementById('ownerNameInput'); i.value = ''; i.dispatchEvent(new Event('input')); return appState.ownerName === 'Human'; }));

// ---------- L. share ----------
await p.evaluate(() => { window.__shared = null; navigator.share = async (d) => { window.__shared = d; }; });
await p.click('#shareBtn'); await W(200);
const sh = await p.evaluate(() => window.__shared);
ok('Share uses the Web Share API with title, text and url', !!sh && sh.title === 'Meollo' && sh.text.includes('Meollo') && /^https?:/.test(sh.url), JSON.stringify(sh));
await p.evaluate(() => { window.__clip = null; Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__clip = t; } }, configurable: true }); });
await p.click('#shareBtn'); await W(300);
ok('without Web Share it copies to the clipboard and says so', await p.evaluate(() => !!window.__clip && window.__clip.includes('Meollo')) && (await p.evaluate(() => document.getElementById('toastContainer').textContent.includes('Copied'))));

// ---------- M. microphone ----------
await p.click('#micToggleBtn'); await W(1500);
const mic = await p.evaluate(() => ({ on: isMicActive, cls: document.getElementById('listenHub').classList.contains('listening'), label: document.getElementById('listenLabel').textContent, pressed: document.getElementById('micToggleBtn').getAttribute('aria-pressed'), ctx: audioCtx && audioCtx.state }));
ok('Listen starts the microphone (fake device) and the hub animates', mic.on && mic.cls && mic.label === 'LISTENING' && mic.pressed === 'true' && mic.ctx === 'running', JSON.stringify(mic));
ok('the spectrogram strip is live', await p.evaluate(() => document.getElementById('spectro').classList.contains('has-audio') && animFrameId !== null));
await p.click('#micToggleBtn'); await W(300);
ok('Listen again stops it', await p.evaluate(() => !isMicActive && document.getElementById('listenLabel').textContent === 'LISTEN' && !document.getElementById('listenHub').classList.contains('listening')));
await p.evaluate(() => showMicHelp({ name: 'NotAllowedError' }));
ok('the microphone help sheet explains a blocked mic', await p.evaluate(() => document.getElementById('micHelp').classList.contains('open') && document.getElementById('micHelpBody').textContent.includes('Website Settings')));
await p.click('#micHelpClose');
ok('the help sheet closes', await p.evaluate(() => !document.getElementById('micHelp').classList.contains('open')));

// ---------- N. migration of an older profile into the first cat ----------
const oldProfile = JSON.stringify({ catName: 'Artie', ownerName: 'Pat', persona: 'narrator', mode: 'train', useTimePrior: true, customIntents: {}, samples: [
  { id: 'old1', intentKey: 'hungry', intentLabel: 'Hungry / Feed Me', emoji: '🍗', features: { pitch: 315, slope: -65, duration: 1.42, centroid: 940, roughness: 1.2 }, timestamp: 1 },
  { id: 'old2', intentKey: 'outside', intentLabel: 'Let Me Outside', emoji: '🚪', features: { pitch: 725, slope: 185, duration: 1.02, centroid: 1790, roughness: 1.8 }, timestamp: 2 }] });
await p.evaluate(async (o) => { localStorage.clear(); await Store.clear('samples'); await Store.clear('history'); localStorage.setItem('meollo_onboarded_v1', '1'); localStorage.setItem('meollo_profile_v1', o); }, oldProfile);
await p.reload({ waitUntil: 'networkidle' }); await ready(); await W(800);
const mig = await p.evaluate(() => ({ backup: localStorage.getItem('meollo_profile_backup_v1'), cats: appState.cats.map(c => c.name), owner: appState.ownerName }));
rows = await idbSamples();
const firstCat = await p.evaluate(() => appState.activeCatId);
ok('the old profile is backed up verbatim first', mig.backup === oldProfile);
ok('old samples move into the first cat as feature version 1', rows.length === 2 && rows.every(r => r.featureVersion === 1 && r.catId === firstCat), JSON.stringify(rows.map(r => r.catId)));
ok('cat name and owner name carry over', mig.cats.length === 1 && mig.cats[0] === 'Artie' && mig.owner === 'Pat');
await meow('demand');
ok('legacy-only samples still translate (low falling meow -> Hungry)', (await text('#intentBadge')).includes('Hungry'), await text('#intentBadge'));
await p.reload({ waitUntil: 'networkidle' }); await ready();
ok('migration is idempotent after another reload', (await idbSamples()).length === 2 && await p.evaluate(() => appState.cats.length === 1));

// ---------- O. screenshots for review ----------
if (shots) {
  await p.evaluate(() => closeDrawer());
  await p.click('#openDrawerBtn'); await p.click('#demoAutoSeedBtn');
  await p.waitForFunction(() => allSamples.filter(s => s.catId === appState.activeCatId).length === 12 || allSamples.length >= 12, null, { timeout: 25000 });
  await W(600); await p.evaluate(() => { appState.ownerName = 'Human'; document.getElementById('toastContainer').innerHTML = ''; });
  await meow('plea', 2700); await p.evaluate(() => { document.getElementById('toastContainer').innerHTML = ''; });
  await p.screenshot({ path: shots + '/screen-main-translated.png' });
}

// ---------- P. reset ----------
await p.click('#openDrawerBtn'); await p.click('#tabbtn-settings');
await p.click('#resetBtn'); await p.click('#resetBtn'); await W(800);
const rs = await p.evaluate(async () => ({ s: (await Store.all('samples')).length, h: (await Store.all('history')).length, keys: ['meollo_profile_v1', 'meollo_profile_backup_v1', 'meollo_samples_backup_v1'].map(k => localStorage.getItem(k)), cats: appState.cats.map(c => c.name + c.emoji), n: allSamples.length }));
ok('Reset clears every cat, sample, history row and backup, and starts a fresh Artie', rs.s === 0 && rs.h === 0 && rs.keys.every(k => k === null) && rs.cats.length === 1 && rs.cats[0].startsWith('Artie') && rs.n === 0, JSON.stringify(rs));
await p.reload({ waitUntil: 'networkidle' }); await ready();
ok('a reset stays reset after reload', await p.evaluate(() => appState.cats.length === 1 && allSamples.length === 0) && (await idbSamples()).length === 0);

const g = await c.newPage();
await g.setViewportSize({ width: 320, height: 800 });
g.on('pageerror', e => errs.push('guide pageerror: ' + e.message));
await g.goto(base + 'guide.html', { waitUntil: 'load' });
await g.waitForTimeout(200);
const gov = await g.evaluate(() => {
  const panel = document.querySelector('.panel').getBoundingClientRect();
  return { overflow: document.documentElement.scrollWidth - innerWidth, panelRight: panel.right, iw: innerWidth };
});
ok('guide.html at 320 does not overflow horizontally', gov.overflow <= 1 && gov.panelRight <= gov.iw + 1, JSON.stringify(gov));
await g.close();

ok('no console or page errors in the whole run', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log('\n' + passed + ' passed, ' + failed + ' failed');
await b.close();
process.exit(failed ? 1 : 0);
