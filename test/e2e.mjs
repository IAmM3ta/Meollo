// Headless browser test. Needs playwright-core (npm i playwright-core) and Chrome. Serve the repo with python3 -m http.server 8765, then run: node test/e2e.mjs http://localhost:8765/
import { chromium } from 'playwright-core';
const base = process.argv[2] || 'http://localhost:8765/';
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required']});
const c = await b.newContext({viewport:{width:1280,height:900}, permissions:['microphone']});
const p = await c.newPage(); const errs=[]; const warns=[];
p.on('pageerror', e=>errs.push('pageerror: '+e.message));
p.on('console', m=>{ if(m.type()==='error') errs.push('console: '+m.text()); if(m.type()==='warning') warns.push(m.text()); });
p.on('dialog', d=>d.accept());
const results=[]; const ok=(name,cond,info='')=>{console.log((cond?'ok  ':'FAIL')+' - '+name+(info?' ('+info+')':''));results.push((cond?'ok  ':'FAIL')+' - '+name+(info?' ('+info+')':''));};
const W=(ms)=>p.waitForTimeout(ms);
const idbCount = () => p.evaluate(()=>Store.all('samples').then(r=>({n:r.length, v:r.map(x=>x.featureVersion), blobs:r.filter(x=>x.clip instanceof Blob).length})));
const pill = () => p.evaluate(()=>document.getElementById('matchedIntentPill').textContent.trim());
const note = () => p.evaluate(()=>document.getElementById('acousticMatchNote').textContent.trim());
const clean = () => p.evaluate(()=>{document.getElementById('launch-splash')?.remove(); document.getElementById('onboardOverlay')?.classList.remove('open');});

// A. migration of old localStorage samples
await p.goto(base+'index.html',{waitUntil:'networkidle'});
await p.evaluate(()=>{ localStorage.setItem('meollo_onboarded_v1','1'); localStorage.setItem('meollo_profile_v1', JSON.stringify({catName:'Artie', ownerName:'Human', persona:'narrator', mode:'train', customIntents:{}, samples:[
 {id:'old1', intentKey:'hungry', intentLabel:'Hungry / Feed Me', emoji:'🍗', features:{pitch:315,slope:-65,duration:1.42,centroid:940,roughness:1.2}, timestamp:1},
 {id:'old2', intentKey:'outside', intentLabel:'Let Me Outside', emoji:'🚪', features:{pitch:725,slope:185,duration:1.02,centroid:1790,roughness:1.8}, timestamp:2}]})); });
await p.reload({waitUntil:'networkidle'}); await W(1500); await clean();
let ic = await idbCount();
const ls = await p.evaluate(()=>({prof: JSON.parse(localStorage.getItem('meollo_profile_v1')), backup: JSON.parse(localStorage.getItem('meollo_samples_backup_v1')||'null')}));
ok('migration copies old samples to IndexedDB as featureVersion 1', ic.n===2 && ic.v.every(v=>v===1), JSON.stringify(ic));
ok('migration keeps a verbatim backup and strips samples from the profile', ls.backup && ls.backup.length===2 && ls.prof.samples.length===0 && ls.prof.catName==='Artie');
ok('library still shows the 2 old meanings', await p.evaluate(()=>appState.samples.length===2 && document.querySelectorAll('[data-delete-intent]').length===2));
// legacy-only matching works with a fake meow
await p.click('#modeTranslateBtn'); await p.click('[data-sim="demand"]'); await W(2400);
ok('legacy-only matching: low falling meow -> Hungry', (await pill()).includes('Hungry'), await pill()+' | '+await note());
await p.reload({waitUntil:'networkidle'}); await W(1200); await clean();
ok('migration is idempotent after reload', (await idbCount()).n===2);

// B. demo seed through the real pipeline
await p.click('#demoAutoSeedBtn'); await p.waitForFunction(()=>appState.samples.length===12 && appState.samples.every(s=>s.featureVersion===2), null, {timeout:20000});
await p.waitForFunction(()=>Store.all('samples').then(r=>r.length===12), null, {timeout:10000, polling:200}).catch(()=>{});
ic = await idbCount();
ok('demo seeds 12 v2 samples with WAV clips in IndexedDB', ic.n===12 && ic.blobs===12, JSON.stringify({n:ic.n,b:ic.blobs}));

// C. classification of fresh fake meows
const expect = {demand:'Hungry', plea:'Outside', trill:'Litter', chirp:'Play'};
let correct=0, total=0;
for (const round of [0,1]) for (const [t,lab] of Object.entries(expect)) {
  await p.click('[data-sim="'+t+'"]'); await W(2300);
  const got = await pill(); total++; if (got.includes(lab)) correct++; else results.push('     miss: '+t+' -> '+got);
}
ok('fake meows classified through the new pipeline', correct===total, correct+'/'+total);
await p.click('[data-sim="chirp"]'); await W(1500); await p.click('[data-sim="chirp"]'); await W(1500);
ok('repeat within 10 s is not spoken again', (await note()).includes('not repeated aloud'), await note());

