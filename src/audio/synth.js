// Offline Web Audio synthesizer for realistic Japanese winter RHD immersion:
// CVT engine hum, snow/tire road noise, ABS/skid pulse, turn signal relay,
// wiper swish, shoulder/snowbank rumble, and Fumikiri (踏切) crossing bells.
const simAudio = (() => {
  let ctx = null, muted = false, active = false;
  let masterGain = null;
  let engineOsc = null, engineOsc2 = null, engineFilter = null, engineGain = null;
  let roadGain = null, roadFilter = null;
  let skidGain = null, skidFilter = null;
  let lastSignalTick = -1, lastRailTick = -1, lastWiperTick = -1, lastRubTime = 0;

  function ensure() {
    if (ctx) return ctx;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.75;
      masterGain.connect(ctx.destination);

      // CVT engine oscillator pair through warm low-pass filter
      engineOsc = ctx.createOscillator();
      engineOsc2 = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc2.type = 'triangle';
      engineOsc.frequency.value = 58;
      engineOsc2.frequency.value = 116;
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 210;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(masterGain);
      engineOsc.start();
      engineOsc2.start();

      // Shared white-noise buffer for tire/snow crunch & ABS skid sound
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

      const roadSrc = ctx.createBufferSource();
      roadSrc.buffer = buf;
      roadSrc.loop = true;
      roadFilter = ctx.createBiquadFilter();
      roadFilter.type = 'bandpass';
      roadFilter.frequency.value = 420;
      roadFilter.Q.value = 0.8;
      roadGain = ctx.createGain();
      roadGain.gain.value = 0;
      roadSrc.connect(roadFilter);
      roadFilter.connect(roadGain);
      roadGain.connect(masterGain);
      roadSrc.start();

      const skidSrc = ctx.createBufferSource();
      skidSrc.buffer = buf;
      skidSrc.loop = true;
      skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 1150;
      skidFilter.Q.value = 3.2;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(masterGain);
      skidSrc.start();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function beep(freq, dur, vol = 0.04, type = 'sine') {
    if (muted || !ctx) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    o.connect(g);
    g.connect(masterGain);
    o.start(now);
    o.stop(now + dur + 0.01);
  }

  function start() {
    const c = ensure();
    if (!c) return;
    active = true;
    lastSignalTick = -1;
    lastRailTick = -1;
    lastWiperTick = -1;
    c.resume().catch(() => {});
  }

  function stop() {
    active = false;
    if (!ctx) return;
    const now = ctx.currentTime;
    engineGain.gain.setTargetAtTime(0, now, 0.05);
    roadGain.gain.setTargetAtTime(0, now, 0.05);
    skidGain.gain.setTargetAtTime(0, now, 0.05);
  }

  function setMuted(flag) {
    muted = Boolean(flag);
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.75, ctx.currentTime, 0.03);
    }
  }

  function isMuted() { return muted; }

  function coachChime() {
    if (muted || !ctx) return;
    beep(660, 0.11, 0.035, 'triangle');
    setTimeout(() => beep(520, 0.14, 0.035, 'triangle'), 95);
  }

  function update(state, cfg) {
    if (!active || !ctx || muted) return;
    const now = ctx.currentTime;
    const speed = Math.abs(state.v || 0);
    const kmh = speed * 3.6;

    // 1. CVT engine pitch & volume (higher RPM in B engine-braking gear)
    const bBoost = state.gear === 'B' && speed > 1 ? 26 + kmh * 0.7 : 0;
    const rpmHz = 46 + kmh * 1.45 + (state.gas || 0) * 34 + bBoost;
    engineOsc.frequency.setTargetAtTime(rpmHz, now, 0.06);
    engineOsc2.frequency.setTargetAtTime(rpmHz * 1.98, now, 0.06);
    engineFilter.frequency.setTargetAtTime(170 + (state.gas || 0) * 260 + kmh * 4, now, 0.06);
    engineGain.gain.setTargetAtTime(0.022 + (state.gas || 0) * 0.032 + (bBoost > 0 ? 0.015 : 0), now, 0.06);

    // 2. Surface-dependent tire / snow crunch noise
    const snowy = ['snow', 'ice'].includes(cfg.surface) || state.onBlackIce;
    const roadFreq = state.onBlackIce ? 880 : cfg.surface === 'snow' ? 680 : cfg.surface === 'wet' ? 920 : 340;
    roadFilter.frequency.setTargetAtTime(roadFreq + kmh * 6, now, 0.08);
    const roadVol = Math.min(0.09, speed * (snowy ? 0.0052 : 0.0032));
    roadGain.gain.setTargetAtTime(roadVol, now, 0.08);

    // 3. ABS pulse & tire slip warning sound
    const slipping = (state.absActive || (state.slipAngle || 0) > 0.12) && speed > 2;
    const absPulse = state.absActive ? (Math.floor(state.time * 14) % 2 ? 1 : 0.25) : 1;
    skidFilter.frequency.setTargetAtTime(state.absActive ? 220 : 1280, now, 0.04);
    skidGain.gain.setTargetAtTime(slipping ? 0.065 * absPulse : 0, now, 0.03);

    // 4. Turn signal classic relay click
    const sigTick = Math.floor((state.time || 0) * 2);
    if (state.signal && sigTick !== lastSignalTick) {
      lastSignalTick = sigTick;
      beep(sigTick % 2 ? 560 : 790, 0.032, 0.028, 'square');
    }

    // 5. Wiper rubber swish
    const period = [0, 4, 1.5, 0.76][state.wiper || 0];
    if (period) {
      const wTick = Math.floor((state.time || 0) / period);
      if (wTick !== lastWiperTick) {
        lastWiperTick = wTick;
        beep(190, 0.14, 0.012, 'sine');
      }
    }

    // 6. Shoulder / snowbank soft rumble warning when drifting too far left
    if (state.shoulderRub && speed > 1.5 && (state.time - lastRubTime) > 0.22) {
      lastRubTime = state.time;
      beep(82, 0.11, 0.045, 'sawtooth');
    }

    // 7. Authentic Japanese Fumikiri (踏切) crossing bell 「カンカンカン」
    const route = routes[cfg.route];
    const rail = route?.events?.find(e => e.type === 'rail');
    if (rail && Math.abs((state.s || 0) - rail.s) < 65 && signalAspect(state, cfg, rail) === 'red') {
      const rTick = Math.floor((state.time || 0) * 2.4);
      if (rTick !== lastRailTick) {
        lastRailTick = rTick;
        const distFactor = Math.max(0.15, 1 - Math.abs((state.s || 0) - rail.s) / 65);
        beep(700, 0.22, 0.045 * distFactor, 'triangle');
        beep(1045, 0.16, 0.022 * distFactor, 'sine');
      }
    }
  }

  return { start, stop, update, setMuted, isMuted, coachChime };
})();

export { simAudio };
