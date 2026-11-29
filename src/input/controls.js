const controls = (() => {
  const layouts = {
    arrows: {
      driving: { gas: 'ArrowUp', brake: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
      stalks: {
        right: { leftSignal: 'KeyI', cancel: 'KeyO', rightSignal: 'KeyP', wiper: 'KeyW' },
        left: { leftSignal: 'KeyQ', cancel: 'KeyW', rightSignal: 'KeyE', wiper: 'KeyO' }
      },
      peek: { peekLeft: 'KeyA', peekRight: 'KeyD' }
    },
    wasd: {
      driving: { gas: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD' },
      stalks: {
        right: { leftSignal: 'ArrowLeft', cancel: 'ArrowDown', rightSignal: 'ArrowRight', wiper: 'KeyR' },
        left: { leftSignal: 'KeyQ', cancel: 'KeyE', rightSignal: 'KeyR', wiper: 'ArrowUp' }
      },
      peek: { peekLeft: 'KeyQ', peekRight: 'KeyE' }
    }
  };
  const defaults = { light: 'KeyL', beam: 'KeyK', center: 'KeyV' };
  const labels = { gas: '油門', brake: '煞車', light: '車燈', beam: '遠近燈', center: '回正視線' };
  const baseline = { steer: { id: 'a0', low: -1, high: 1 }, gas: { id: 'b7', low: 0, high: 1 }, brake: { id: 'b6', low: 0, high: 1 } };

  function read(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; } }
  function save(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }

  const reserved = new Set([
    'Escape', 'KeyB', 'KeyG',
    ...Object.values(layouts.arrows.driving),
    ...Object.values(layouts.arrows.stalks.left),
    ...Object.values(layouts.arrows.stalks.right)
  ]);

  const saved = read('jp-bindings', {});
  const custom = { ...defaults };
  for (const key of Object.keys(defaults)) {
    const code = saved[key];
    if (typeof code === 'string' && !reserved.has(code)) custom[key] = code;
  }
  while (new Set(Object.values(custom)).size < Object.keys(custom).length) {
    for (const key of Object.keys(custom)) {
      if (Object.keys(custom).some(other => other !== key && custom[other] === custom[key])) custom[key] = defaults[key];
    }
  }

  let currentSeat = 'right';
  let currentLayout = 'arrows';
  const binds = { ...layouts.arrows.driving, ...layouts.arrows.stalks.right, ...layouts.arrows.peek, ...custom };
  const calibration = read('jp-pedals', baseline);

  function applyLayout() {
    const cfg = layouts[currentLayout] || layouts.arrows;
    Object.assign(binds, cfg.driving, cfg.stalks[currentSeat], cfg.peek, custom);
  }

  const keyName = code => ({
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space'
  }[code] ?? String(code || '').replace(/^Key|^Digit/, ''));

  let capture = '', held = new Set(), padIndex = null, callback = () => {}, enabled = false;
  const $ = id => document.getElementById(id);
  $('dead').value = read('jp-deadzone', 0.04);
  $('dead').onchange = () => save('jp-deadzone', Number($('dead').value));

  function bindings() {
    $('bindings').replaceChildren();
    for (const key of Object.keys(custom)) {
      const row = document.createElement('div'), button = document.createElement('button');
      row.append(labels[key], button);
      button.textContent = capture === key ? '按下新鍵' : keyName(binds[key]);
      button.onclick = () => { capture = key; $('bindingStatus').textContent = ''; bindings(); };
      $('bindings').append(row);
    }
  }
  bindings();

  window.addEventListener('keydown', e => {
    if (capture) {
      e.preventDefault();
      if (e.code !== 'Escape') {
        if (reserved.has(e.code)) {
          $('bindingStatus').textContent = '這個按鍵保留給方向鍵、撥桿或暫停，請選其他鍵。';
        } else {
          const other = Object.keys(custom).find(k => custom[k] === e.code);
          if (other) custom[other] = custom[capture];
          custom[capture] = e.code;
          applyLayout();
          save('jp-bindings', custom);
          document.dispatchEvent(new Event('bindingschange'));
        }
      }
      capture = '';
      bindings();
      return;
    }
    if (!enabled) return;
    if (document.body.dataset.overlayOpen === 'true') return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
    // Gear shift & guide overlay quick keys (safe alongside both layouts)
    if (e.code === 'KeyB') { e.preventDefault(); if (!e.repeat) callback('gearB'); return; }
    if (e.code === 'KeyG') { e.preventDefault(); if (!e.repeat) callback('toggleGuide'); return; }
    if (currentLayout === 'arrows' && e.code === 'KeyR') { e.preventDefault(); if (!e.repeat) callback('gearR'); return; }
    if (currentLayout === 'wasd' && e.code === 'KeyX') { e.preventDefault(); if (!e.repeat) callback('gearR'); return; }

    // Extra ergonomic signal shortcuts in arrows mode (Z/C/X for left/cancel/right if user prefers)
    if (currentLayout === 'arrows' && currentSeat === 'right') {
      if (e.code === 'KeyZ') { e.preventDefault(); if (!e.repeat) callback('leftSignal'); return; }
      if (e.code === 'KeyC') { e.preventDefault(); if (!e.repeat) callback('cancel'); return; }
      if (e.code === 'KeyX') { e.preventDefault(); if (!e.repeat) callback('rightSignal'); return; }
    }

    const key = Object.keys(binds).find(k => binds[k] === e.code);
    if (key || e.code === 'Escape') {
      e.preventDefault();
      if (!e.repeat) callback(key || 'pause');
      if (enabled) held.add(e.code);
    }
  });
  window.addEventListener('keyup', e => held.delete(e.code));

  function connectedPads() {
    try { return Array.from(navigator.getGamepads?.() || []).filter(Boolean); } catch { return []; }
  }
  function pad() {
    const preference = $('padChoice').value;
    return connectedPads().find(p => padIndex !== null ? p.index === padIndex : preference === '' || p.index === Number(preference));
  }
  function refreshPads() {
    const select = $('padChoice'), previous = select.value;
    select.replaceChildren(new Option('自動選擇', ''));
    for (const p of connectedPads()) select.add(new Option(p.id || '控制器 ' + p.index, String(p.index)));
    if (Array.from(select.options).some(o => o.value === previous)) select.value = previous;
  }
  window.addEventListener('gamepadconnected', refreshPads);
  window.addEventListener('gamepaddisconnected', refreshPads);
  $('calibration').addEventListener('toggle', refreshPads);

  function raw(p, id) { const i = Number(id.slice(1)); return id[0] === 'a' ? p.axes[i] : p.buttons[i]?.value; }
  for (const key of ['steer', 'gas', 'brake']) {
    const row = document.createElement('div'), sel = document.createElement('select');
    row.className = 'cal';
    row.append(key === 'steer' ? '方向' : labels[key], sel);
    sel.setAttribute('aria-label', key + ' 通道');
    for (const [prefix, name, count] of [['a', '軸', 16], ['b', '鍵', 32]]) {
      for (let i = 0; i < count; i++) sel.add(new Option(name + ' ' + i, prefix + i));
    }
    sel.value = calibration[key].id;
    sel.onchange = () => { calibration[key] = { id: sel.value, low: key === 'steer' ? -1 : 0, high: 1 }; save('jp-pedals', calibration); };
    const points = key === 'steer' ? [['low', '最左'], ['center', '置中'], ['high', '最右']] : [['low', '放開'], ['high', '踩滿']];
    for (const [field, title] of points) {
      const b = document.createElement('button');
      b.textContent = title;
      b.onclick = () => {
        const p = pad(), value = p && raw(p, sel.value);
        if (!Number.isFinite(value)) { $('padState').textContent = '找不到此裝置通道'; return; }
        calibration[key][field] = value;
        save('jp-pedals', calibration);
        $('padState').textContent = title + '讀值 ' + value.toFixed(2);
      };
      row.append(b);
    }
    $('channels').append(row);
  }

  function analog(p, key) {
    const c = calibration[key], v = raw(p, c.id);
    if (!Number.isFinite(v) || Math.abs(c.high - c.low) < 0.01) return null;
    const dead = Number($('dead').value);
    if (key === 'steer') {
      const center = c.center ?? (c.low + c.high) / 2;
      if (center <= Math.min(c.low, c.high) + 0.005 || center >= Math.max(c.low, c.high) - 0.005) return null;
      const towardRight = (v - center) * (c.high - center) > 0;
      const t = (v - center) / ((towardRight ? c.high : c.low) - center);
      return (towardRight ? 1 : -1) * Math.max(0, (Math.min(1, t) - dead) / (1 - dead));
    }
    const t = Math.max(0, Math.min(1, (v - c.low) / (c.high - c.low)));
    return Math.max(0, (t - dead) / (1 - dead));
  }

  function sample(device) {
    if (device === 'keyboard') {
      return {
        gas: +held.has(binds.gas),
        brake: +held.has(binds.brake),
        steer: +held.has(binds.right) - +held.has(binds.left)
      };
    }
    const p = pad();
    if (!p) return null;
    const value = { gas: analog(p, 'gas'), brake: analog(p, 'brake'), steer: analog(p, 'steer') };
    if (Object.values(value).includes(null)) return null;
    return value;
  }

  function peekDirection() {
    if (!enabled) return 0;
    const l = held.has(binds.peekLeft) ? -1 : 0;
    const r = held.has(binds.peekRight) ? 1 : 0;
    return l + r;
  }

  return {
    sample, binds, keyName, peekDirection,
    setSeat(seat) { currentSeat = seat === 'left' ? 'left' : 'right'; applyLayout(); },
    setLayout(layout) { currentLayout = layouts[layout] ? layout : 'arrows'; applyLayout(); },
    getLayout() { return currentLayout; },
    activate(fn) {
      if (capture) { capture = ''; bindings(); }
      enabled = true; callback = fn; padIndex = pad()?.index ?? null; held.clear();
    },
    clear() { enabled = false; padIndex = null; held.clear(); },
    usesPad(index) { return padIndex === index; }
  };
})();

export { controls };