// D. Unknown rejection + teach
await p.evaluate(()=>{ const n=new Float32Array(16000*1.2); for(let i=4000;i<14000;i++) n[i]=(Math.random()-0.5)*0.6; const ev=detectSingleEvent(n,16000); processEvent(ev,'fake'); });
await W(300);
ok('white noise burst -> Unknown meow', (await pill()).includes('Unknown'), await pill());
ok('teach row visible', await p.evaluate(()=>!document.getElementById('unknownTeachRow').classList.contains('hidden')));
await p.click('#unknownTeachChips button'); await W(400);
ok('one-tap teach saves it', await p.evaluate(()=>appState.samples.length===13) && (await idbCount()).n===13);
await p.evaluate(()=>{ const n=new Float32Array(16000*1.2); for(let i=4000;i<14000;i++) n[i]=0.3*Math.sin(2*Math.PI*1000*i/16000); processEvent(detectSingleEvent(n,16000),'fake'); });
await W(300);
ok('1 kHz beep -> Unknown meow', (await pill()).includes('Unknown'), await pill());

// G. bird-app features: suggestions, history, confirm/correct, spectrogram
ok('top-3 suggestion bars shown', await p.evaluate(()=>document.querySelectorAll('#suggestionList > div').length>=2));
const hist = await p.evaluate(()=>Store.all('history').then(r=>({n:r.length, blobs:r.filter(x=>x.clip instanceof Blob).length, ui:document.querySelectorAll('#meowHistoryList > div').length})));
ok('history stores clips + renders entries', hist.n>=8 && hist.blobs===hist.n && hist.ui===hist.n, JSON.stringify(hist));
await p.click('#historySection summary'); await W(200);
const before = await p.evaluate(()=>appState.samples.length);
await p.click('#meowHistoryList > div button[aria-label="The guess was right"]'); await W(500);
await p.selectOption('#meowHistoryList > div:has(select) select >> nth=0', 'litter'); await W(500);
ok('confirm + correct add labeled examples', await p.evaluate(()=>appState.samples.length) === before+2);
await p.click('#meowHistoryList button[aria-label="Replay this meow"]'); await W(300);
const spec = await p.evaluate(()=>{ const c=document.getElementById('audioCanvas'); const d=c.getContext('2d').getImageData(c.width-40,0,40,c.height).data; let s=0; for(let i=0;i<d.length;i+=4) s+=d[i]+d[i+1]+d[i+2]; return {avg:s/(d.length/4), anim: !!animFrameId}; });
ok('spectrogram is drawing', spec.anim && spec.avg>40, JSON.stringify(spec));
for (let i=0;i<45;i++) await p.evaluate(()=>{ const ev={...lastEvent, id:newId(), time:Date.now()}; addHistoryEntry(ev, null); });
await W(1500);
const capped = await p.evaluate(()=>Store.all('history').then(r=>r.length));
ok('history capped at 50 (oldest dropped)', capped===50 && await p.evaluate(()=>meowHistory.length===50), String(capped));

// E. reset (2 taps) clears IndexedDB, then teach synthetic meows from scratch
await p.click('#desktopResetBtn'); await W(200); await p.click('#desktopResetBtn'); await W(800);
ic = await idbCount();
ok('2-tap reset clears IndexedDB + backup + history', ic.n===0 && await p.evaluate(()=>Store.all('history').then(r=>r.length===0)) && await p.evaluate(()=>appState.samples.length===0 && !localStorage.getItem('meollo_samples_backup_v1')));
const teach = {demand:'hungry', plea:'outside', chirp:'attention'};
for (let r=0;r<2;r++) for (const [t,key] of Object.entries(teach)) {
  await p.click('[data-sim="'+t+'"]'); await W(2300);
  await p.click('#trainPanel [data-intent="'+key+'"]'); await W(300);
}
ok('taught 6 synthetic meows', (await idbCount()).n===6);
await p.click('#modeTranslateBtn'); correct=0; total=0;
for (const [t,key] of Object.entries(teach)) { await p.click('[data-sim="'+t+'"]'); await W(2300); total++; if ((await pill()).includes(expect[t])) correct++; else results.push('     miss: '+t+' -> '+await pill()); }
ok('taught meows recognised', correct===total, correct+'/'+total);

// F. microphone path (fake device), worklet + detector running without errors
await p.click('#micToggleBtn'); await W(3500);
const mic = await p.evaluate(()=>({active:isMicActive, worklet: captureNode && captureNode.constructor.name, floor: detector && detector.floor}));
ok('mic path runs (AudioWorklet capture + detector)', mic.active && mic.worklet==='AudioWorkletNode', JSON.stringify(mic));
await p.click('#micToggleBtn'); await W(300);

// H. iPhone-size layout screenshot
await p.setViewportSize({width:390,height:844}); await p.click('#modeTranslateBtn'); await p.click('[data-sim="plea"]'); await W(2400);
await p.screenshot({path:'stage2-phone.png', fullPage:true});
ok('no horizontal overflow on phone', await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
console.log(results.join('\n'));
console.log('console errors:', errs.length ? errs : 'none');
console.log('warnings:', [...new Set(warns)].slice(0,6));
await b.close();
