import * as simulation from '../core/simulation.js';
import { drawScene } from '../render/scene.js';
import { controls } from '../input/controls.js';
import { simAudio } from '../audio/synth.js';
import { jpHandbook } from '../handbook/handbook.js';
const { dt, frontProgress, initialState, outcome, roadAt, routes, ruleVersion, step } = simulation;
'use strict';

const el = id => document.getElementById(id);
const snapshots = [], commands = [];
const version = '2026-11-28.1';
let session, config, state, mode = 'setup', last = 0, debt = 0, playing = false, playDebt = 0, drag = null;
let accessories, firstBrakeFrame = -1, previousBrakeRun = null, guideOverlay = true, manualLook = 0;
const defaults = () => ({ look: 0, wiper: 0, signal: 0, light: 0, beam: false, gear: 'D' });

const labelsMap = {
  lesson: { guide: '教學模式', exam: '測驗模式' },
  night: { false: '日間', true: '夜間' },
  weather: { clear: '晴朗', rain: '降雨', snow: '小雪', blizzard: '吹雪' },
  surface: { dry: '乾柏油', wet: '濕地', snow: '壓實雪', ice: '結冰' },
  seat: { right: '右駕', left: '左駕' }
};

function readConfig() {
  return {
    vehicle: 'yaris',
    seat: el('seat').value,
    route: el('route').value,
    weather: el('weather').value,
    surface: el('surface').value,
    night: el('night').value === 'night',
    chains: el('chains').checked,
    softCurb: el('softCurb').checked,
    keyLayout: el('keyLayout').value,
    guideOverlay,
    device: el('device').value,
    lesson: el('lesson').value,
    date: el('ruleDate').value,
    seed: 731,
    eye: +el('eye').value,
    fov: +el('fov').value
  };
}
const copy = obj => structuredClone(obj);

// ============================================================================
// Panel / Overlay Stack & Focus Management
// ============================================================================
const openPanels = [];

function syncOverlayFlag() {
  document.body.dataset.overlayOpen = openPanels.length > 0 ? 'true' : 'false';
}

function isPanelOpen(name) {
  return openPanels.some(p => p.name === name);
}

function focusFallback() {
  if (mode === 'pause') el('resumeBtn')?.focus({ preventScroll: true });
  else if (mode === 'review') el('play')?.focus({ preventScroll: true });
  else if (mode === 'setup') el('action')?.focus({ preventScroll: true });
  else el('scene')?.focus({ preventScroll: true });
}

function openPanel(name, panelEl, { opener = document.activeElement, focusTarget = null, onClose = null } = {}) {
  const existingIdx = openPanels.findIndex(p => p.name === name);
  if (existingIdx >= 0) {
    openPanels.splice(existingIdx, 1);
  }
  panelEl.hidden = false;
  openPanels.push({ name, panelEl, opener, onClose });
  syncOverlayFlag();
  const target = focusTarget || panelEl.querySelector('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]');
  if (target) target.focus({ preventScroll: true });
}

function closePanel(name, { restoreFocus = true } = {}) {
  const idx = openPanels.findIndex(p => p.name === name);
  if (idx < 0) return false;
  const [entry] = openPanels.splice(idx, 1);
  entry.panelEl.hidden = true;
  entry.onClose?.();
  syncOverlayFlag();
  if (restoreFocus) {
    if (openPanels.length) {
      const top = openPanels.at(-1);
      const t = top.panelEl.querySelector('button:not([disabled]), [tabindex]');
      if (t) t.focus({ preventScroll: true });
    } else if (entry.opener && entry.opener.isConnected && !entry.opener.hidden && entry.opener.offsetParent !== null) {
      entry.opener.focus({ preventScroll: true });
    } else {
      focusFallback();
    }
  }
  return true;
}

function closeTopPanel() {
  if (!openPanels.length) return false;
  const top = openPanels.at(-1);
  if (top.name === 'reference' && handbook.hasBackStack()) {
    handbook.goBackInPanel();
    return true;
  }
  return closePanel(top.name);
}

function closeAllPanels({ restoreFocus = false } = {}) {
  while (openPanels.length) {
    const entry = openPanels.pop();
    entry.panelEl.hidden = true;
    entry.onClose?.();
  }
  syncOverlayFlag();
  if (restoreFocus) focusFallback();
}

// ============================================================================
// Mountable In-Cockpit Handbook Instance
// ============================================================================
function setReferenceExpanded(expanded) {
  const drawer = el('referenceDrawer');
  const btn = el('refExpandBtn');
  drawer.classList.toggle('is-expanded', Boolean(expanded));
  btn.textContent = expanded ? '收合為側面板' : '展開大閱讀區';
  btn.setAttribute('aria-pressed', String(Boolean(expanded)));
}

const handbook = jpHandbook.mount(el('referenceBody'), {
  standalone: false,
  getScrollHost: () => el('referenceBody'),
  onExpandChange: expanded => setReferenceExpanded(expanded),
  onClose: () => closePanel('reference')
});

