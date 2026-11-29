// Run against an isolated Chromium test profile. The test navigates its first tab.
import assert from 'node:assert/strict';
const baseUrl = new URL(process.argv[3] || 'http://127.0.0.1:4173/');
assert(['http:', 'https:'].includes(baseUrl.protocol), 'Pass an HTTP base URL.');
const port = Number(process.argv[2]);
assert(Number.isInteger(port) && port > 0 && port < 65536, 'Pass the loopback DevTools port of the test browser.');
const tabs = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
const target = tabs.find(t => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl), callbacks = new Map(), errors = [];
await new Promise(r => ws.onopen = r);
let id = 0;
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id) { callbacks.get(m.id)?.(m); callbacks.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
};
const call = (method, params = {}) => new Promise(resolve => { callbacks.set(++id, resolve); ws.send(JSON.stringify({ id, method, params })); });
async function run(expression) {
  const m = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (m.result?.exceptionDetails) throw Error([m.result.exceptionDetails.exception?.description, ...errors].join('\n'));
  return m.result?.result?.value;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
await call('Runtime.enable');
await call('Page.navigate', { url: new URL('./index.html', baseUrl).href });
await wait(900);
console.log(await run('document.title+" "+el("courseTitle").textContent'));

// 1. Cockpit viewport fit & wiper alignment test (Phase 1)
console.log(await run(`(()=>{
  if (document.documentElement.scrollHeight > window.innerHeight + 2) {
    throw Error('cockpit page overflows desktop viewport: ' + document.documentElement.scrollHeight + ' > ' + window.innerHeight);
  }
  const rect = el('scene').getBoundingClientRect();
  if (rect.width < window.innerWidth - 4 || rect.height < window.innerHeight - 4) {
    throw Error('cockpit canvas does not fill viewport');
  }
  if (typeof LAW_ARTICLES !== 'undefined') {
    throw Error('rules.js should be lazy-loaded on first reference open, not upfront');
  }
  const canvas = document.createElement('canvas'); canvas.width = 1000; canvas.height = 440;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const cfg = { ...config, weather: 'rain', night: false, eye: 1.3 };
  const sample = { ...initialState(cfg), time: .14, wiper: 2 };
  function bladePositions(look) {
    drawScene(canvas, { ...sample, look }, cfg);
    const row = ctx.getImageData(0, 165, canvas.width, 1).data;
    return Array.from({ length: canvas.width }, (_, x) => x).filter(x =>
      row[x * 4] === 32 && row[x * 4 + 1] === 43 && row[x * 4 + 2] === 49);
  }
  const center = bladePositions(0);
  for (const look of [-.4, .4]) {
    const panned = bladePositions(look), shift = -Math.sin(look) * 350;
    if (center.length < 2 || panned.length < 2 || Math.abs(panned[0] - center[0] - shift) > 1 ||
        Math.abs(panned.at(-1) - center.at(-1) - shift) > 1) throw Error('wiper blades drift relative to the cockpit');
  }
  return 'full-viewport cockpit, lazy handbook and aligned wipers passed';
})()`));

// 2. Core simulation, controls, mirrored stalks, gamepad, calibration, replay (existing regression suite)
console.log(await run(`(async()=>{
const waitFor = async predicate => {
  const deadline = performance.now() + 5000;
  while (!predicate() && performance.now() < deadline) await new Promise(r => setTimeout(r, 25));
  return predicate();
};
for (const route of Object.keys(routes)) {
  el('route').value = route; el('route').dispatchEvent(new Event('change', { bubbles: true }));
  el('night').value = 'night'; el('weather').value = 'snow'; setup();
  el('action').click();
  if (!await waitFor(() => config.route === route && mode === 'drive' && snapshots.length >= 2)) throw Error('start ' + route + ' (' + mode + ', ' + snapshots.length + ' frames)');
  el('action').click(); if (mode !== 'pause') throw Error('pause');
  el('action').click(); el('finish').click(); if (mode !== 'review') throw Error('review');
  seek(0); el('retry').click(); if (mode !== 'drive') throw Error('retry');
  el('finish').click();
}
el('route').value = 'basic'; setup(); start();
const key = (code, type = 'keydown', repeat = false) => dispatchEvent(new KeyboardEvent(type, { code, repeat, cancelable: true }));
if (key('ArrowUp')) throw Error('driving arrow scrolled the page');
if (!await waitFor(() => state.gas > 0) || snapshots[1].gas >= 1) throw Error('keyboard ramp');
key('ArrowUp', 'keyup'); key('ArrowDown'); key('ArrowLeft');
if (controls.sample('keyboard').steer !== -1 || controls.sample('keyboard').gas !== 0 || controls.sample('keyboard').brake !== 1) throw Error('arrow steering and braking');
key('ArrowLeft', 'keyup'); key('ArrowRight');
if (controls.sample('keyboard').steer !== 1) throw Error('right arrow steering');
dispatchEvent(new Event('blur')); if (mode !== 'pause' || state.gas !== 0) throw Error('focus loss');
if (Object.values(controls.sample('keyboard')).some(Boolean)) throw Error('focus loss left a key held');
el('finish').click();
for (const [seat, left, cancel, right, wiper] of [
  ['right', 'KeyI', 'KeyO', 'KeyP', 'KeyW'], ['left', 'KeyQ', 'KeyW', 'KeyE', 'KeyO']
]) {
  el('seat').value = seat; el('seat').dispatchEvent(new Event('change', { bubbles: true }));
  const opposite = seat === 'left' ? 'right' : 'left';
  if (!el(seat + 'Hand').textContent.endsWith('方向燈') || !el(opposite + 'Hand').textContent.endsWith('雨刷')) throw Error('stalk guide ' + seat);
  start();
  key(left); key(wiper); key(wiper, 'keydown', true);
  if (!await waitFor(() => state.signal === -1 && state.wiper === 1 && el(opposite + 'Stalk').value.includes('間歇'))) throw Error('left signal and wiper ' + seat);
  key(cancel); if (accessories.signal !== 0 || accessories.wiper !== 1) throw Error('cancel signal ' + seat);
  key(right); if (accessories.signal !== 1) throw Error('right signal ' + seat);
  key(wiper, 'keyup'); key(wiper); if (accessories.wiper !== 2) throw Error('change wiper speed ' + seat);
  el('finish').click();
}
// Change an auxiliary shortcut while protecting both training layouts.
const original = controls.binds.light;
el('bindings').querySelector('button').click(); key('KeyI');
if (controls.binds.light !== original || !el('bindingStatus').textContent) throw Error('reserved stalk binding');
el('bindings').querySelector('button').click();
key('KeyU'); if (controls.binds.light !== 'KeyU') throw Error('rebind');
el('bindings').querySelector('button').click(); key(original);

// Synthetic Gamepad API fixture
const pad = { index: 0, axes: [0], buttons: Array.from({ length: 8 }, () => ({ value: 0 })) };
Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] });
el('device').value = 'pad'; setup(); if (!start()) throw Error('gamepad acquire');
pad.buttons[7].value = .5; pad.buttons[6].value = .25; await new Promise(r => setTimeout(r, 100));
if (!(state.gas > state.brake && state.brake > 0)) throw Error('pedals not independent');
dispatchEvent(new Event('gamepaddisconnected')); if (mode !== 'pause' || state.gas !== 0) throw Error('disconnect');
if (start(true)) throw Error('non-neutral reconnect accepted');
pad.buttons[7].value = pad.buttons[6].value = 0; if (!start(true)) throw Error('neutral resume');
el('finish').click();
const steering = el('channels').firstElementChild.querySelectorAll('button');
try {
  pad.axes[0] = 1; steering[0].click(); pad.axes[0] = .2; steering[1].click(); pad.axes[0] = -1; steering[2].click();
  pad.axes[0] = .2; if (Math.abs(controls.sample('pad').steer) > 1e-9) throw Error('offset steering center');
  pad.axes[0] = -1; if (controls.sample('pad').steer !== 1) throw Error('inverted steering axis');
} finally {
  pad.axes[0] = -1; steering[0].click(); pad.axes[0] = 0; steering[1].click(); pad.axes[0] = 1; steering[2].click();
}
el('device').value = 'keyboard'; delete navigator.getGamepads;
const f = new File([JSON.stringify({ version, session, config, commands, snapshots })], 'drive.json');
const transfer = new DataTransfer(); transfer.items.add(f); el('importRun').files = transfer.files;
await el('importRun').onchange({ target: el('importRun') });
if (!el('importStatus').textContent.startsWith('已載入')) throw Error(el('importStatus').textContent);
if (config.seat !== 'left' || controls.binds.wiper !== 'KeyO') throw Error('left seat replay');
const legacy = { ...config }; delete legacy.seat;
const legacyTransfer = new DataTransfer();
legacyTransfer.items.add(new File([JSON.stringify({ version, session, config: legacy, commands, snapshots })], 'legacy.json'));
el('importRun').files = legacyTransfer.files;
await el('importRun').onchange({ target: el('importRun') });
if (!el('importStatus').textContent.startsWith('已載入') || config.seat !== 'right' || controls.binds.wiper !== 'KeyW') throw Error('legacy right seat replay');
return Object.keys(routes).length + ' routes, arrow controls, mirrored stalks, pause/resume/retry and both replay formats passed';
})()`));

// 3. New Cockpit UI Flows (Phases 2, 3, 4):
//    - Winter chain pre-drive hint -> lazy handbook -> focus restore -> check chains
//    - Active guide driving -> handbook pauses cleanly -> time/s/snapshots frozen -> search keys isolated -> Esc doesn't auto-resume -> explicit resume
//    - Situations inside handbook -> first-attempt answer preserved across deep-read back navigation
//    - Review event -> jump -3s -> open rule -> return to exact same frame + legacy unknown rule fallback
//    - Exam mode locks handbook during drive & pause, allows controls help, unlocks in review
console.log(await run(`(async()=>{
const waitFor = async predicate => {
  const deadline = performance.now() + 6000;
  while (!predicate() && performance.now() < deadline) await new Promise(r => setTimeout(r, 25));
  return predicate();
};
const key = (code, type = 'keydown') => dispatchEvent(new KeyboardEvent(type, { code, cancelable: true }));

// 3a. Winter chain pre-drive hint -> handbook -> return to setup
el('device').value = 'keyboard';
el('route').value = 'winter'; el('route').dispatchEvent(new Event('change', { bubbles: true }));
el('lesson').value = 'guide'; setup();
if (el('winterBrief').hidden) throw Error('winter brief should be visible');
el('winterChainBtn').focus();
el('winterChainBtn').click();
if (!await waitFor(() => !el('referenceOverlay').hidden && el('referenceBody').innerText.includes('雪鏈管制'))) {
  throw Error('winter chain handbook failed to lazy-load');
}
if (!el('refBackBtn').textContent.includes('返回待出發')) throw Error('wrong return destination: ' + el('refBackBtn').textContent);
if (!el('referenceBody').querySelector('.hb-sign-preview img')) throw Error('missing offline chain sign preview');
if (document.activeElement !== el('refBackBtn')) throw Error('focus did not move into reference panel');
el('refBackBtn').click();
if (!el('referenceOverlay').hidden) throw Error('reference overlay did not close');
if (document.activeElement !== el('winterChainBtn')) throw Error('focus did not restore to winterChainBtn');

// 3b. Active guide driving -> handbook pauses, freezes state/time/snapshots, isolates keys, Esc doesn't auto-resume
start();
await waitFor(() => snapshots.length >= 12);
const beforeS = state.s, beforeT = state.time, beforeLen = snapshots.length;
el('driveHandbookBtn').click();
if (mode !== 'pause' || el('referenceOverlay').hidden) throw Error('handbook during drive did not pause');
await new Promise(r => setTimeout(r, 200));
if (state.s !== beforeS || state.time !== beforeT || snapshots.length !== beforeLen) {
  throw Error('simulation advanced while reading handbook');
}
// Type search query and fire driving keys (ArrowUp / Space) -> vehicle must stay frozen
const searchInput = el('referenceBody').querySelector('input[type="search"]');
searchInput.focus();
searchInput.value = '雪鏈';
searchInput.dispatchEvent(new Event('input', { bubbles: true }));
key('ArrowUp'); key('Space');
await new Promise(r => setTimeout(r, 120));
key('ArrowUp', 'keyup'); key('Space', 'keyup');
if (state.gas !== 0 || state.s !== beforeS || snapshots.length !== beforeLen) {
  throw Error('keyboard input in handbook affected vehicle');
}
// Close handbook via Esc -> should land on Pause menu, NOT auto-resume!
key('Escape');
if (!el('referenceOverlay').hidden || mode !== 'pause') throw Error('Esc did not close handbook to pause');
key('Escape');
if (mode !== 'pause') throw Error('Esc in pause accidentally resumed driving');
// Explicit resume
el('resumeBtn').click();
if (mode !== 'drive') throw Error('explicit resume failed');
el('finish').click();

// 3c. Situations inside handbook: answer -> deep-read rule -> back -> first answer preserved
el('reviewHandbookBtn').click();
await waitFor(() => !el('referenceOverlay').hidden);
const sitTab = Array.from(el('referenceBody').querySelectorAll('.hb-nav button')).find(b => b.textContent === '路口情境');
sitTab.click();
if (!await waitFor(() => el('referenceBody').querySelector('.sit-choices button'))) throw Error('situations failed to mount in handbook');
el('referenceBody').querySelector('.sit-choices button').click();
if (el('referenceBody').querySelector('.sit-result').hidden) throw Error('situation answer feedback missing');
const firstStatus = el('referenceBody').querySelector('.sit-status').textContent;
el('referenceBody').querySelector('.sit-ref').click();
if (!await waitFor(() => el('referenceBody').querySelector('.hb-back-step'))) throw Error('deep-read from situation did not push back stack');
el('referenceBody').querySelector('.hb-back-step').click();
if (!await waitFor(() => el('referenceBody').querySelector('.sit-status')?.textContent === firstStatus && !el('referenceBody').querySelector('.sit-result').hidden)) {
  throw Error('situation progress not preserved after returning from reference');
}
el('refBackBtn').click();

// 3d. Review event -> jump -3s -> open rule -> return to exact same frame + legacy unknown event fallback
state.events.push({ frame: Math.max(0, snapshots.length - 1), time: state.time, speed: 30, code: 'chains', message: '未裝雪鏈進入管制區', rule: '道路交通法第8條' });
state.events.push({ frame: Math.max(0, snapshots.length - 1), time: state.time, speed: 25, code: 'legacy-unknown-topic', message: '舊版測試事件', rule: '舊規則條文第99條' });
review('測試事件講評');
const eventButtons = el('events').querySelectorAll('.event');
const ruleButtons = el('events').querySelectorAll('.event-rule-btn');
eventButtons[eventButtons.length - 2].click();
const savedFrame = +el('timeline').value;
ruleButtons[ruleButtons.length - 2].click();
if (!await waitFor(() => !el('referenceOverlay').hidden && el('referenceBody').innerText.includes('雪鏈管制'))) throw Error('review event rule open failed');
el('refBackBtn').click();
if (+el('timeline').value !== savedFrame) throw Error('replay frame drifted after reading rule');

// Legacy unknown topic fallback
ruleButtons[ruleButtons.length - 1].click();
if (!await waitFor(() => el('referenceBody').innerText.includes('舊規則條文第99條') && el('referenceBody').innerText.includes('原紀錄依據'))) {
  throw Error('legacy unknown event fallback card missing');
}
el('refBackBtn').click();

// 3e. Exam mode restrictions: locked during drive & pause, controls help allowed, unlocked in review
el('route').value = 'city'; el('lesson').value = 'exam'; setup();
start();
if (!el('driveHandbookBtn').hidden) throw Error('handbook button visible during exam drive');
if (openReference({ tab: 'course' })) throw Error('openReference allowed during exam drive');
pause('測驗暫停');
if (!el('pauseHandbookBtn').hidden || el('pauseExamNote').hidden) throw Error('exam pause did not hide handbook');
if (openReference({ tab: 'course' })) throw Error('openReference allowed during exam pause');
el('pauseControlsBtn').click();
if (el('controlsOverlay').hidden) throw Error('controls help blocked during exam pause');
el('closeControlsBtn').click();
el('finish').click();
if (!openReference({ tab: 'course' })) throw Error('handbook still locked in exam review');
el('refBackBtn').click();

return 'cockpit handbook, pause freeze, focus restore, situations back-stack, review fallback and exam lock passed';
})()`));

// 4. Standalone pages & deep links
async function openRules(hash, selector) {
  const url = new URL('./pages/rules.html', baseUrl);
  // Each case opens a fresh document, even if its law scripts are cached.
  url.searchParams.set('smoke', hash);
  url.hash = hash;
  await call('Page.navigate', { url: url.href });
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    if (await run(`location.href === ${JSON.stringify(url.href)} && Boolean(document.querySelector(${JSON.stringify(selector)}))`)) return;
    await wait(50);
  }
  throw Error('standalone handbook did not render #' + hash);
}

