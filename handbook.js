'use strict';

// Reusable mountable Handbook component + lazy local script loader.
// Used both inside the in-cockpit reference drawer (index.html) and on the standalone rules.html page.
const jpHandbook = (() => {
  const scriptPromises = new Map();

  function loadLocalScript(src) {
    if (scriptPromises.has(src)) return scriptPromises.get(src);
    const p = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing && existing.dataset.loaded === 'true') { resolve(); return; }
      const s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = () => { s.dataset.loaded = 'true'; resolve(); };
      s.onerror = () => {
        s.remove();
        scriptPromises.delete(src);
        reject(new Error('無法載入本機教材腳本：' + src));
      };
      document.head.append(s);
    });
    scriptPromises.set(src, p);
    return p;
  }

  function hasCoreRules() { return typeof LAW_ARTICLES !== 'undefined' && typeof lessons !== 'undefined'; }
  function hasRegionalRules() { return typeof REGIONAL_RULES !== 'undefined'; }
  function hasNationalMaterial() { return typeof NATIONAL_MATERIAL !== 'undefined'; }
  function hasSituations() { return typeof window.mountSituations === 'function'; }

  async function ensureCoreRules() {
    if (!hasCoreRules()) await loadLocalScript('rules.js');
  }
  async function ensureRegionalRules() {
    await ensureCoreRules();
    if (!hasRegionalRules()) await loadLocalScript('regional-rules.js');
  }
  async function ensureNationalMaterial() {
    await ensureCoreRules();
    if (!hasNationalMaterial()) await loadLocalScript('national-material.js');
  }
  async function ensureSituations() {
    if (!hasSituations()) await loadLocalScript('situations.js');
  }

  const COURSE_TOPICS = {
    winterCity: ['lane', 'clearance', 'stop', 'yield', 'turn', 'red', 'headway', 'chains', 'signal', 'speed'],
    city: ['lane', 'clearance', 'stop', 'yield', 'turn', 'red', 'signal', 'speed'],
    cityExam: ['lane', 'clearance', 'stop', 'yield', 'turn', 'red', 'signal', 'speed'],
    winter: ['chains', 'closure', 'lane', 'headway', 'speed', 'turn'],
    braking: ['headway', 'speed', 'clearance', 'stop'],
    basic: ['lane', 'clearance', 'stop', 'signal', 'speed'],
    mountain: ['flashing', 'rail', 'slow', 'speed', 'lane', 'signal'],
    highway: ['highway', 'minimum', 'lane-change', 'headway', 'signal', 'speed'],
    expressway: ['highway', 'speed', 'minimum', 'lane-change', 'closure']
  };

  // Optional sign picture previews (already bundled in rules.js SIGN_PICTURES) for instant offline visual recognition.
  const LESSON_SIGN_HINTS = {
    chains: ['タイヤチェーン'],
    stop: ['一時停止（３３０'],
    closure: ['車両通行止め（３０２'],
    speed: ['最高速度（３２３'],
    rail: ['踏切あり（２０７'],
    yield: ['横断歩道（４０７']
  };

  const WIDE_TABS = new Set(['articles', 'signs', 'material', 'regions', 'situations']);

  const normalize = val => String(val ?? '').normalize('NFKC').toLowerCase();
  const node = (tag, text, cls) => {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (cls) element.className = cls;
    return element;
  };
  function makeExternalLink(label, href) {
    const a = node('a', label + '（需連線）', 'ext-link');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }
  function makeBtn(label, action, cls = '') {
    const b = node('button', label, cls);
    b.type = 'button';
    b.onclick = action;
    return b;
  }

  function findSignPreview(lessonId) {
    if (typeof SIGN_TABLES === 'undefined' || typeof SIGN_PICTURES === 'undefined') return null;
    const keywords = LESSON_SIGN_HINTS[lessonId];
    if (!keywords) return null;
    for (const table of SIGN_TABLES) {
      if (!table.id.startsWith('T2-')) continue;
      for (let r = 0; r < table.rows.length - 1; r++) {
        const row = table.rows[r];
        const colIdx = row.findIndex(cell => keywords.some(k => cell.text.includes(k)));
        if (colIdx < 0) continue;
        const nextRow = table.rows[r + 1] || [];
        const picCell = nextRow[colIdx]?.pictures?.length ? nextRow[colIdx] : nextRow.find(c => c.pictures && c.pictures.length);
        const src = picCell?.pictures?.[0];
        if (src && SIGN_PICTURES[src]) {
          return { src, caption: row[colIdx].text || table.title, dataUri: 'data:image/jpeg;base64,' + SIGN_PICTURES[src] };
        }
      }
    }
    return null;
  }

  function mount(container, options = {}) {
    const standalone = Boolean(options.standalone);
    const pageSize = options.pageSize || 18;
    const onExpandChange = options.onExpandChange || (() => {});
    const onStackChange = options.onStackChange || (() => {});
    const onClose = options.onClose || (() => {});
    const getScrollHost = options.getScrollHost || (() => container);

    const tabs = standalone
      ? {
          lessons: '課程解說',
          articles: '日文法條',
          signs: '標誌與標線',
          material: '附則與附件',
          quiz: '情境自測',
          regions: '地方規則',
          coverage: '資料與審核'
        }
      : {
          course: '本次課程',
          lessons: '全部主題',
          situations: '路口情境',
          articles: '日文法條',
          signs: '標誌與標線',
          regions: '地方規則',
          material: '附則與附件',
          quiz: '情境自測',
          coverage: '資料與審核'
        };

    // Build or bind DOM elements
    let navEl, searchBarEl, queryEl, countEl, resultsEl, pagingEl, subBackBarEl, loadingEl;
    if (standalone) {
      navEl = container.querySelector('nav');
      searchBarEl = container.querySelector('#searchBar');
      queryEl = container.querySelector('#query');
      countEl = container.querySelector('#count');
      resultsEl = container.querySelector('#results');
      pagingEl = container.querySelector('#paging');
    } else {
      container.replaceChildren();
      const shell = node('div', null, 'hb-root');
      subBackBarEl = node('div', null, 'hb-subbar');
      subBackBarEl.hidden = true;
      navEl = node('nav', null, 'hb-nav');
      navEl.setAttribute('aria-label', '手冊章節');
      searchBarEl = node('div', null, 'hb-search row');
      const searchLabel = node('label', '搜尋全部');
      const searchId = 'hb-query-' + Math.random().toString(36).slice(2, 7);
      searchLabel.htmlFor = searchId;
      queryEl = node('input');
      queryEl.id = searchId;
      queryEl.type = 'search';
      queryEl.placeholder = '輸入關鍵字、條號、標誌或縣市名稱';
      queryEl.setAttribute('aria-label', '搜尋交通手冊');
      searchBarEl.append(searchLabel, queryEl);
      loadingEl = node('div', null, 'hb-loading');
      loadingEl.hidden = true;
      countEl = node('p', '', 'meta hb-count');
      countEl.setAttribute('role', 'status');
      resultsEl = node('div', null, 'hb-results');
      pagingEl = node('div', null, 'hb-paging row');
      shell.append(subBackBarEl, navEl, searchBarEl, loadingEl, countEl, resultsEl, pagingEl);
      container.append(shell);
    }

    let articleMap = null;
    let sourceMap = null;
    let regionalMap = null;

    function refreshMaps() {
      if (hasCoreRules() && !articleMap) {
        articleMap = new Map(LAW_ARTICLES.map(a => [a.law + '-' + a.number, a]));
        sourceMap = new Map(LAW_SOURCES.map(s => [s.id, s]));
      }
      if (hasRegionalRules() && !regionalMap) {
        regionalMap = new Map(REGIONAL_RULES.map(item => [item.region, item]));
      }
    }

    // Internal state
    let tab = standalone ? 'lessons' : 'course';
    let focus = '';
    let page = 0;
    let routeContext = null; // { route, routeName, date, ruleVersion, surface, chains }
    let fallbackEvent = null; // { rule, message, date, ruleVersion, code }
    let navStack = []; // snapshots for in-panel back navigation
    let situationsInstance = null;
    let situationState = { index: 0, answers: new Map(), selections: new Map() };
    let renderToken = 0;

    const quiz = { index: 0, score: 0, choice: null, order: [] };
    function shuffle(items) {
      const arr = [...items];
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    }
    function restartQuiz() {
      quiz.index = 0;
      quiz.score = 0;
      quiz.choice = null;
      quiz.order = shuffle(exercises).map(([id, prompt, opts]) => ({
        id, prompt, correct: opts[0], options: shuffle(opts)
      }));
    }

    function stopSituations() {
      if (situationsInstance) {
        situationState = situationsInstance.getState();
        situationsInstance.destroy();
        situationsInstance = null;
      }
    }

    function snapshotCurrent() {
      const host = getScrollHost();
      const snap = {
        tab,
        focus,
        page,
        query: queryEl.value,
        fallbackEvent,
        scrollTop: host ? host.scrollTop : 0,
        label: tabs[tab] || '上一頁'
      };
      if (tab === 'situations' && situationsInstance) {
        situationState = situationsInstance.getState();
        snap.situationIndex = situationState.index;
        snap.label = '路口情境';
      }
      return snap;
    }

    function pushNav(nextTab, nextFocus = '', opts = {}) {
      if (!standalone) {
        navStack.push(snapshotCurrent());
        onStackChange(navStack.length);
      }
      stopSituations();
      tab = nextTab;
      focus = nextFocus;
      page = 0;
      fallbackEvent = opts.fallbackEvent || null;
      if (opts.clearQuery !== false) queryEl.value = opts.query ?? '';
      if (!standalone && (WIDE_TABS.has(tab) || opts.expand)) onExpandChange(true);
      render().then(() => {
        const host = getScrollHost();
        if (host) host.scrollTop = 0;
      });
    }

    function goBackInPanel() {
      if (!navStack.length) return false;
      stopSituations();
      const prev = navStack.pop();
      onStackChange(navStack.length);
      tab = prev.tab;
      focus = prev.focus;
      page = prev.page;
      fallbackEvent = prev.fallbackEvent;
      queryEl.value = prev.query || '';
      if (typeof prev.situationIndex === 'number') situationState.index = prev.situationIndex;
      render().then(() => {
        const host = getScrollHost();
        if (host && Number.isFinite(prev.scrollTop)) host.scrollTop = prev.scrollTop;
      });
      return true;
    }

    function navigate(key, opts = {}) {
      if (standalone) {
        if (location.hash === '#' + key) routeHash();
        else location.hash = key;
        return;
      }
      stopSituations();
      if (!opts.keepStack) {
        navStack.length = 0;
        onStackChange(0);
      }
      if (key.startsWith('article-')) {
        tab = 'articles';
        focus = key.slice(8);
      } else if (tabs[key]) {
        tab = key;
        focus = '';
      } else {
        tab = 'lessons';
        focus = key;
      }
      page = 0;
      fallbackEvent = null;
      if (opts.clearQuery !== false) queryEl.value = '';
      if (WIDE_TABS.has(tab) || queryEl.value.trim()) onExpandChange(true);
      render().then(() => {
        const host = getScrollHost();
        if (host) host.scrollTop = 0;
      });
    }

    function routeHash() {
      if (!standalone) return;
      refreshMaps();
      const hash = decodeURIComponent(location.hash.slice(1));
      if (hash.startsWith('article-') && articleMap?.has(hash.slice(8))) {
        tab = 'articles';
        focus = hash.slice(8);
      } else if (hasCoreRules() && lessons.some(([id]) => id === hash)) {
        tab = 'lessons';
        focus = hash;
      } else {
        tab = tabs[hash] ? hash : 'lessons';
        focus = '';
      }
      page = 0;
      queryEl.value = '';
      render();
    }

    function setLoading(message, retryFn = null) {
      if (standalone) return;
      if (!message) {
        loadingEl.hidden = true;
        loadingEl.replaceChildren();
        return;
      }
      loadingEl.hidden = false;
      loadingEl.replaceChildren();
      loadingEl.append(node('p', message));
      if (retryFn) {
        const row = node('div', null, 'row');
        row.append(
          makeBtn('重試載入', retryFn, 'primary'),
          makeBtn('返回座艙', onClose)
        );
        loadingEl.append(row);
      }
    }

    function pageList(items, build) {
      const total = items.length;
      countEl.textContent = total
        ? (page * pageSize + 1) + '–' + Math.min(total, (page + 1) * pageSize) + ' ／ ' + total + ' 筆'
        : '查無相符資料，請調整關鍵字。';
      const fragment = document.createDocumentFragment();
      items.slice(page * pageSize, (page + 1) * pageSize).forEach(item => fragment.append(build(item)));
      resultsEl.append(fragment);
      if (total <= pageSize) return;
      function jump(offset) {
        page += offset;
        render();
        countEl.scrollIntoView({ block: 'nearest' });
      }
      const prev = makeBtn('上一頁', () => jump(-1));
      const next = makeBtn('下一頁', () => jump(1));
      prev.disabled = page === 0;
      next.disabled = (page + 1) * pageSize >= total;
      pagingEl.append(prev, node('span', (page + 1) + ' / ' + Math.ceil(total / pageSize)), next);
    }

    function articleRow(a) {
      const source = sourceMap.get(a.law);
      const key = a.law + '-' + a.number;
      const section = node('details');
      const loadBody = () => {
        if (!section.open || section.children.length > 1) return;
        section.append(node('p', '法令版本施行日 ' + source.effective + '　｜　' + key, 'meta'));
        for (const [p, text] of a.paragraphs) {
          const part = node('p', (p ? '第 ' + p + ' 項　' : '') + text, 'quote');
          part.lang = 'ja';
          if (standalone) part.id = key + '-P' + p;
          section.append(part);
        }
        section.append(makeExternalLink('e-Gov 法令検索 ↗', 'https://laws.e-gov.go.jp/law/' + source.id));
      };
      section.append(node('summary', source.title + '　' + a.label + '　' + a.title));
      section.addEventListener('toggle', loadBody);
      if (focus === key) {
        section.open = true;
        loadBody();
      }
      return section;
    }

    function lessonCard(lesson, { highlighted = false } = {}) {
      const [id, title, when, summary, refs, source] = lesson;
      const article = node('article', null, highlighted ? 'hb-card hb-card-focus' : 'hb-card');
      if (standalone) article.id = id;

      const badge = node('small', '情境辨識｜' + when, 'hb-when');
      const heading = node('h2', title);
      const actionBox = node('p', summary, 'hb-summary');
      article.append(badge, heading, actionBox);

      // Show bundled offline sign preview for key driving signs when focused or in course view
      const signPreview = (highlighted || tab === 'course') ? findSignPreview(id) : null;
      if (signPreview) {
        const fig = node('div', null, 'hb-sign-preview');
        const img = node('img');
        img.src = signPreview.dataUri;
        img.alt = title + ' 法定標誌圖樣';
        img.loading = 'lazy';
        fig.append(img, node('small', '本機法定圖樣：' + signPreview.caption));
        article.append(fig);
      }

      // Expandable detailed legal basis, date, local rule link, review status, and official links
      const row = node('div', null, 'row hb-refs');
      refs.forEach(ref => {
        const [i, number] = ref.split(':');
        const law = LAW_SOURCES[Number(i)];
        const key = law.id + '-' + number;
        const a = articleMap.get(key);
        if (a) {
          if (standalone) {
            const linkEl = node('a', law.title + ' ' + a.label);
            linkEl.href = '#article-' + key;
            row.append(linkEl);
          } else {
            row.append(makeBtn(law.title + ' ' + a.label, () => pushNav('articles', key, { expand: true }), 'hb-chip'));
          }
        }
      });
      if (!standalone && ['chains', 'closure', 'parking', 'speed'].includes(id)) {
        row.append(makeBtn('查看地方規則', () => pushNav('regions', '', { expand: true }), 'hb-chip'));
      }
      if (source) row.append(makeExternalLink('官方解說 ↗', source));

      if (standalone) {
        article.append(row);
      } else {
        const metaDetails = node('details', null, 'hb-more');
        metaDetails.open = highlighted;
        metaDetails.append(node('summary', '條文依據、適用日期與審查資訊'));
        const courseDateText = routeContext?.date ? '課程基準日 ' + routeContext.date + '　｜　' : '';
        metaDetails.append(
          node('p', courseDateText + '教材基準日 ' + RULE_DATE + '　｜　版本 ' + COURSE_EDITION + '　｜　試用版（待雙審）', 'meta'),
          row
        );
        article.append(metaDetails);
      }
      return article;
    }

    function signGroup(table, q) {
      const d = node('details');
      d.append(node('summary', table.title + '　' + table.appendix));
      d.addEventListener('toggle', () => {
        if (!d.open || d.children.length > 1) return;
        const wrap = node('div', null, 'tablewrap');
        const element = node('table');
        element.lang = 'ja';
        table.rows.forEach((row, n) => {
          const tr = node('tr');
          if (standalone) tr.id = table.id + '-R' + (n + 1);
          row.forEach(cell => {
            const td = node('td', cell.text);
            td.rowSpan = cell.rowspan || 1;
            td.colSpan = cell.colspan || 1;
            if (q && normalize(cell.text).includes(q)) td.style.background = '#fff2bf';
            (cell.pictures || []).forEach(src => {
              const a = node('a');
              a.href = 'https://laws.e-gov.go.jp/api/2/attachment/' + LAW_SOURCES[3].revision + '?src=' + encodeURIComponent(src);
              a.target = '_blank';
              a.rel = 'noopener noreferrer';
              a.title = '開啟官方原始圖檔（需連線）';
              const img = node('img');
              img.alt = table.title + ' 法定圖樣 ' + src.split('/').pop();
              img.loading = 'lazy';
              img.src = 'data:image/jpeg;base64,' + SIGN_PICTURES[src];
              a.append(img);
              td.append(a);
            });
            tr.append(td);
          });
          element.append(tr);
        });
        wrap.append(element);
        d.append(wrap);
      });
      return d;
    }

    function showQuiz() {
      if (!quiz.order.length) restartQuiz();
      const q = quiz.order[quiz.index];
      if (!q) {
        resultsEl.append(
          node('h2', '自測完成　' + quiz.score + ' / ' + quiz.order.length),
          makeBtn('重新測驗', () => { restartQuiz(); render(); }, 'primary')
        );
        return;
      }
      countEl.textContent = '第 ' + (quiz.index + 1) + ' 題 ／ ' + quiz.order.length + ' 題';
      const box = node('article', null, 'hb-card');
      box.append(node('h2', q.prompt));
      const choices = node('div', null, 'choices');
      q.options.forEach(option => {
        const b = makeBtn(option, () => {
          if (quiz.choice !== null) return;
          quiz.choice = option;
          if (option === q.correct) quiz.score++;
          render();
        });
        b.disabled = quiz.choice !== null;
        choices.append(b);
      });
      box.append(choices);
      if (quiz.choice !== null) {
        const ok = quiz.choice === q.correct;
        box.append(node('p', ok ? '答對了。' : '你選了「' + quiz.choice + '」。正確答案為「' + q.correct + '」。', 'answer'));
        const matched = lessons.find(l => l[0] === q.id);
        if (matched) box.append(lessonCard(matched, { highlighted: true }));
        box.append(makeBtn(quiz.index === quiz.order.length - 1 ? '查看結果' : '下一題', () => {
          quiz.index++;
          quiz.choice = null;
          render();
        }, 'primary'));
      }
      resultsEl.append(box);
    }

    function materialCard(item) {
      const source = sourceMap.get(item.law);
      const details = node('details');
      details.append(node('summary', source.title + '　' + item.title));
      details.addEventListener('toggle', () => {
        if (!details.open || details.children.length > 1) return;
        details.append(node('p', item.kind + '　' + item.law + '／' + item.id + '　｜　' + source.revision, 'meta'));
        for (const [ref, label, text] of item.parts) {
          if (text) {
            const quote = node('p', (label || ref) + '　' + text, 'quote');
            quote.lang = 'ja';
            details.append(quote);
          }
        }
        for (const [index, src] of (item.files || []).entries()) {
          const url = 'https://laws.e-gov.go.jp/api/2/attachment/' + source.revision + '?src=' + encodeURIComponent(src);
          details.append(makeExternalLink('官方附件 ' + (index + 1) + ' ↗', url), document.createTextNode('　'));
        }
        details.append(makeExternalLink('固定版本 XML ↗', 'https://laws.e-gov.go.jp/api/2/law_file/xml/' + source.revision));
      });
      return details;
    }

    function regionalCard(region, url, name, item, q) {
      const box = node('article', null, 'hb-card');
      box.append(node('h3', region), makeExternalLink(name + ' ↗', url));
      if (!item) { box.append(node('p', '待取得法規資料')); return box; }
      box.append(node('h4', item.title));
      box.append(node('p', item.kind + '　' + item.reference + '　｜　收錄日 ' + REGIONAL_COLLECTED + '　｜　雙審待辦', 'meta'));
      if (item.version) box.append(node('p', '來源所載日期 ' + item.version, 'meta'));
      box.append(node('p', item.summary));
      box.append(makeExternalLink('查看官方出處 ↗', item.url));
      if (item.text) {
        const quote = node('p', item.text, 'quote');
        quote.lang = 'ja';
        box.append(quote);
      }
      if (item.articles.length) {
        const entries = q ? item.articles.filter(([no, text]) => normalize(no + ' ' + text).includes(q)) : item.articles;
        const details = node('details');
        details.append(node('summary', '瀏覽主文索引（' + (entries.length || item.articles.length) + ' 條）'));
        details.addEventListener('toggle', () => {
          if (!details.open || details.children.length > 1) return;
          for (const [id, text] of entries.length ? entries : item.articles) {
            const article = node('p', id + '　' + text, 'quote');
            article.lang = 'ja';
            details.append(article);
          }
        });
        box.append(details);
      }
      return box;
    }

    function renderCoverage() {
      const n = LAW_ARTICLES.reduce((sum, a) => sum + a.paragraphs.length, 0);
      const materialCount = hasNationalMaterial() ? NATIONAL_MATERIAL.length : 550;
      const p = node('section', null, 'panel');
      p.append(
        node('h2', '本版收錄範圍'),
        node('p', '基準日 ' + RULE_DATE + '　｜　教材版 ' + COURSE_EDITION),
        node('p', '四部全國法令主文共 ' + LAW_ARTICLES.length + ' 條、' + n + ' 項。標誌、區畫線與道路標示命令的六份別表包含 ' + SIGN_TABLES.length + ' 組表格，並附同版官方圖樣。另有 ' + materialCount + ' 則附則及附件索引可查。'),
        node('p', '繁中課程解說 ' + lessons.length + ' 筆，完成雙人審核 0 筆。地方收錄 47 / 47 個官方來源，其中 29 地可查主文、14 地有官方節錄或修訂公報、4 地有官方說明。全數待雙審。全國條項、圖號、補助條件及例外尚待逐項界定；法定規則與可操作情境的完整分母仍待審定。'),
        node('p', '目前教材為試用版。原文索引保留來源版本；個別條項的生效、失效與地方例外仍須由審查者核對。')
      );
      resultsEl.append(p);
      LAW_SOURCES.forEach(s => {
        const box = node('article', null, 'hb-card');
        box.append(
          node('h3', s.title),
          node('p', '版本施行日 ' + s.effective + '　｜　' + s.revision, 'meta'),
          makeExternalLink('e-Gov 官方法源 ↗', 'https://laws.e-gov.go.jp/law/' + s.id),
          document.createTextNode('　'),
          makeExternalLink('取得固定版本 XML ↗', 'https://laws.e-gov.go.jp/api/2/law_file/xml/' + s.revision)
        );
        resultsEl.append(box);
      });
    }

    function renderFallbackBanner() {
      if (!fallbackEvent) return;
      const box = node('section', null, 'panel hb-fallback');
      box.append(
        node('h2', '原紀錄依據（此舊回放主題未對應現行章節）'),
        node('p', '事件內容：' + (fallbackEvent.message || '—')),
        node('p', '原紀錄規則：' + (fallbackEvent.rule || '無規則文字'), 'answer'),
        node('p', '課程日期：' + (fallbackEvent.date || '未知') + '　｜　規則版本：' + (fallbackEvent.ruleVersion || '未知'), 'meta'),
        node('p', '你可以在上方搜尋欄輸入關鍵字，直接搜尋整本本機手冊與日文法條。')
      );
      resultsEl.append(box);
    }

    async function render() {
      const token = ++renderToken;
      stopSituations();

      // Update navigation tabs
      navEl.replaceChildren();
      Object.entries(tabs).forEach(([key, name]) => {
        const b = makeBtn(name, () => navigate(key));
        if (key === tab) b.setAttribute('aria-current', 'page');
        navEl.append(b);
      });

      if (subBackBarEl) {
        subBackBarEl.replaceChildren();
        if (navStack.length) {
          const prev = navStack.at(-1);
          subBackBarEl.hidden = false;
          subBackBarEl.append(makeBtn('← 返回' + prev.label, goBackInPanel, 'hb-back-step'));
        } else {
          subBackBarEl.hidden = true;
        }
      }

      searchBarEl.hidden = tab === 'coverage' || tab === 'quiz' || tab === 'situations';
      resultsEl.replaceChildren();
      pagingEl.replaceChildren();
      countEl.textContent = '';

      // Lazy load required local scripts
      try {
        if (tab === 'situations') {
          if (!hasSituations()) {
            setLoading('載入本機路口情境模組中…');
            await ensureSituations();
          }
        } else {
          if (!hasCoreRules()) {
            setLoading('載入本機交通手冊資料中（首次約 9 MB）…');
            await ensureCoreRules();
          }
          if (tab === 'regions' && !hasRegionalRules()) {
            setLoading('載入本機 47 都道府縣地方規則中…');
            await ensureRegionalRules();
          }
          if (tab === 'material' && !hasNationalMaterial()) {
            setLoading('載入本機附則與附件索引中…');
            await ensureNationalMaterial();
          }
        }
      } catch (err) {
        if (token !== renderToken) return;
        setLoading(err.message + '。請確認檔案完整後重試。', () => render());
        return;
      }

      if (token !== renderToken) return;
      setLoading('');
      refreshMaps();

      if (tab === 'situations') {
        countEl.textContent = '互動俯視路口決策練習（本機離線載入）';
        situationsInstance = window.mountSituations(resultsEl, {
          initialState: situationState,
          onOpenReference: ({ lessonId, articleKey }) => {
            if (lessonId) pushNav('lessons', lessonId, { expand: false });
            else if (articleKey) pushNav('articles', articleKey, { expand: true });
          }
        });
        return;
      }

      const q = normalize(queryEl.value.trim());
      if (fallbackEvent) renderFallbackBanner();

      if (focus) {
        const showAllLabel = tab === 'lessons' && !standalone ? '顯示全部主題' : '顯示全部' + (tabs[tab] || '項目');
        pagingEl.append(makeBtn(showAllLabel, () => {
          focus = '';
          fallbackEvent = null;
          page = 0;
          if (standalone) navigate(tab);
          else render();
        }));
      }

      const matches = (...values) => !q || values.some(v => normalize(v).includes(q));

      if (tab === 'course') {
        const ids = COURSE_TOPICS[routeContext?.route] || COURSE_TOPICS.winterCity;
        const header = node('section', null, 'panel hb-course-banner');
        header.append(
          node('h2', routeContext?.routeName ? '本次課程：' + routeContext.routeName : '本次課程重點'),
          node('p', '優先列出本路線會遇到的交通規則與操作重點；輸入關鍵字即可搜尋全部主題與法條。', 'meta')
        );
        const quickRow = node('div', null, 'row');
        quickRow.append(
          makeBtn('路口俯視情境題', () => pushNav('situations', '', { expand: true }), 'hb-chip'),
          makeBtn('查閱法定標誌圖樣', () => pushNav('signs', '', { expand: true }), 'hb-chip'),
          makeBtn('搜尋全部 29 則主題', () => { navigate('lessons'); queryEl.focus({ preventScroll: true }); }, 'hb-chip')
        );
        header.append(quickRow);
        if (!q) resultsEl.append(header);

        const pool = q
          ? lessons.filter(l => matches(...l.slice(0, 4)))
          : ids.map(id => lessons.find(l => l[0] === id)).filter(Boolean);

        if (q) {
          const artMatches = LAW_ARTICLES.filter(a => {
            const key = a.law + '-' + a.number;
            return matches(a.label, a.title, key, '第' + a.number.replaceAll('_', '之') + '條', sourceMap.get(a.law).title, ...a.paragraphs.map(p => p[1]));
          }).length;
          const signMatches = SIGN_TABLES.filter(t => matches(t.title, t.appendix, ...t.rows.flat().map(c => c.text))).length;
          const cross = node('div', null, 'row hb-cross-search');
          cross.append(
            node('small', '跨章節符合：'),
            makeBtn('日文法條 (' + artMatches + ')', () => pushNav('articles', '', { query: queryEl.value, clearQuery: false, expand: true }), 'hb-chip'),
            makeBtn('標誌與標線 (' + signMatches + ')', () => pushNav('signs', '', { query: queryEl.value, clearQuery: false, expand: true }), 'hb-chip'),
            makeBtn('查地方規則', () => pushNav('regions', '', { query: queryEl.value, clearQuery: false, expand: true }), 'hb-chip')
          );
          resultsEl.append(cross);
        }
        pageList(pool, l => lessonCard(l, { highlighted: focus === l[0] }));
        return;
      }

      if (tab === 'lessons') {
        const list = lessons.filter(l => (!focus || l[0] === focus) && matches(...l.slice(0, 4)));
        pageList(list, l => lessonCard(l, { highlighted: focus === l[0] }));
      }
      if (tab === 'articles') {
        pageList(LAW_ARTICLES.filter(a => {
          const key = a.law + '-' + a.number;
          return (!focus || focus === key) && matches(
            a.label, a.title, key, '第' + a.number.replaceAll('_', '之') + '條',
            sourceMap.get(a.law).title, ...a.paragraphs.map(p => p[1])
          );
        }), articleRow);
      }
      if (tab === 'signs') {
        pageList(SIGN_TABLES.filter(t => matches(t.title, t.appendix, ...t.rows.flat().map(c => c.text))), t => signGroup(t, q));
      }
      if (tab === 'regions') {
        const regions = POLICE_DIRECTORY.map(([url, name]) => {
          const region = name === '警視庁' ? '東京都' : name.replace(/警察$/, '');
          return { url, name, region, item: regionalMap.get(region) };
        });
        pageList(regions.filter(({ region, url, item }) => matches(
          region, url, item?.title, item?.reference, item?.summary, item?.text,
          item?.articles.map(([ref, text]) => ref + ' ' + text).join(' ')
        )), ({ region, url, name, item }) => regionalCard(region, url, name, item, q));
      }
      if (tab === 'coverage') renderCoverage();
      if (tab === 'material') {
        pageList(NATIONAL_MATERIAL.filter(item => matches(
          item.title, item.kind, sourceMap.get(item.law).title,
          item.parts.map(([ref, label, text]) => ref + ' ' + label + ' ' + text).join(' ')
        )), materialCard);
      }
      if (tab === 'quiz') showQuiz();
    }

    queryEl.addEventListener('input', () => {
      focus = '';
      page = 0;
      if (!standalone && queryEl.value.trim()) onExpandChange(true);
      render();
    });

    if (standalone) {
      window.addEventListener('hashchange', routeHash);
      routeHash();
    }

    return {
      open(opts = {}) {
        routeContext = opts.context || routeContext;
        stopSituations();
        navStack.length = 0;
        onStackChange(0);
        fallbackEvent = null;
        page = 0;
        queryEl.value = '';

        const targetTab = opts.tab || (opts.topicId ? 'lessons' : 'course');
        tab = tabs[targetTab] ? targetTab : 'lessons';
        focus = '';

        const finishOpen = async () => {
          if (opts.topicId) {
            try {
              if (!hasCoreRules()) {
                setLoading('載入本機交通手冊資料中（首次約 9 MB）…');
                await ensureCoreRules();
                setLoading('');
                refreshMaps();
              }
              const exists = lessons.some(([id]) => id === opts.topicId);
              if (exists) {
                tab = 'lessons';
                focus = opts.topicId;
                onExpandChange(false);
              } else if (opts.fallbackEvent) {
                tab = 'lessons';
                focus = '';
                fallbackEvent = opts.fallbackEvent;
                onExpandChange(true);
              } else {
                tab = 'course';
                focus = '';
                onExpandChange(false);
              }
            } catch (err) {
              setLoading(err.message + '。請確認檔案完整後重試。', finishOpen);
              return;
            }
          } else {
            onExpandChange(WIDE_TABS.has(tab));
          }
          await render();
          const host = getScrollHost();
          if (host) host.scrollTop = 0;
        };
        return finishOpen();
      },
      goBackInPanel,
      hasBackStack() { return navStack.length > 0; },
      stopAnimations() { stopSituations(); },
      focusSearch() { if (!searchBarEl.hidden) queryEl.focus({ preventScroll: true }); },
      getState() { return { tab, focus, query: queryEl.value, page, stackDepth: navStack.length }; }
    };
  }

  return { mount, loadLocalScript, COURSE_TOPICS };
})();