function openReference(opts = {}) {
  // Enforce exam mode restriction: handbook & situations are locked during active exam
  if (config?.lesson === 'exam' && (mode === 'drive' || mode === 'pause')) {
    if (mode === 'pause') el('pauseReason').textContent = '測驗進行中不開放查閱手冊，請於交卷講評後查看。';
    return false;
  }

  const opener = opts.opener || document.activeElement;
  let returnLabel = '← 返回待出發';

  if (mode === 'drive') {
    pause('查閱教材中，車輛與課程時間已暫停', { silentFocus: true });
    returnLabel = '← 返回暫停選單';
  } else if (mode === 'pause') {
    returnLabel = '← 返回暫停選單';
  } else if (mode === 'review') {
    playing = false;
    el('play').textContent = '播放回放';
    returnLabel = '← 返回課後講評';
  } else if (mode === 'setup') {
    returnLabel = isPanelOpen('course') ? '← 返回課程設定' : '← 返回待出發';
  }

  el('refBackBtn').textContent = returnLabel;
  el('referenceTitle').textContent = opts.tab === 'situations' ? '路口決策練習' : '交通規則手冊';

  openPanel('reference', el('referenceOverlay'), {
    opener,
    focusTarget: el('refBackBtn'),
    onClose: () => {
      handbook.stopAnimations();
    }
  });

  handbook.open({
    tab: opts.tab,
    topicId: opts.topicId,
    fallbackEvent: opts.fallbackEvent,
    context: {
      route: config.route,
      routeName: routes[config.route].name,
      date: config.date,
      ruleVersion: state?.ruleVersion || ruleVersion,
      surface: config.surface,
      chains: config.chains
    }
  });
  return true;
}

// ============================================================================
// Responsive Cockpit Canvas Sizing
// ============================================================================
function resizeCanvas() {
  const canvas = el('scene');
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  let targetW = Math.round(rect.width * dpr);
  let targetH = Math.round(rect.height * dpr);
  const maxW = 1920, maxH = 1080;
  if (targetW > maxW || targetH > maxH) {
    const scale = Math.min(maxW / targetW, maxH / targetH);
    targetW = Math.round(targetW * scale);
    targetH = Math.round(targetH * scale);
  }
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
    if (state) draw(mode === 'review' ? (snapshots[+el('timeline').value] || state) : state);
  }
}

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => resizeCanvas()).observe(el('training'));
}
window.addEventListener('resize', resizeCanvas);

// ============================================================================
// Setup Summary & Controls Display
// ============================================================================
function updateSetupSummary() {
  const badges = el('setupBadges');
  badges.replaceChildren();
  const items = [
    [labelsMap.lesson[config.lesson], config.lesson === 'exam' ? 'is-exam' : ''],
    [labelsMap.night[String(config.night)], ''],
    [labelsMap.weather[config.weather], ''],
    [labelsMap.surface[config.surface], ''],
    [labelsMap.seat[config.seat], ''],
    ['基準日 ' + config.date, '']
  ];
  if (config.route === 'winter' || config.surface === 'snow' || config.surface === 'ice') {
    items.push([
      config.chains ? '已裝雪鏈' : '未裝雪鏈',
      config.route === 'winter' && !config.chains ? 'is-warn' : ''
    ]);
  }
  for (const [text, cls] of items) {
    const span = document.createElement('span');
    span.className = 'cond-badge' + (cls ? ' ' + cls : '');
    span.textContent = text;
    badges.append(span);
  }
  el('setupDesc').textContent = routes[config.route].description;
  const isWinter = config.route === 'winter';
  el('winterBrief').hidden = !isWinter;
  el('winterBriefDrawer').hidden = !isWinter;
}

function updateControlsModal() {
  const key = name => controls.keyName(controls.binds[name]);
  const isWasd = controls.getLayout() === 'wasd';
  const signalHand = config.seat === 'right' ? '右手' : '左手';
  const wiperHand = config.seat === 'right' ? '左手' : '右手';
  const box = el('controlsSummary');
  box.innerHTML =
    '<dl>' +
      '<dt>目前駕駛座</dt><dd>' + (config.seat === 'left' ? '左駕・左手方向燈／右手雨刷' : '右駕・右手方向燈／左手雨刷') + '</dd>' +
      '<dt>行駛控制</dt><dd>' + (isWasd ? '<kbd>W</kbd> 加速　<kbd>S</kbd> 煞車　<kbd>A</kbd><kbd>D</kbd> 轉向' : '<kbd>↑</kbd> 加速　<kbd>↓</kbd> 煞車　<kbd>←</kbd><kbd>→</kbd> 轉向') + '</dd>' +
      '<dt>' + signalHand + '・方向燈</dt><dd><kbd>' + key('leftSignal') + '</kbd> 左　<kbd>' + key('cancel') + '</kbd> 取消　<kbd>' + key('rightSignal') + '</kbd> 右' + (isWasd || config.seat === 'left' ? '' : '（另支援 <kbd>Z</kbd>/<kbd>C</kbd>/<kbd>X</kbd>）') + '</dd>' +
      '<dt>' + wiperHand + '・雨刷</dt><dd><kbd>' + key('wiper') + '</kbd> 切換段速（關／間歇／低速／高速）</dd>' +
      '<dt>轉頭觀察</dt><dd>' + (isWasd ? '<kbd>Q</kbd>/<kbd>E</kbd>' : '<kbd>A</kbd>/<kbd>D</kbd>') + ' 或在擋風玻璃拖曳滑鼠轉頭，右鍵或 <kbd>' + key('center') + '</kbd> 回正</dd>' +
      '<dt>檔位與車燈</dt><dd><kbd>B</kbd> 引擎煞車　<kbd>' + (isWasd ? 'X' : 'R') + '</kbd> 靜止切倒車　<kbd>' + key('light') + '</kbd> 車燈　<kbd>' + key('beam') + '</kbd> 遠近燈</dd>' +
      '<dt>輔助與暫停</dt><dd><kbd>G</kbd> 對齊參考線（測驗停用）　<kbd>Esc</kbd> 暫停或逐層關閉面板</dd>' +
    '</dl>';
  el('controlsMuteBtn').textContent = '音效：' + (simAudio.isMuted() ? '關' : '開');
}

