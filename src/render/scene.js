import * as THREE from 'three';
import asphaltUrl from '../assets/textures/asphalt-01.png';
import { routes, pointAt, sectionAt, signalAspect, scenarioActors } from '../core/simulation.js';

// True 3D Three.js / WebGL Japanese winter world paired with the refined Yaris
// first-person cockpit interior, rounded-bezel live 3D mirrors, and unified windshield wipers.
// World mapping: simulation (x=right, z=forward, y=up, heading CW from +z)
// -> Three.js right-handed (X=simX, Y=simY, Z=-simZ, rotation.y = -simHeading).
const drawScene = (() => {
  const ROAD_HALF = 3.7;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const random = id => {
    const n = Math.sin(id * 78.233 + 41.37) * 43758.5453;
    return n - Math.floor(n);
  };
  const toThree = (x, z, y = 0) => [x, y, -z];
  function localSim(origin, lateral, forward, y = 0) {
    const sn = Math.sin(origin.heading), cs = Math.cos(origin.heading);
    return [origin.x + cs * lateral + sn * forward, origin.z - sn * lateral + cs * forward, y];
  }

  let renderer = null, glCanvas = null, glFailed = false;
  let mainCamera = null, mirrorCameras = null, mirrorBuffers = null;
  const worldCache = new Map();
  const signTexCache = new Map();
  const roadTexCache = new Map();
  let asphaltLuma = null;

  const asphaltImage = typeof Image !== 'undefined' ? new Image() : null;
  if (asphaltImage) asphaltImage.onload = () => {
    const source = document.createElement('canvas');
    source.width = 256;
    source.height = 256;
    const context = source.getContext('2d', { willReadFrequently: true });
    context.drawImage(asphaltImage, 0, 0);
    const rgba = context.getImageData(0, 0, 256, 256).data;
    asphaltLuma = new Uint8Array(256 * 256);
    for (let i = 0; i < asphaltLuma.length; i++) asphaltLuma[i] = rgba[i * 4];
    for (const [key, texture] of roadTexCache) {
      const [surface, noCenterLine, divided, isYellowCenter] = key.split('|');
      paintRoadTexture(texture.image, surface, noCenterLine === '1', divided === '1', isYellowCenter === '1');
      texture.needsUpdate = true;
    }
  };
  if (asphaltImage) asphaltImage.src = asphaltUrl;

  function makeBuffer(w, h) {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    return { canvas: cv, ctx: cv.getContext('2d'), w, h };
  }

  function initRenderer(w, h) {
    if (glFailed) return null;
    if (!renderer) {
      try {
        glCanvas = document.createElement('canvas');
        glCanvas.width = w;
        glCanvas.height = h;
        renderer = new THREE.WebGLRenderer({
          canvas: glCanvas,
          antialias: true,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true
        });
        renderer.setPixelRatio(1);
        renderer.setSize(w, h, false);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.06;
        mainCamera = new THREE.PerspectiveCamera(48, w / h, 0.12, 280);
        mirrorCameras = {
          center: new THREE.PerspectiveCamera(24, 176 / 40, 0.25, 115),
          left: new THREE.PerspectiveCamera(34, 82 / 46, 0.25, 95),
          right: new THREE.PerspectiveCamera(34, 82 / 48, 0.25, 95)
        };
        mirrorBuffers = {
          center: makeBuffer(264, 60),
          left: makeBuffer(132, 74),
          right: makeBuffer(132, 78)
        };
      } catch {
        glFailed = true;
        return null;
      }
    }
    if (glCanvas.width !== w || glCanvas.height !== h) {
      renderer.setSize(w, h, false);
    }
    return renderer;
  }

  // Decode bundled photographic asphalt luminance (Poly Haven Asphalt 01, CC0)
  // and blend with road surface conditions (dry, wet, snow w/ ruts, ice).
  function paintRoadTexture(cv, surface, noCenterLine, divided, isYellowCenter) {
    cv.width = 512;
    cv.height = 512;
    const c = cv.getContext('2d');
    const baseColors = {
      dry: [82, 86, 90],
      wet: [54, 63, 70],
      snow: [218, 226, 232],
      ice: [148, 174, 192]
    };
    const [br, bg, bb] = baseColors[surface] || baseColors.dry;
    c.fillStyle = `rgb(${br},${bg},${bb})`;
    c.fillRect(0, 0, 512, 512);

    if (asphaltLuma) {
      const img = c.getImageData(0, 0, 512, 512);
      const d = img.data;
      const strength = surface === 'dry' ? 1.0 : surface === 'wet' ? 0.72 : surface === 'ice' ? 0.36 : 0.24;
      for (let y = 0; y < 512; y++) {
        const v = y < 256 ? y : 511 - y;
        for (let x = 0; x < 512; x++) {
          const u = x < 256 ? x : 511 - x;
          const m = asphaltLuma[v * 256 + u];
          const s2 = asphaltLuma[((u + 79) % 256) * 256 + ((v + 131) % 256)];
          const dev = (0.8 * (m - 81) + 0.2 * (s2 - 81)) * strength * 1.15;
          const i = 4 * (y * 512 + x);
          d[i] = clamp(d[i] + dev, 0, 255);
          d[i + 1] = clamp(d[i + 1] + dev, 0, 255);
          d[i + 2] = clamp(d[i + 2] + dev, 0, 255);
        }
      }
      c.putImageData(img, 0, 0);
    }

    // Tire wear tracks (dry/wet) or compacted winter wheel ruts (わだち)
    for (const lane of [-1.75, 1.75]) {
      for (const wheel of [-0.68, 0.68]) {
        const px = ((lane + wheel + ROAD_HALF) / (ROAD_HALF * 2)) * 512;
        if (surface === 'snow' || surface === 'ice') {
          const grad = c.createLinearGradient(px - 24, 0, px + 24, 0);
          grad.addColorStop(0, 'rgba(95,112,126,0)');
          grad.addColorStop(0.5, surface === 'snow' ? 'rgba(96,112,126,0.72)' : 'rgba(62,88,108,0.62)');
          grad.addColorStop(1, 'rgba(95,112,126,0)');
          c.fillStyle = grad;
          c.fillRect(px - 24, 0, 48, 512);
        } else {
          const grad = c.createLinearGradient(px - 18, 0, px + 18, 0);
          grad.addColorStop(0, 'rgba(30,34,38,0)');
          grad.addColorStop(0.5, 'rgba(30,34,38,0.22)');
          grad.addColorStop(1, 'rgba(30,34,38,0)');
          c.fillStyle = grad;
          c.fillRect(px - 18, 0, 36, 512);
        }
      }
    }

    // Snow shoulder accumulation along road edges
    if (surface === 'snow' || surface === 'ice') {
      for (const side of [0, 512]) {
        const g = c.createLinearGradient(side, 0, side === 0 ? 58 : 454, 0);
        g.addColorStop(0, 'rgba(242,247,250,0.92)');
        g.addColorStop(1, 'rgba(242,247,250,0)');
        c.fillStyle = g;
        c.fillRect(side === 0 ? 0 : 454, 0, 58, 512);
      }
    }

    // Road edge lines
    const paintAlpha = surface === 'snow' ? 0.44 : surface === 'ice' ? 0.65 : 0.94;
    c.fillStyle = `rgba(248,246,232,${paintAlpha})`;
    c.fillRect(8, 0, 8, 512);
    c.fillRect(496, 0, 8, 512);

    // Center line
    if (!noCenterLine) {
      if (isYellowCenter) {
        c.fillStyle = `rgba(242,182,42,${surface === 'snow' ? 0.55 : 0.95})`;
        c.fillRect(251, 0, 10, 512);
      } else {
        c.fillStyle = `rgba(248,246,232,${surface === 'snow' ? 0.50 : 0.94})`;
        c.fillRect(251, 32, 10, 224);
      }
    }

    return cv;
  }

  function getRoadTexture(surface, noCenterLine, divided, isYellowCenter) {
    const key = [surface, noCenterLine ? 1 : 0, divided ? 1 : 0, isYellowCenter ? 1 : 0].join('|');
    if (roadTexCache.has(key)) return roadTexCache.get(key);
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 512;
    paintRoadTexture(cv, surface, noCenterLine, divided, isYellowCenter);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    roadTexCache.set(key, tex);
    return tex;
  }

  function makeCanvasTex(w, h, drawFn, cacheKey = null) {
    if (cacheKey && signTexCache.has(cacheKey)) return signTexCache.get(cacheKey);
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    drawFn(cv.getContext('2d'), w, h);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    if (cacheKey) signTexCache.set(cacheKey, tex);
    return tex;
  }

  function getYabaneTex() {
    return makeCanvasTex(256, 128, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.save();
      c.beginPath();
      c.moveTo(w * 0.5, h * 0.94);
      c.lineTo(w * 0.95, h * 0.14);
      c.lineTo(w * 0.72, h * 0.14);
      c.lineTo(w * 0.5, h * 0.55);
      c.lineTo(w * 0.28, h * 0.14);
      c.lineTo(w * 0.05, h * 0.14);
      c.closePath();
      c.clip();
      for (let i = 0; i < 8; i++) {
        c.fillStyle = i % 2 === 0 ? '#d92929' : '#f7f9fa';
        c.fillRect(0, i * (h / 8), w, h / 8 + 1);
      }
      c.restore();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(w * 0.5, h * 0.94);
      c.lineTo(w * 0.95, h * 0.14);
      c.lineTo(w * 0.72, h * 0.14);
      c.lineTo(w * 0.5, h * 0.55);
      c.lineTo(w * 0.28, h * 0.14);
      c.lineTo(w * 0.05, h * 0.14);
      c.closePath();
      c.stroke();
    }, 'yabane');
  }

  function getRoadMarkingTex(kind) {
    return makeCanvasTex(256, 512, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      if (kind === 'tomare') {
        c.fillStyle = 'rgba(248,247,238,0.88)';
        c.font = '900 112px "Hiragino Sans","Noto Sans JP",sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('止', w / 2, 110);
        c.fillText('ま', w / 2, 256);
        c.fillText('れ', w / 2, 404);
      } else if (kind === 'diamond') {
        c.strokeStyle = 'rgba(248,247,238,0.86)';
        c.lineWidth = 22;
        c.beginPath();
        c.moveTo(w / 2, 28);
        c.lineTo(w - 42, h / 2);
        c.lineTo(w / 2, h - 28);
        c.lineTo(42, h / 2);
        c.closePath();
        c.stroke();
      }
    }, 'mark_' + kind);
  }

  function getSignTexture(type, label, extra = '') {
    const key = type + '|' + label + '|' + extra;
    return makeCanvasTex(256, 256, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      if (type === 'stop') {
        c.fillStyle = '#f6f3ea';
        c.beginPath(); c.moveTo(14, 34); c.lineTo(242, 34); c.lineTo(128, 236); c.closePath(); c.fill();
        c.fillStyle = '#c82828';
        c.beginPath(); c.moveTo(28, 44); c.lineTo(228, 44); c.lineTo(128, 220); c.closePath(); c.fill();
        c.fillStyle = '#ffffff';
        c.font = '900 44px "Hiragino Sans",sans-serif';
        c.fillText('止まれ', 128, 92);
        c.font = '800 24px system-ui,sans-serif';
        c.fillText('STOP', 128, 138);
      } else if (type === 'speed') {
        c.fillStyle = '#f8f8f2';
        c.beginPath(); c.arc(128, 128, 114, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#d12c2c';
        c.lineWidth = 24;
        c.beginPath(); c.arc(128, 128, 96, 0, Math.PI * 2); c.stroke();
        c.fillStyle = '#182b49';
        c.font = '900 94px system-ui,sans-serif';
        c.fillText(String(extra || label), 128, 136);
      } else if (type === 'crosswalk') {
        c.fillStyle = '#ffffff';
        c.beginPath(); c.moveTo(128, 18); c.lineTo(240, 228); c.lineTo(16, 228); c.closePath(); c.fill();
        c.fillStyle = '#1e63a8';
        c.beginPath(); c.moveTo(128, 36); c.lineTo(222, 216); c.lineTo(34, 216); c.closePath(); c.fill();
        c.strokeStyle = '#ffffff'; c.fillStyle = '#ffffff'; c.lineWidth = 12; c.lineCap = 'round';
        c.beginPath(); c.arc(128, 102, 14, 0, Math.PI * 2); c.fill();
        c.beginPath();
        c.moveTo(128, 116); c.lineTo(126, 158);
        c.moveTo(100, 140); c.lineTo(128, 126); c.lineTo(154, 144);
        c.moveTo(126, 158); c.lineTo(104, 198);
        c.moveTo(126, 158); c.lineTo(152, 198);
        c.stroke();
      } else if (type === 'chains') {
        c.fillStyle = '#1f5e9c';
        c.fillRect(16, 48, 224, 160);
        c.strokeStyle = '#ffffff'; c.lineWidth = 8; c.strokeRect(24, 56, 208, 144);
        c.fillStyle = '#ffffff';
        c.font = '900 38px "Hiragino Sans",sans-serif';
        c.fillText('チェーン規制', 128, 108);
        c.font = '700 22px system-ui,sans-serif';
        c.fillText('TIRE CHAINS', 128, 158);
      } else if (type === 'closure') {
        c.fillStyle = '#b92626';
        c.fillRect(14, 56, 228, 144);
        c.strokeStyle = '#ffffff'; c.lineWidth = 8; c.strokeRect(22, 64, 212, 128);
        c.fillStyle = '#ffffff';
        c.font = '900 50px "Hiragino Sans",sans-serif';
        c.fillText('通行止', 128, 116);
        c.font = '700 22px system-ui,sans-serif';
        c.fillText('ROAD CLOSED', 128, 164);
      } else if (type === 'turn') {
        c.fillStyle = '#1e5b8c';
        c.fillRect(14, 62, 228, 132);
        c.strokeStyle = '#ffffff'; c.lineWidth = 8; c.strokeRect(22, 70, 212, 116);
        c.fillStyle = '#ffffff';
        c.font = '900 84px system-ui,sans-serif';
        c.fillText(extra === 'left' ? '↰' : '↱', 128, 130);
      } else {
        const bg = type === 'curve' ? '#e8a825' : type === 'finish' ? '#1f644b' : '#255a78';
        c.fillStyle = bg;
        c.fillRect(14, 62, 228, 132);
        c.strokeStyle = type === 'curve' ? '#202428' : '#ffffff';
        c.lineWidth = 8;
        c.strokeRect(22, 70, 212, 116);
        c.fillStyle = type === 'curve' ? '#1a1e22' : '#ffffff';
        const shortText = { curve: 'カーブ注意', merge: '合流注意', exit: '出口 EXIT', finish: '停止位置' }[type] || label.slice(0, 6);
        c.font = '900 38px "Hiragino Sans",sans-serif';
        c.fillText(shortText, 128, 128, 196);
      }
    }, key);
  }

  function makeRibbon(pointsLeft, pointsRight, material, uRepeatPerMeter = 0.14) {
    const n = pointsLeft.length;
    const positions = new Float32Array(n * 2 * 3);
    const uvs = new Float32Array(n * 2 * 2);
    const indices = [];
    let vDist = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        const dx = (pointsLeft[i][0] + pointsRight[i][0]) * 0.5 - (pointsLeft[i - 1][0] + pointsRight[i - 1][0]) * 0.5;
        const dz = (pointsLeft[i][2] + pointsRight[i][2]) * 0.5 - (pointsLeft[i - 1][2] + pointsRight[i - 1][2]) * 0.5;
        vDist += Math.hypot(dx, dz);
      }
      positions[i * 6] = pointsLeft[i][0];
      positions[i * 6 + 1] = pointsLeft[i][1];
      positions[i * 6 + 2] = pointsLeft[i][2];
      positions[i * 6 + 3] = pointsRight[i][0];
      positions[i * 6 + 4] = pointsRight[i][1];
      positions[i * 6 + 5] = pointsRight[i][2];
      uvs[i * 4] = 0; uvs[i * 4 + 1] = vDist * uRepeatPerMeter;
      uvs[i * 4 + 2] = 1; uvs[i * 4 + 3] = vDist * uRepeatPerMeter;
      if (i < n - 1) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, material);
  }

  function buildWorld3D(cfg) {
    const route = routes[cfg.route] || routes.city;
    const scene = new THREE.Scene();
    const snowy = ['snow', 'ice'].includes(cfg.surface) || cfg.route === 'winterCity' || cfg.route === 'winter';
    const isCity = ['city', 'cityExam', 'winterCity', 'braking', 'basic'].includes(cfg.route);
    const hasYabane = (route.hazards || []).some(h => h.type === 'yabane') || (snowy && !isCity);

    function elevation(distance) {
      let y = 0;
      for (let i = 0; i < route.sections.length; i++) {
        const part = route.sections[i], end = route.sections[i + 1]?.start ?? route.length;
        if (distance <= part.start) break;
        y += (Math.min(distance, end) - part.start) * part.grade;
      }
      return y;
    }
    function at(s) {
      const clamped = clamp(s, 0, route.length);
      const p = pointAt(clamped, cfg);
      const extra = s - clamped;
      return {
        x: p.x + Math.sin(p.heading) * extra,
        z: p.z + Math.cos(p.heading) * extra,
        heading: p.heading,
        y: elevation(clamped)
      };
    }

    // Three.js r155+ uses physically correct lighting; legacy ambient-style intensities need π scaling.
    const hemiLight = new THREE.HemisphereLight(0xdce8f4, snowy ? 0xc8d4de : 0x5c6858, Math.PI * 0.9);
    scene.add(hemiLight);
    const sunLight = new THREE.DirectionalLight(0xfff5e0, Math.PI * 0.95);
    sunLight.position.set(45, 70, -35);
    scene.add(sunLight);
    const ambientLight = new THREE.AmbientLight(0x8899aa, Math.PI * 0.35);
    scene.add(ambientLight);

    const groundMat = new THREE.MeshLambertMaterial({ color: snowy ? 0xdde5ec : 0x8da07c });
    const bigGround = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), groundMat);
    bigGround.rotation.x = -Math.PI / 2;
    bigGround.position.set(0, -0.32, -route.length * 0.4);
    scene.add(bigGround);

    const mtnMat = new THREE.MeshLambertMaterial({ color: snowy ? 0xb4c2cc : 0x7e958a });
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2;
      const dist = 210 + random(i * 11) * 70;
      const h = 28 + random(i * 17 + 3) * 46;
      const r = 45 + random(i * 23) * 40;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), mtnMat);
      cone.position.set(Math.sin(ang) * dist, h * 0.42 - 4, -route.length * 0.35 - Math.cos(ang) * dist);
      scene.add(cone);
    }

    const upper = route.length + 45;
    const stepS = 2;
    let segStart = -60;
    function sectionStyle(s) {
      const sec = sectionAt(clamp(s, 0, route.length), cfg, 0);
      const noCenter = sec.source.startsWith('無中央線');
      const yellowCenter = !noCenter && (sec.grade !== 0 || cfg.route === 'mountain' || cfg.route === 'winter');
      return { noCenter, divided: Boolean(sec.divided), yellowCenter };
    }
    function buildRoadRun(s0, s1, style) {
      const ptsL = [], ptsR = [], curbLL = [], curbLR = [], curbRL = [], curbRR = [];
      for (let s = s0; s <= s1 + 0.01; s += stepS) {
        const ss = Math.min(s, s1);
        const p = at(ss);
        const l = localSim(p, -ROAD_HALF, 0, p.y);
        const r = localSim(p, ROAD_HALF, 0, p.y);
        ptsL.push(toThree(l[0], l[1], l[2]));
        ptsR.push(toThree(r[0], r[1], r[2]));
        const cl0 = localSim(p, -ROAD_HALF - 0.18, 0, p.y + 0.08);
        const cl1 = localSim(p, -ROAD_HALF, 0, p.y + 0.08);
        const cr0 = localSim(p, ROAD_HALF, 0, p.y + 0.08);
        const cr1 = localSim(p, ROAD_HALF + 0.18, 0, p.y + 0.08);
        curbLL.push(toThree(cl0[0], cl0[1], cl0[2]));
        curbLR.push(toThree(cl1[0], cl1[1], cl1[2]));
        curbRL.push(toThree(cr0[0], cr0[1], cr0[2]));
        curbRR.push(toThree(cr1[0], cr1[1], cr1[2]));
      }
      const roadTex = getRoadTexture(cfg.surface, style.noCenter, style.divided, style.yellowCenter);
      const roadMat = new THREE.MeshStandardMaterial({
        map: roadTex,
        roughness: cfg.surface === 'ice' ? 0.18 : cfg.surface === 'wet' ? 0.28 : cfg.surface === 'snow' ? 0.72 : 0.88,
        metalness: cfg.surface === 'ice' ? 0.15 : 0.04
      });
      scene.add(makeRibbon(ptsL, ptsR, roadMat, 0.14));

      const curbMat = new THREE.MeshLambertMaterial({ color: snowy ? 0xd2dce2 : 0xcbc5b6 });
      scene.add(makeRibbon(curbLL, curbLR, curbMat, 0.2));
      scene.add(makeRibbon(curbRL, curbRR, curbMat, 0.2));

      if (style.divided) {
        const divL = [], divR = [], oppL = [], oppR = [];
        for (let s = s0; s <= s1 + 0.01; s += stepS) {
          const ss = Math.min(s, s1);
          const p = at(ss);
          const d0 = localSim(p, 3.8, 0, p.y + 0.55);
          const d1 = localSim(p, 4.8, 0, p.y + 0.55);
          const o0 = localSim(p, 4.9, 0, p.y);
          const o1 = localSim(p, 12.3, 0, p.y);
          divL.push(toThree(d0[0], d0[1], d0[2])); divR.push(toThree(d1[0], d1[1], d1[2]));
          oppL.push(toThree(o0[0], o0[1], o0[2])); oppR.push(toThree(o1[0], o1[1], o1[2]));
        }
        scene.add(makeRibbon(divL, divR, new THREE.MeshLambertMaterial({ color: 0xb7bec2 }), 0.2));
        scene.add(makeRibbon(oppL, oppR, roadMat, 0.14));
      }
    }
    let curStyle = sectionStyle(segStart);
    for (let s = segStart + stepS; s <= upper; s += stepS) {
      const nextStyle = sectionStyle(s);
      if (nextStyle.noCenter !== curStyle.noCenter || nextStyle.divided !== curStyle.divided || nextStyle.yellowCenter !== curStyle.yellowCenter || s >= upper - stepS) {
        buildRoadRun(segStart, s, curStyle);
        segStart = s;
        curStyle = nextStyle;
      }
    }

    if (cfg.route === 'city' || cfg.route === 'cityExam') {
      const bay = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 24), new THREE.MeshStandardMaterial({ color: snowy ? 0xd0dade : 0x52565a, roughness: 0.85 }));
      bay.rotation.x = -Math.PI / 2;
      bay.position.set(-5.3, 0.008, -7);
      scene.add(bay);
      const edgeLine = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 24), new THREE.MeshBasicMaterial({ color: 0xf4f2e6 }));
      edgeLine.rotation.x = -Math.PI / 2;
      edgeLine.position.set(-6.6, 0.02, -7);
      scene.add(edgeLine);
    }

    // Glossy Black Ice Patches (ブラックアイスバーン)
    const blackIceMat = new THREE.MeshStandardMaterial({
      color: 0x263542, roughness: 0.06, metalness: 0.38, transparent: true, opacity: 0.72
    });
    for (const h of (route.hazards || [])) {
      if (h.type === 'blackIce') {
        const ptsL = [], ptsR = [];
        for (let s = h.start; s <= h.end; s += 2) {
          const p = at(s);
          const l = localSim(p, -3.35, 0, p.y + 0.022);
          const r = localSim(p, 3.35, 0, p.y + 0.022);
          ptsL.push(toThree(l[0], l[1], l[2]));
          ptsR.push(toThree(r[0], r[1], r[2]));
        }
        if (ptsL.length >= 2) scene.add(makeRibbon(ptsL, ptsR, blackIceMat, 0.2));
      }
    }

    // Cross Streets with centerlines + turning guide curves
    const crossRoadTex = getRoadTexture(cfg.surface, false, false, false);
    const crossRoadMat = new THREE.MeshStandardMaterial({
      map: crossRoadTex,
      roughness: cfg.surface === 'ice' ? 0.2 : cfg.surface === 'snow' ? 0.72 : 0.86
    });
    const guideCurveMat = new THREE.MeshBasicMaterial({ color: 0x79e2a8, transparent: true, opacity: 0.72 });
    for (const e of route.events.filter(ev => ev.type === 'turn' && ev.center)) {
      const y = elevation(e.s);
      for (const hdg of [e.entryHeading, e.exitHeading]) {
        if (!Number.isFinite(hdg)) continue;
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2, 52), crossRoadMat);
        plane.rotation.x = -Math.PI / 2;
        plane.rotation.z = -hdg;
        const pos = toThree(e.center.x, e.center.z, y - 0.014);
        plane.position.set(pos[0], pos[1], pos[2]);
        scene.add(plane);
      }
      for (let s = e.s + 1; s < e.end - 1; s += 2.6) {
        const p = at(s);
        const dotPos = localSim(p, -1.75, 0, p.y + 0.032);
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 1.1), guideCurveMat);
        dash.rotation.x = -Math.PI / 2;
        dash.rotation.z = -p.heading;
        const tp = toThree(dotPos[0], dotPos[1], dotPos[2]);
        dash.position.set(tp[0], tp[1], tp[2]);
        scene.add(dash);
      }
    }

    // Snowbanks & Tall Snow Walls (雪壁)
    const snowBankMat = new THREE.MeshLambertMaterial({ color: 0xe6eff6 });
    const snowShadowMat = new THREE.MeshLambertMaterial({ color: 0xb6c8d8 });
    if (snowy) {
      for (let s = -40; s < upper; s += 6) {
        if (route.events.some(e => e.type === 'turn' && Math.abs(e.s - s) < 12)) continue;
        const inWall = (route.hazards || []).some(h => h.type === 'snowWall' && s >= h.start && s <= h.end);
        const p = at(s);
        for (const side of [-1, 1]) {
          if (side === -1 && (cfg.route === 'city' || cfg.route === 'cityExam') && s < 18 && s > -6) continue;
          const wallH = inWall ? 1.55 + random(s * 3 + side) * 0.45 : 0.55 + random(s * 3 + side) * 0.25;
          const bankW = inWall ? 1.7 : 1.15;
          const bank = new THREE.Mesh(new THREE.BoxGeometry(bankW, wallH, 6.2), side < 0 ? snowBankMat : snowShadowMat);
          const pos = localSim(p, side * (ROAD_HALF + bankW * 0.52), 0, p.y + wallH * 0.42);
          const tp = toThree(pos[0], pos[1], pos[2]);
          bank.position.set(tp[0], tp[1], tp[2]);
          bank.rotation.y = -p.heading;
          scene.add(bank);
        }
      }
    }

    // Iconic Japanese Overhead Yabane (矢羽根) Snow Edge Markers
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x9aa4aa, roughness: 0.5, metalness: 0.45 });
    const yabaneMat = new THREE.MeshBasicMaterial({ map: getYabaneTex(), transparent: true, side: THREE.DoubleSide });
    if (hasYabane) {
      for (let s = 12; s < upper; s += 24) {
        if (route.events.some(e => e.type === 'turn' && Math.abs(e.s - s) < 12)) continue;
        const p = at(s);
        const grp = new THREE.Group();
        const basePos = localSim(p, -ROAD_HALF - 0.85, 0, p.y);
        const tp = toThree(basePos[0], basePos[1], basePos[2]);
        grp.position.set(tp[0], tp[1], tp[2]);
        grp.rotation.y = -p.heading;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 4.9, 6), poleMat);
        post.position.set(0, 2.45, 0);
        grp.add(post);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.35, 6), poleMat);
        arm.rotation.z = Math.PI / 2;
        arm.position.set(0.62, 4.7, 0);
        grp.add(arm);
        const arrow = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.46), yabaneMat);
        arrow.position.set(1.05, 4.42, 0.02);
        grp.add(arrow);
        scene.add(grp);
      }
    }

    // Guardrails & Reflector Posts
    const railMat = new THREE.MeshStandardMaterial({ color: 0xd0d6d8, roughness: 0.4, metalness: 0.35 });
    const orangeRefMat = new THREE.MeshBasicMaterial({ color: 0xff8c1a });
    if (!isCity) {
      for (let s = -40; s < upper; s += 12) {
        const p = at(s);
        for (const side of [-1, 1]) {
          if (!['highway', 'expressway'].includes(cfg.route) && side < 0) continue;
          const pos = localSim(p, side * (ROAD_HALF + 0.55), 0, p.y);
          const tp = toThree(pos[0], pos[1], pos[2]);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 12.1), railMat);
          rail.position.set(tp[0], tp[1] + 0.65, tp[2]);
          rail.rotation.y = -p.heading;
          scene.add(rail);
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 0.14), poleMat);
          post.position.set(tp[0], tp[1] + 0.42, tp[2]);
          post.rotation.y = -p.heading;
          scene.add(post);
          const refl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.08), orangeRefMat);
          refl.position.set(tp[0], tp[1] + 0.92, tp[2]);
          refl.rotation.y = -p.heading;
          scene.add(refl);
        }
      }
    }

    // Japanese Houses, Convenience Store, Trees & Utility Poles
    const windowNightMats = [];
    const houseWalls = [0xe6dfd0, 0xd8cdb8, 0xc9c3b6, 0xdce0e2].map(c => new THREE.MeshLambertMaterial({ color: c }));
    const roofMat = new THREE.MeshLambertMaterial({ color: snowy ? 0xeef3f7 : 0x4b5866 });
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x614939 });
    const pineMat = new THREE.MeshLambertMaterial({ color: 0x2f5446 });
    const snowCapMat = new THREE.MeshLambertMaterial({ color: 0xedf3f6 });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x2b3338 });

    function addHouse(p, side, idx) {
      const r = random(idx + cfg.seed);
      const dist = side * (9.2 + r * 2.2);
      const pos = localSim(p, dist, 0, p.y);
      const tp = toThree(pos[0], pos[1], pos[2]);
      const g = new THREE.Group();
      g.position.set(tp[0], tp[1], tp[2]);
      g.rotation.y = -(p.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2));

      const isKonbini = isCity && idx % 11 === 4;
      const w = isKonbini ? 10.5 : 6.2 + r * 2.4;
      const d = isKonbini ? 6.5 : 4.8 + r * 1.6;
      const h = isKonbini ? 3.8 : (r > 0.38 ? 5.6 : 3.5);
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), houseWalls[Math.floor(r * houseWalls.length) % houseWalls.length]);
      body.position.set(0, h / 2, 0);
      g.add(body);

      if (isKonbini) {
        for (const [yy, col] of [[3.55, 0xf27d24], [3.32, 0x1c8a52], [3.12, 0xd93832]]) {
          const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.2, d + 0.14), new THREE.MeshBasicMaterial({ color: col }));
          band.position.set(0, yy, 0);
          g.add(band);
        }
        const shopWinMat = new THREE.MeshBasicMaterial({ color: 0xdff4ff });
        windowNightMats.push(shopWinMat);
        const shopGlass = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.78, 1.9), shopWinMat);
        shopGlass.position.set(0, 1.25, d / 2 + 0.04);
        g.add(shopGlass);
      } else {
        const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) * 0.56, 1.9, 4), roofMat);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(0, h + 0.92, 0);
        g.add(roof);
        const lit = random(idx * 7) > 0.32;
        const winMat = new THREE.MeshBasicMaterial({ color: lit ? 0x627c88 : 0x455863 });
        if (lit) windowNightMats.push(winMat);
        const rows = h > 4.5 ? [1.6, 3.8] : [1.6];
        for (const wy of rows) {
          for (const wx of [-w * 0.26, w * 0.24]) {
            const win = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 1.05), winMat);
            win.position.set(wx, wy, d / 2 + 0.04);
            g.add(win);
          }
        }
        const door = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 2.0), trunkMat);
        door.position.set(0, 1.05, d / 2 + 0.04);
        g.add(door);
      }
      scene.add(g);
    }

    function addTree(p, side, idx) {
      const r = random(idx + 5);
      const dist = side * (8.5 + r * 8.0);
      const pos = localSim(p, dist, 0, p.y);
      const tp = toThree(pos[0], pos[1], pos[2]);
      const g = new THREE.Group();
      g.position.set(tp[0], tp[1], tp[2]);
      const h = 4.6 + r * 4.2;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, h * 0.35, 5), trunkMat);
      trunk.position.y = h * 0.17;
      g.add(trunk);
      for (let tier = 0; tier < 3; tier++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(1.9 - tier * 0.42, h * 0.36, 6), snowy && tier === 2 ? snowCapMat : pineMat);
        cone.position.y = h * (0.38 + tier * 0.22);
        g.add(cone);
      }
      scene.add(g);
    }

    for (let s = -48, i = 0; s < upper; s += 13, i++) {
      if (route.events.some(e => e.type === 'turn' && Math.abs(e.s - s) < 15)) continue;
      for (const side of [-1, 1]) {
        const p = at(s + side * 2);
        if (isCity && i % 4 !== 1) addHouse(p, side, i * 3 + side);
        else addTree(p, side, i * 3 + side);
      }
      if (isCity && i % 2 === 0) {
        const p = at(s);
        const pos = localSim(p, 5.1, 0, p.y);
        const tp = toThree(pos[0], pos[1], pos[2]);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 8.2, 6), poleMat);
        pole.position.set(tp[0], tp[1] + 4.1, tp[2]);
        scene.add(pole);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.12), darkMat);
        bar.position.set(tp[0], tp[1] + 7.5, tp[2]);
        bar.rotation.y = -p.heading;
        scene.add(bar);
      }
    }

    // Events: Road markings, Signs, Signals & Railroad Crossing
    const dynamicLights = [];
    const whiteMarkMat = new THREE.MeshBasicMaterial({ color: 0xf7f5e8, transparent: true, opacity: snowy ? 0.65 : 0.95 });
    const tomareMarkMat = new THREE.MeshBasicMaterial({ map: getRoadMarkingTex('tomare'), transparent: true, opacity: snowy ? 0.55 : 0.9 });
    const diamondMarkMat = new THREE.MeshBasicMaterial({ map: getRoadMarkingTex('diamond'), transparent: true, opacity: snowy ? 0.55 : 0.9 });

    for (const e of route.events) {
      const p = at(e.s);
      if (['stop', 'signal', 'rail', 'finish'].includes(e.type)) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(3.55, 0.45), whiteMarkMat);
        bar.rotation.x = -Math.PI / 2;
        bar.rotation.z = -p.heading;
        const bp = localSim(p, -1.85, 0, p.y + 0.028);
        const tp = toThree(bp[0], bp[1], bp[2]);
        bar.position.set(tp[0], tp[1], tp[2]);
        scene.add(bar);
      }
      if (e.type === 'stop') {
        const mp = at(e.s - 3.6);
        const txt = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 3.4), tomareMarkMat);
        txt.rotation.x = -Math.PI / 2;
        txt.rotation.z = -mp.heading;
        const bp = localSim(mp, -1.75, 0, mp.y + 0.026);
        const tp = toThree(bp[0], bp[1], bp[2]);
        txt.position.set(tp[0], tp[1], tp[2]);
        scene.add(txt);
      }
      if (e.type === 'crosswalk') {
        for (let x = -3.2; x <= 3.2; x += 0.92) {
          const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 2.7), whiteMarkMat);
          stripe.rotation.x = -Math.PI / 2;
          stripe.rotation.z = -p.heading;
          const sp = localSim(p, x, 0, p.y + 0.028);
          const tp = toThree(sp[0], sp[1], sp[2]);
          stripe.position.set(tp[0], tp[1], tp[2]);
          scene.add(stripe);
        }
        for (const back of [11, 20]) {
          if (e.s - back < 4) continue;
          const dp = at(e.s - back);
          const dia = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.6), diamondMarkMat);
          dia.rotation.x = -Math.PI / 2;
          dia.rotation.z = -dp.heading;
          const bp = localSim(dp, -1.75, 0, dp.y + 0.026);
          const tp = toThree(bp[0], bp[1], bp[2]);
          dia.position.set(tp[0], tp[1], tp[2]);
          scene.add(dia);
        }
      }
      if (e.type === 'signal') {
        const grp = new THREE.Group();
        const pos = localSim(p, -ROAD_HALF - 0.5, 0, p.y);
        const tp = toThree(pos[0], pos[1], pos[2]);
        grp.position.set(tp[0], tp[1], tp[2]);
        grp.rotation.y = -p.heading;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 5.4, 8), poleMat);
        post.position.y = 2.7;
        grp.add(post);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 3.2, 6), poleMat);
        arm.rotation.z = Math.PI / 2;
        arm.position.set(1.6, 5.05, 0);
        grp.add(arm);
        const housing = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.56, 0.36), darkMat);
        housing.position.set(2.35, 4.95, 0);
        grp.add(housing);
        const lenses = {};
        for (const [idx, key] of [[0, 'green'], [1, 'amber'], [2, 'red']]) {
          const mat = new THREE.MeshBasicMaterial({ color: 0x343a3c });
          const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.18, 16), mat);
          bulb.position.set(2.35 - 0.52 + idx * 0.52, 4.95, 0.19);
          grp.add(bulb);
          lenses[key] = mat;
        }
        scene.add(grp);
        dynamicLights.push({ kind: 'signal', event: e, lenses });
      } else if (e.type === 'rail') {
        for (const dz of [2.1, 3.2]) {
          const track = new THREE.Mesh(new THREE.BoxGeometry(12, 0.08, 0.12), darkMat);
          const bp = localSim(p, 0, dz, p.y + 0.04);
          const tp = toThree(bp[0], bp[1], bp[2]);
          track.position.set(tp[0], tp[1], tp[2]);
          track.rotation.y = -p.heading;
          scene.add(track);
        }
        const grp = new THREE.Group();
        const pos = localSim(p, -ROAD_HALF - 0.5, 0.6, p.y);
        const tp = toThree(pos[0], pos[1], pos[2]);
        grp.position.set(tp[0], tp[1], tp[2]);
        grp.rotation.y = -p.heading;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 3.6, 6), new THREE.MeshLambertMaterial({ color: 0xe6b422 }));
        post.position.y = 1.8;
        grp.add(post);
        const xMat = new THREE.MeshLambertMaterial({ color: 0xf0be26 });
        for (const ang of [0.65, -0.65]) {
          const b = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.06), xMat);
          b.position.set(0, 3.25, 0.09);
          b.rotation.z = ang;
          grp.add(b);
        }
        const lamps = [];
        for (const dx of [-0.26, 0.26]) {
          const lm = new THREE.MeshBasicMaterial({ color: 0x3b1f1e });
          const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.15, 14), lm);
          bulb.position.set(dx, 2.55, 0.11);
          grp.add(bulb);
          lamps.push(lm);
        }
        const gatePivot = new THREE.Group();
        gatePivot.position.set(0.15, 1.05, 0);
        const gateBar = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.1, 0.08), xMat);
        gateBar.position.set(1.9, 0, 0);
        gatePivot.add(gateBar);
        grp.add(gatePivot);
        scene.add(grp);
        dynamicLights.push({ kind: 'rail', event: e, lamps, gatePivot });
      } else if (['stop', 'chains', 'closure', 'finish', 'crosswalk', 'turn', 'curve', 'merge', 'exit'].includes(e.type)) {
        const loc = e.type === 'closure' && Number.isFinite(e.x) ? { x: e.x, z: e.z, heading: e.heading, y: elevation(e.s) } : at(e.type === 'turn' ? e.s - 5 : e.s);
        const off = e.type === 'closure' && Number.isFinite(e.x) ? 0 : e.type === 'crosswalk' ? ROAD_HALF + 0.55 : e.type === 'turn' ? -ROAD_HALF - 0.9 : -ROAD_HALF - 0.55;
        const h = e.type === 'turn' ? 3.3 : 2.65;
        const grp = new THREE.Group();
        const pos = localSim(loc, off, 0, loc.y);
        const tp = toThree(pos[0], pos[1], pos[2]);
        grp.position.set(tp[0], tp[1], tp[2]);
        grp.rotation.y = -loc.heading;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, h, 6), poleMat);
        post.position.y = h / 2;
        grp.add(post);
        const tex = getSignTexture(e.type, e.label, e.direction || '');
        const board = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.35, side: THREE.DoubleSide }));
        board.position.set(0, h + 0.12, 0.06);
        grp.add(board);
        if (e.type === 'closure') {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.52, 0.25), new THREE.MeshLambertMaterial({ color: 0xe6b422 }));
          bar.position.set(0, 0.88, 0);
          grp.add(bar);
        }
        scene.add(grp);
      }
    }

    for (const sec of route.sections) {
      if (sec.class ? !sec.restrictions : sec.source.startsWith('無中央線') || sec.source === '有中央線的一般道路') continue;
      const loc = at(sec.start + 1);
      const grp = new THREE.Group();
      const pos = localSim(loc, -ROAD_HALF - 0.55, 0, loc.y);
      const tp = toThree(pos[0], pos[1], pos[2]);
      grp.position.set(tp[0], tp[1], tp[2]);
      grp.rotation.y = -loc.heading;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 2.4, 6), poleMat);
      post.position.y = 1.2;
      grp.add(post);
      const limitVal = sec.limit ?? (sec.restrictions?.[0]?.limit || 40);
      const tex = getSignTexture('speed', String(limitVal), String(limitVal));
      const board = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.85), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.3, side: THREE.DoubleSide }));
      board.position.set(0, 2.55, 0.06);
      grp.add(board);
      scene.add(grp);
    }

    // Dynamic pooled traffic actors
    const actorRoot = new THREE.Group();
    const actorPool = new Map();
    scene.add(actorRoot);

    // 3D Volumetric Snow / Blizzard / Rain Particle Field
    const particleCount = 600;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPos[i * 3] = (random(i * 3 + 1) - 0.5) * 44;
      pPos[i * 3 + 1] = random(i * 3 + 2) * 16;
      pPos[i * 3 + 2] = (random(i * 3 + 3) - 0.5) * 48;
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({ color: 0xf4f8fc, size: 0.14, transparent: true, opacity: 0.82 });
    const weatherParticles = new THREE.Points(pGeo, pMat);
    scene.add(weatherParticles);

    // Player Car Headlight Rig (pure light emitters, no blocky interior meshes!)
    const carRig = new THREE.Group();
    scene.add(carRig);
    const headLights = [];
    for (const sx of [-0.58, 0.58]) {
      const spot = new THREE.SpotLight(0xfff6e2, 0, 105, Math.PI * 0.25, 0.55, 1.12);
      spot.position.set(sx, 0.72, -1.95);
      spot.target.position.set(sx * 0.6, 0.0, -28);
      carRig.add(spot);
      carRig.add(spot.target);
      headLights.push(spot);
    }

    return {
      scene, elevation, hemiLight, sunLight, ambientLight, windowNightMats,
      dynamicLights, actorRoot, actorPool, weatherParticles, carRig, headLights,
      mirrorFrame: 0
    };
  }

  function buildActorMesh(a, idx, night) {
    const g = new THREE.Group();
    if (a.kind === 'pedestrian') {
      const coat = new THREE.MeshLambertMaterial({ color: 0x7c533c });
      const pants = new THREE.MeshLambertMaterial({ color: 0x2d3a46 });
      const skin = new THREE.MeshLambertMaterial({ color: 0xe6be98 });
      const hat = new THREE.MeshLambertMaterial({ color: 0x243342 });
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.68, 0.26), coat);
      torso.position.y = 1.12;
      g.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), skin);
      head.position.y = 1.60;
      g.add(head);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.148, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hat);
      cap.position.y = 1.63;
      g.add(cap);
      const legs = [];
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.76, 0.16), pants);
        leg.position.set(side * 0.11, 0.39, 0);
        g.add(leg);
        legs.push(leg);
      }
      g.userData.legs = legs;
    } else if (a.kind === 'train') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.7, 3.2, 13.5), new THREE.MeshLambertMaterial({ color: 0xd0dadf }));
      body.position.y = 1.85;
      g.add(body);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.34, 13.54), new THREE.MeshLambertMaterial({ color: 0x287854 }));
      stripe.position.y = 1.25;
      g.add(stripe);
      const winMat = new THREE.MeshBasicMaterial({ color: night ? 0xffeeb5 : 0x4b6370 });
      for (let z = -5.2; z <= 5.2; z += 2.2) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(2.76, 1.05, 1.45), winMat);
        w.position.set(0, 2.25, z);
        g.add(w);
      }
    } else {
      const palette = [0x4c7494, 0xe8e4d8, 0xb8443c, 0x3b4852];
      const bodyMat = new THREE.MeshStandardMaterial({ color: palette[idx % palette.length], roughness: 0.35, metalness: 0.22 });
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x2a3b44, roughness: 0.15, metalness: 0.4 });
      const lower = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.64, 4.15), bodyMat);
      lower.position.y = 0.62;
      g.add(lower);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 2.25), glassMat);
      cabin.position.set(0, 1.18, 0.15);
      g.add(cabin);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.07, 2.0), bodyMat);
      roof.position.set(0, 1.48, 0.15);
      g.add(roof);
      const wheelMat = new THREE.MeshLambertMaterial({ color: 0x1b2024 });
      for (const sx of [-0.84, 0.84]) {
        for (const sz of [-1.28, 1.28]) {
          const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.30, 0.20, 10), wheelMat);
          wh.rotation.z = Math.PI / 2;
          wh.position.set(sx, 0.30, sz);
          g.add(wh);
        }
      }
      const headMat = new THREE.MeshBasicMaterial({ color: night ? 0xfff8d8 : 0xe4ebd8 });
      const tailMat = new THREE.MeshBasicMaterial({ color: night ? 0xff2c24 : 0xc62d28 });
      for (const sx of [-0.62, 0.62]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.16, 0.08), headMat);
        hl.position.set(sx, 0.66, -2.08);
        g.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), tailMat);
        tl.position.set(sx, 0.68, 2.08);
        g.add(tl);
      }
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.17), new THREE.MeshBasicMaterial({ color: idx % 3 === 1 ? 0xf2d044 : 0xf4f6f0 }));
      plate.position.set(0, 0.44, 2.09);
      g.add(plate);
    }
    return g;
  }

  // 2D helpers for the refined original Yaris cockpit aesthetic & rounded mirrors
  function polygon(c, points, color) {
    c.fillStyle = color;
    c.beginPath();
    points.forEach((v, i) => i ? c.lineTo(v[0], v[1]) : c.moveTo(v[0], v[1]));
    c.closePath();
    c.fill();
  }
  function roundRect(c, x, y, w, h, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  }

  const fixedDrops = Array.from({ length: 540 }, (_, i) => [random(i * 7) * 1000, random(i * 7 + 1) * 356, random(i * 7 + 2), random(i * 7 + 3)]);
  function drawWindshield(c, s, cfg) {
    const wet = cfg.weather !== 'clear', snow = cfg.weather !== 'rain', t = s.time || 0;
    const period = [0, 4, 1.5, 0.76][s.wiper || 0];
    const sweep = period ? Math.min(0.94, period) : 0;
    const phase = period ? (t % period) / sweep : 0;
    const angle = -2.96 + (phase < 1 ? Math.sin(phase * Math.PI) * 1.81 : 0);
    const arms = [[450, 342, 338], [958, 345, 322]];

    // Clip drops & wiper arms strictly to the windshield glass above the cowl/hood!
    c.save();
    c.beginPath();
    c.moveTo(10, 0);
    c.lineTo(990, 0);
    c.lineTo(920, 324);
    c.lineTo(130, 324);
    c.closePath();
    c.clip();

    if (wet) {
      const density = cfg.weather === 'blizzard' ? 520 : snow ? 260 : 220;
      c.save();
      for (let i = 0; i < density; i++) {
        const [x, y, k, v] = fixedDrops[i];
        let age = Infinity;
        if (period) {
          for (const [ox, oy, r] of arms) {
            const dx = x - ox, dy = y - oy, dist = Math.hypot(dx, dy);
            const frac = (Math.atan2(dy, dx) + 2.96) / 1.81;
            if (dist < 35 || dist > r || frac < 0 || frac > 1) continue;
            const a = Math.asin(frac) / Math.PI * sweep;
            for (const cross of [a, sweep - a]) {
              age = Math.min(age, ((t - cross) % period + period) % period);
            }
          }
        }
        const opacity = clamp((age - 0.08 - v * 0.28) * 0.64, 0, snow ? 0.66 : 0.48);
        if (opacity <= 0) continue;
        c.globalAlpha = opacity;
        c.fillStyle = snow ? '#f3f8f4' : '#c7dce0';
        c.beginPath();
        c.ellipse(x, y, 1.1 + k * 1.9, snow ? 1.4 + v * 1.3 : 2 + v * 3, 0.28, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    // Sweeping wiper blades locked inside the unified cockpit transform
    // (exact #202b31 = rgb(32,43,49) blade color; neatly parked along cowl when off!)
    for (const [x, y, r] of arms) {
      const blade = period ? angle : -3.02;
      c.lineCap = 'round';
      c.strokeStyle = '#344149';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(blade) * r * 0.68, y + Math.sin(blade) * r * 0.68);
      c.stroke();
      c.lineWidth = 5;
      c.strokeStyle = '#202b31';
      c.beginPath();
      c.moveTo(x + Math.cos(blade) * r * 0.42, y + Math.sin(blade) * r * 0.42);
      c.lineTo(x + Math.cos(blade) * r, y + Math.sin(blade) * r);
      c.stroke();
    }
    c.restore();
  }

  // Refined original-style Yaris cockpit with smooth gradients, rounded 3D-reflected mirrors,
  // sculpted steering wheel, animated stalks, hood reference creases, and zero-drift wipers!
  function drawCockpit(c, w, h, s, cfg) {
    c.save();
    const sx = w / 1000;
    const sy = h / 440;
    const aspectFixY = sy > sx ? sx / sy : 1;
    const aspectFixX = sx > sy ? sy / sx : 1;
    c.scale(sx, sy);
    const shift = -Math.sin(s.look || 0) * 350;
    const eyeShift = ((cfg.eye || 1.3) - 1.3) * 45;
    const pitchShift = (s.pitch || 0) * 180;
    const leftSeat = cfg.seat === 'left';
    const wheelX = leftSeat ? 355 : 645;

    c.save();
    c.translate(shift, eyeShift + pitchShift);

    // 1. Windshield droplets + wipers (drawn FIRST inside the exact cockpit transform,
    //    so hood, A-pillars & dashboard cleanly occlude the wiper roots and wipers NEVER drift!)
    c.save();
    if (leftSeat) { c.translate(1000, 0); c.scale(-1, 1); }
    drawWindshield(c, s, cfg);

    // 2. Sculpted Hood (original smooth silver-slate tone with subtle sheen & left/right creases)
    const hoodGrad = c.createLinearGradient(0, 290, 0, 340);
    if (cfg.night) {
      hoodGrad.addColorStop(0, '#5a656e');
      hoodGrad.addColorStop(1, '#3b444b');
    } else {
      hoodGrad.addColorStop(0, '#b5c1c2');
      hoodGrad.addColorStop(1, '#94a2a4');
    }
    polygon(c, [[-100, 322], [126, 292], [309, 293], [663, 302], [964, 316], [1000, 342], [-100, 342]], hoodGrad);
    // Subtle left & right hood character creases for judging left wheel clearance
    c.strokeStyle = cfg.night ? 'rgba(130,148,160,0.28)' : 'rgba(255,255,255,0.42)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(196, 294); c.lineTo(154, 326);
    c.moveTo(818, 309); c.lineTo(860, 330);
    c.stroke();

    // 3. Original sleek two-tone angled A-pillars (cleanly frame the windshield edges!)
    polygon(c, [[-170, -20], [8, -20], [92, 261], [146, 321], [100, 337], [-50, 204]], '#344044');
    polygon(c, [[7, -20], [17, -20], [106, 260], [149, 319], [140, 317], [88, 262]], '#7b8683');
    polygon(c, [[1005, -20], [1060, -20], [1008, 206], [915, 327], [869, 327], [919, 248]], '#384144');
    polygon(c, [[987, -20], [1005, -20], [929, 247], [886, 322], [868, 327], [916, 242]], '#83908d');
    c.restore();

    // 4. Original sleek rounded-bezel 3 Mirrors filled with live 3D Three.js reflections!
    const drawMirror = (x, y, mw, mh, buf, sideOffset) => {
      // Dark gunmetal rounded housing bezel with subtle rim highlight
      roundRect(c, x - 4, y - 4, mw + 8, mh + 8, 8, '#263235');
      c.strokeStyle = 'rgba(165,182,180,0.22)';
      c.lineWidth = 1;
      c.beginPath();
      c.roundRect(x - 3.5, y - 3.5, mw + 7, mh + 7, 7.5);
      c.stroke();

      c.save();
      c.beginPath();
      c.roundRect(x, y, mw, mh, 5);
      c.clip();
      // Horizontally mirrored live 3D render from mirrorBuffer
      c.save();
      c.translate(x + mw, y);
      c.scale(-1, 1);
      if (buf) c.drawImage(buf.canvas, 0, 0, mw, mh);
      c.restore();

      // Car flank sliver + blinking amber side repeater in wing mirrors (just like original!)
      if (sideOffset) {
        const edge = sideOffset < 0 ? x + mw : x;
        const inside = sideOffset < 0 ? -1 : 1;
        polygon(c, [
          [edge, y + mh * 0.45],
          [edge + inside * mw * 0.09, y + mh * 0.59],
          [edge + inside * mw * 0.15, y + mh],
          [edge, y + mh]
        ], cfg.night ? '#48565c' : '#91a1a2');
        if (s.signal === Math.sign(sideOffset) && Math.floor(s.time * 2) % 2 === 0) {
          c.fillStyle = '#ffbc56';
          const rx = sideOffset < 0 ? edge - mw * 0.105 : edge + mw * 0.065;
          c.fillRect(rx, y + mh * 0.68, mw * 0.045, 2.4);
        }
      }

      // Subtle snow specks on glass during snow/blizzard + subtle top glass sheen
      if (cfg.weather === 'snow' || cfg.weather === 'blizzard') {
        c.fillStyle = 'rgba(237,245,244,0.62)';
        for (let i = 0; i < 22; i++) {
          c.fillRect(x + random(i + 97) * mw, y + random(i + 37) * mh, 1.3, 1.5);
        }
      }
      const glassSheen = c.createLinearGradient(x, y, x, y + mh * 0.45);
      glassSheen.addColorStop(0, 'rgba(255,255,255,0.14)');
      glassSheen.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = glassSheen;
      c.fillRect(x, y, mw, mh * 0.45);
      c.restore();
    };

    // Center mirror hangs naturally slightly toward cabin center (upper-left in RHD, upper-right in LHD)
    const centerMirrorX = leftSeat ? 458 : 366;
    const mirrorScaleY = Math.max(0.76, aspectFixY);
    roundRect(c, centerMirrorX + 82, -20, 11, 44 * mirrorScaleY, 3, '#253037');
    drawMirror(centerMirrorX, 17, 176, 40 * mirrorScaleY, mirrorBuffers?.center, 0);
    drawMirror(-3, 242, 82, 46 * mirrorScaleY, mirrorBuffers?.left, -1);
    drawMirror(921, 239, 79, 48 * mirrorScaleY, mirrorBuffers?.right, 1);

    // 5. Original smooth curved gradient dashboard + textured air vent louvers
    const dash = c.createLinearGradient(0, 302, 0, 440);
    dash.addColorStop(0, '#536061');
    dash.addColorStop(0.22, '#354344');
    dash.addColorStop(0.27, '#263334');
    dash.addColorStop(0.67, '#263133');
    dash.addColorStop(1, '#171f20');
    c.save();
    if (leftSeat) { c.translate(1000, 0); c.scale(-1, 1); }
    c.beginPath();
    c.moveTo(-460, 342);
    c.quadraticCurveTo(130, 273, 432, 311);
    c.quadraticCurveTo(600, 326, 648, 312);
    c.quadraticCurveTo(834, 290, 1440, 342);
    c.lineTo(1500, 490);
    c.lineTo(-460, 490);
    c.fillStyle = dash;
    c.fill();
    // Subtle matte-trim dashboard upper highlight line
    c.strokeStyle = 'rgba(180,198,195,0.22)';
    c.lineWidth = 1.5;
    c.stroke();
    // Passenger-side AC louver grille (reinforces RHD left-side cabin width!)
    roundRect(c, 74, 350, 255, 12, 4, '#182427');
    for (let i = 0; i < 28; i++) {
      c.fillStyle = '#435055';
      c.fillRect(80 + i * 8.8, 352, 1.8, 7);
    }
    c.restore();

    // 6. Original sleek Yaris Instrument Dome, Animated Stalks & Sculpted Steering Wheel
    c.save();
    c.translate(wheelX, 440);
    c.scale(aspectFixX, aspectFixY);
    c.translate(0, -440);
    // Curved instrument binnacle dome
    c.beginPath();
    c.ellipse(0, 393, 121, 63, 0, Math.PI, Math.PI * 2);
    c.lineTo(121, 438);
    c.lineTo(-121, 438);
    c.fillStyle = '#152023';
    c.fill();
    // Speedometer arc + live speed progress bar
    c.beginPath();
    c.arc(0, 395, 49, Math.PI * 0.98, Math.PI * 2.02);
    c.strokeStyle = '#4f5e5b';
    c.lineWidth = 2.5;
    c.stroke();
    const speedKmh = Math.round(Math.abs(s.v) * 3.6);
    const speedFrac = clamp(speedKmh / 100, 0, 1);
    c.beginPath();
    c.arc(0, 395, 49, Math.PI * 0.98, Math.PI * (0.98 + speedFrac * 1.04));
    c.strokeStyle = s.tooFast ? '#ff6a5c' : '#80e8a7';
    c.lineWidth = 3;
    c.stroke();

    c.font = '500 28px system-ui,sans-serif';
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.fillStyle = '#e0efda';
    c.fillText(String(speedKmh), 0, 378);
    c.font = '10px system-ui,sans-serif';
    c.fillStyle = '#a3bdb4';
    c.fillText('km/h', 0, 396);

    // Gear badge (D / B / R) inside left side of cluster
    const gear = s.gear || 'D';
    c.fillStyle = gear === 'B' ? '#f5be59' : gear === 'R' ? '#ff6c63' : '#8dd3a9';
    c.font = '700 13px system-ui,sans-serif';
    c.fillText(gear, -68, 390);

    // Headlight / ABS / Black Ice icons on right side of cluster
    if (s.absActive || s.onBlackIce) {
      c.fillStyle = Math.floor(s.time * 6) % 2 === 0 ? '#ffb838' : '#ff5a4c';
      c.font = '700 11px system-ui,sans-serif';
      c.fillText(s.absActive ? 'ABS' : '黑冰', 68, 395);
    } else if (s.light) {
      c.fillStyle = s.beam && s.light === 2 ? '#71b5ff' : '#8dd3a9';
      c.font = '600 10px system-ui,sans-serif';
      c.fillText(s.light === 2 ? (s.beam ? '遠燈' : '近燈') : '位置燈', 68, 390);
    }

    // Blinking turn signal arrows
    if (s.signal && Math.floor(s.time * 2) % 2 === 0) {
      c.fillStyle = '#80e8a7';
      c.font = 'bold 19px sans-serif';
      c.fillText(s.signal < 0 ? '◀' : '▶', s.signal < 0 ? -68 : 70, 368);
    }

    // Animated steering-column stalks (Right = Signal in RHD, Left = Wiper)
    for (const side of [-1, 1]) {
      const isSignal = side === (leftSeat ? -1 : 1);
      const end = 402 + (isSignal ? -(s.signal || 0) * 7 : (s.wiper || 0) * 4);
      c.lineCap = 'round';
      c.strokeStyle = '#182124';
      c.lineWidth = 10;
      c.beginPath();
      c.moveTo(side * 37, 425);
      c.lineTo(side * 135, end);
      c.stroke();
      c.strokeStyle = (isSignal ? s.signal : s.wiper) ? '#80e8a7' : '#9baaa5';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(side * 127, end + 1);
      c.lineTo(side * 134, end);
      c.stroke();
    }

    // Sculpted original Yaris steering wheel
    c.translate(0, 425);
    c.rotate((s.steer || 0) * 1.15);
    c.strokeStyle = '#151d20';
    c.lineWidth = 19;
    c.beginPath();
    c.arc(0, 0, 104, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = '#424f50';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(0, 0, 111, Math.PI, Math.PI * 2);
    c.stroke();
    polygon(c, [[-102, -19], [-49, -7], [-22, -18], [24, -18], [48, -6], [104, -18], [100, -2], [39, 13], [15, 46], [-15, 46], [-39, 12], [-101, -3]], '#344043');
    roundRect(c, -28, -13, 56, 30, 10, '#263235');
    c.strokeStyle = '#87938e';
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(0, -1, 8, 4, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();

    // 7. Optional RHD Lane Alignment Guide (toggled via G / button, hidden in Exam mode)
    if (cfg.guideOverlay !== false && cfg.lesson !== 'exam' && Math.abs(s.look || 0) < 0.25) {
      const isRhd = !leftSeat;
      const leftCornerX = isRhd ? 226 : 774;
      const laneCenterX = isRhd ? 430 : 570;
      c.save();
      c.setLineDash([5, 5]);
      c.lineWidth = 1.6;
      c.strokeStyle = s.leftDriftWarning ? 'rgba(255,104,76,0.92)' : 'rgba(128,232,167,0.78)';
      c.beginPath();
      c.moveTo(leftCornerX, 293);
      c.lineTo(leftCornerX + (isRhd ? 72 : -72), 224);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = s.leftDriftWarning ? 'rgba(186,44,32,0.9)' : 'rgba(20,52,40,0.82)';
      c.beginPath(); c.roundRect(leftCornerX - 54, 296, 108, 21, 5); c.fill();
      c.fillStyle = '#eefbf2';
      c.font = '600 11px system-ui,sans-serif';
      c.textAlign = 'center';
      c.fillText(isRhd ? '左前輪／左線對齊' : '右前輪／右線對齊', leftCornerX, 310);

      c.fillStyle = 'rgba(20,52,40,0.72)';
      c.beginPath(); c.arc(laneCenterX, 286, 4.5, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(140,242,184,0.88)';
      c.lineWidth = 1.5;
      c.stroke();
      c.restore();
    }

    c.restore(); // end cockpit translate

    // Floating safety alert banner (centered top, stays upright when turning head)
    const alerts = [];
    if (s.wrongLane) alerts.push({ text: '⚠ 逆向！請立即靠左駛回左側車道', bg: '#c72c24' });
    else if (s.onBlackIce) alerts.push({ text: '❄ 路面鏡面黑冰！切勿急煞急轉', bg: '#1e5b8c' });
    else if (s.absActive) alerts.push({ text: '⚠ ABS 作動中（輪胎抓地力不足）', bg: '#c86a18' });
    else if (s.leftDriftWarning && cfg.lesson !== 'exam') alerts.push({ text: '← 偏左靠近路緣／雪壁，略向右修正', bg: '#9e5c16' });
    else if (s.wiperMistake && (s.time - s.wiperMistake) < 3.5) alerts.push({ text: '💡 右駕方向燈在右手邊！剛誤觸左手雨刷', bg: '#285a46' });

    if (alerts.length) {
      const a = alerts[0];
      c.save();
      c.translate(500, 81);
      c.scale(aspectFixX, aspectFixY);
      c.font = '700 14px system-ui,sans-serif';
      const tw = c.measureText(a.text).width + 30;
      c.fillStyle = a.bg;
      c.globalAlpha = 0.92;
      c.beginPath(); c.roundRect(-tw / 2, -15, tw, 30, 15); c.fill();
      c.globalAlpha = 1;
      c.fillStyle = '#ffffff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(a.text, 0, 0);
      c.restore();
    }
    c.restore();
  }

  return function drawScene(canvas, state, config) {
    const w = canvas.width || 1000, h = canvas.height || 460;
    const cfg = { ...config, seed: Number(config.seed) || 0 };
    const gl = initRenderer(w, h);
    const ctx2d = canvas.getContext('2d');
    if (!gl) {
      ctx2d.fillStyle = '#24343b';
      ctx2d.fillRect(0, 0, w, h);
      ctx2d.fillStyle = '#fff';
      ctx2d.font = '16px system-ui';
      ctx2d.fillText('需要支援 WebGL 的瀏覽器以啟用 3D 模擬畫面。', 24, 48);
      return;
    }

    const key = [cfg.route, cfg.surface, cfg.seed, cfg.date].join('|');
    if (!worldCache.has(key)) {
      if (worldCache.size > 4) {
        const oldest = worldCache.keys().next().value;
        worldCache.delete(oldest);
      }
      worldCache.set(key, buildWorld3D(cfg));
    }
    const world = worldCache.get(key);
    const { scene } = world;

    const isBlizzard = cfg.weather === 'blizzard';
    const isSnow = cfg.weather === 'snow' || isBlizzard;
    const isRain = cfg.weather === 'rain';
    const skyHex = cfg.night ? (isBlizzard ? 0x1c2733 : 0x142030) :
      isBlizzard ? 0xd0dce2 : isSnow ? 0xc0cfd8 : isRain ? 0x8ea0ac : 0x9bc4de;
    scene.background = new THREE.Color(skyHex);
    const fogDensity = isBlizzard ? 0.032 : isSnow ? 0.0085 : isRain ? 0.0075 : 0.0038;
    scene.fog = new THREE.FogExp2(skyHex, fogDensity);
    world.hemiLight.intensity = Math.PI * (cfg.night ? 0.25 : isBlizzard ? 0.78 : 0.96);
    world.sunLight.intensity = Math.PI * (cfg.night ? 0.14 : isSnow ? 0.55 : isRain ? 0.45 : 1.05);
    world.ambientLight.intensity = Math.PI * (cfg.night ? 0.16 : 0.36);

    for (const wm of world.windowNightMats) {
      wm.color.setHex(cfg.night ? 0xffdc8a : 0x5c7785);
    }

    for (const item of world.dynamicLights) {
      if (item.kind === 'signal') {
        const phase = signalAspect(state, cfg, item.event);
        const flashing = phase.startsWith('flashing-');
        const active = flashing ? (Math.floor(state.time * 2) % 2 ? 'off' : phase.slice(9)) : phase;
        item.lenses.green.color.setHex(active === 'green' ? 0x2df0a8 : 0x263230);
        item.lenses.amber.color.setHex(active === 'amber' ? 0xffca3a : 0x342f24);
        item.lenses.red.color.setHex(active === 'red' ? 0xff463c : 0x382524);
      } else if (item.kind === 'rail') {
        const red = signalAspect(state, cfg, item.event) === 'red';
        const flashIdx = Math.floor(state.time * 2) % 2;
        item.lamps[0].color.setHex(red && flashIdx === 0 ? 0xff3b30 : 0x3b1f1e);
        item.lamps[1].color.setHex(red && flashIdx === 1 ? 0xff3b30 : 0x3b1f1e);
        const targetAngle = red ? 0 : Math.PI * 0.44;
        item.gatePivot.rotation.z += (targetAngle - item.gatePivot.rotation.z) * 0.18;
      }
    }

    // Update pooled 3D actors
    const roadActors = scenarioActors(state, cfg);
    const seenIds = new Set();
    for (let i = 0; i < roadActors.length; i++) {
      const a = roadActors[i];
      const poolKey = (a.id || a.kind + i) + (cfg.night ? '_n' : '_d');
      seenIds.add(poolKey);
      let mesh = world.actorPool.get(poolKey);
      if (!mesh) {
        mesh = buildActorMesh(a, i, cfg.night);
        world.actorPool.set(poolKey, mesh);
        world.actorRoot.add(mesh);
      }
      mesh.visible = true;
      if (mesh.userData.legs) {
        const stride = Math.sin((state.time || 0) * 8) * 0.16;
        mesh.userData.legs[0].position.z = -stride;
        mesh.userData.legs[1].position.z = stride;
      }
      const elev = world.elevation(clamp(a.s || 0, 0, routes[cfg.route].length));
      const tp = toThree(a.x, a.z, elev);
      mesh.position.set(tp[0], tp[1], tp[2]);
      mesh.rotation.y = -(a.heading || 0);
    }
    for (const [k, mesh] of world.actorPool.entries()) {
      if (!seenIds.has(k)) mesh.visible = false;
    }

    // Position Car Headlight Rig
    const elev = world.elevation(clamp(state.s || 0, 0, routes[cfg.route].length));
    const carTp = toThree(state.x, state.z, elev);
    world.carRig.position.set(carTp[0], carTp[1], carTp[2]);
    world.carRig.rotation.order = 'YXZ';
    world.carRig.rotation.y = -state.heading;
    world.carRig.rotation.x = state.pitch || 0;
    world.carRig.rotation.z = state.roll || 0;
    world.carRig.updateMatrixWorld(true);

    const beamOn = state.light === 2 && Boolean(state.beam);
    // Keep the per-emitter intensity in a realistic candela range. At decay=1.12,
    // Three r187 applies 1 / max(d^decay, 0.01), then the diffuse BRDF divides
    // irradiance by PI; 2800 cd would therefore overwhelm nearby snow.
    const hlIntensity = state.light === 2 ? (beamOn ? 180 : 120) : state.light === 1 ? 35 : 0;
    for (const spot of world.headLights) {
      spot.intensity = cfg.night ? hlIntensity : hlIntensity * 0.18;
      spot.distance = beamOn ? 115 : 58;
      spot.angle = beamOn ? Math.PI * 0.21 : Math.PI * 0.29;
      spot.target.position.z = beamOn ? -45 : -22;
    }

    // Update 3D Weather Particles
    world.weatherParticles.visible = cfg.weather !== 'clear';
    if (world.weatherParticles.visible) {
      world.weatherParticles.position.set(carTp[0], carTp[1], carTp[2]);
      const arr = world.weatherParticles.geometry.attributes.position.array;
      const t = state.time || 0;
      const fallSpeed = isRain ? 18 : isBlizzard ? 5.5 : 3.2;
      const driftX = isBlizzard ? 9.5 : isSnow ? 1.8 : 0.6;
      world.weatherParticles.material.size = isBlizzard ? 0.17 : isSnow ? 0.13 : 0.07;
      world.weatherParticles.material.opacity = isBlizzard ? 0.92 : isSnow ? 0.78 : 0.45;
      for (let i = 0; i < arr.length / 3; i++) {
        const bx = (random(i * 3 + 1) - 0.5) * 44;
        const by = random(i * 3 + 2) * 16;
        const bz = (random(i * 3 + 3) - 0.5) * 48;
        arr[i * 3] = (((bx + t * driftX) % 44) + 66) % 44 - 22;
        arr[i * 3 + 1] = (((by - t * fallSpeed) % 16) + 16) % 16;
        arr[i * 3 + 2] = (((bz + state.odometer * 0.9) % 48) + 72) % 48 - 24;
      }
      world.weatherParticles.geometry.attributes.position.needsUpdate = true;
    }

    // 1. Render Main First-Person 3D World View
    const leftSeat = cfg.seat === 'left';
    const eyeX = leftSeat ? -0.43 : 0.43;
    const eyeY = cfg.eye || 1.30;
    const eyeZ = 0.28;
    const hFov = cfg.fov || 84;
    const aspect = w / h;
    const vFov = 2 * Math.atan(Math.tan(hFov * Math.PI / 360) / aspect) * 180 / Math.PI;
    mainCamera.fov = clamp(vFov, 36, 72);
    mainCamera.aspect = aspect;
    mainCamera.updateProjectionMatrix();

    const eyeWorld = new THREE.Vector3(eyeX, eyeY, eyeZ).applyMatrix4(world.carRig.matrixWorld);
    mainCamera.position.copy(eyeWorld);
    mainCamera.rotation.order = 'YXZ';
    mainCamera.rotation.set(state.pitch || 0, -(state.heading + (state.look || 0)), state.roll || 0);

    gl.setScissorTest(false);
    gl.setViewport(0, 0, w, h);
    gl.render(scene, mainCamera);

    // Copy full 3D exterior world onto the visible canvas
    ctx2d.clearRect(0, 0, w, h);
    ctx2d.drawImage(glCanvas, 0, 0, w, h);

    // 2. Render Live 3D Rearview Mirror Views into offscreen mirror buffers
    //    (all 3 on initial/seek frames; staggered 1/frame during continuous motion)
    const mirrorDefs = [
      ['center', new THREE.Vector3(0, eyeY + 0.1, 0.55), 0],
      ['left', new THREE.Vector3(-0.99, 1.12, -0.55), -0.22],
      ['right', new THREE.Vector3(0.99, 1.12, -0.55), 0.22]
    ];
    const renderAll = world.mirrorFrame < 3 || state.frame === 0;
    const slot = world.mirrorFrame % 3;
    world.mirrorFrame++;
    gl.setScissorTest(true);
    for (let mi = 0; mi < mirrorDefs.length; mi++) {
      if (!renderAll && mi !== slot) continue;
      const [name, localPos, yawBias] = mirrorDefs[mi];
      const buf = mirrorBuffers[name];
      const mw = Math.min(buf.w, w), mh = Math.min(buf.h, h);
      const mCam = mirrorCameras[name];
      mCam.aspect = mw / mh;
      mCam.updateProjectionMatrix();
      const worldPos = localPos.clone().applyMatrix4(world.carRig.matrixWorld);
      mCam.position.copy(worldPos);
      mCam.rotation.order = 'YXZ';
      mCam.rotation.set(0, -state.heading + Math.PI + yawBias, 0);
      gl.setViewport(0, 0, mw, mh);
      gl.setScissor(0, 0, mw, mh);
      gl.render(scene, mCam);
      buf.ctx.clearRect(0, 0, buf.w, buf.h);
      buf.ctx.drawImage(glCanvas, 0, h - mh, mw, mh, 0, 0, buf.w, buf.h);
    }
    gl.setScissorTest(false);

    // 3. Draw the refined Yaris cockpit, rounded 3D mirrors, unified wipers & HUD overlay!
    drawCockpit(ctx2d, w, h, state, cfg);
  };
})();

export { drawScene };
