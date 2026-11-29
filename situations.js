'use strict';

(() => {
  const trafficAct = 'https://laws.e-gov.go.jp/law/335AC0000000105';
  const order = 'https://laws.e-gov.go.jp/law/335CO0000000270';
  const lessons = [
    {
      id: 'ambulance', name: '救護車接近',
      question: '你還在雙向道路的路口外。後方救護車亮紅燈並鳴笛，路口前的左側有足夠空間。你要怎麼做？',
      choices: ['進入路口中央停車', '避開路口，靠左停車讓行', '加速穿過路口再停'], answer: 1,
      explain: '緊急車輛接近路口時，普通車應避開路口、靠道路左側暫停，讓救護車先通過。適用情境為雙向道路，單行道另有條件。',
      law: '道路交通法第40條第1項', url: trafficAct + '#Mp-At_40',
      lessonId: 'emergency', articleKey: '335AC0000000105-40'
    },
    {
      id: 'passing', name: '穿越道前超車',
      question: '前方慢行的小客車已進入無號誌行人穿越道前 20 公尺。你與它同向，正考慮變換路線從右側超越。',
      choices: ['先按喇叭再超越', '只要對向無車即可超越', '保持車距，留在前車後方'], answer: 2,
      explain: '穿越道及其前方 30 公尺內，對本題正在行駛的小客車禁止超車。保持跟車距離並留意被前車遮住的行人。',
      law: '道路交通法第30條第3號', url: trafficAct + '#Mp-At_30',
      lessonId: 'passing', articleKey: '335AC0000000105-30'
    },
    {
      id: 'parking', name: '選擇上下客地點',
      question: '乘客想在行人穿越道前 3 公尺下車。前方另有允許上下客的設施，這裡沒有突發危險。',
      choices: ['駛至允許上下客的地點', '靠左打雙黃燈讓乘客下車', '留在車上就能臨時停靠'], answer: 0,
      explain: '穿越道上及其前後側端 5 公尺內原則上禁止駐停車。一般上下客屬主動停車，應另選允許停靠的位置。',
      law: '道路交通法第44條第1項第3號', url: trafficAct + '#Mp-At_44',
      lessonId: 'parking', articleKey: '335AC0000000105-44'
    },
    {
      id: 'officer', name: '辨識員警手勢',
      question: '號誌故障。路口的警察正面朝向你，雙臂向兩側水平伸展。你應如何回應？',
      choices: ['兩臂打開表示可直行', '靠右繞開警察', '在停止線前停車等候'], answer: 2,
      explain: '面對或背對警察時，警察側向水平伸臂，對你的方向相當於紅燈；與伸臂平行的交通方向相當於綠燈。',
      law: '警視廳手勢圖解・道路交通法施行令第4條',
      url: 'https://www.keishicho.metro.tokyo.lg.jp/kotsu/jikoboshi/torikumi/hand_signal.html',
      lessonId: 'red', articleKey: '335CO0000000270-4'
    },
    {
      id: 'arrow', name: '圓形紅燈與方向箭頭',
      question: '你駕駛普通小客車，打算直行。圓形紅燈亮起，下方只有向右的綠色箭頭。此時你可以直行嗎？',
      choices: ['可以，箭頭放行所有方向', '在停止線等候直行放行', '可跟隨右轉車進入後改直行'], answer: 1,
      explain: '綠色箭頭只放行箭頭指示的行進方向。本課車輛要直行，應留在停止線前，等到自己的方向放行。',
      law: '道路交通法施行令第2條', url: order + '#Mp-At_2',
      lessonId: 'red', articleKey: '335CO0000000270-2'
    },
    {
      id: 'oneway', name: '單行道路口',
      question: '你在 T 字路口要進入橫向道路。該路對普通小客車全時段單行，藍底白色「一方通行」箭頭指向右方，沒有補助牌。',
      choices: ['看清行人與車流後向右轉', '短距離行駛可向左轉', '沿路邊向左慢行'], answer: 0,
      explain: '單行道上的車輛須依標誌指示的方向通行。進入前也要檢查交叉車流與行人。',
      law: '警視廳外國駕駛人交通規則・一方通行',
      url: 'https://www.keishicho.metro.tokyo.lg.jp/kotsu/jikoboshi/torikumi/kotsu_joho/foreigner.files/basic_rules_for_drivers.pdf',
      lessonId: 'lane', articleKey: '335AC0000000105-8'
    },
    {
      id: 'bicycle', name: '自行車橫越帶',
      question: '一部自行車即將利用無號誌的自行車橫越帶穿越你的車道，汽車這一側有停止線。你應如何行駛？',
      choices: ['鳴喇叭要求自行車讓路', '減速後從車頭前穿過', '在線前停穩，讓自行車通過'], answer: 2,
      explain: '接近自行車橫越帶，遇自行車正在或正要橫越時，駕駛人應在停止線前暫停，避免妨礙其通行。',
      law: '道路交通法第38條第1項', url: trafficAct + '#Mp-At_38',
      lessonId: 'yield', articleKey: '335AC0000000105-38'
    }
  ];

  function mountSituations(container, options = {}) {
    const standalone = Boolean(options.standalone);
    const onOpenReference = options.onOpenReference || null;

    let listEl, viewEl, titleEl, questionEl, choicesEl, resultEl, verdictEl, explanationEl, sourceEl, replayEl, nextEl, statusEl, refBtnEl;

    if (standalone) {
      const q = id => container.querySelector('#' + id);
      listEl = q('list');
      viewEl = q('view');
      titleEl = q('title');
      questionEl = q('question');
      choicesEl = q('choices');
      resultEl = q('result');
      verdictEl = q('verdict');
      explanationEl = q('explanation');
      sourceEl = q('source');
      replayEl = q('replay');
      nextEl = q('next');
      statusEl = q('status');
    } else {
      container.replaceChildren();
      const wrap = document.createElement('div');
      wrap.className = 'sit-widget';
      wrap.innerHTML =
        '<div class="sit-info"><label>情境　<select class="sit-list"></select></label><small class="sit-status"></small></div>' +
        '<canvas class="sit-view" width="800" height="280" aria-label="交通情境動態俯視圖"></canvas>' +
        '<h2 class="sit-title"></h2><p class="sit-question"></p><div class="sit-choices choices"></div>' +
        '<section class="sit-result" aria-live="polite" hidden><strong class="sit-verdict"></strong><p class="sit-explanation"></p><div class="row sit-links"><button type="button" class="sit-ref hb-chip">深入閱讀手冊依據</button><a class="sit-source ext-link" target="_blank" rel="noopener noreferrer"></a></div></section>' +
        '<div class="sit-actions row"><button type="button" class="sit-replay">重看情境</button><button type="button" class="sit-next primary">下一個情境</button></div>';
      container.append(wrap);
      listEl = wrap.querySelector('.sit-list');
      viewEl = wrap.querySelector('.sit-view');
      titleEl = wrap.querySelector('.sit-title');
      questionEl = wrap.querySelector('.sit-question');
      choicesEl = wrap.querySelector('.sit-choices');
      resultEl = wrap.querySelector('.sit-result');
      verdictEl = wrap.querySelector('.sit-verdict');
      explanationEl = wrap.querySelector('.sit-explanation');
      sourceEl = wrap.querySelector('.sit-source');
      refBtnEl = wrap.querySelector('.sit-ref');
      replayEl = wrap.querySelector('.sit-replay');
      nextEl = wrap.querySelector('.sit-next');
      statusEl = wrap.querySelector('.sit-status');
    }

    const ctx = viewEl.getContext('2d');
    const answers = options.initialState?.answers instanceof Map ? new Map(options.initialState.answers) : new Map();
    const selections = options.initialState?.selections instanceof Map ? new Map(options.initialState.selections) : new Map();
    let index = Number.isInteger(options.initialState?.index) ? options.initialState.index : 0;
    let start = 0;
    let frame = 0;
    let explained = false;
    let destroyed = false;

    listEl.replaceChildren();
    for (const [i, item] of lessons.entries()) listEl.add(new Option(item.name, String(i)));

    function rect(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); }
    function line(x, y, x2, y2, color, width = 2) {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
    }
    function dot(x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fill(); }
    function label(text, x, y, bg = '#f5f3e9', ink = '#243a33') {
      ctx.font = 'bold 14px system-ui';
      const w = ctx.measureText(text).width + 16;
      rect(x, y - 18, w, 24, bg);
      ctx.fillStyle = ink;
      ctx.fillText(text, x + 8, y);
    }
    function vehicle(x, y, color) {
      rect(x - 11, y - 20, 22, 40, color);
      rect(x - 8, y - 12, 16, 8, '#b8ded8');
      rect(x - 8, y + 7, 16, 6, '#7faaa0');
      rect(x - 9, y - 20, 5, 2, '#fff3ad');
      rect(x + 4, y - 20, 5, 2, '#fff3ad');
    }
    function road(junction) {
      rect(0, 0, 800, 280, '#e4e5d7');
      rect(302, 0, 196, 280, '#a6aa9f');
      rect(312, 0, 176, 280, '#555d58');
      for (let y = 0; y < 280; y += 32) line(400, y, 400, y + 16, '#e9e6d9', 3);
      if (junction) { rect(0, 51, 800, 90, '#a6aa9f'); rect(0, 59, 800, 74, '#555d58'); }
      line(314, 158, 396, 158, '#faf5e8', 4);
      for (let i = 0; i < 3; i++) {
        dot(160 + i * 18, 215 + 8 * Math.sin(i), 15, '#92a793');
        dot(600 + i * 16, 38 - i * 4, 13, '#a6b19b');
      }
    }
    function render(t) {
      const id = lessons[index].id;
      const approach = Math.min(1, t / 2.2);
      const after = explained ? Math.min(1, t / 2.5) : 0;
      const street = !['passing', 'bicycle', 'parking'].includes(id);
      road(street);
      if (['passing', 'parking'].includes(id)) for (let x = 317; x < 488; x += 19) rect(x, 82, 10, 25, '#eee8d8');
      if (id === 'passing') {
        vehicle(355, 146 - 25 * approach - 8 * after, '#c1a15b');
        label('慢行車', 190, 123);
        label('行人穿越道', 510, 98);
      }
      if (id === 'parking') {
        label('旅客希望在此下車', 104, 133);
        line(290, 126, 327, 126, '#b7734c', 3);
        label('距穿越道 3 m', 502, 143);
        if (explained) label('前往允許上下客地點', 92, 51);
      }
      if (id === 'ambulance') {
        const ay = explained ? 249 - 190 * after : 273 - 24 * approach;
        vehicle(explained ? 380 : 355, ay, '#f3f0db');
        rect((explained ? 380 : 355) - 8, ay - 13, 16, 5, Math.floor(t * 3) % 2 ? '#b64437' : '#ee8177');
        label('救護車・鳴笛', 501, 230);
      }
      if (id === 'officer') {
        dot(398, 93, 8, '#deba8d');
        line(398, 103, 398, 119, '#274664', 7);
        line(398, 106, 375, 106 + 7 * (1 - approach), '#274664', 5);
        line(398, 106, 421, 106 + 7 * (1 - approach), '#274664', 5);
        rect(389, 84, 18, 4, '#274664');
        label('員警面向來車', 500, 102);
      }
      if (id === 'arrow') {
        rect(495, 39, 91, 31, '#28332f');
        for (let i = 0; i < 3; i++) dot(511 + 29 * i, 54, 9, i === 2 ? '#f36d5f' : '#52615b');
        rect(554, 72, 31, 24, '#28332f');
        ctx.fillStyle = '#93e496';
        ctx.font = 'bold 25px system-ui';
        ctx.fillText('→', 557, 92);
      }
      if (id === 'oneway') {
        rect(308, 0, 185, 48, '#e4e5d7');
        label('一方通行　→', 479, 51, '#2b648d', '#fff');
      }
      if (id === 'bicycle') {
        for (let x = 313; x < 487; x += 31) {
          rect(x, 93, 20, 3, '#eee8d8');
          rect(x, 119, 20, 3, '#eee8d8');
        }
        const x = explained ? 312 + 199 * after : 278 + 34 * approach;
        ctx.strokeStyle = '#233630';
        ctx.lineWidth = 2;
        for (const dx of [-9, 10]) { ctx.beginPath(); ctx.arc(x + dx, 109, 6, 0, 2 * Math.PI); ctx.stroke(); }
        line(x - 9, 109, x - 2, 99, '#996639', 3);
        line(x - 2, 99, x + 10, 109, '#996639', 3);
        dot(x + 1, 94, 4, '#996639');
        label('自行車橫越帶', 502, 113);
      }
      let x = 355;
      let y = explained ? 183 : 235 - 52 * approach;
      if (id === 'ambulance' && explained) x -= 27 * after;
      if (id === 'parking' && explained) y -= 165 * after;
      if (id === 'oneway' && explained) {
        if (after < 0.48) y -= 84 * after / 0.48;
        else { y = 99; x += 175 * (after - 0.48) / 0.52; }
      }
      if (id === 'oneway' && explained && after >= 0.48) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 2); vehicle(0, 0, '#427953'); ctx.restore();
      } else {
        vehicle(x, y, '#427953');
      }
      label('你的車', id === 'oneway' && after > 0.48 ? x + 14 : 184, Math.max(42, y));
    }

    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
    }

    function play() {
      if (destroyed) return;
      stop();
      start = performance.now();
      function tick(now) {
        if (destroyed) return;
        const elapsed = (now - start) / 1000;
        render(elapsed);
        if (elapsed < 3 && !document.hidden) frame = requestAnimationFrame(tick);
      }
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) render(3);
      else frame = requestAnimationFrame(tick);
    }

    function updateStatus() {
      const score = [...answers.values()].filter(Boolean).length;
      statusEl.textContent = '首次作答 ' + score + ' 題正確 ／ 已答 ' + answers.size + ' 題，共 ' + lessons.length + ' 題';
    }

    function showAnswer(i, k, replayAnim = true) {
      const l = lessons[i];
      explained = true;
      for (const [n, button] of [...choicesEl.children].entries()) {
        button.disabled = true;
        button.className = n === l.answer ? 'correct' : n === k ? 'wrong' : '';
      }
      resultEl.hidden = false;
      verdictEl.textContent = k === l.answer ? '判斷正確' : '建議操作：' + l.choices[l.answer];
      explanationEl.textContent = l.explain;
      sourceEl.textContent = l.law + (standalone ? '' : ' ↗（需連線）');
      sourceEl.href = l.url;
      if (refBtnEl) {
        refBtnEl.hidden = !onOpenReference;
        refBtnEl.onclick = () => onOpenReference?.({ lessonId: l.lessonId, articleKey: l.articleKey });
      }
      updateStatus();
      if (replayAnim) play();
      else render(3);
    }

    function load(i, { resetSelection = false } = {}) {
      index = i;
      explained = false;
      listEl.value = String(i);
      const l = lessons[i];
      titleEl.textContent = l.name;
      questionEl.textContent = l.question;
      choicesEl.replaceChildren();
      resultEl.hidden = true;
      nextEl.textContent = i === lessons.length - 1 ? '回到第一題' : '下一個情境';
      l.choices.forEach((choice, k) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = choice;
        b.onclick = () => {
          if (!answers.has(i)) answers.set(i, k === l.answer);
          selections.set(i, k);
          showAnswer(i, k, true);
        };
        choicesEl.append(b);
      });
      if (!resetSelection && selections.has(i)) {
        showAnswer(i, selections.get(i), true);
      } else {
        updateStatus();
        play();
      }
    }

    listEl.onchange = e => load(Number(e.target.value));
    nextEl.onclick = () => load((index + 1) % lessons.length);
    replayEl.onclick = () => load(index, { resetSelection: true });

    const onVis = () => { if (!destroyed && !document.hidden) play(); };
    document.addEventListener('visibilitychange', onVis);

    load(index);

    return {
      stop,
      destroy() {
        destroyed = true;
        stop();
        document.removeEventListener('visibilitychange', onVis);
      },
      getState() {
        return { index, answers: new Map(answers), selections: new Map(selections) };
      }
    };
  }

  window.mountSituations = mountSituations;

  if (document.getElementById('view') && document.getElementById('list')) {
    mountSituations(document.body, { standalone: true });
  }
})();