function prepare() {
  config = readConfig();
  document.body.dataset.seat = config.seat;
  state = initialState(config);
  accessories = defaults();
  manualLook = 0;
  if (config.night) accessories.light = 2;
  Object.assign(state, accessories, { eye: config.eye, fov: config.fov });
  el('courseTitle').textContent = routes[config.route].name;
  el('hint').textContent = routes[config.route].description;
  updateSetupSummary();
  showControls();
  draw(state);
}

function showControls() {
  controls.setSeat(config.seat);
  controls.setLayout(config.keyLayout || 'arrows');
  el('scene').setAttribute('aria-label', (config.seat === 'left' ? '左駕' : '右駕') + '駕駛座，拖曳滑鼠轉頭');
  const isWasd = controls.getLayout() === 'wasd';
  el('driveKeys').innerHTML = isWasd
    ? '<kbd>W</kbd> 加速 <kbd>S</kbd> 煞車 <kbd>A</kbd><kbd>D</kbd> 轉向'
    : '<kbd>↑</kbd> 加速 <kbd>↓</kbd> 煞車 <kbd>←</kbd><kbd>→</kbd> 轉向';
  el('peekKeys').innerHTML = isWasd
    ? '<kbd>Q</kbd>/<kbd>E</kbd> 或拖曳滑鼠轉頭・右鍵回正'
    : '<kbd>A</kbd>/<kbd>D</kbd> 或拖曳滑鼠轉頭・右鍵回正';

  for (const [side, hand] of [['left', '左手'], ['right', '右手']]) {
    const signal = config.seat === side;
    el(side + 'Hand').textContent = hand + '・' + (signal ? '方向燈' : '雨刷');
    const keys = signal ? [['leftSignal', '左'], ['cancel', '取消'], ['rightSignal', '右']] : [['wiper', '切換段速']];
    const guide = el(side + 'Keys');
    guide.replaceChildren();
    for (const [action, label] of keys) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'stalk-chip';
      const key = document.createElement('kbd');
      key.textContent = controls.keyName(controls.binds[action]);
      btn.append(key, ' ' + label);
      btn.onclick = () => { if (mode === 'drive') toggle(action); };
      guide.append(btn);
    }
  }
  updateControlsModal();
}

function updateGearUI(gear) {
  for (const btn of document.querySelectorAll('.gear-btn')) {
    btn.dataset.active = String(btn.dataset.gear === (gear || 'D'));
  }
}

function draw(s) {
  const drawCfg = mode === 'review'
    ? { ...config, eye: s.eye ?? config.eye, fov: s.fov ?? config.fov, guideOverlay }
    : { ...config, guideOverlay };
  drawScene(el('scene'), s, drawCfg);
  const road = roadAt(s, config);
  el('speed').textContent = Math.round(Math.abs(s.v) * 3.6);
  el('limit').textContent = mode === 'review' ? (s.limit ?? road.limit) : (config.lesson === 'exam' && mode === 'drive') ? '—' : road.limit;
  el('limitSource').textContent = mode === 'review' ? (s.limitSource ?? road.source) : mode === 'drive' && config.lesson === 'guide' ? road.source : '';
  el('limitSource').title = road.source;
  el('progress').textContent = Math.round(road.s) + ' m';
  el('throttle').value = s.gas;
  el('brake').value = s.brake;

  el('lightStatus').textContent = s.light === 2 ? (s.beam ? '遠燈' : '近燈') : s.light === 1 ? '位置燈' : '關';

  const clr = road.leftClearance;
  const clrEl = el('clearance');
  clrEl.textContent = Number.isFinite(clr) ? clr.toFixed(2) + ' m' : '—';
  clrEl.dataset.warn = clr < 0.42 ? 'true' : 'false';
  const gripEl = el('gripStatus');
  if (s.onBlackIce) { gripEl.textContent = '❄ 黑冰極滑'; gripEl.dataset.warn = 'true'; }
  else if (s.absActive) { gripEl.textContent = '⚠ ABS 介入'; gripEl.dataset.warn = 'true'; }
  else if (s.onSnowRut) { gripEl.textContent = '雪轍路段'; gripEl.dataset.warn = 'false'; }
  else {
    gripEl.textContent = { dry: '乾地抓地佳', wet: '濕地降抓地', snow: '雪地低抓地', ice: '結冰極滑' }[config.surface] || '抓地正常';
    gripEl.dataset.warn = 'false';
  }

  updateGearUI(s.gear || accessories?.gear || 'D');

  for (const side of ['left', 'right']) {
    const signal = config.seat === side, active = signal ? s.signal : s.wiper;
    const label = signal
      ? ({ '-1': '左燈亮', '0': '方向燈關閉', '1': '右燈亮' }[active] ?? '方向燈關閉')
      : '雨刷・' + (['關閉', '間歇', '低速', '高速'][active] ?? '關閉');
    const status = el(side + 'Stalk');
    if (status.value !== label) { status.value = label; status.dataset.active = String(Boolean(active)); }
  }
}

function setAssistOpen(open) {
  el('assistDrawer').hidden = !open;
  el('toggleAssistBtn').setAttribute('aria-expanded', String(Boolean(open)));
}