await openRules('stop', '#results article#stop.hb-card-focus');
assert.equal(await run("document.querySelectorAll('#results article').length"), 1);
console.log('lesson deep link passed');
await openRules('article-335AC0000000105-43', '#results details[open]');
console.log(await run(`(()=>{
  const openDetail = document.querySelector('#results details[open]');
  if (!openDetail || !openDetail.innerText.includes('指定場所における一時停止')) throw Error('article deep link failed');
  return 'article deep link passed';
})()`));
await openRules('regions', '#results article h4');
console.log(await run(`(()=>{
  const query = document.querySelector('#query');
  query.value = '鹿児島県'; query.dispatchEvent(new Event('input'));
  if (!document.querySelector('#results').innerText.includes('第12条第4号')) throw Error('local article missing');
  if (REGIONAL_RULES.length !== 47 || new Set(REGIONAL_RULES.map(r => r.region)).size !== 47) throw Error('regional source coverage');
  return '47 distinct official regional sources and local article search passed';
})()`));
await openRules('material', '#results details');
console.log(await run(`(()=>{
  if (NATIONAL_MATERIAL.length !== 550) throw Error('official supplementary data missing');
  const item = document.querySelector('#results details'); item.open = true;
  return new Promise((resolve, reject) => setTimeout(() => item.querySelector('a')?.href.includes('/law_file/xml/') ? resolve('pinned supplementary material passed') : reject(Error('pinned XML link missing')), 30));
})()`));
await call('Page.navigate', { url: new URL('./pages/situations.html', baseUrl).href }); await wait(250);
console.log(await run(`(()=>{
  const list = document.querySelector('#list');
  for (let i = 0; i < list.options.length; i++) {
    list.value = i; list.dispatchEvent(new Event('change'));
    document.querySelector('#choices button').click();
    if (document.querySelector('#result').hidden) throw Error('missing situation feedback');
  }
  return list.options.length + ' interactive situations passed';
})()`));
await call('Page.navigate', { url: new URL('./pages/validation.html', baseUrl).href }); await wait(300);
console.log(await run(`(async()=>{
  const f = route => new File([JSON.stringify({ session: route, config: { route, lesson: 'exam' }, snapshots: [{ events: [{ code: 'finish' }], wrong: 0 }] })], 'test.json');
  if (!(await loadTrial(f('cityExam'))).pass) throw Error('comparison route grading');
  return 'comparison route scoring passed';
})()`));
await call('Page.navigate', { url: new URL('./pages/audit.html', baseUrl).href }); await wait(400);
console.log(await run(`(()=>{
  const id = keyOf(selected), original = localStorage.getItem('jp-law-audit-v1');
  try {
    $audit('kind').value = 'reference'; for (const k of ['scope', 'exceptions', 'lessonText']) $audit(k).value = '自動化測試';
    $audit('reviewer').value = 'QA-A'; save(true); save(true); if (ledger[id].at(-1).reviewers.length !== 1) throw Error('duplicate reviewer');
    const reviewA = structuredClone(ledger[id]);
    $audit('reviewer').value = 'QA-B'; save(true); if (ledger[id].at(-1).reviewers.length !== 2) throw Error('two reviewers');
    const reviewB = structuredClone(ledger[id].at(-1)); reviewB.reviewers = reviewB.reviewers.filter(r => r.name === 'QA-B');
    if (mergeReviews(reviewA, [reviewB]).at(-1).reviewers.length !== 2) throw Error('merge independent approvals');
    $audit('lessonText').value = '更新'; save(false); if (ledger[id].at(-1).reviewers.length !== 0) throw Error('stale approvals');
    return 'audit history, independent approvals and offline merge passed';
  } finally {
    if (original === null) localStorage.removeItem('jp-law-audit-v1'); else localStorage.setItem('jp-law-audit-v1', original);
  }
})()`));
if (errors.length) throw Error(errors.join('\n'));
if (process.argv.includes('--close')) await call('Browser.close'); else ws.close();