function setMode(next) {
  mode = next;
  document.body.dataset.mode = next;
  const isExam = config?.lesson === 'exam';

  el('settings').disabled = next === 'drive' || next === 'pause';
  el('bindings').inert = next === 'drive';
  el('importRun').disabled = ['drive', 'pause'].includes(next);

  el('setupDock').hidden = next !== 'setup';
  el('driveCluster').hidden = next !== 'drive' && next !== 'review';
  el('hudProgressRow').hidden = next === 'setup';
  el('hintBanner').hidden = !(next === 'drive' && !isExam);

  el('driveHandbookBtn').hidden = !(next === 'drive' && !isExam);
  el('toggleAssistBtn').hidden = next !== 'drive';
  el('drivePauseBtn').hidden = next !== 'drive';
  el('openSituationsTop').hidden = next !== 'setup';
  el('openSettingsTop').hidden = next === 'drive';

  el('pauseOverlay').hidden = next !== 'pause';
  el('pauseHandbookBtn').hidden = isExam;
  el('pauseExamNote').hidden = !isExam;
  el('finish').hidden = !['drive', 'pause'].includes(next);

  el('review').hidden = next !== 'review';

  el('status').textContent = { setup: '待出發', drive: '行駛中', pause: '已暫停', review: '講評回放' }[next];
  el('action').textContent = { setup: '開始練習', drive: '暫停', pause: '繼續駕駛', review: '重新出發' }[next];

  if (next !== 'drive') {
    simAudio.stop();
    setAssistOpen(false);
  }
  if (next === 'drive' || next === 'review') {
    closePanel('course', { restoreFocus: false });
    closePanel('controls', { restoreFocus: false });
  }
  if (next === 'drive') {
    closeAllPanels({ restoreFocus: false });
  }

  playing = false;
  el('play').textContent = '播放回放';
}

function setup() {
  closeAllPanels({ restoreFocus: false });
  setMode('setup');
  prepare();
}

el('settings').addEventListener('change', e => {
  if (e.target.id === 'route') {
    const r = el('route').value;
    if (r === 'winter' || r === 'winterCity') { el('weather').value = 'snow'; el('surface').value = 'snow'; }
    else if (r === 'city' || r === 'cityExam' || r === 'basic') { el('weather').value = 'clear'; el('surface').value = 'dry'; }
  }
  if (!['drive', 'pause'].includes(mode)) {
    setMode('setup');
    prepare();
  }
});

for (const id of ['eye', 'fov']) {
  el(id).oninput = () => {
    config[id] = +el(id).value;
    draw(mode === 'review' ? snapshots[+el('timeline').value] : state);
  };
}

el('toggleGuide').onclick = () => {
  guideOverlay = !guideOverlay;
  el('toggleGuide').textContent = '對齊參考線：' + (guideOverlay ? '開' : '關');
  if (config) config.guideOverlay = guideOverlay;
  draw(mode === 'review' ? snapshots[+el('timeline').value] : state);
};

function toggleMute() {
  simAudio.setMuted(!simAudio.isMuted());
  const label = '音效：' + (simAudio.isMuted() ? '關' : '開');
  el('toggleMute').textContent = label;
  el('controlsMuteBtn').textContent = label;
}
el('toggleMute').onclick = toggleMute;
el('controlsMuteBtn').onclick = toggleMute;

for (const btn of document.querySelectorAll('.gear-btn')) {
  btn.onclick = () => {
    if (mode !== 'drive') return;
    const g = btn.dataset.gear;
    if (g === 'R' && Math.abs(state.v) > 0.6) {
      el('hint').textContent = '請先完全煞停再切入 R 檔倒車。';
      return;
    }
    accessories.gear = g;
    updateGearUI(g);
  };
}

function pause(reason = '已暫停', { silentFocus = false } = {}) {
  if (mode !== 'drive') return;
  controls.clear();
  simAudio.stop();
  state.gas = state.brake = state.steer = 0;
  setMode('pause');
  el('hint').textContent = reason;
  el('pauseReason').textContent = reason;
  const road = roadAt(state, config);
  el('pauseMeta').textContent = routes[config.route].name + ' · 已行駛 ' + Math.round(road.s) + ' m · 模擬時間 ' + state.time.toFixed(1) + ' 秒';
  draw(state);
  if (!silentFocus) el('resumeBtn').focus({ preventScroll: true });
}

function toggle(key) {
  switch (key) {
    case 'pause': pause('學員暫停'); break;
    case 'leftSignal': accessories.signal = -1; break;
    case 'rightSignal': accessories.signal = 1; break;
    case 'cancel': accessories.signal = 0; break;
    case 'wiper':
      accessories.wiper = (accessories.wiper + 1) % 4;
      if (config.seat === 'right' && accessories.signal === 0 && config.weather === 'clear') {
        const nearTurn = routes[config.route].events.some(ev => ev.type === 'turn' && ev.s - state.s > -2 && ev.s - state.s < 32);
        if (nearTurn) {
          state.wiperMistake = state.time;
          simAudio.coachChime();
        }
      }
      break;
    case 'light': accessories.light = (accessories.light + 1) % 3; break;
    case 'beam': accessories.beam = !accessories.beam; break;
    case 'center': manualLook = 0; accessories.look = 0; break;
    case 'gearB': accessories.gear = accessories.gear === 'B' ? 'D' : 'B'; break;
    case 'gearR':
      if (accessories.gear === 'R') accessories.gear = 'D';
      else if (Math.abs(state.v) < 0.6) accessories.gear = 'R';
      break;
    case 'toggleGuide':
      el('toggleGuide').click();
      break;
  }
}

function start(resume = false) {
  const cfg = resume ? config : readConfig();
  const neutral = controls.sample(cfg.device);
  if (!neutral || cfg.device === 'pad' && (neutral.gas > 0.03 || neutral.brake > 0.03)) {
    const msg = '請連接裝置並校正通道，放開兩個踏板後再開始。';
    el('hint').textContent = msg;
    if (mode === 'pause') el('pauseReason').textContent = msg;
    return false;
  }
  if (!resume) {
    session = crypto.randomUUID();
    prepare();
    snapshots.length = commands.length = 0;
    snapshots.push(copy(state));
  }
  closeAllPanels({ restoreFocus: false });
  simAudio.start();
  controls.activate(toggle);
  setMode('drive');
  debt = 0;
  last = performance.now();
  el('hint').textContent = config.lesson === 'guide' ? routes[config.route].description : '測驗進行中';
  el('scene').focus({ preventScroll: true });
  return true;
}

// ============================================================================
// Button & Global Keyboard Event Wiring
// ============================================================================
el('action').onclick = () => mode === 'drive' ? pause() : start(mode === 'pause');
el('drivePauseBtn').onclick = () => pause('學員暫停');
el('resumeBtn').onclick = () => start(true);
el('toggleAssistBtn').onclick = () => setAssistOpen(el('assistDrawer').hidden);

el('openCourseBtn').onclick = () => {
  if (isPanelOpen('course')) closePanel('course');
  else openPanel('course', el('courseDrawer'), { opener: el('openCourseBtn'), focusTarget: el('route') });
};
el('closeCourseBtn').onclick = () => closePanel('course');

el('openSettingsTop').onclick = () => {
  if (isPanelOpen('settings')) closePanel('settings');
  else openPanel('settings', el('settingsDrawer'), { opener: el('openSettingsTop'), focusTarget: el('closeSettingsBtn') });
};
el('closeSettingsBtn').onclick = () => closePanel('settings');

el('openHandbookBtn').onclick = () => openReference({ tab: 'course', opener: el('openHandbookBtn') });
el('openSituationsTop').onclick = () => openReference({ tab: 'situations', opener: el('openSituationsTop') });
el('driveHandbookBtn').onclick = () => openReference({ tab: 'course', opener: el('resumeBtn') });
el('pauseHandbookBtn').onclick = () => openReference({ tab: 'course', opener: el('pauseHandbookBtn') });
el('reviewHandbookBtn').onclick = () => openReference({ tab: 'course', opener: el('reviewHandbookBtn') });
el('winterChainBtn').onclick = () => openReference({ topicId: 'chains', opener: el('winterChainBtn') });
el('winterChainDrawerBtn').onclick = () => openReference({ topicId: 'chains', opener: el('winterChainDrawerBtn') });

el('refBackBtn').onclick = () => closePanel('reference');
el('refExpandBtn').onclick = () => setReferenceExpanded(!el('referenceDrawer').classList.contains('is-expanded'));
el('referenceOverlay').addEventListener('click', e => {
  if (e.target === el('referenceOverlay')) closePanel('reference');
});

el('pauseControlsBtn').onclick = () => {
  updateControlsModal();
  openPanel('controls', el('controlsOverlay'), { opener: el('pauseControlsBtn'), focusTarget: el('closeControlsBtn') });
};
el('closeControlsBtn').onclick = () => closePanel('controls');
el('controlsSettingsBtn').onclick = () => {
  closePanel('controls', { restoreFocus: false });
  openPanel('settings', el('settingsDrawer'), { opener: el('pauseControlsBtn'), focusTarget: el('closeSettingsBtn') });
};
el('controlsOverlay').addEventListener('click', e => {
  if (e.target === el('controlsOverlay')) closePanel('controls');
});

el('toggleReviewDetails').onclick = () => {
  const details = el('reviewDetails');
  const nextOpen = details.hidden;
  details.hidden = !nextOpen;
  el('toggleReviewDetails').setAttribute('aria-expanded', String(nextOpen));
  el('toggleReviewDetails').textContent = nextOpen ? '收合踏板與成績' : '展開踏板與成績';
  if (nextOpen && snapshots.length) telemetry(snapshots);
};

el('backToSetupBtn').onclick = () => setup();

// Layered Escape key handling: closes top-most panel layer by layer; never auto-resumes driving!
window.addEventListener('keydown', e => {
  if (e.code !== 'Escape') return;
  if (openPanels.length) {
    e.preventDefault();
    closeTopPanel();
    return;
  }
  if (mode === 'review' && !el('reviewDetails').hidden) {
    e.preventDefault();
    el('toggleReviewDetails').click();
    return;
  }
  if (mode === 'drive' && !el('assistDrawer').hidden) {
    // Esc in drive still pauses via input.js; if assist drawer was open, pause closes it cleanly.
  }
});

window.addEventListener('blur', () => { pause('視窗失焦，輸入已清除'); playing = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause('分頁切至背景，模擬已暫停'); });
window.addEventListener('gamepaddisconnected', event => {
  if (config.device === 'pad' && (!event.gamepad || controls.usesPad(event.gamepad.index))) {
    pause('裝置斷線，請重新連接並放開踏板');
  }
});

// Mouse drag to look left/right, right-click to snap back to center
el('scene').onpointerdown = e => {
  if (mode !== 'drive') return;
  if (e.button === 2) { manualLook = 0; accessories.look = 0; return; }
  drag = e.clientX;
  el('scene').setPointerCapture(e.pointerId);
};
el('scene').onpointermove = e => {
  if (mode === 'drive' && drag !== null) {
    manualLook = Math.max(-1.35, Math.min(1.35, manualLook + (e.clientX - drag) * 0.006));
    accessories.look = manualLook;
    drag = e.clientX;
  }
};
el('scene').onlostpointercapture = () => { drag = null; };
el('scene').addEventListener('contextmenu', e => {
  e.preventDefault();
  if (mode === 'drive') { manualLook = 0; accessories.look = 0; }
});

// ============================================================================
// Telemetry, Review & Replay
// ============================================================================
function telemetry(series) {
  const canvas = el('chart'), g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  const runs = previousBrakeRun && config.route === 'braking' && previousBrakeRun.surface !== config.surface ? [previousBrakeRun.frames, series] : [series];
  const max = Math.max(...runs.map(r => r.length), 2) - 1, left = 32, right = canvas.width - 54;
  let peakSpeed = 0;
  for (const run of runs) for (const sample of run) peakSpeed = Math.max(peakSpeed, Math.abs(sample.v) * 3.6);
  const speedTop = Math.max(20, Math.ceil(peakSpeed / 20) * 20);
  const yAt = fraction => 78 - fraction * 64;
  const xAt = frame => left + frame / max * (right - left);
  g.font = '11px system-ui'; g.textAlign = 'center'; g.lineWidth = 1;
  for (const fraction of [0, 0.5, 1]) {
    const y = yAt(fraction);
    g.beginPath(); g.moveTo(left, y); g.lineTo(right, y); g.strokeStyle = '#d1dcd3'; g.stroke();
    g.fillStyle = '#456052'; g.fillText(fraction * 100, left - 16, y + 4); g.fillText(fraction * speedTop, right + 24, y + 4);
  }
  for (const fraction of [0, 0.25, 0.5, 0.75, 1]) g.fillText((fraction * max * dt).toFixed(1) + ' s', xAt(fraction * max), 95);
  for (const run of runs) {
    g.setLineDash(run === series ? [] : [4, 4]);
    g.globalAlpha = run === series ? 1 : 0.55;
    for (const [key, color, scale] of [['v', '#45535a', speedTop / 3.6], ['gas', '#277447', 1], ['brake', '#c65b29', 1]]) {
      g.beginPath(); g.strokeStyle = color; g.lineWidth = 2;
      for (let i = 0; i < run.length; i++) {
        const x = xAt(i), y = yAt(Math.abs(run[i][key]) / scale);
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
    }
  }
  g.globalAlpha = 1; g.setLineDash([]);
}

function seek(frame) {
  frame = Math.max(0, Math.min(snapshots.length - 1, frame));
  el('timeline').value = frame;
  draw(snapshots[frame]);
  el('clock').value = (frame * dt).toFixed(1) + ' 秒';
}

function pedalSummary(frames) {
  let overlaps = 0, hold = 0, longestHold = 0, firstBrake = null, release = null;
  for (let i = 1; i < frames.length; i++) {
    const s = frames[i], prev = frames[i - 1], speed = Math.abs(s.v) * 3.6;
    hold = speed >= 13 && speed <= 17 ? hold + dt : 0;
    longestHold = Math.max(hold, longestHold);
    if (s.brake >= 0.1 && firstBrake === null) firstBrake = s.time;
    if (prev.gas >= 0.05 && s.gas < 0.05 && release === null) release = s.time;
    if (s.gas >= 0.15 && s.brake >= 0.15 && (prev.gas < 0.15 || prev.brake < 0.15)) overlaps++;
  }
  return { overlaps, longestHold, firstBrake, release };
}

function brakingReport(frames, cfg) {
  const s = frames.at(-1), road = roadAt(s, cfg), line = routes[cfg.route].events.find(e => e.type === 'finish');
  const pedals = pedalSummary(frames);
  return {
    s: road.s, overshoot: Math.max(0, frontProgress(s, road) - line.s), braking: s.brakingDistance,
    onset: pedals.firstBrake, release: pedals.release, overlaps: pedals.overlaps
  };
}
const displayTime = t => t == null ? '未發生' : t.toFixed(1) + ' s';

function sourceLesson(event) {
  if (event.code === 'yield' && event.rule.includes('43')) return 'stop';
  if (event.message.includes('閃') || event.code === 'yield' && event.rule.includes('第7')) return 'flashing';
  if (event.code === 'stop' && event.rule.includes('33')) return 'rail';
  if (event.code === 'collision') return 'crash';
  return event.code;
}

function review(reason) {
  controls.clear();
  simAudio.stop();
  closeAllPanels({ restoreFocus: false });
  setMode('review');
  const road = roadAt(state, config);
  el('result').textContent = reason + '。課程基準日 ' + (config.date || '2026-11-28') + '，規則版本 ' + (state.ruleVersion || ruleVersion) + '。';
  el('metrics').textContent = '逆向 ' + state.wrong.toFixed(1) + ' 秒　超速 ' + state.overspeed.toFixed(1) + ' 秒　最小左側淨距 ' + (Number.isFinite(state.minClearance) ? state.minClearance : road.leftClearance).toFixed(2) + ' m';
  if (config.route === 'braking') {
    const stats = brakingReport(snapshots, config), over = stats.overshoot;
    el('metrics').textContent += '　首次鬆油 ' + displayTime(stats.release) + '　開始煞車 ' + displayTime(stats.onset);
    el('metrics').textContent += '　越線 ' + over.toFixed(2) + ' m　煞停距離 ' + (state.brakingDistance === null ? '尚未完成' : state.brakingDistance.toFixed(2) + ' m');
  }
  const pedals = pedalSummary(snapshots);
  el('metrics').textContent += '　雙踏板重疊 ' + pedals.overlaps + ' 次';
  if (config.route === 'basic') el('metrics').textContent += '　維持 15 ± 2 km/h 最長 ' + pedals.longestHold.toFixed(1) + ' 秒';
  const checkedStops = Object.values(state.headChecked || {}).filter(h => h.left && h.right).length;
  if (checkedStops > 0) el('metrics').textContent += '　路口左右轉頭確認 ' + checkedStops + ' 次';

  el('timeline').max = snapshots.length - 1;
  el('events').replaceChildren();
  for (const event of state.events) {
    const wrap = document.createElement('div');
    wrap.className = 'event-item';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'event';
    b.textContent = event.time.toFixed(1) + ' s · ' + event.message + ' · ' + Math.round(event.speed) + ' km/h' + (event.limit ? '（上限 ' + event.limit + '）' : '');
    b.onclick = () => { playing = false; el('play').textContent = '播放回放'; seek(Math.max(0, event.frame - 180)); };
    wrap.append(b);

    if (event.rule || event.code) {
      const ruleBtn = document.createElement('button');
      ruleBtn.type = 'button';
      ruleBtn.className = 'event-rule-btn';
      ruleBtn.textContent = '看規則';
      ruleBtn.title = event.rule || '查閱對應規則';
      ruleBtn.onclick = () => {
        openReference({
          topicId: sourceLesson(event),
          opener: ruleBtn,
          fallbackEvent: {
            rule: event.rule,
            message: event.message,
            date: config.date || '2026-11-28',
            ruleVersion: state.ruleVersion || ruleVersion,
            code: event.code
          }
        });
      };
      wrap.append(ruleBtn);
    }
    el('events').append(wrap);
  }

  firstBrakeFrame = snapshots.findIndex(s => s.brake > 0.02);
  el('prebrake').hidden = firstBrakeFrame < 0;
  el('compare').hidden = config.route !== 'braking';
  el('comparison').textContent = '';
  if (config.route === 'braking' && previousBrakeRun && previousBrakeRun.surface !== config.surface) {
    const now = brakingReport(snapshots, config), old = previousBrakeRun.stats;
    const distance = x => x === null ? '未停穩' : x.toFixed(2) + ' m';
    el('comparison').textContent = '前次／本次　煞車起點時間 ' + displayTime(old.onset) + ' ／ ' + displayTime(now.onset) + '，煞停距離 ' + distance(old.braking) + ' ／ ' + distance(now.braking) + '，越線量 ' + distance(old.overshoot) + ' ／ ' + distance(now.overshoot) + '。虛線為前次紀錄。';
  }
  el('reviewDetails').hidden = true;
  el('toggleReviewDetails').setAttribute('aria-expanded', 'false');
  el('toggleReviewDetails').textContent = '展開踏板與成績';
  telemetry(snapshots);
  seek(snapshots.length - 1);
  el('hint').textContent = '選取事件可回到發生前三秒。';
}

el('finish').onclick = () => review('已由學員結束練習');
el('timeline').oninput = () => { playing = false; el('play').textContent = '播放回放'; seek(+el('timeline').value); };
el('play').onclick = () => {
  if (+el('timeline').value === snapshots.length - 1) seek(0);
  playing = !playing;
  playDebt = 0;
  el('play').textContent = playing ? '暫停回放' : '播放回放';
};
el('retry').onclick = () => {
  let i = +el('timeline').value;
  if (i === snapshots.length - 1) i = Math.max(0, i - 180);
  if (!start(true)) return;
  session = crypto.randomUUID();
  state = copy(snapshots[i]);
  accessories = Object.fromEntries(Object.keys(defaults()).map(k => [k, state[k] ?? defaults()[k]]));
  manualLook = accessories.look || 0;
  snapshots.length = i + 1;
  commands.length = i;
};
el('prebrake').onclick = () => { seek(Math.max(0, firstBrakeFrame - 120)); el('retry').click(); };
el('compare').onclick = () => {
  previousBrakeRun = { surface: config.surface, stats: brakingReport(snapshots, config), frames: snapshots.map(({ v, gas, brake }) => ({ v, gas, brake })) };
  el('surface').value = config.surface === 'snow' ? 'dry' : 'snow';
  setup();
  start();
};
el('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ version, session, config, commands, snapshots, pedalSummary: pedalSummary(snapshots), brakingReport: config.route === 'braking' ? brakingReport(snapshots, config) : undefined })], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = '左行練習紀錄.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// ============================================================================
// Fixed 1/60s Simulation Loop
// ============================================================================
function tick(now) {
  const elapsed = Math.min(0.15, Math.max(0, (now - last) / 1000));
  last = now;
  if (mode === 'drive') {
    debt += elapsed;
    while (debt >= dt && mode === 'drive') {
      const axes = controls.sample(config.device);
      if (!axes) { pause('裝置通道無法讀取'); break; }
      debt -= dt;
      if (config.device === 'keyboard') {
        for (const [key, rate] of [['gas', 2], ['brake', 3]]) {
          axes[key] = state[key] + Math.sign(axes[key] - state[key]) * Math.min(Math.abs(axes[key] - state[key]), rate * dt);
        }
      }
      const peek = controls.peekDirection();
      const targetLook = peek !== 0 ? peek * 0.92 : manualLook;
      accessories.look += (targetLook - accessories.look) * Math.min(1, 10 * dt);

      const before = state.steer;
      const command = {
        ...axes,
        ...accessories,
        assistSteer: config.device === 'keyboard',
        softCurb: config.lesson === 'guide' && Boolean(config.softCurb)
      };
      step(state, command, config);
      if (Math.abs(before) > 0.08 && Math.abs(state.steer) <= 0.08 && Math.sign(before) === accessories.signal) accessories.signal = 0;
      Object.assign(state, accessories, { eye: config.eye, fov: config.fov });
      snapshots.push({ ...state });
      commands.push(command);
      const result = outcome(state, config);
      if (result) { review(result); break; }
    }
    if (mode === 'drive') {
      simAudio.update(state, config);
      draw(state);
      if (config.lesson === 'guide') {
        const upcoming = routes[config.route].events.find(e => e.s >= state.s && e.s - state.s < 60);
        if (config.route === 'basic' && state.s < 32) {
          el('hint').textContent = state.s < 8 ? '漸進踩下油門，加速至 15 km/h。' : state.s < 24 ? '調整油門，在 13 至 17 km/h 之間維持車速。' : '放開油門滑行，觀察停止線並準備煞車。';
        } else if (state.onBlackIce) {
          el('hint').textContent = '❄ 進入路口壓光黑冰（ブラックアイスバーン）！鬆油門、輕點煞車，切勿急轉方向盤。';
        } else {
          el('hint').textContent = upcoming ? '前方 ' + Math.round(upcoming.s - state.s) + ' m　' + upcoming.label : roadAt(state, config).label;
        }
      }
    }
  } else if (mode === 'review' && playing) {
    playDebt += elapsed / dt;
    const advance = Math.floor(playDebt);
    playDebt -= advance;
    const i = Math.min(snapshots.length - 1, +el('timeline').value + advance);
    seek(i);
    if (i === snapshots.length - 1) { playing = false; el('play').textContent = '播放回放'; }
  }
  requestAnimationFrame(tick);
}

// ============================================================================
// URL Entry Points, Shortcuts & Replay Import
// ============================================================================
const params = new URLSearchParams(location.search);
const assessment = params.get('assessment');
if (['city', 'cityExam'].includes(assessment)) {
  el('route').value = assessment;
  el('lesson').value = 'exam';
}

function shortcuts() {
  const key = name => controls.keyName(controls.binds[name]);
  el('shortcuts').textContent = '車燈 ' + key('light') + '　遠近燈 ' + key('beam') + '　回正視線 ' + key('center') + '　引擎煞車 B　對齊線 G　暫停 Esc';
  if (config) updateControlsModal();
}
document.addEventListener('bindingschange', shortcuts);
shortcuts();
setup();
resizeCanvas();
const initialTopic = params.get('topic');
if (initialTopic) openReference({ topicId: initialTopic, opener: el('openHandbookBtn') });
requestAnimationFrame(tick);

el('importRun').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text()), cfg = data.config, frames = data.snapshots;
    if (data.version !== version || !cfg || !Object.hasOwn(routes, cfg.route) || !Array.isArray(frames) || !frames.length ||
       !Array.isArray(data.commands) || data.commands.length !== frames.length - 1) throw Error('無法讀取此版本的練習紀錄。');
    cfg.seat ??= 'right';
    cfg.keyLayout ??= 'arrows';
    for (const [id, field] of [['surface', 'surface'], ['weather', 'weather'], ['device', 'device'], ['lesson', 'lesson'], ['seat', 'seat']]) {
      if (!Array.from(el(id).options).some(o => o.value === cfg[field])) throw Error('課程設定無效');
    }
    for (let i = 0; i < frames.length; i++) {
      const s = frames[i];
      if (s?.frame !== i || s.ruleVersion !== ruleVersion || !['x', 'z', 'v', 'heading', 'travelHeading', 's', 'time', 'steer', 'gas', 'brake', 'wrong', 'overspeed'].every(k => Number.isFinite(s[k])) ||
        !Array.isArray(s.events) || !s.events.every(ev => typeof ev.message === 'string' && typeof ev.rule === 'string' && Number.isFinite(ev.speed) && Number.isFinite(ev.frame) && Number.isFinite(ev.time))) throw Error('回放畫格或規則版本不相容');
    }
    if (['drive', 'pause'].includes(mode)) throw Error('請結束目前練習再載入回放');
    setMode('setup');
    el('ruleDate').value = Array.from(el('ruleDate').options).some(o => o.value === cfg.date) ? cfg.date : '2026-11-28';
    for (const key of ['route', 'weather', 'surface', 'device', 'lesson', 'seat', 'fov', 'eye']) {
      if (cfg[key] != null) el(key).value = cfg[key];
    }
    if (cfg.keyLayout && Array.from(el('keyLayout').options).some(o => o.value === cfg.keyLayout)) el('keyLayout').value = cfg.keyLayout;
    el('chains').checked = Boolean(cfg.chains);
    el('night').value = cfg.night ? 'night' : 'day';
    prepare();
    config = cfg;
    session = data.session;
    previousBrakeRun = null;
    snapshots.length = commands.length = 0;
    for (const s of frames) snapshots.push(s);
    for (const c of data.commands) commands.push(c);
    state = copy(frames.at(-1));
    review(outcome(state) || '已載入先前結束的練習');
    seek(0);
    el('importStatus').textContent = '已載入 ' + frames.length + ' 個畫格';
  } catch (err) {
    el('importStatus').textContent = err.message;
  }
  e.target.value = '';
};

// Hooks used by the repository's browser smoke test.
Object.defineProperties(window, {
  el: { value: el },
  controls: { value: controls },
  handbook: { value: handbook },
  openReference: { value: openReference },
  routes: { value: routes },
  simAudio: { value: simAudio },
  initialState: { value: initialState },
  drawScene: { value: drawScene },
  setup: { value: setup },
  snapshots: { value: snapshots },
  seek: { value: seek },
  start: { value: start },
  version: { value: version },
  commands: { value: commands },
  review: { value: review },
  pause: { value: pause },
  accessories: { get: () => accessories },
  session: { get: () => session },
  state: { get: () => state },
  mode: { get: () => mode },
  config: { get: () => config }
});
