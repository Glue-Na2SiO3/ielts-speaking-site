/* 慢慢说 · 逻辑 */

/* ---------------- 存储（服务端优先，localStorage 兜底） ---------------- */
let UID = localStorage.getItem('manshuo.uid') || '';
const LS_KEY = 'manshuo.speaking.v1' + (UID ? '.' + UID : '');
const LS_TOKEN = 'manshuo.token';
const DEFAULT_STORE = { answers: {}, done: {}, reports: {} };
let store = loadStore();

const API = { on: false, token: localStorage.getItem(LS_TOKEN) || '', llm: false, asr: false };
let ME = null;

/* 每题的历史分数（服务端 reports），用于显示「上次 x.x 分」 */
const HIST = {};
/* 服务端 /api/stats 的最近一次结果（今日进度、连续打卡、平均分） */
let SERVER_STATS = null;

/* 重点题收藏（在线同步服务端，离线时退回本机缓存） */
const FAV = new Set();
/* 我的表达本：收藏的好句 / 句型（在线同步服务端 /api/phrases，离线存本机缓存） */
let PHRASE_BOOK = [];
function phraseKey() { return scopedKey('manshuo.phrases.v1'); }
function normPhrase(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }
function loadPhrasesLocal() {
  try {
    const raw = localStorage.getItem(phraseKey());
    const arr = raw ? JSON.parse(raw) : [];
    PHRASE_BOOK = Array.isArray(arr) ? arr.filter(x => x && typeof x.text === 'string') : [];
  } catch (e) { PHRASE_BOOK = []; }
}
function savePhrasesLocal() {
  try { localStorage.setItem(phraseKey(), JSON.stringify(PHRASE_BOOK)); } catch (e) {}
}
function phraseHas(text) {
  const t = normPhrase(text);
  return !!t && PHRASE_BOOK.some(p => normPhrase(p.text) === t);
}
function paintPhrasesDot() {
  const dot = document.getElementById('phrasesDot');
  if (dot) dot.classList.toggle('on', PHRASE_BOOK.length > 0);
}
(function loadFavLocal() {
  try {
    const raw = localStorage.getItem(scopedKey('manshuo.fav.v1'));
    if (raw) (JSON.parse(raw) || []).forEach(k => FAV.add(k));
  } catch (e) { /* 忽略损坏缓存 */ }
})();
function saveFavLocal() {
  try { localStorage.setItem(scopedKey('manshuo.fav.v1'), JSON.stringify(Array.from(FAV))); } catch (e) {}
}
async function toggleFavorite(qid, quiet) {
  const on = !FAV.has(qid);
  if (API.on) {
    try {
      await apiSend(on ? 'PUT' : 'DELETE', '/api/favorites/' + encodeURIComponent(qid));
    } catch (e) {
      toast('收藏操作失败：' + e.message);
      return undefined;
    }
  }
  if (on) FAV.add(qid); else FAV.delete(qid);
  saveFavLocal();
  if (!quiet) toast(on ? '已收藏为重点题，可在「已收藏」筛选里找到' : '已取消收藏');
  render();
  return on;
}

function loadStore() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return JSON.parse(JSON.stringify(DEFAULT_STORE));
    const s = JSON.parse(raw);
    return Object.assign(JSON.parse(JSON.stringify(DEFAULT_STORE)), s);
  } catch (e) {
    return JSON.parse(JSON.stringify(DEFAULT_STORE));
  }
}
function saveStore() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(store)); } catch (e) {}
}

/* 按用户隔离的本地缓存 key：待同步答案 / 设置 / 考试日期 */
function scopedKey(base) { return base + (UID ? '.' + UID : ''); }
function pendingKey() { return scopedKey('manshuo.pending.v1'); }
function profileKey() { return scopedKey('manshuo.profile'); }
function examKey() { return scopedKey('manshuo.examDate'); }

/* 待同步队列：key -> 最新 HTML。只同步真正离线/失败过的答案，
   避免"删库重来"后被浏览器里的旧缓存又把答案悄悄灌回去。 */
function loadPending() {
  try {
    const raw = localStorage.getItem(pendingKey());
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch (e) { return {}; }
}
function savePendingMap(map) {
  try {
    if (Object.keys(map).length) localStorage.setItem(pendingKey(), JSON.stringify(map));
    else localStorage.removeItem(pendingKey());
  } catch (e) {}
}
function markPending(key, content) {
  const map = loadPending();
  map[key] = content;
  savePendingMap(map);
}
function unmarkPending(key) {
  const map = loadPending();
  if (key in map) { delete map[key]; savePendingMap(map); }
}

function apiHeaders() {
  const h = { 'Content-Type': 'application/json' };
  if (API.token) h['X-Access-Token'] = API.token;
  if (UID) h['X-User-Id'] = UID;
  return h;
}

async function readError(r) {
  let detail = '';
  try {
    const j = await r.json();
    detail = j.detail || j.message || '';
  } catch (e) { /* 忽略 */ }
  const err = new Error(detail || ('HTTP ' + r.status));
  err.status = r.status;
  return err;
}

/* v3.16 首屏启动骨架屏（与 index.html 里的静态首屏一致，连接本机服务期间显示） */
const BOOT_SKELETON_HTML = `
  <div class="boot-skel" aria-hidden="true">
    <div class="boot-cards">
      <div class="boot-card"><div class="sk sk-line short"></div><div class="sk sk-title"></div><div class="sk sk-line"></div></div>
      <div class="boot-card"><div class="sk sk-line short"></div><div class="sk sk-title"></div><div class="sk sk-line"></div></div>
      <div class="boot-card"><div class="sk sk-line short"></div><div class="sk sk-title"></div><div class="sk sk-line"></div></div>
    </div>
    <div class="boot-panel"><div class="sk sk-title"></div><div class="sk sk-line"></div><div class="sk sk-line"></div><div class="sk sk-line short"></div></div>
    <div class="boot-panel"><div class="sk sk-title"></div><div class="sk sk-line"></div><div class="sk sk-line short"></div></div>
  </div>
  <div class="boot-hint" id="bootHint">正在连接本机服务，马上就好…</div>`;

/* v3.11 弱网 / 超时保护：普通请求 25 秒、AI 复盘与追问 70 秒、录音上传 120 秒，超时给出中文提示并走降级 */
const API_TIMEOUT = 25000;
function apiTimeoutFor(path) {
  if (/^\/api\/(review|followup|ai\/test)/.test(path)) return 70000;
  if (/^\/api\/practice/.test(path)) return 120000;
  return API_TIMEOUT;
}
async function fetchTimed(url, opt, ms) {
  const ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  let timer = 0;
  if (ctl) {
    opt = Object.assign({}, opt, { signal: ctl.signal });
    timer = setTimeout(() => { try { ctl.abort(); } catch (e) {} }, ms);
  }
  try {
    return await fetch(url, opt);
  } catch (e) {
    if (ctl && ctl.signal && ctl.signal.aborted) {
      const err = new Error('请求超时（' + Math.max(1, Math.round(ms / 1000)) + ' 秒），请检查网络或稍后重试');
      err.timeout = true;
      throw err;
    }
    if (e && (e.name === 'AbortError' || /aborted|timeout/i.test(String(e.message || '')))) {
      const err = new Error('请求超时（' + Math.max(1, Math.round(ms / 1000)) + ' 秒），请检查网络或稍后重试');
      err.timeout = true;
      throw err;
    }
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
async function apiGet(path, timeoutMs) {
  const r = await fetchTimed(path, { headers: apiHeaders(), cache: 'no-store' }, timeoutMs || apiTimeoutFor(path));
  if (!r.ok) throw await readError(r);
  return r.json();
}

async function apiSend(method, path, body, isForm, timeoutMs) {
  const headers = isForm
    ? Object.assign({}, API.token ? { 'X-Access-Token': API.token } : {}, UID ? { 'X-User-Id': UID } : {})
    : apiHeaders();
  const opt = { method, headers };
  if (body !== undefined) opt.body = isForm ? body : JSON.stringify(body);
  const r = await fetchTimed(path, opt, timeoutMs || apiTimeoutFor(path));
  if (!r.ok) throw await readError(r);
  return r.json();
}

function savedLabel() {
  return API.on ? '已保存到服务端' : '已保存在此浏览器';
}

function setSync(text, tone) {
  const node = document.getElementById('syncState');
  if (!node) return;
  node.textContent = text;
  node.style.color = tone === 'warn' ? '#B4795C' : tone === 'ok' ? '#7C8A66' : '';
}

/* 启动时把服务端状态灌进内存；没登录就先让用户选人 */
async function boot() {
  const w0 = document.getElementById('work');
  if (w0) { w0.setAttribute('aria-busy', 'true'); w0.innerHTML = BOOT_SKELETON_HTML; }
  try {
    const health = await apiGet('/api/health');
    API.on = true;
    API.llm = !!(health.llm && health.llm.enabled);
    API.asr = !!(health.asr && health.asr.enabled);

    /* 服务端设置了 ACCESS_TOKEN 时，先让用户输入口令（存本地，之后自动带上） */
    if (health.auth && !API.token) { showTokenPrompt(); return; }

    if (!UID) { showLogin(); return; }

    const s = await apiGet('/api/state');
    ME = s.user || null;
    SERVER_STATS = s.stats || null;
    FAV.clear();
    (s.favorites || []).forEach(k => FAV.add(k));
    saveFavLocal();
    PHRASE_BOOK = Array.isArray(s.phrases) ? s.phrases.filter(x => x && typeof x.text === 'string') : [];
    savePhrasesLocal();
    paintPhrasesDot();
    paintUserChip();
    Object.keys(HIST).forEach(k => delete HIST[k]);
    (s.reports || []).forEach(r => {
      if (!r || !r.question_id) return;
      (HIST[r.question_id] = HIST[r.question_id] || []).push(r);
    });
    hydrateOfflineHist();
    const flat = {};
    Object.keys(s.answers || {}).forEach(k => { flat[k] = sanitizeAnswerHTML(s.answers[k].content || ''); });
    /* 只合并真正待同步的本地修改；服务端没有、也不在待同步队列里的旧缓存直接丢弃 */
    const pendingMap = loadPending();
    Object.keys(pendingMap).forEach(k => {
      if (typeof pendingMap[k] === 'string') pendingAnswers.set(k, sanitizeAnswerHTML(pendingMap[k]));
    });
    store.answers = Object.assign(flat, Object.fromEntries(pendingAnswers));
    saveStore();
    if (pendingAnswers.size) {
      setSync('正在同步本地暂存的答案…', 'ok');
      flushAnswers();
    }
    /* v3.16 首屏提速：AI 配置 / 个人设置 / 自建题库三个请求互不依赖，并行拉取（原来串行等 3 个来回） */
    setSync('正在载入个人设置与题库…', 'ok');
    await Promise.all([loadAI(), loadProfile(), loadBank()]);   // 每个人的 Key 各存各的，以自己那份为准
    setSync(API.llm ? '✓ 后端已连接 · AI 复盘在线' : '✓ 后端已连接 · 复盘走本地规则（点左下角设置）', 'ok');
    if (PROF.exam_date) examDate = PROF.exam_date;
    render();
  } catch (e) {
    if (e && e.status === 401) {
      if (/口令/.test(e.message || '')) {
        showTokenPrompt('访问口令不正确，请重新输入');
        return;
      }
      UID = '';
      localStorage.removeItem('manshuo.uid');
      showLogin();
      return;
    }
    API.on = false;
    setSync(e && e.timeout ? '连接超时 · 已切到离线模式（数据先存本机）' : '离线模式 · 数据只存本机浏览器', 'warn');
    showOfflineBar(e && e.timeout ? '连接本机服务超时，已先切到离线模式（练习记录暂时存浏览器里）' : undefined);
  }
}

/* 访问口令输入页：只在服务端配置了 ACCESS_TOKEN 时出现 */
function showTokenPrompt(message) {
  const card = document.getElementById('loginCard');
  const wrap = document.getElementById('loginOverlay');
  if (!card || !wrap) return;
  wrap.classList.add('show');
  card.innerHTML = `
    <div class="login-brand">
      <div class="login-mark">慢</div>
      <div>
        <div class="login-title">需要访问口令</div>
        <div class="login-sub">这个站开启了访问口令保护，输入后才能进入</div>
      </div>
    </div>
    ${message ? `<div class="login-msg">${esc(message)}</div>` : ''}
    <div class="login-new">
      <input id="accessTokenInput" type="password" autocomplete="off" placeholder="输入访问口令" aria-label="访问口令">
      <button class="login-create" id="tokenSaveBtn" type="button">进入</button>
    </div>
    <div class="login-foot">口令只保存在这台浏览器里，之后每次请求自动携带；想换口令重新打开页面输入即可。</div>`;
  const save = () => {
    const input = document.getElementById('accessTokenInput');
    const v = (input.value || '').trim();
    if (!v) { input.focus(); return; }
    API.token = v;
    try { localStorage.setItem(LS_TOKEN, v); } catch (e) {}
    location.reload();
  };
  document.getElementById('tokenSaveBtn').onclick = save;
  const input = document.getElementById('accessTokenInput');
  input.onkeydown = (ev) => { if (ev.key === 'Enter') save(); };
  input.focus();
}

function showOfflineBar(msg) {
  let bar = document.getElementById('offlineBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'offlineBar';
    bar.className = 'offline-bar';
    document.body.appendChild(bar);
  }
  bar.innerHTML = `<span><b>没连上本机服务</b> · ${esc(msg || '练习记录暂时只存在浏览器里')}；先开「启动网站.bat」，再点重试</span><button id="offlineRetry" type="button">重试</button>`;
  const b = document.getElementById('offlineRetry');
  if (b) b.onclick = () => location.reload();
}

/* ---------------- 用户登录 / 切换 / 注销 ---------------- */
function paintUserChip() {
  const name = document.getElementById('userName');
  const av = document.getElementById('userAvatar');
  const tname = document.getElementById('topName');
  const tav = document.getElementById('topAvatar');
  const label = ME ? ME.name : '未登录';
  if (name) name.textContent = label;
  if (av) av.textContent = label.slice(0, 1);
  if (tname) tname.textContent = label;
  if (tav) tav.textContent = label.slice(0, 1);
}

async function showLogin(message) {
  const card = document.getElementById('loginCard');
  const wrap = document.getElementById('loginOverlay');
  if (!card || !wrap) return;
  wrap.classList.add('show');
  setSync('还没选用户', 'warn');

  let users = [];
  try {
    const d = await apiGet('/api/users');
    users = d.users || [];
  } catch (e) {
    if (e && e.status === 401 && /口令/.test(e.message || '')) {
      showTokenPrompt('访问口令不正确，请重新输入');
      return;
    }
    card.innerHTML = `<div class="login-title">连不上后端</div><div class="login-tip">先把「启动网站.bat」的黑窗口开着，再刷新页面。</div>
      <div class="login-tip" style="margin-top:12px">如果是纯离线使用，可以直接关掉这个窗口继续写。</div>
      <button class="login-create" id="offlineContinueBtn" type="button" style="margin-top:14px">继续离线使用</button>`;
    const offlineBtn = document.getElementById('offlineContinueBtn');
    if (offlineBtn) offlineBtn.onclick = () => wrap.classList.remove('show');
    return;
  }

  const fmt = s => (s ? String(s).slice(0, 10) : '还没练过');
  card.innerHTML = `
    <div class="login-brand">
      <div class="login-mark">慢</div>
      <div>
        <div class="login-title">慢慢说 · 雅思口语练习</div>
        <div class="login-sub">选一个名字进去，练习记录各记各的</div>
      </div>
    </div>
    ${message ? `<div class="login-msg">${esc(message)}</div>` : ''}
    <div class="login-list">
      ${users.length ? users.map(u => `
        <div class="login-user" data-id="${u.id}">
          <div class="login-avatar">${esc(u.name.slice(0, 1))}</div>
          <div class="login-info">
            <div class="login-name">${esc(u.name)}${String(u.id) === String(UID) ? '<span class="login-cur">上次在用</span>' : ''}</div>
            <div class="login-meta">已写 ${u.answered} 题 · 复盘 ${u.reports} 次 · ${fmt(u.last_active)}</div>
          </div>
          <button class="login-enter" data-id="${u.id}" type="button">进入</button>
          <button class="login-del" data-del="${u.id}" type="button" title="注销并删除全部记录">注销</button>
        </div>`).join('') : '<div class="login-empty">还没有用户，先建一个吧</div>'}
    </div>
    <div class="login-new">
      <input id="newUserName" maxlength="20" placeholder="新用户的名字，比如 小魏" aria-label="新用户的名字（最多 20 个字）">
      <button class="login-create" id="newUserBtn" type="button">新建用户</button>
    </div>
    <div class="login-foot">每人一份独立记录：答案、复盘、自建题库、考试日期都分开。注销会把那个人的东西全部删掉，删了拿不回来。</div>`;

  const enter = id => {
    UID = String(id);
    localStorage.setItem('manshuo.uid', UID);
    location.reload();
  };

  /* 注销时把这个人留在浏览器里的缓存也清掉，别只是删了数据库 */
  const purgeLocal = id => {
    const marks = [
      'manshuo.speaking.v1.' + id, 'manshuo.profile.' + id,
      'manshuo.examDate.' + id, 'manshuo.pending.v1.' + id,
      'manshuo.pos.v1.' + id, 'manshuo.fav.v1.' + id,
      'manshuo.onboard.v1.' + id, 'manshuo.sound.v1.' + id
    ];
    try {
      Object.keys(localStorage).forEach(k => {
        if (marks.some(m => k === m || k.startsWith(m + '.'))) localStorage.removeItem(k);
      });
      if (String(id) === String(UID)) {
        localStorage.removeItem('manshuo.uid');
        localStorage.removeItem('manshuo.guide');
      }
    } catch (e) {}
  };

  card.querySelectorAll('.login-enter, .login-user').forEach(node => {
    if (node.classList.contains('login-del')) return;
    node.onclick = (ev) => {
      ev.stopPropagation();
      const id = node.dataset.id || node.closest('.login-user')?.dataset.id;
      if (id) enter(id);
    };
  });

  card.querySelectorAll('.login-del').forEach(btn => {
    btn.onclick = async (ev) => {
      ev.stopPropagation();
      const id = btn.dataset.del;
      if (btn.dataset.confirm !== '1') {
        btn.dataset.confirm = '1';
        btn.textContent = '确定删除？';
        btn.title = '再点一次就删掉这个人的全部记录';
        setTimeout(() => { if (btn.isConnected) { btn.dataset.confirm = ''; btn.textContent = '注销'; btn.title = '注销并删除全部记录'; } }, 4000);
        return;
      }
      try {
        await apiSend('DELETE', '/api/users/' + id);
        purgeLocal(id);
        if (String(id) === String(UID)) {
          // 删的是当前用户：清掉身份并整页重来，避免页面里还留着这个人的内容
          UID = '';
          localStorage.removeItem('manshuo.uid');
          location.reload();
          return;
        }
        showLogin('已注销，那个人的记录都删掉了');
      } catch (e) {
        btn.textContent = '注销';
        btn.title = '注销并删除全部记录';
        btn.dataset.confirm = '';
        showLogin(e.message);
      }
    };
  });

  const create = async () => {
    const input = document.getElementById('newUserName');
    const name = input.value.trim();
    if (!name) { input.focus(); return; }
    try {
      const d = await apiSend('POST', '/api/users', { name });
      enter(d.user.id);
    } catch (e) {
      showLogin(e.message);
    }
  };
  document.getElementById('newUserBtn').onclick = create;
  document.getElementById('newUserName').onkeydown = (ev) => {
    if (ev.key === 'Enter') create();
  };
}

document.addEventListener('click', (e) => {
  if (e.target.closest('#userChip') || e.target.closest('#topUser')) showLogin();
});

/* 写答案：本地立刻生效，服务端 500ms 防抖同步 */
const pendingAnswers = new Map();
let syncTimer = null;

function setSavedFlag(text) {
  const flag = document.getElementById('savedFlag');
  if (flag) flag.textContent = text || '';
}

function setAnswer(id, i, html) {
  const key = answerKey(id, i);
  html = sanitizeAnswerHTML(html);
  store.answers[key] = html;
  saveStore();
  markPending(key, html);
  if (!API.on) {
    setSync('已保存在此浏览器 · 连上后端后自动同步', 'warn');
    setSavedFlag('已存本机 · 连上后端后自动同步');
    return;
  }
  setSavedFlag('保存中…');
  pendingAnswers.set(key, html);
  clearTimeout(syncTimer);
  syncTimer = setTimeout(flushAnswers, 500);
}

let syncRetryTimer = null;

async function flushAnswers() {
  clearTimeout(syncTimer);
  const entries = Array.from(pendingAnswers.entries());
  pendingAnswers.clear();
  if (!entries.length) return;
  let failed = false;
  for (const [key, content] of entries) {
    try {
      await apiSend('PUT', '/api/answers/' + encodeURIComponent(key), { content });
      const map = loadPending();
      if (map[key] === content) { delete map[key]; savePendingMap(map); }
      if (!pendingAnswers.has(key)) {
        setSync('✓ 已同步到服务端', 'ok');
        setSavedFlag('✓ ' + savedLabel());
      }
    } catch (e) {
      if (e && e.status === 404) {
        /* 题目已经被删掉了，不再反复重试这份缓存 */
        const map = loadPending();
        if (map[key] === content) { delete map[key]; savePendingMap(map); }
        delete store.answers[key];
        saveStore();
        continue;
      }
      failed = true;
      /* 期间如果用户又改了同一题，保留更新的那份，不用旧内容覆盖 */
      if (!pendingAnswers.has(key)) {
        markPending(key, content);
        pendingAnswers.set(key, content);
      }
    }
  }
  if (failed) {
    setSync('同步失败 · 已存在本机，稍后自动重试', 'warn');
    setSavedFlag('未同步 · 已存本机，稍后自动重试');
    if (!syncRetryTimer) {
      syncRetryTimer = setTimeout(() => {
        syncRetryTimer = null;
        if (API.on && pendingAnswers.size) flushAnswers();
      }, 5000);
    }
  }
}

/* 清空答案：本地、待同步队列、服务端一起清，防止旧的待同步内容又补传回来 */
function clearAnswer(key) {
  delete store.answers[key];
  saveStore();
  pendingAnswers.delete(key);
  unmarkPending(key);
  if (!API.on) return;
  apiSend('DELETE', '/api/answers/' + encodeURIComponent(key)).catch((e) => {
    if (e && e.status === 404) return;
    setSync('删除同步失败，刷新后重试', 'warn');
  });
}

/* ---------------- 导航 ---------------- */
const NAV = [
  { id: 'notes', num: '00', title: '口语要点', sub: '练习笔记 · Speaking notes' },
  { id: 'part1', num: '01', title: '热身快问', sub: 'Part 1 · 日常快问快答' },
  { id: 'part2', num: '02', title: '话题卡独白', sub: 'Part 2 · 抽卡独白 2 分钟' },
  { id: 'part3', num: '03', title: '深度讨论', sub: 'Part 3 · 顺着话题谈观点' },
  { id: 'exp',   num: '04', title: '高分表达', sub: '句型收藏 · My expressions' }
];

/* 三个练习分类：鲜明的中文名 + 对应雅思口语考试的第几关 / 形式 / 时间 */
const PART_META = {
  part1: {
    name: '热身快问', exam: 'Part 1', stage: '第 1 关', icon: '☕', time: '4–5 分钟',
    tagline: '快问快答 · 日常话题 · 每题 15–25 秒',
    intro: '考官围绕熟悉的话题快问快答 4–5 分钟，每题答 2–3 句：先给答案，再补一句原因或细节。',
    rule: '准备 15 秒 · 作答 45 秒'
  },
  part2: {
    name: '话题卡独白', exam: 'Part 2', stage: '第 2 关', icon: '🎴', time: '3–4 分钟',
    tagline: '抽卡准备 1 分钟 · 独自陈述 1–2 分钟',
    intro: '考官给你一张话题卡（含 4 个提示点），准备 1 分钟后独自陈述 1–2 分钟，讲成一个有细节的小故事。',
    rule: '准备 60 秒 · 作答 120 秒'
  },
  part3: {
    name: '深度讨论', exam: 'Part 3', stage: '第 3 关', icon: '💬', time: '4–5 分钟',
    tagline: '顺着 Part 2 话题追问 · 观点与原因',
    intro: '考官顺着话题卡的主题继续追问 4–5 分钟，聊原因、对比和看法：一个观点讲透，胜过三个观点罗列。',
    rule: '准备 15 秒 · 作答 45 秒'
  }
};

/* 每个练习分类下再把小类归纳成「大类」，方便按主题族找题 */
const PART_GROUPS = {
  part1: [
    { name: '必背经典', icon: '⭐', cats: ['经典高频'] },
    { name: '生活日常', icon: '🏠', cats: ['日常生活', '饮食与餐饮', '健康与运动', '习惯与时间', '购物与时尚', '城市与环境'] },
    { name: '学习与工作', icon: '📚', cats: ['学习与工作', '科技与网络', '媒体与娱乐'] },
    { name: '人与情感', icon: '🤝', cats: ['家庭与人际', '情感与性格', '活动与体验'] },
    { name: '兴趣与眼界', icon: '🌍', cats: ['旅行与假期', '自然与动物', '艺术与文化', '物品与收藏'] }
  ],
  part2: [
    { name: '必背经典', icon: '⭐', cats: ['经典高频'] },
    { name: '人物与故事', icon: '🧑', cats: ['人物', '经历', '活动', '事件'] },
    { name: '地点与自然', icon: '🏞️', cats: ['地点', '自然', '旅行'] },
    { name: '好物与美食', icon: '🍜', cats: ['物品', '食物'] },
    { name: '学习与工作', icon: '💼', cats: ['学习', '工作'] },
    { name: '影视与媒体', icon: '🎬', cats: ['影视与媒体'] }
  ],
  part3: [
    { name: '必背经典', icon: '⭐', cats: ['经典高频'] },
    { name: '教育与科技', icon: '🚀', cats: ['教育与学习', '工作与职业', '科技与未来'] },
    { name: '社会与人际', icon: '🏙️', cats: ['家庭与社会', '人际与沟通', '青少年与成长'] },
    { name: '城市与环境', icon: '🌱', cats: ['城市与交通', '环境与可持续发展', '法律与规则'] },
    { name: '文化与媒体', icon: '🎭', cats: ['文化与全球化', '艺术与审美', '媒体与传播'] },
    { name: '经济与生活', icon: '💡', cats: ['经济与消费', '健康与生活方式', '心理与幸福感', '旅行与休闲'] }
  ]
};

/* 把当前题库里实际存在的「小类」按大类分组；用户自己导入的陌生类别自动归到「更多类别」 */
function categoryGroups(kind, cats) {
  const all = new Set(cats);
  const groups = (PART_GROUPS[kind] || [])
    .map(g => ({ ...g, cats: g.cats.filter(c => all.has(c)) }))
    .filter(g => g.cats.length);
  const known = new Set(groups.flatMap(g => g.cats));
  const rest = cats.filter(c => !known.has(c));
  if (rest.length) groups.push({ name: '更多类别', icon: '📦', cats: rest });
  return groups;
}
/* 用户可在「我的设置 → 导航名字」里给左边 5 个入口改名；没改就用默认名 */
function defaultNavTitle(id) {
  const n = NAV.find(x => x.id === id);
  if (n) return n.title;
  return PART_META[id] ? PART_META[id].name : id;
}
function navName(id) {
  let custom = '';
  if (typeof PROF !== 'undefined' && PROF && PROF.nav_names && typeof PROF.nav_names === 'object') {
    custom = String(PROF.nav_names[id] || '').trim();
  }
  return custom ? custom.slice(0, 12) : defaultNavTitle(id);
}
/* 弹窗标题里用：Part 2 保留括号说明，其余沿用原来的显示方式 */
function practiceKindName(p) {
  if (p && p.p2) return `${navName('part2')}（Part 2）`;
  if (state.view === 'part3') return navName('part3');
  if (state.view === 'part1') return navName('part1');
  if (state.view === 'part2') return navName('part2');
  return `${navName('part1')} / ${navName('part3')}`;
}

const prettyExam = (s) => String(s)
  .replace(/^Part 1/, () => `${navName('part1')}（Part 1）`)
  .replace(/^Part 2/, () => `${navName('part2')}（Part 2）`)
  .replace(/^Part 3/, () => `${navName('part3')}（Part 3）`);

const collapsedGroups = new Set();
const expandedGroups = new Set();
const state = {
  view: 'part1',
  p1: { topic: 0, qi: 0 },
  p2: { topic: 0 },
  p3: { topic: 0, qi: 0 },
  notesTab: 'part1',
  search: '',
  cat: 'all',
  catFilter: 'all',
  status: 'all',
  editing: false
};

/* 每个用户记住上次看到哪个 Part / 主题 / 题号，下次打开接着学 */
function savePos() {
  try {
    localStorage.setItem(scopedKey('manshuo.pos.v1'), JSON.stringify({
      view: state.view, p1: state.p1, p2: state.p2, p3: state.p3, notesTab: state.notesTab
    }));
  } catch (e) {}
}
(function restorePos() {
  try {
    const raw = localStorage.getItem(scopedKey('manshuo.pos.v1'));
    if (!raw) return;
    const p = JSON.parse(raw) || {};
    if (['part1', 'part2', 'part3', 'notes', 'exp'].includes(p.view)) state.view = p.view;
    if (['part1', 'part2', 'part3'].includes(p.notesTab)) state.notesTab = p.notesTab;
    const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
    if (p.p1 && int(p.p1.topic, 0, 500) != null && int(p.p1.qi, 0, 100) != null) state.p1 = { topic: p.p1.topic, qi: p.p1.qi };
    if (p.p2 && int(p.p2.topic, 0, 500) != null) state.p2 = { topic: p.p2.topic };
    if (p.p3 && int(p.p3.topic, 0, 500) != null && int(p.p3.qi, 0, 100) != null) state.p3 = { topic: p.p3.topic, qi: p.p3.qi };
  } catch (e) { /* 损坏就按默认位置 */ }
})();

/* 考试日期由用户自己设，存在浏览器里（按用户隔离）；没设就显示「设置考试日期」 */
let examDate = localStorage.getItem(examKey()) || '';

/* ---------------- 小工具 ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
};
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const stripTags = (h) => String(h || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ');

/* 富文本答案 -> 干净可导出的纯文本（保留换行） */
function answerPlainText(html) {
  const box = document.createElement('div');
  box.innerHTML = sanitizeAnswerHTML(html || '');
  box.querySelectorAll('p,div,li,blockquote').forEach(n => n.appendChild(document.createTextNode('\n')));
  box.querySelectorAll('br').forEach(n => n.replaceWith(document.createTextNode('\n')));
  return (box.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* 答案富文本白名单：只保留编辑/高亮会用到的标签和 class，挡掉粘贴进来的脚本、图片、外链样式等 */
const ANSWER_TAGS = new Set(['P', 'BR', 'DIV', 'SPAN', 'MARK', 'B', 'STRONG', 'EM', 'I', 'U', 'UL', 'OL', 'LI', 'BLOCKQUOTE']);
const ANSWER_DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'FRAME', 'OBJECT', 'EMBED', 'IMG', 'SVG', 'MATH', 'LINK', 'META', 'BASE', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'AUDIO', 'VIDEO', 'CANVAS', 'TEMPLATE', 'NOSCRIPT']);
function sanitizeAnswerHTML(raw) {
  const tpl = document.createElement('template');
  tpl.innerHTML = String(raw || '');
  const walk = (node) => {
    Array.from(node.childNodes).forEach(child => {
      if (child.nodeType === 1) {
        const tag = child.tagName;
        if (ANSWER_DROP.has(tag)) { child.remove(); return; }
        walk(child);
        if (!ANSWER_TAGS.has(tag)) {
          const frag = document.createDocumentFragment();
          while (child.firstChild) frag.appendChild(child.firstChild);
          child.replaceWith(frag);
          return;
        }
        Array.from(child.attributes).forEach(attr => {
          const keep = tag === 'MARK' && attr.name === 'class' && /^(y|g|b)$/.test(attr.value.trim());
          if (!keep) child.removeAttribute(attr.name);
        });
      } else if (child.nodeType === 8) {
        child.remove();
      }
    });
  };
  walk(tpl.content);
  return tpl.innerHTML;
}

/* 粘贴进编辑框时只接受纯文本，不把网页上的排版和标签带进来 */
document.addEventListener('paste', (e) => {
  const host = e.target && e.target.closest && e.target.closest('#answerText[contenteditable="true"]');
  if (!host) return;
  const text = (e.clipboardData || window.clipboardData).getData('text/plain');
  if (!text) return;
  e.preventDefault();
  host.focus();
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !host.contains(sel.anchorNode)) {
    host.appendChild(document.createTextNode(text));
  } else if (!document.execCommand('insertText', false, text)) {
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }
  host.dispatchEvent(new Event('input', { bubbles: true }));
});

function wordCount(text) {
  const t = stripTags(text).trim();
  if (!t) return 0;
  return (t.match(/[A-Za-z][A-Za-z'’-]*/g) || []).length;
}

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

/* ---------------- 高亮 ---------------- */
const PHRASES = [
  'To a large extent', 'as far as I’m concerned', 'as far as I am concerned', 'On balance', 'That said',
  'the main reason is', 'The flip side', 'looking back', 'Looking back', 'I’m a big fan of', 'I am a big fan of',
  'quite a lot', 'to be honest', 'To be honest', 'honestly', 'Honestly', 'hands down', 'mainly because',
  'What I remember', 'in the end', 'In the end', 'these days', 'used to', 'the tricky part', 'The tricky part',
  'I’d say', 'I’d like to talk about', 'At first', 'at first', 'So yeah', 'So all in all', 'Take', 'Obviously',
  'Definitely', 'Absolutely', 'It depends', 'I’d rather', 'I tend to',
  'goes into', 'majoring in', 'a handful of', 'the one', 'worth', 'brilliant',
  'not really', 'pretty good', 'fairly', 'a bit', 'at least', 'on average'
];

function highlight(text) {
  let out = esc(text);
  const list = PHRASES.slice().sort((a, b) => b.length - a.length);
  list.forEach(p => {
    const body = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('(?<![\\w’\'-])(' + body + ')(?![\\w’\'-])', 'gi');
    out = out.replace(re, '<mark class="y">$1</mark>');
  });
  return out;
}

/* ---------------- 进度 ---------------- */
function topicStats(list, isTopicList = true) {
  let done = 0, total = 0, qDone = 0, qTotal = 0;
  list.forEach(t => {
    const qs = t.qs || [];
    const savedCount = qs.filter((_, i) => hasAnswer(t.id, i)).length;
    qDone += savedCount; qTotal += qs.length;
    const finished = qs.length ? savedCount === qs.length : !!store.done[t.id];
    if (finished) done++;
    total++;
  });
  return { done, total, qDone, qTotal };
}
function p2Stats() {
  const total = PART2.length;
  let done = 0, words = 0, counted = 0;
  PART2.forEach(t => {
    if (!hasAnswer(t.id, 0)) return;
    done++;
    const w = wordCount(getAnswer(t.id, 0));
    if (w > 0) { words += w; counted++; }
  });
  return { done, total, avgWords: counted ? Math.round(words / counted) : 0 };
}

function answerKey(id, i) { return id + '#' + i; }
function hasAnswer(id, i) {
  /* 与后端 words 口径一致：只要去了标签还有英文词就算已练习 */
  const v = store.answers[answerKey(id, i)];
  return !!v && wordCount(v) > 0;
}
function getAnswer(id, i) { return store.answers[answerKey(id, i)] || ''; }

/* ---------------- 顶部 ---------------- */
/* 左下角每天换一句短句，给每天打开一点点新鲜感 */
const SIDE_QUOTES = [
  ['A little practice', 'goes a long way.'],
  ['Speak slowly,', 'and mean every word.'],
  ['Fluency grows', 'one sentence at a time.'],
  ['Small steps,', 'every single day.'],
  ['Your voice', 'deserves to be heard.'],
  ['Don’t aim for perfect,', 'aim for clear.'],
  ['Today’s effort,', 'tomorrow’s confidence.'],
  ['Say it out loud —', 'that’s how it sticks.']
];
function paintQuote() {
  const q = document.getElementById('sideQuote');
  if (!q) return;
  const d = new Date();
  const day = Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(d.getFullYear(), 0, 0)) / 86400000);
  const pair = SIDE_QUOTES[((day % SIDE_QUOTES.length) + SIDE_QUOTES.length) % SIDE_QUOTES.length];
  q.innerHTML = `${esc(pair[0])}<br/>${esc(pair[1])}`;
}

function renderTop() {
  const d = new Date();
  const week = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][d.getDay()];
  $('#dateMain').textContent = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  $('#dateWeek').textContent = week;

  const badge = $('#examBadge');
  const ed = PROF.exam_date || examDate || '';
  badge.style.cursor = 'pointer';
  badge.onclick = () => openSettings();

  if (!ed) {
    badge.innerHTML = '<span class="dot"></span>设置考试日期与目标分';
    return;
  }

  const exam = new Date(ed + 'T00:00:00');
  const diff = Math.ceil((exam - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  const today = `${exam.getFullYear()}.${String(exam.getMonth() + 1).padStart(2, '0')}.${String(exam.getDate()).padStart(2, '0')}`;
  const band = Number(PROF.target_band || 0) > 0 ? Number(PROF.target_band).toFixed(1) : '';
  const bandTxt = band ? ` · 目标 ${band}` : ' · 还没设目标分';
  if (diff > 0) badge.innerHTML = `<span class="dot"></span>考试 · ${today} · 还有 <b>${diff}</b> 天${bandTxt}`;
  else if (diff === 0) badge.innerHTML = `<span class="dot"></span>考试 · ${today} · <b>就是今天</b>${bandTxt}`;
  else badge.innerHTML = `<span class="dot warn"></span>考试日期 ${today} 已过 ${Math.abs(diff)} 天 · 点这里改`;
}

function renderNav() {
  const nav = $('#nav');
  nav.innerHTML = '';
  NAV.forEach(n => {
    const title = navName(n.id);
    const a = el('a', 'nav-item' + (state.view === n.id ? ' active' : ''));
    a.href = 'javascript:void(0)';
    a.title = `点右侧 ✎ 或在「我的设置 → 导航名字」里改名（现在叫：${title}）`;
    a.innerHTML = `<span class="nav-num">${n.num}</span>
      <span class="nav-txt"><span class="nav-title">${esc(title)}</span><span class="nav-sub">${esc(n.sub)}</span></span>
      <span class="nav-edit" role="button" aria-label="给「${esc(title)}」改名字" title="改这个名字">✎</span>
      <span class="nav-arrow">↗</span>`;
    const edit = a.querySelector('.nav-edit');
    if (edit) edit.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); openSettings(n.id); };
    a.onclick = () => { state.view = n.id; state.editing = false; render(); savePos(); };
    nav.appendChild(a);
  });
}

function localDateKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtLastPractice(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return String(iso).slice(0, 16).replace('T', ' ');
  const now = new Date();
  const dayDiff = Math.round(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000
  );
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (dayDiff === 0) return '今天 ' + hm;
  if (dayDiff === 1) return '昨天 ' + hm;
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${hm}`;
}

/* 今日目标进度条用：在线取服务端统计，离线按内存里的历史记录估算 */
function todayStats() {
  const st = (API.on && SERVER_STATS) ? SERVER_STATS : {};
  const goal = Number(PROF.daily_goal || 0);
  const hasServer = API.on && SERVER_STATS && SERVER_STATS.today != null;
  let practiced = hasServer ? Number(st.today) || 0 : 0;
  let reviews = hasServer ? Number(st.reviews_today) || 0 : 0;
  let last = st.last_report_at || null;
  if (!hasServer) {
    const key = localDateKey();
    const seen = new Set();
    Object.keys(HIST).forEach(qid => (HIST[qid] || []).forEach(r => {
      const d = new Date(r.created_at);
      if (r.created_at && (!last || new Date(r.created_at) > new Date(last))) last = r.created_at;
      if (!isNaN(d) && localDateKey(d) === key) { reviews++; seen.add(qid); }
    }));
    practiced = seen.size;
  }
  return {
    practiced, reviews, goal,
    streak: Number(st.streak) || 0,
    avg: st.avg_total != null ? Number(st.avg_total) : null,
    last,
    week: hasServer && Array.isArray(st.last7) ? st.last7 : [],
  };
}

/* 今日一练：当前分类里随机抽一道还没练过的题，直接进练习浮层；全练过就随机复习 */
function dailyPool() {
  const views = ['part1', 'part2', 'part3'];
  const isCurrent = views.includes(state.view);
  const sources = isCurrent
    ? [{ part: Number(state.view.slice(4)), list: currentData().list }]
    : [{ part: 1, list: PART1 }, { part: 2, list: PART2 }, { part: 3, list: PART3 }];
  const label = isCurrent ? navName(state.view) : '三类混合';
  const pool = [];
  sources.forEach(({ part: srcPart, list }) => {
    list.forEach(topic => {
      /* 内置题对象里没有 part 字段，按它所在的列表判断；自建题自带 part */
      const p = Number(topic.part) || srcPart;
      if (p === 2) pool.push({ topic, qi: 0, part: p });
      else (topic.qs || []).forEach((q, qi) => pool.push({ topic, qi, part: p }));
    });
  });
  const undone = pool.filter(x => !hasAnswer(x.topic.id, x.qi)).length;
  return { pool, undone, label, isCurrent };
}

function runDailyPractice() {
  const dp = dailyPool();
  if (!dp.pool.length) { toast('题库里没有可练的题'); return; }
  const undone = dp.pool.filter(x => !hasAnswer(x.topic.id, x.qi));
  const src = undone.length ? undone : dp.pool;
  const pick = src[Math.floor(Math.random() * src.length)];
  const part = pick.part === 2 ? 2 : pick.part === 3 ? 3 : 1;
  const arr = part === 2 ? PART2 : part === 3 ? PART3 : PART1;
  const idx = arr.indexOf(pick.topic);
  state.view = part === 2 ? 'part2' : part === 3 ? 'part3' : 'part1';
  const st = part === 2 ? state.p2 : part === 3 ? state.p3 : state.p1;
  if (idx >= 0) st.topic = idx;
  if (part !== 2) st.qi = Math.min(pick.qi, Math.max(0, (pick.topic.qs || []).length - 1));
  state.editing = false;
  state.catFilter = 'all';
  state.search = '';
  state.status = 'all';
  render();
  savePos();
  if (part === 2) {
    openPractice({ topic: pick.topic, q: { zh: pick.topic.cue, en: 'You should say: ' + (pick.topic.bullets || []).join(' / '), a: pick.topic.a }, qi: 0, sample: pick.topic.a, p2: true });
  } else {
    const q = (pick.topic.qs || [])[st.qi] || (pick.topic.qs || [])[0];
    if (!q) return;
    openPractice({ topic: pick.topic, q, qi: st.qi, sample: q.a });
  }
  toast(`今日一练：${pick.topic.name}${part === 2 ? '' : ' · 第 ' + (st.qi + 1) + ' 题'}${undone.length ? '' : '（复习）'}`);
}

function renderStats() {
  const s1 = topicStats(PART1);
  const s2 = p2Stats();
  const s3 = topicStats(PART3);
  const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
  const ts = todayStats();
  const dp = dailyPool();
  const todayPct = ts.goal ? Math.min(100, Math.round(ts.practiced / ts.goal * 100)) : 0;
  const goalReached = ts.goal > 0 && ts.practiced >= ts.goal;

  const statHead = (key, done, total, unit) => {
    const m = PART_META[key];
    return `<div class="stat-row">
        <span class="stat-name"><i class="stat-ic">${m.icon}</i>${esc(navName(key))}<em class="stat-exam">${m.exam} · ${m.stage}</em></span>
        <span class="stat-meta">已练习 <em>${done}</em> / ${total} ${unit}</span>
      </div>
      <div class="stat-tag">${m.tagline} · 约 ${m.time}</div>`;
  };
  const box = $('#stats');
  box.innerHTML = `
    <button class="stat stat-btn${state.view === 'part1' ? ' current' : ''}" type="button" data-view="part1" data-part="part1" title="切换到「${esc(navName('part1'))}」">
      ${statHead('part1', s1.done, s1.total, '组')}
      <div class="bar"><i style="width:${pct(s1.done, s1.total)}%"></i></div>
      <div class="stat-sub">
        <div class="cell">
          <div class="k">快问题目</div>
          <div class="v">${s1.qDone} / ${s1.qTotal} 题</div>
        </div>
        <div class="cell">
          <div class="k">完成主题</div>
          <div class="v">${s1.done} / ${s1.total} 组</div>
        </div>
      </div>
    </button>

    <button class="stat stat-btn${state.view === 'part2' ? ' current' : ''}" type="button" data-view="part2" data-part="part2" title="切换到「${esc(navName('part2'))}」">
      ${statHead('part2', s2.done, s2.total, '张')}
      <div class="bar"><i style="width:${pct(s2.done, s2.total)}%"></i></div>
      <div class="stat-sub">
        <div class="cell">
          <div class="k">素材准备</div>
          <div class="v">${s2.done} / ${s2.total} 篇</div>
          <div class="bar"><i style="width:${pct(s2.done, s2.total)}%"></i></div>
        </div>
        <div class="cell">
          <div class="k">我的答案平均词数</div>
          <div class="v">${s2.done ? s2.avgWords + ' 词' : '还未写答案'}</div>
          <div class="bar"><i style="width:${s2.done ? Math.min(100, Math.round(s2.avgWords / 150 * 100)) : 0}%"></i></div>
        </div>
      </div>
    </button>

    <button class="stat stat-btn${state.view === 'part3' ? ' current' : ''}" type="button" data-view="part3" data-part="part3" title="切换到「${esc(navName('part3'))}」">
      ${statHead('part3', s3.done, s3.total, '主题')}
      <div class="bar"><i style="width:${pct(s3.done, s3.total)}%"></i></div>
      <div class="stat-sub">
        <div class="cell">
          <div class="k">讨论题目</div>
          <div class="v">${s3.qDone} / ${s3.qTotal} 题</div>
        </div>
        <div class="cell">
          <div class="k">完成主题</div>
          <div class="v">${s3.done} / ${s3.total} 主题</div>
        </div>
      </div>
    </button>

    <div class="today-strip">
      <div class="today-main">
        <div class="today-title">
          <span class="today-goal-label">每日任务
            <select id="goalQuick" class="goal-quick" title="选每天想练几题，选完立刻生效" aria-label="每日任务题数">
              ${(GOAL_OPTIONS.includes(ts.goal) ? GOAL_OPTIONS : GOAL_OPTIONS.concat([ts.goal]).sort((a, b) => a - b)).map(g => `<option value="${g}" ${ts.goal === g ? 'selected' : ''}>${g} 题</option>`).join('')}
            </select>
          </span>
          <span>${goalReached ? '已达成 ✓' : (ts.goal ? `还差 ${Math.max(0, ts.goal - ts.practiced)} 题` : '未设每日目标')}</span>
        </div>
        <div class="today-progress"><i style="width:${todayPct}%"></i></div>
      </div>
      <button class="today-cta" id="todayOneBtn" type="button" title="从「${esc(dp.label)}」里挑一道${dp.undone ? '还没练过的' : ''}题，直接开始计时练习">
        <span class="today-cta-ic">▶</span>
        <span class="today-cta-tx"><b>今日一练</b><small>${dp.undone ? `${esc(dp.label)} · ${dp.undone} 题待练` : `${esc(dp.label)} · 随机复习`}</small></span>
      </button>
      <button class="today-cell today-link" id="todayDoneBtn" type="button" title="看看今天练了哪几道题，点一条就能跳回去">
        <div class="k">今天已练<i class="today-link-tip">清单↗</i></div>
        <div class="v">${ts.practiced}${ts.goal ? ' / ' + ts.goal : ''} 题</div>
      </button>
      <div class="today-cell"><div class="k">今日复盘</div><div class="v">${ts.reviews} 次</div></div>
      <div class="today-cell"><div class="k">连续打卡</div><div class="v">${ts.streak} 天</div></div>
      <button class="today-cell today-link" id="avgReportBtn" type="button" title="打开学习报告：四维能力、成绩走势、最该重练的题">
        <div class="k">平均分<i class="today-link-tip">报告↗</i></div>
        <div class="v">${ts.avg != null ? ts.avg.toFixed(1) : '—'}</div>
      </button>
      <div class="today-cell"><div class="k">上次练习</div><div class="v">${esc(fmtLastPractice(ts.last))}</div></div>
      ${ts.week.length ? `
      <div class="week-trend">
        <div class="week-title">最近 7 天<br/>练习趋势</div>
        <div class="week-bars">
          ${ts.week.map(d => {
            const h = d.count > 0 ? Math.max(12, Math.min(100, Math.round(d.count / Math.max(1, ts.goal || 5) * 100))) : 0;
            return `<div class="week-col${d.is_today ? ' today' : ''}" title="${esc(d.date)} · 已练 ${Number(d.count) || 0} 题 · 复盘 ${Number(d.reviews) || 0} 次">
              <em>${Number(d.count) || 0}</em>
              <div class="week-bar"><i style="height:${h}%"></i></div>
              <span>${esc(d.label)}</span>
            </div>`;
          }).join('')}
        </div>
      </div>` : ''}
    </div>
  `;
  /* 顶部三张分类卡可以直接切换练习分类 */
  box.querySelectorAll('.stat-btn').forEach(btn => {
    btn.onclick = () => {
      if (state.view === btn.dataset.view) return;
      state.view = btn.dataset.view;
      state.editing = false;
      render();
      savePos();
    };
  });
  const todayBtn = box.querySelector('#todayOneBtn');
  if (todayBtn) todayBtn.onclick = () => runDailyPractice();
  const goalSel = box.querySelector('#goalQuick');
  if (goalSel) goalSel.onchange = () => setDailyGoal(Number(goalSel.value));
  const doneBtn = box.querySelector('#todayDoneBtn');
  if (doneBtn) doneBtn.onclick = () => openTodaySheet();
  const avgBtn = box.querySelector('#avgReportBtn');
  if (avgBtn) avgBtn.onclick = () => openProgressSheet();
  const strip = box.querySelector('.today-strip');
  if (strip && goalReached) strip.classList.add('goal-done');
  maybeCelebrateToday(ts);
}

/* 达成每日任务时轻轻庆祝一下：每个目标每天只弹一次（刷新不重复打扰） */
function maybeCelebrateToday(ts) {
  if (!(ts && ts.goal > 0 && ts.practiced >= ts.goal)) return;
  let key = '';
  try {
    key = scopedKey('manshuo.celebrated') + '.' + localDateKey() + '.' + ts.goal;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch (e) { return; }
  setTimeout(() => toast(`🎉 今日任务达成：已经练了 ${ts.practiced} 题 / 目标 ${ts.goal} 题，明天继续保持！`), 380);
}

/* ---------------- 今日已练清单 / 学习报告（点首页「今天已练」「平均分」打开） ---------------- */
/* 按题目 id 找到它所在的分类、主题、题号（内置题 p1-xx#0 和自建题 u{uid}c{part}-xx#0 都可以） */
function locateQuestion(qid) {
  const s = String(qid || '');
  const cut = s.lastIndexOf('#');
  const tid = cut >= 0 ? s.slice(0, cut) : s;
  const qi = Math.max(0, Number(cut >= 0 ? s.slice(cut + 1) : 0) || 0);
  const groups = [['part1', 1, PART1], ['part2', 2, PART2], ['part3', 3, PART3]];
  for (const [view, part, list] of groups) {
    const idx = list.findIndex(t => t.id === tid);
    if (idx >= 0) {
      const topic = list[idx];
      const maxQi = part === 2 ? 0 : Math.max(0, (topic.qs || []).length - 1);
      return { view, part, list, idx, topic, qi: Math.min(qi, maxQi) };
    }
  }
  return null;
}

function jumpToQuestion(qid) {
  const loc = locateQuestion(qid);
  if (!loc) { toast('这道题已经不在题库里了'); return false; }
  stopSpeak(true);
  state.view = loc.view;
  const st = loc.view === 'part1' ? state.p1 : loc.view === 'part2' ? state.p2 : state.p3;
  st.topic = loc.idx;
  if (loc.part !== 2) st.qi = loc.qi;
  state.catFilter = 'all';
  state.search = '';
  state.status = 'all';
  state.editing = false;
  closeReportSheet();
  render();
  savePos();
  return true;
}

function questionBrief(qid) {
  const loc = locateQuestion(qid);
  if (!loc) return null;
  const { topic, part, qi } = loc;
  const q = part === 2 ? null : (topic.qs || [])[qi];
  return {
    loc,
    part,
    partLabel: `${PART_META['part' + part].icon} ${navName('part' + part)}`,
    topic: topic.name,
    ask: part === 2 ? topic.cue : (q ? q.zh : topic.name),
    en: part === 2 ? (topic.en || '') : (q ? (q.en || '') : ''),
  };
}

/* 今天练过的题：在线用服务端 today_items，离线从本机历史里算 */
function todayItemsList() {
  const hasServer = API.on && SERVER_STATS && Array.isArray(SERVER_STATS.today_items);
  if (hasServer) {
    return SERVER_STATS.today_items.map(x => ({ qid: x.question_id, total: x.total, reviews: Number(x.reviews) || 1, at: x.created_at }));
  }
  const key = localDateKey();
  const map = {};
  Object.keys(HIST).forEach(qid => {
    const list = (HIST[qid] || []).filter(r => r.created_at && localDateKey(new Date(r.created_at)) === key);
    if (!list.length) return;
    let latest = list[0];
    list.forEach(r => { if (String(r.created_at || '') >= String(latest.created_at || '')) latest = r; });
    map[qid] = { qid, total: latest.total, reviews: list.length, at: latest.created_at };
  });
  return Object.values(map).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
}

let intensiveCleanup = null;   // 逐句精听面板关闭时要做的清理（停录音、释放麦克风与录音 URL）
function cleanupIntensive() {
  if (intensiveCleanup) { try { intensiveCleanup(); } catch (e) {} intensiveCleanup = null; }
}

function closeReportSheet() {
  const ov = document.getElementById('sheetOverlay');
  if (ov) ov.classList.remove('show');
  sheetSeq++;   // 让还在加载中的异步面板（学习报告 / 模考记录 / 表达本）失效，别再弹回来
  stopSpeak(true);
  cleanupIntensive();
  stopSpeedTimer();
  speedGame = null;
}

/* 底部弹层的“代次”：每开一次新面板 / 关一次面板都会 +1，
   用来丢弃过期的异步结果（例如加载中点关闭、或加载中又打开了别的面板） */
let sheetSeq = 0;
function sheetToken() {
  const m = document.getElementById('sheetModal');
  return m ? String(m.dataset.seq || '') : '';
}
function sheetStill(seq) {
  const m = document.getElementById('sheetModal');
  return !!(m && String(m.dataset.seq || '') === String(seq) && document.getElementById('sheetOverlay')?.classList.contains('show'));
}
/* 学习报告 / 模考记录加载时的骨架屏（比一行“正在统计”更稳，不跳布局） */
const SHEET_LOADING_HTML = `
  <div class="sk-wrap" aria-hidden="true">
    <div class="sk sk-title"></div>
    <div class="sk sk-hero"></div>
    <div class="sk sk-line"></div>
    <div class="sk sk-line short"></div>
    <div class="sk sk-block"></div>
  </div>
  <div class="sheet-empty" style="padding:10px 12px 14px"><b>正在整理数据，马上就好…</b></div>`;

function sheetShell(title, badge, inner) {
  const box = document.getElementById('sheetModal');
  if (!box) return null;
  box.dataset.seq = String(++sheetSeq);
  box.innerHTML = `
    <div class="modal-head">
      <span class="modal-title">${title}${badge ? `<span class="ai-badge-cur">${esc(badge)}</span>` : ''}</span>
      <button class="modal-close" id="sheetClose" type="button" aria-label="关闭">×</button>
    </div>
    <div class="ai-body sheet-body">${inner}</div>`;
  document.getElementById('sheetOverlay').classList.add('show');
  const c = document.getElementById('sheetClose');
  if (c) c.onclick = closeReportSheet;
  return box;
}

function openTodaySheet() {
  stopSpeak(true);
  cleanupIntensive();
  const ts = todayStats();
  const items = todayItemsList();
  const target = ts.goal > 0 ? ts.goal : Math.max(items.length, 1);
  const pctDone = Math.min(100, Math.round(items.length / target * 100));
  const head = `
    <p class="ai-lead">今天已经练了 <b>${items.length}</b> 题${ts.goal ? ` / 目标 ${ts.goal} 题` : ''}${ts.goal && items.length >= ts.goal ? ' · 已达成 ✓' : (ts.goal ? ` · 还差 ${Math.max(0, ts.goal - items.length)} 题` : '')}。同一道题今天多次复盘只算 1 题，这里显示今天最后一次的分数；点任意一条就能跳回那道题再练一遍。</p>
    <div class="sheet-progress"><i style="width:${pctDone}%"></i></div>`;
  let body;
  if (!items.length) {
    body = `<div class="sheet-empty">
      <div class="sheet-empty-ic">🌱</div>
      <b>今天还没开始练</b>
      <p>关掉这里，点今日条上的「▶ 今日一练」随机来一题，或者从左边目录挑一道开始。</p>
    </div>`;
  } else {
    body = `<div class="tl-list">${items.map((it, i) => {
      const b = questionBrief(it.qid);
      const score = it.total != null ? Number(it.total).toFixed(1) : '—';
      const when = fmtLastPractice(it.at);
      if (!b) {
        return `<div class="tl-row dead"><span class="tl-idx">${i + 1}</span><div class="tl-main"><b>题目已不在题库里</b><small>${esc(it.qid)}</small></div><span class="tl-score">${score}</span></div>`;
      }
      return `<button class="tl-row" type="button" data-qid="${esc(it.qid)}" title="点一下跳到这道题">
        <span class="tl-idx">${i + 1}</span>
        <div class="tl-main">
          <span class="tl-tags"><em class="tl-part" data-part="part${b.part}">${esc(b.partLabel)}</em><span>${esc(b.topic)}</span></span>
          <b>${esc(b.ask)}</b>
          <small>${esc(b.en || '')}</small>
        </div>
        <span class="tl-meta"><b class="tl-score">${score}</b><small>${it.reviews > 1 ? `今天复盘 ${it.reviews} 次` : '今天 1 次'} · ${esc(when)}</small></span>
        <span class="tl-go">去重练 →</span>
      </button>`;
    }).join('')}</div>`;
  }
  const box = sheetShell('今日已练清单', `${items.length}${ts.goal ? ' / ' + ts.goal : ''} 题`, head + body);
  if (!box) return;
  box.querySelectorAll('.tl-row[data-qid]').forEach(btn => {
    btn.onclick = () => { if (jumpToQuestion(btn.dataset.qid)) toast('已定位到今天练过的这道题'); };
  });
}

const DIM_TIPS = {
  fluency: '把答案说成 2–3 句连贯的小段落，少用 um / like 填充；卡住时用半秒停顿代替。',
  lexical: '每个话题准备 3 个地道搭配；复盘时把 good / very 换成更具体的词。',
  grammar: '练 2–3 个拿手的复合句（because / which / if…），先保证说对，再追求复杂。',
  structure: '先给直接回答，再补一个具体细节或例子，最后用一句感受收束；Part 3 再加一句让步。'
};
const DIM_FULL = {
  fluency: '流利度 Fluency：语速是否自然连贯、停顿与填充词（um / like / you know）多不多、句子之间有没有衔接。',
  lexical: '词汇 Lexical：用词是否丰富准确，有没有地道搭配与同义替换，而不是反复用 good / very / thing。',
  grammar: '语法 Grammar：句式是否多样（复合句、从句），时态、主谓一致、冠词等是否准确。',
  structure: '结构 Structure：是否扣题、覆盖题目要点，有没有「回答 → 细节 / 例子 → 收束」的清晰推进。'
};
function dimTooltip(name) {
  const inf = dimInfo(name);
  return DIM_FULL[inf.key] || String(name || '');
}
function dimInfo(name) {
  const low = String(name || '').toLowerCase();
  let key = '';
  if (low.includes('fluency')) key = 'fluency';
  else if (low.includes('lexical')) key = 'lexical';
  else if (low.includes('grammar')) key = 'grammar';
  else if (low.includes('structure')) key = 'structure';
  return {
    key,
    short: String(name || '').split(/\s+/)[0] || String(name || ''),
    en: key ? key.charAt(0).toUpperCase() + key.slice(1) : '',
    tip: DIM_TIPS[key] || '继续按现在的方法练，保持手感。'
  };
}

/* 离线模式下的简化版学习报告（只有本机缓存的历史总分） */
/* 离线模式：本地版热力图与成就徽章（在线时用后端 /api/progress 的 heatmap / achievements） */
function localHeatAndAch(rows, graded, byPart, totals, cutoff) {
  const dayCount = (d) => localDateKey(d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (((today.getDay() + 6) % 7) + 77));
  const map = {};
  rows.forEach(r => {
    if (!r.created_at) return;
    const d = new Date(r.created_at);
    if (isNaN(d)) return;
    const key = localDateKey(d);
    const info = map[key] || (map[key] = { qids: new Set(), reviews: 0 });
    info.qids.add(r.qid);
    info.reviews++;
  });
  const days = [];
  for (let d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
    const key = dayCount(d);
    const info = map[key] || { qids: new Set(), reviews: 0 };
    const cnt = info.qids.size;
    days.push({ date: key, count: cnt, reviews: info.reviews, level: cnt <= 0 ? 0 : (cnt === 1 ? 1 : (cnt === 2 ? 2 : (cnt <= 4 ? 3 : 4))) });
  }
  const dates = Object.keys(map).sort();
  let maxStreak = 0, run = 0, prev = null;
  dates.forEach(key => {
    const d = new Date(key + 'T00:00:00');
    if (isNaN(d)) return;
    run = (prev && Math.round((d - prev) / 86400000) === 1) ? run + 1 : 1;
    maxStreak = Math.max(maxStreak, run);
    prev = d;
  });
  const maxTotal = totals.length ? Math.max(...totals) : 0;
  const partsDone = [1, 2, 3].filter(p => byPart[p].length).length;
  const specs = [
    ['first_review', '初次开口', '完成第 1 次口语复盘', '🎤', graded.length, 1, '次复盘'],
    ['reviews10', '小试牛刀', '累计完成 10 次复盘', '📝', graded.length, 10, '次复盘'],
    ['reviews50', '口语达人', '累计完成 50 次复盘', '🏅', graded.length, 50, '次复盘'],
    ['streak3', '三日不辍', '最长连续打卡 3 天', '🔥', maxStreak, 3, '天'],
    ['streak7', '一周坚持', '最长连续打卡 7 天', '🌟', maxStreak, 7, '天'],
    ['high7', '七分时刻', '单次复盘拿到 7.0 分', '🎯', Math.round(maxTotal * 10) / 10, 7.0, '分'],
    ['target_hit', '达成目标', '单次复盘达到目标分 ' + Number(cutoff).toFixed(1), '🏆', Math.round(maxTotal * 10) / 10, cutoff, '分'],
    ['all_parts', '三关全能', 'Part 1 / 2 / 3 都有复盘记录', '🧭', partsDone, 3, '个部分'],
    ['answers10', '写下十题', '写下 10 道题的答案', '✍️', Object.keys(store.answers || {}).length, 10, '题'],
    ['phrases10', '句子收藏家', '我的表达本收藏 10 句好句', '📒', PHRASE_BOOK.length, 10, '句'],
  ];
  const achievements = specs.map(([id, name, desc, icon, pr, tg, unit]) => {
    const unlocked = Number(pr) >= Number(tg) - 1e-9;
    const text = unit === '分' ? `${Number(pr).toFixed(1)} / ${Number(tg).toFixed(1)} 分` : `${Math.min(Number(pr), Number(tg))} / ${Number(tg)} ${unit}`;
    return { id, name, desc, icon, progress: pr, target: tg, unlocked, progress_text: text };
  });
  return { max_streak: maxStreak, heatmap: { start: localDateKey(start), today: localDateKey(today), weeks: 12, days }, achievements };
}

function buildLocalProgress() {
  const rows = [];
  Object.keys(HIST).forEach(qid => (HIST[qid] || []).forEach(r => rows.push({ qid, total: r.total, created_at: r.created_at })));
  rows.sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
  const graded = rows.filter(r => r.total != null && isFinite(Number(r.total)));
  const totals = graded.map(r => Number(r.total));
  const byPart = { 1: [], 2: [], 3: [] };
  const latest = {};
  graded.forEach(r => {
    const m = String(r.qid).match(/^(?:p|u\d+c)([123])-/);
    const part = m ? Number(m[1]) : 0;
    if (byPart[part]) byPart[part].push(Number(r.total));
    if (!latest[r.qid] || String(r.created_at || '') >= String(latest[r.qid].created_at || '')) latest[r.qid] = r;
  });
  const tgt = Number(PROF.target_band) || 0;
  const cutoff = tgt > 0 ? tgt : 6.5;
  const weakAll = Object.values(latest)
    .map(r => ({ question_id: r.qid, total: Number(r.total), created_at: r.created_at, part: 0, gap: Math.round(Math.max(0, cutoff - Number(r.total)) * 10) / 10 }))
    .sort((a, b) => a.total - b.total || String(a.created_at || '').localeCompare(String(b.created_at || '')));
  const weak = weakAll.filter(w => w.total < cutoff).slice(0, 10);
  if (weak.length < 5) {
    const seen = new Set(weak.map(w => w.question_id));
    weakAll.forEach(w => { if (weak.length < 5 && !seen.has(w.question_id)) { weak.push(w); seen.add(w.question_id); } });
  }
  const avg = (arr) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length * 10) / 10 : null);
  const extra = localHeatAndAch(rows, graded, byPart, totals, cutoff);
  return {
    reviews: rows.length, graded: graded.length,
    avg_total: avg(totals), best_total: totals.length ? Math.max(...totals) : null,
    target_band: tgt || null, dims: [], weakest_dim: null,
    trend: graded.slice(-12).map(r => ({ total: Number(r.total), created_at: r.created_at, question_id: r.qid })),
    by_part: [1, 2, 3].map(p => ({ part: p, reviews: byPart[p].length, avg: avg(byPart[p]) })),
    weak: weak.slice(0, 10), weak_cutoff: cutoff, practiced: Object.keys(latest).length,
    max_streak: extra.max_streak, heatmap: extra.heatmap, achievements: extra.achievements,
  };
}

async function openProgressSheet() {
  stopSpeak(true);
  cleanupIntensive();
  sheetShell('📊 学习报告', '正在统计…', SHEET_LOADING_HTML);
  const myToken = sheetToken();
  if (mockSavePromise) { try { await mockSavePromise; } catch (e) {} }
  if (!sheetStill(myToken)) return;
  if (!API.on) { renderProgressSheet(buildLocalProgress(), true, localMocksGet()); return; }
  Promise.all([
    apiGet('/api/progress'),
    apiGet('/api/mocks?limit=20').catch(() => ({ mocks: [] })),
  ]).then(([d, md]) => {
    if (!sheetStill(myToken)) return;
    renderProgressSheet(d || buildLocalProgress(), false, (md && Array.isArray(md.mocks)) ? md.mocks : []);
  }).catch(() => {
    if (!sheetStill(myToken)) return;
    renderProgressSheet(buildLocalProgress(), true, localMocksGet());
  });
}

function renderProgressSheet(data, offline, mocks) {
  const ts = todayStats();
  const avg = data.avg_total != null ? Number(data.avg_total).toFixed(1) : '—';
  const best = data.best_total != null ? Number(data.best_total).toFixed(1) : '—';
  const tgtN = data.target_band != null ? Number(data.target_band) : (Number(PROF.target_band) || 0);
  const dims = Array.isArray(data.dims) ? data.dims : [];
  const weakest = dims.length ? dims.reduce((a, b) => (Number(b.score) < Number(a.score) ? b : a)) : null;
  const wInfo = weakest ? dimInfo(weakest.name) : null;
  const trend = Array.isArray(data.trend) ? data.trend : [];
  const trendMin = trend.length ? Math.min(...trend.map(t => Number(t.total) || 0)) : 0;
  const trendTopRaw = Math.max(...trend.map(t => Number(t.total) || 0), tgtN || 0);
  const trendTop = Math.min(9, Math.max(6.5, Math.ceil((trendTopRaw + 0.2) * 2) / 2));
  const trendBase = Math.max(0, Math.min(5.5, trendMin - 1));
  const parts = Array.isArray(data.by_part) ? data.by_part : [];
  const weak = Array.isArray(data.weak) ? data.weak : [];
  const heat = data.heatmap && Array.isArray(data.heatmap.days) ? data.heatmap : null;
  const achs = Array.isArray(data.achievements) ? data.achievements : [];
  const mockList = Array.isArray(mocks) ? mocks : [];
  const doneToday = ts.goal > 0 && ts.practiced >= ts.goal;

  let html = `
    <div class="rp-hero">
      <div class="rp-stat"><small>平均分</small><b>${avg}</b><em>${tgtN ? '目标 ' + Number(tgtN).toFixed(1) : '未设目标分'}</em></div>
      <div class="rp-stat"><small>最高分</small><b>${best}</b><em>共 ${Number(data.practiced) || 0} 道题</em></div>
      <div class="rp-stat"><small>连续打卡</small><b>${ts.streak}</b><em>天</em></div>
      <div class="rp-stat"><small>今日任务</small><b>${ts.practiced}${ts.goal ? '/' + ts.goal : ''}</b><em>${doneToday ? '已达成 🎉' : (ts.goal ? '还差 ' + Math.max(0, ts.goal - ts.practiced) + ' 题' : '未设目标')}</em></div>
    </div>
    ${offline ? '<div class="rp-note">现在按本机缓存的历史记录统计（离线或后端没连上时没有四维分项）。</div>' : ''}
    <div class="rp-pdf-row"><button class="btn ghost mini" id="rpExportPdfBtn" type="button" title="打开打印友好页面，可在打印对话框里另存为 PDF">🖨 导出学习报告 PDF</button></div>`;

  if (!data.reviews) {
    html += `<div class="sheet-empty">
      <div class="sheet-empty-ic">📝</div>
      <b>还没有复盘记录</b>
      <p>练完一题并点「生成复盘」后，这里会出现四维能力、成绩走势、练习热力图、成就徽章和最该重练的题。</p>
      <div class="rec-row" style="margin-top:14px"><button class="btn primary" id="rpGoPracticeBtn" type="button">🎯 去今日一练</button></div>
    </div>`;
  } else {
    if (dims.length) {
      html += `<div class="rp-sec">
        <div class="rp-sec-head"><h5>四项能力平均分</h5><span>最弱项：${esc(wInfo.short)} ${Number(weakest.score).toFixed(1)} 分</span></div>
        <div class="rp-dims">
          ${dims.map(d => {
            const inf = dimInfo(d.name);
            const weakCls = weakest && d.name === weakest.name ? ' weak' : '';
            return `<div class="rp-dim${weakCls}">
              <div class="rp-dim-top"><b>${esc(inf.short)}</b><small>${esc(inf.en)}</small><em>${Number(d.score).toFixed(1)}</em></div>
              <div class="rp-dim-bar"><i style="width:${Math.min(100, Math.max(2, Number(d.score) / 9 * 100))}%"></i></div>
            </div>`;
          }).join('')}
        </div>
        ${wInfo ? `<div class="rp-tip"><b>下一步优先补 ${esc(wInfo.short)}：</b>${esc(wInfo.tip)}</div>` : ''}
      </div>`;
    }
    if (trend.length) {
      html += `<div class="rp-sec">
        <div class="rp-sec-head"><h5>最近 ${trend.length} 次成绩走势</h5><span>${tgtN ? `目标线 ${Number(tgtN).toFixed(1)} 分` : ''}</span></div>
        <div class="rp-trend">
          ${trend.map(t => {
            const v = Number(t.total) || 0;
            const h = Math.max(8, Math.min(100, Math.round(Math.max(0, v - trendBase) / Math.max(0.5, trendTop - trendBase) * 100)));
            const hit = tgtN && v >= tgtN;
            const d = t.created_at ? new Date(t.created_at) : null;
            const lbl = d && !isNaN(d) ? `${d.getMonth() + 1}/${d.getDate()}` : '';
            return `<div class="rp-bar${hit ? ' hit' : ''}" title="${esc(lbl)} · ${v.toFixed(1)} 分${hit ? ' · 已达目标' : ''}"><em>${v.toFixed(1)}</em><div class="rp-bar-col"><i style="height:${h}%"></i></div><span>${esc(lbl)}</span></div>`;
          }).join('')}
        </div>
      </div>`;
    }
    if (heat && heat.days.length) {
      html += `<div class="rp-sec">
        <div class="rp-sec-head"><h5>最近 12 周练习热力图</h5><span>${heat.days.length} 天 · 格子越深当天练得越多</span></div>
        <div class="hm-wrap">
          <div class="hm-grid">
            ${heat.days.map(d => `<span class="hm-cell lv${Number(d.level) || 0}" title="${esc(d.date)} · 已练 ${Number(d.count) || 0} 题 · 复盘 ${Number(d.reviews) || 0} 次"></span>`).join('')}
          </div>
          <div class="hm-legend"><span>少</span><i class="hm-cell lv0"></i><i class="hm-cell lv1"></i><i class="hm-cell lv2"></i><i class="hm-cell lv3"></i><i class="hm-cell lv4"></i><span>多</span></div>
        </div>
      </div>`;
    }
    if (achs.length) {
      const unlockedN = achs.filter(a => a.unlocked).length;
      html += `<div class="rp-sec">
        <div class="rp-sec-head"><h5>🏆 成就徽章</h5><span>已解锁 ${unlockedN} / ${achs.length} 枚 · 慢慢来，都会亮起来</span></div>
        <div class="ach-grid">
          ${achs.map(a => {
            const pr = Number(a.progress) || 0;
            const tg = Number(a.target) || 1;
            const pct = Math.max(4, Math.min(100, Math.round(pr / tg * 100)));
            return `<div class="ach${a.unlocked ? ' on' : ''}" title="${esc(a.desc)} · ${esc(a.progress_text)}">
              <span class="ach-ic">${a.icon || '🏅'}</span>
              <b>${esc(a.name)}</b>
              <small>${esc(a.unlocked ? a.desc : a.progress_text)}</small>
              <div class="ach-bar"><i style="width:${pct}%"></i></div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    }
    if (mockList.length) {
      const mAvgs = mockList.map(m => Number(m.avg) || 0);
      const mBest = Math.max(...mAvgs);
      const mRecent = mAvgs.slice(0, 8).reverse();
      const mTop = Math.min(9, Math.max(7, Math.ceil((mBest + 0.3) * 2) / 2));
      const mLo = Math.max(0, Math.min(5.5, Math.min(...mAvgs) - 1));
      html += `<div class="rp-sec">
        <div class="rp-sec-head"><h5>🎓 全真模考记录</h5><span>共 ${mockList.length} 次 · 最高 ${mBest.toFixed(1)} 分 · 最近 ${(Number(mockList[0].avg) || 0).toFixed(1)} 分</span></div>
        <div class="mock-mini">
          ${mRecent.map(m => {
            const v = Number(m.avg) || 0;
            const h = Math.max(8, Math.min(100, Math.round(Math.max(0, v - mLo) / Math.max(0.5, mTop - mLo) * 100)));
            const d = m.created_at ? new Date(m.created_at) : null;
            const lbl = d && !isNaN(d) ? `${d.getMonth() + 1}/${d.getDate()}` : '';
            return `<div class="mock-mini-col" title="${esc(mockDateLabel(m.created_at))} · 模考 ${v.toFixed(1)} 分"><em>${v.toFixed(1)}</em><span class="mock-mini-bar"><i style="height:${h}%"></i></span><small>${esc(lbl)}</small></div>`;
          }).join('')}
        </div>
        <div class="rp-focus mock-focus">
          <div class="rp-focus-tx"><b>历次模考</b><small>看每次模考的分数、三部分表现与逐题得分</small></div>
          <div class="mock-focus-btns">
            <button class="btn ghost mini" id="rpMocksBtn" type="button">📜 全部记录</button>
            <button class="today-cta rp-focus-btn" id="rpMockStartBtn" type="button"><span class="today-cta-ic">▶</span><span class="today-cta-tx"><b>再模考一套</b><small>三关连练 · 6 题</small></span></button>
          </div>
        </div>
      </div>`;
    }
    if (parts.some(p => p.reviews)) {
      html += `<div class="rp-sec">
        <div class="rp-sec-head"><h5>三个部分各自平均</h5><span>点一个部分直接切过去练</span></div>
        <div class="rp-parts">
          ${parts.map(p => {
            const m = PART_META['part' + p.part];
            return `<button class="rp-part" type="button" data-part="part${p.part}" ${p.reviews ? '' : 'disabled'}>
              <span class="rp-part-name"><i class="stat-ic">${m.icon}</i>${esc(navName('part' + p.part))}</span>
              <b>${p.avg != null ? Number(p.avg).toFixed(1) : '—'}</b>
              <small>${p.reviews ? `复盘 ${p.reviews} 次` : '还没练过'}</small>
            </button>`;
          }).join('')}
        </div>
      </div>`;
    }
    if (weak.length) {
      html += `<div class="rp-sec">
        <div class="rp-sec-head"><h5>最该重练的题</h5><span>按最近一次得分从低到高${data.weak_cutoff ? ` · 低于 ${Number(data.weak_cutoff).toFixed(1)} 分优先` : ''}</span></div>
        <div class="rp-weak">
          ${weak.map(w => {
            const b = questionBrief(w.question_id);
            const score = Number(w.total).toFixed(1);
            const gap = Number(w.gap) > 0 ? `差 ${Number(w.gap).toFixed(1)} 分` : '已达线';
            if (!b) return `<div class="rp-weak-row dead"><span class="rp-weak-main"><b>题目已不在题库里</b><small>${esc(w.question_id)}</small></span><span class="rp-score">${score}</span></div>`;
            return `<button class="rp-weak-row" type="button" data-qid="${esc(w.question_id)}" title="点一下去重练这道题">
              <span class="rp-weak-main">
                <span class="tl-tags"><em class="tl-part" data-part="part${b.part}">${esc(b.partLabel)}</em><span>${esc(b.topic)}</span></span>
                <b>${esc(b.ask)}</b>
              </span>
              <span class="rp-weak-score${Number(w.gap) > 0 ? ' low' : ''}"><b>${score}</b><small>${gap}</small></span>
              <span class="tl-go">去重练 →</span>
            </button>`;
          }).join('')}
        </div>
        ${weak.length >= 2 ? `<div class="rp-focus">
          <div class="rp-focus-tx"><b>🎯 专项连练</b><small>按分数从低到高把这 ${weak.length} 题连着练完，练完自动汇总对比</small></div>
          <button class="today-cta rp-focus-btn" id="focusStartBtn" type="button"><span class="today-cta-ic">▶</span><span class="today-cta-tx"><b>开始专项连练</b><small>${weak.length} 题 · 一题接一题</small></span></button>
        </div>` : ''}
      </div>`;
    }
    if (!dims.length && !offline) {
      html += `<div class="rp-note">旧记录里没有四维分项；从现在开始每次复盘都会记录四维能力，练几次后这里就会出现条形图。</div>`;
    }
  }

  const box = sheetShell('📊 学习报告', `${Number(data.reviews) || 0} 次复盘`, html);
  if (!box) return;
  const rpPdfBtn = box.querySelector('#rpExportPdfBtn');
  if (rpPdfBtn) rpPdfBtn.onclick = () => openProgressPrint(data, offline, mocks);
  const rpGoBtn = box.querySelector('#rpGoPracticeBtn');
  if (rpGoBtn) rpGoBtn.onclick = () => { closeReportSheet(); runDailyPractice(); };
  box.querySelectorAll('.rp-weak-row[data-qid]').forEach(btn => {
    btn.onclick = () => { if (jumpToQuestion(btn.dataset.qid)) toast('已定位到这道题，再来一遍吧'); };
  });
  const focusStart = document.getElementById('focusStartBtn');
  if (focusStart) focusStart.onclick = () => {
    const qids = weak.map(w => w.question_id);
    const scored = weak.map(w => Number(w.total)).filter(v => isFinite(v));
    const avg = scored.length ? scored.reduce((a, b) => a + b, 0) / scored.length : null;
    startFocusQueue(qids, avg);
  };
  const rpMocksBtn = box.querySelector('#rpMocksBtn');
  if (rpMocksBtn) rpMocksBtn.onclick = () => openMocksSheet();
  const rpMockStartBtn = box.querySelector('#rpMockStartBtn');
  if (rpMockStartBtn) rpMockStartBtn.onclick = () => { closeReportSheet(); startMockExam(); };
  box.querySelectorAll('.rp-part[data-part]').forEach(btn => {
    btn.onclick = () => {
      const view = btn.dataset.part;
      closeReportSheet();
      state.view = view;
      state.editing = false;
      render();
      savePos();
      toast(`已切换到「${navName(view)}」`);
    };
  });
}

/* 首页今日条直接改每日任务题数：本机先生效，再同步到服务端（离线也能用） */
async function setDailyGoal(n) {
  const val = Math.max(1, Math.min(50, Math.round(Number(n) || 5)));
  PROF.daily_goal = val;
  try { localStorage.setItem(profileKey(), JSON.stringify(PROF)); } catch (e) {}
  if (API.on) {
    try {
      const d = await apiSend('PUT', '/api/profile', { daily_goal: val });
      if (d && d.profile) Object.assign(PROF, d.profile);
      try { localStorage.setItem(profileKey(), JSON.stringify(PROF)); } catch (e) {}
    } catch (e) {
      toast('已在本机改为每天 ' + val + ' 题，同步服务端失败：' + e.message);
      renderStats();
      return;
    }
  }
  renderStats();
  const ts = todayStats();
  toast(`每日任务已设为每天 ${val} 题` + (ts.practiced >= val ? ' · 今天已达成 ✓' : ` · 今天还差 ${Math.max(0, val - ts.practiced)} 题`));
}

async function refreshStats() {
  if (!API.on) { renderStats(); return; }
  try {
    SERVER_STATS = await apiGet('/api/stats');
  } catch (e) { /* 保留上一次统计，不打断当前界面 */ }
  renderStats();
}

/* ---------------- 主渲染 ---------------- */
function render() {
  renderNav();
  renderTop();
  renderStats();
  const work = $('#work');
  work.removeAttribute('aria-busy');
  work.innerHTML = '';
  if (state.view === 'notes') work.appendChild(renderNotes());
  else if (state.view === 'exp') work.appendChild(renderExpressions());
  else work.appendChild(renderPracticeView());
  maybeAutoPlaySample();
}

/* 「自动朗读范文」偏好：切换到新题目时自动读一遍范文；出题浮层打开时不抢读 */
let lastAutoKey = '';
function maybeAutoPlaySample() {
  if (!PROF || !PROF.auto_play) { lastAutoKey = ''; return; }
  if (!['part1', 'part2', 'part3'].includes(state.view)) return;
  if (document.querySelector('.overlay.show')) return;
  const d = currentData();
  const topic = d.list[d.st.topic];
  if (!topic) return;
  const qi = state.view === 'part2' ? 0 : Math.min(d.st.qi, Math.max(0, (topic.qs || []).length - 1));
  const sample = state.view === 'part2' ? String(topic.a || '') : String((((topic.qs || [])[qi]) || {}).a || '');
  const key = state.view + ':' + topic.id + '#' + qi;
  if (!sample.trim() || key === lastAutoKey) return;
  lastAutoKey = key;
  setTimeout(() => {
    if (!PROF.auto_play || key !== lastAutoKey) return;
    if (document.querySelector('.overlay.show')) return;
    speak(sample, null);
  }, 420);
}

/* ---------------- 口语要点 ---------------- */
/* v3.43：把当前「口语要点」页的标题 / 导语 / 关键词 / 所有小节（标题、说明、表格、对照列表）拼成纯文本，供一键复制 */
function buildNotesText(k) {
  const key = k || state.notesTab;
  const d = NOTES[key];
  if (!d) return '';
  const lines = [`【慢慢说 · 口语要点】${navName(key)}`, '', prettyExam(d.title || '')];
  if (d.lead) lines.push(d.lead);
  if (Array.isArray(d.chips) && d.chips.length) lines.push('关键词：' + d.chips.join(' / '));
  lines.push('');
  (Array.isArray(d.blocks) ? d.blocks : []).forEach(b => {
    if (b.h) lines.push('## ' + b.h);
    if (b.sub) lines.push('### ' + b.sub);
    if (b.note) lines.push(b.note);
    if (b.table && Array.isArray(b.table.head)) {
      lines.push(b.table.head.join(' | '));
      (b.table.rows || []).forEach(r => lines.push((r || []).join(' | ')));
    }
    if (Array.isArray(b.list)) b.list.forEach(([kk, vv]) => lines.push(`- ${kk}：${vv}`));
    lines.push('');
  });
  return lines.join('\n').trim() + '\n';
}

function renderNotes() {
  const keys = ['part1', 'part2', 'part3'];
  const data = NOTES[state.notesTab];

  const wrap = el('div', 'panel');
  wrap.style.gridColumn = '1 / -1';

  /* v3.46：Part 1/2/3 三个 tab 改为原生 button + tablist/tab 语义；左右方向键 / Home / End 切换并保持焦点，Enter / 空格由按钮原生触发 */
  const tabs = el('div', 'notes-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', '口语要点分类');
  const activateNotesTab = (k, focusTab) => {
    state.notesTab = k;
    render();
    savePos();
    if (focusTab) { const ne = document.getElementById('notesTab-' + k); if (ne) { try { ne.focus(); } catch (e) {} } }
  };
  keys.forEach((k, idx) => {
    const active = state.notesTab === k;
    const t = el('button', 'tab' + (active ? ' active' : ''), `${navName(k)} · 答题法则`);
    t.type = 'button';
    t.id = 'notesTab-' + k;
    t.setAttribute('role', 'tab');
    t.setAttribute('aria-selected', active ? 'true' : 'false');
    t.setAttribute('aria-controls', 'notesPanel');
    t.tabIndex = active ? 0 : -1;
    t.onclick = () => { if (state.notesTab !== k) activateNotesTab(k, true); };
    t.onkeydown = (ev) => {
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(ev.key)) return;
      ev.preventDefault();
      ev.stopPropagation();
      let ni = idx;
      if (ev.key === 'ArrowRight') ni = (idx + 1) % keys.length;
      else if (ev.key === 'ArrowLeft') ni = (idx - 1 + keys.length) % keys.length;
      else if (ev.key === 'Home') ni = 0;
      else if (ev.key === 'End') ni = keys.length - 1;
      activateNotesTab(keys[ni], true);
    };
    tabs.appendChild(t);
  });
  const vocabTab = el('button', 'tab vocab-entry', '📚 话题词伙');
  vocabTab.type = 'button';
  vocabTab.title = '按口语高频话题整理的地道词伙与例句';
  vocabTab.onclick = () => openVocabSheet();
  tabs.appendChild(vocabTab);
  const copyNotesBtn = el('button', 'tab vocab-entry', '📋 复制全部要点');
  copyNotesBtn.type = 'button';
  copyNotesBtn.id = 'notesCopyBtn';
  copyNotesBtn.title = '把当前这一页的答题要点（含表格与中英对照）复制成纯文本';
  copyNotesBtn.setAttribute('aria-label', '复制当前页全部口语要点');
  copyNotesBtn.onclick = () => copyPlainText(buildNotesText(state.notesTab), `已复制「${navName(state.notesTab)}」全部要点`);
  tabs.appendChild(copyNotesBtn);
  wrap.appendChild(tabs);

  const body = el('div', 'notes-body');
  body.id = 'notesPanel';
  body.setAttribute('role', 'tabpanel');
  body.setAttribute('aria-labelledby', 'notesTab-' + state.notesTab);
  body.innerHTML = `
    <h2 class="notes-title">${esc(prettyExam(data.title))}</h2>
    <p class="notes-lead">${esc(data.lead)}</p>
    <div class="chips">${data.chips.map((c, i) => `<span class="chip${i === 0 ? ' on' : ''}">${esc(c)}</span>`).join('')}</div>
  `;

  data.blocks.forEach(b => {
    const blk = el('div', 'block');
    if (b.h) blk.appendChild(el('h3', null, esc(b.h)));
    if (b.sub) blk.appendChild(el('h4', null, esc(b.sub)));
    if (b.note) blk.appendChild(el('p', 'note', esc(b.note)));
    if (b.table) {
      const tbl = el('table', 'sheet');
      tbl.innerHTML = `<thead><tr>${b.table.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${b.table.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>`;
      blk.appendChild(tbl);
    }
    if (b.list) {
      const dl = el('div', 'deflist');
      b.list.forEach(([k, v]) => dl.appendChild(el('div', 'def', `<b>${esc(k)}</b><span>${esc(v)}</span>`)));
      blk.appendChild(dl);
    }
    body.appendChild(blk);
  });

  wrap.appendChild(body);
  return wrap;
}

/* ---------------- 高分表达 ---------------- */
/* v3.37：一键复制纯文本（优先 Clipboard API，失败回退 execCommand，再失败提示手动复制） */
function copyPlainText(text, okMsg) {
  const t = String(text || '').trim();
  if (!t) { toast('没有可复制的内容'); return; }
  const done = () => toast(okMsg || '已复制');
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = t;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) done(); else toast('复制失败，请手动选中文字复制');
    } catch (e) { toast('复制失败，请手动选中文字复制'); }
  };
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(t).then(done).catch(fallback);
  } else {
    fallback();
  }
}

function renderExpressions() {
  const wrap = el('div', 'panel');
  wrap.style.gridColumn = '1 / -1';
  wrap.appendChild(el('div', 'panel-head',
    `<span class="panel-title">${esc(navName('exp'))} · 句型收藏</span><span class="panel-hint">${EXPRESSIONS.reduce((n, g) => n + g.items.length, 0)} 条 · 点击句子朗读，点「复制」复制，点 ＋ 收进「我的表达本」</span><button class="rand-btn" id="vocabOpenBtn2" type="button" title="按口语高频话题整理的地道词伙与例句">📚 话题词伙</button>`));

  const body = el('div', 'notes-body');
  const cols = el('div', 'exp-cols');
  EXPRESSIONS.forEach(g => {
    cols.appendChild(el('div', 'exp-item', `<div style="font-family:var(--serif);font-size:12px;color:var(--ink-3);letter-spacing:.14em">${esc(g.name)}</div>`));
    g.items.forEach(p => {
      const it = el('div', 'exp-item exp-line');
      const tx = el('span', 'exp-txt', esc(p));
      /* v3.45：句子本身可键盘聚焦（Tab），Enter / 空格朗读，不干扰行内复制 / 收藏按钮 */
      tx.setAttribute('role', 'button');
      tx.tabIndex = 0;
      tx.title = '点一下或按回车 / 空格朗读';
      tx.setAttribute('aria-label', '朗读句型：' + p);
      const expSpeak = () => speak(p, it);
      tx.onclick = expSpeak;
      tx.onkeydown = (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); expSpeak(); }
      };
      const saved = phraseHas(p);
      const cp = el('button', 'exp-save exp-copy', '复制');
      cp.type = 'button';
      cp.title = '复制这个句型';
      cp.setAttribute('aria-label', '复制这个句型');
      cp.onclick = (ev) => { ev.stopPropagation(); copyPlainText(p, '已复制句型'); };
      const st = el('button', 'exp-save' + (saved ? ' on' : ''), saved ? '★' : '＋');
      st.type = 'button';
      st.title = saved ? '已在我的表达本里' : '把这个句型收进我的表达本';
      st.setAttribute('aria-label', saved ? '已在我的表达本里' : '把这个句型收进我的表达本');
      st.onclick = async (ev) => {
        ev.stopPropagation();
        if (await addPhrase(p, '高分表达')) { st.textContent = '★'; st.classList.add('on'); st.title = '已在我的表达本里'; st.setAttribute('aria-label', '已在我的表达本里'); }
      };
      it.appendChild(tx);
      it.appendChild(cp);
      it.appendChild(st);
      cols.appendChild(it);
    });
  });
  body.appendChild(cols);
  wrap.appendChild(body);
  return wrap;
}

/* ---------------- 朗读：浏览器自带语音合成（不联网、不花 token） ---------------- */
/* 口音 → 自动从系统里挑对应语言、尽量挑自然/在线音色；也可以直接指定某个系统音色 */
const VOICE_ACCS = [
  { id: 'en-US', name: '美式英语', hint: 'American' },
  { id: 'en-GB', name: '英式英语', hint: 'British · 雅思经典' },
  { id: 'en-AU', name: '澳式英语', hint: 'Australian' },
  { id: 'en-CA', name: '加拿大英语', hint: 'Canadian' },
  { id: 'en-IN', name: '印度英语', hint: 'Indian' },
  { id: 'auto', name: '自动挑选', hint: '跟随系统' }
];
const VOICE_RATES = [
  { v: 0.78, name: '慢速 0.78×（听清每个词）' },
  { v: 0.92, name: '标准 0.92×（推荐）' },
  { v: 1.05, name: '稍快 1.05×（接近考试语速）' },
  { v: 1.2, name: '快速 1.2×' }
];
const VOICE_TEST_TEXT = 'Hello! This is how your sample answer will sound. Pick the voice you like best.';
let ttsVoices = [];
let ttsSpeaking = null;   // 当前正在朗读的 { node, token }

function voicePref() {
  const v = (PROF && PROF.voice && typeof PROF.voice === 'object') ? PROF.voice : {};
  const lang = (v.lang === 'auto' || VOICE_ACCS.some(a => a.id === v.lang)) ? v.lang : 'en-US';
  const r = Number(v.rate);
  return { lang, rate: (r && isFinite(r)) ? Math.min(1.3, Math.max(0.6, r)) : 0.92, name: String(v.name || '') };
}
function refreshVoices() {
  if (!('speechSynthesis' in window)) { ttsVoices = []; return ttsVoices; }
  try { ttsVoices = window.speechSynthesis.getVoices() || []; } catch (e) { ttsVoices = []; }
  return ttsVoices;
}
if ('speechSynthesis' in window) {
  refreshVoices();
  try {
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', () => { refreshVoices(); onVoicesChanged(); });
    }
  } catch (e) {}
  /* 有的浏览器要延迟一下才吐出音色列表 */
  setTimeout(() => { refreshVoices(); onVoicesChanged(); }, 400);
}
function englishVoices() {
  const list = refreshVoices();
  return (list || []).filter(v => /^en([-_]|$)/i.test(String(v.lang || '')));
}
function voiceLabel(v) {
  const where = v.localService === false ? '在线' : '本机';
  return `${v.name} · ${String(v.lang || '').replace('_', '-')} · ${where}`;
}
function niceVoice(v) { return /natural|online|neural|google|premium|enhanced/i.test(String(v.name || '')); }
function matchVoice(pref) {
  const p = pref || voicePref();
  const vs = englishVoices();
  if (!vs.length) return null;
  const norm = s => String(s || '').replace('_', '-').toLowerCase();
  if (p.name) { const hit = vs.find(v => v.name === p.name); if (hit) return hit; }
  const nice = vs.filter(niceVoice);
  if (p.lang === 'auto') return nice[0] || vs.find(v => norm(v.lang) === 'en-us') || vs[0];
  const want = p.lang.toLowerCase();
  const same = vs.filter(v => norm(v.lang) === want);
  const sameBase = vs.filter(v => norm(v.lang).startsWith(want));
  if (sameBase.length) return same.find(niceVoice) || same[0] || sameBase.find(niceVoice) || sameBase[0];
  return nice[0] || vs.find(v => norm(v.lang) === 'en-us') || vs[0];
}
function stopSpeak(silent) {
  const was = ttsSpeaking;
  ttsSpeaking = null;
  if ('speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch (e) {} }
  if (was && was.node) {
    was.node.classList.remove('speaking');
    if (was.node.tagName === 'BUTTON' && was.idle != null) was.node.textContent = was.idle;
  }
  if (!silent && was) toast('已停止朗读');
}
/* 按句子切块排队朗读：长范文（Part 2 一百多词）不会被浏览器吞掉后半段 */
function speechChunks(text) {
  const clean = String(text || '').replace(/\.\.\./g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const parts = clean.match(/[^.!?]+[.!?]+["”’)]*|[^.!?]+$/g) || [clean];
  const chunks = [];
  let buf = '';
  parts.forEach(s => {
    s = s.trim();
    if (!s) return;
    if (buf && (buf + ' ' + s).length > 200) { chunks.push(buf.trim()); buf = s; }
    else buf = (buf ? buf + ' ' : '') + s;
  });
  if (buf.trim()) chunks.push(buf.trim());
  return chunks;
}
function speak(text, node, opt) {
  if (!('speechSynthesis' in window)) { toast('当前浏览器不支持朗读，建议用 Edge 或 Chrome 打开'); return; }
  const chunks = speechChunks(text);
  if (!chunks.length) { toast('没有可朗读的文字'); return; }
  /* 同一个按钮 / 句子再点一次 = 停止 */
  if (ttsSpeaking && ttsSpeaking.node === node && window.speechSynthesis.speaking) { stopSpeak(); return; }
  stopSpeak(true);
  const pref = (opt && opt.pref) || voicePref();
  const picked = matchVoice(pref);
  const token = (window.__ttsSeq = (window.__ttsSeq || 0) + 1);
  const stateObj = { node: node || null, token, idle: null };
  if (node && node.tagName === 'BUTTON') {
    stateObj.idle = node.dataset.idle || node.textContent;
    node.dataset.idle = stateObj.idle;
    node.textContent = '■ 停止';
  }
  ttsSpeaking = stateObj;
  if (node) node.classList.add('speaking');
  const synth = window.speechSynthesis;
  const done = () => {
    if (ttsSpeaking !== stateObj) return;
    ttsSpeaking = null;
    if (node) {
      node.classList.remove('speaking');
      if (node.tagName === 'BUTTON' && stateObj.idle != null) node.textContent = stateObj.idle;
    }
  };
  chunks.forEach((chunk, i) => {
    const u = new SpeechSynthesisUtterance(chunk);
    if (picked) u.voice = picked;
    u.lang = picked ? picked.lang : (pref.lang === 'auto' ? 'en-US' : pref.lang);
    u.rate = pref.rate;
    u.pitch = 1;
    if (i === chunks.length - 1) u.onend = done;
    u.onerror = (ev) => {
      if (ttsSpeaking !== stateObj) return;
      const err = ev && ev.error;
      if (err === 'interrupted' || err === 'canceled') return;
      done();
      toast('朗读没成功（' + (err || '未知原因') + '），可以换一个音色再试');
    };
    synth.speak(u);
  });
  if (synth.paused) { try { synth.resume(); } catch (e) {} }
}
function onVoicesChanged() { /* 设置面板打开时由 renderVoicePicker 覆盖，实时刷新系统音色下拉 */ }

/* ---------------- 练习视图（Part 1 / 2 / 3） ---------------- */
function currentData() {
  if (state.view === 'part1') return { list: PART1, st: state.p1, kind: 'p1' };
  if (state.view === 'part2') return { list: PART2, st: state.p2, kind: 'p2' };
  return { list: PART3, st: state.p3, kind: 'p3' };
}

/* ---------------- 话题标记：薄弱 / 当季新题 / 保留题（v3.8，存 profile.topic_marks，离线也存本机） ---------------- */
function normMarks(m) {
  m = (m && typeof m === 'object') ? m : {};
  const uniq = a => Array.from(new Set((Array.isArray(a) ? a : []).filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, 80))));
  return { weak: uniq(m.weak), new: uniq(m.new), keep: uniq(m.keep) };
}
function marksOf() {
  if (!PROF.topic_marks || typeof PROF.topic_marks !== 'object') PROF.topic_marks = { weak: [], new: [], keep: [] };
  return PROF.topic_marks;
}
function hasTopicMark(kind, id) {
  const m = marksOf();
  return Array.isArray(m[kind]) && m[kind].indexOf(id) >= 0;
}
function persistTopicMarks() {
  PROF.topic_marks = normMarks(PROF.topic_marks);
  try { localStorage.setItem(profileKey(), JSON.stringify(PROF)); } catch (e) {}
  if (API.on) apiSend('PUT', '/api/profile', { topic_marks: PROF.topic_marks }).catch(() => {});
}
function toggleWeakMark(id) {
  const m = marksOf();
  m.weak = Array.isArray(m.weak) ? m.weak : [];
  const i = m.weak.indexOf(id);
  if (i >= 0) m.weak.splice(i, 1); else m.weak.push(id);
  persistTopicMarks();
  return i < 0;
}
function setSeasonMark(id, val) {
  const m = marksOf();
  m.new = (Array.isArray(m.new) ? m.new : []).filter(x => x !== id);
  m.keep = (Array.isArray(m.keep) ? m.keep : []).filter(x => x !== id);
  if (val === 'new') m.new.push(id);
  if (val === 'keep') m.keep.push(id);
  persistTopicMarks();
}
function topicMarkRowHTML(topicId) {
  const weak = hasTopicMark('weak', topicId);
  const season = hasTopicMark('new', topicId) ? 'new' : (hasTopicMark('keep', topicId) ? 'keep' : '');
  return `<div class="topic-mark-row" data-tid="${esc(topicId)}">
    <span class="mark-label">话题标记</span>
    <button class="mark-chip weak${weak ? ' on' : ''}" id="weakBtn" type="button" title="标为薄弱话题后，可在左侧「全部状态」里只看薄弱话题">${weak ? '⚠ 已标薄弱' : '⚠ 标为薄弱'}</button>
    <label class="mark-season">题季
      <select id="seasonSel" title="标记当季新题 / 保留题（只影响你的筛选，不改题库）" aria-label="题季标记（未标记 / 当季新题 / 保留题）">
        <option value="" ${season === '' ? 'selected' : ''}>未标记</option>
        <option value="new" ${season === 'new' ? 'selected' : ''}>🆕 当季新题</option>
        <option value="keep" ${season === 'keep' ? 'selected' : ''}>📚 保留题</option>
      </select>
    </label>
  </div>`;
}
function bindTopicMarkControls(root, topicId) {
  const wb = root.querySelector('#weakBtn');
  if (wb) wb.onclick = () => {
    const on = toggleWeakMark(topicId);
    toast(on ? '已标为薄弱话题，可用左侧「全部状态 → ⚠ 薄弱话题」只看这些题' : '已取消薄弱标记');
    render();
  };
  const ss = root.querySelector('#seasonSel');
  if (ss) ss.onchange = () => {
    setSeasonMark(topicId, ss.value);
    toast(ss.value === 'new' ? '已标为当季新题' : (ss.value === 'keep' ? '已标为保留题' : '已取消题季标记'));
    render();
  };
}

function filteredList(list) {
  const kw = state.search.trim().toLowerCase();
  return list.filter(t => {
    const nameHit = !kw || (t.name + ' ' + (t.en || '')).toLowerCase().includes(kw)
      || (t.qs || []).some(q => (q.zh + ' ' + q.en).toLowerCase().includes(kw))
      || (t.cue || '').toLowerCase().includes(kw);
    /* 也可以搜自己写过的答案内容 */
    const answerHit = !!kw && (t.qs
      ? t.qs.some((q, i) => stripTags(getAnswer(t.id, i)).toLowerCase().includes(kw))
      : stripTags(getAnswer(t.id, 0)).toLowerCase().includes(kw));
    if (!nameHit && !answerHit) return false;
    if (state.catFilter !== 'all' && (t.cat || '我的题库') !== state.catFilter) return false;
    if (state.status === 'fav') {
      if (t.qs) return t.qs.some((_, i) => FAV.has(answerKey(t.id, i)));
      return FAV.has(answerKey(t.id, 0));
    }
    if (state.status === 'done') {
      if (t.qs) return t.qs.every((_, i) => hasAnswer(t.id, i));
      return hasAnswer(t.id, 0);
    }
    if (state.status === 'todo') {
      if (t.qs) return !t.qs.every((_, i) => hasAnswer(t.id, i));
      return !hasAnswer(t.id, 0);
    }
    if (state.status === 'weak' || state.status === 'new' || state.status === 'keep') return hasTopicMark(state.status, t.id);
    return true;
  });
}

function renderPracticeView() {
  const { list, st, kind } = currentData();
  const isP2 = kind === 'p2';
  const cats = Array.from(new Set(list.map(t => t.cat || '我的题库')));
  if (state.catFilter !== 'all' && !cats.includes(state.catFilter)) state.catFilter = 'all';
  const shown = filteredList(list);
  const metaKey = 'part' + String(kind).replace(/^p/, '');
  const meta = PART_META[metaKey];
  const groups = categoryGroups(metaKey, cats);

  /* 删掉自建主题等情况下索引可能越界，先夹回合法范围 */
  if (st.topic < 0 || st.topic >= list.length) {
    st.topic = 0;
    if (!isP2) st.qi = 0;
  }

  /* 搜索/筛选后当前选中的主题不在结果里时，自动跟到第一条结果，避免左右两栏对不上 */
  if (shown.length && !shown.includes(list[st.topic])) {
    st.topic = list.indexOf(shown[0]);
    if (!isP2) st.qi = 0;
    state.editing = false;
  }

  /* --- 左：目录 --- */
  const left = el('div', 'panel');
  left.id = 'topicPanel';
  const qTotal = isP2 ? list.length : list.reduce((n, t) => n + t.qs.length, 0);
  left.appendChild(el('div', 'panel-head',
    `<span class="panel-title">${meta.icon} ${esc(navName(metaKey))} · 目录</span>
     <span class="panel-hint">${list.length} ${isP2 ? '张卡片' : '主题'} · ${cats.length} 小类 · ${qTotal} 题</span>
     ${state.view === 'part1' ? '<button class="rand-btn speed-open" id="speedBtn" type="button" title="60 秒快问快答：随机热身题，看 60 秒能答几道">⚡ 快问快答</button>' : ''}
     <button class="rand-btn" id="randBtn" type="button" title="按当前筛选随机抽一题">随机一题</button>`));
  /* 这个分类是什么、和考试什么关系、怎么计时，一眼看明白 */
  left.appendChild(el('div', 'part-intro',
    `<div class="part-intro-head"><b>${esc(meta.exam)} · ${esc(meta.stage)}</b><span>约 ${esc(meta.time)}</span></div>
     <p>${esc(meta.tagline)}。${esc(meta.intro)}</p>
     <div class="part-intro-foot"><span>⏱ ${esc(meta.rule)}</span><span>${groups.length} 个大类 · ${cats.length} 个小类</span></div>`));
  const rb = left.querySelector('#randBtn');
  const sb0 = left.querySelector('#speedBtn');
  if (sb0) sb0.onclick = () => openSpeedGame();
  if (rb) rb.onclick = () => {
    /* 从当前搜索结果/状态筛选后的列表里抽，而不是无视筛选在全库里抽 */
    if (!shown.length) { toast('当前筛选下没有可抽的题'); return; }
    const cur = list[st.topic];
    /* 尽量不连续抽到同一题：有别的主题就换主题，只有一个主题就换一道题 */
    const pool = (shown.length > 1 && cur) ? shown.filter(t => t !== cur) : shown;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    st.topic = list.indexOf(pick);
    if (!isP2) {
      let qi = Math.floor(Math.random() * pick.qs.length);
      if (pick === cur && pick.qs.length > 1 && qi === st.qi) {
        qi = (qi + 1 + Math.floor(Math.random() * (pick.qs.length - 1))) % pick.qs.length;
      }
      st.qi = qi;
    }
    state.editing = false;
    render();
    savePos();
    toast('抽到：' + pick.name + (isP2 ? '' : ` · 第 ${st.qi + 1} 题`));
  };

  const filters = el('div', 'filters');
  filters.innerHTML = `
    <label class="search">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
      <input id="searchInput" placeholder="搜索话题、题目或我的答案…" value="${esc(state.search)}" aria-label="搜索话题、题目或我的答案" />
      ${state.search ? '<button class="search-clear" id="searchClear" type="button" title="清空搜索">×</button>' : ''}
    </label>
    <div class="selects">
      <select id="catSel" title="切换练习分类（对应雅思口语三关）" aria-label="切换练习分类">
        <option value="part1" ${state.view === 'part1' ? 'selected' : ''}>${esc(navName('part1'))} · 第 1 关</option>
        <option value="part2" ${state.view === 'part2' ? 'selected' : ''}>${esc(navName('part2'))} · 第 2 关</option>
        <option value="part3" ${state.view === 'part3' ? 'selected' : ''}>${esc(navName('part3'))} · 第 3 关</option>
      </select>
      <select id="catFilterSel" title="按类别筛选（已按大类分组）" aria-label="按类别筛选">
        <option value="all" ${state.catFilter === 'all' ? 'selected' : ''}>全部类别（${cats.length} 小类 · ${groups.length} 组）</option>
        ${groups.map(g => `<optgroup label="${esc(g.icon + ' ' + g.name)}">${g.cats.map(c => `<option value="${esc(c)}" ${state.catFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</optgroup>`).join('')}
      </select>
      <select id="statusSel" title="按练习状态筛选" aria-label="按练习状态筛选">
        <option value="all" ${state.status === 'all' ? 'selected' : ''}>全部状态</option>
        <option value="fav" ${state.status === 'fav' ? 'selected' : ''}>★ 已收藏</option>
        <option value="done" ${state.status === 'done' ? 'selected' : ''}>已练习</option>
        <option value="todo" ${state.status === 'todo' ? 'selected' : ''}>未练习</option>
        <option value="weak" ${state.status === 'weak' ? 'selected' : ''}>⚠ 薄弱话题（${(marksOf().weak || []).length}）</option>
        <option value="new" ${state.status === 'new' ? 'selected' : ''}>🆕 当季新题（${(marksOf().new || []).length}）</option>
        <option value="keep" ${state.status === 'keep' ? 'selected' : ''}>📚 保留题（${(marksOf().keep || []).length}）</option>
      </select>
    </div>`;
  left.appendChild(filters);

  const listBox = el('div', 'list');
  if (!shown.length) {
    const empty = el('div', 'sheet-empty');
    empty.style.cssText = 'padding:18px 10px 14px;border:1px dashed var(--line);border-radius:10px;margin:6px 2px;';
    empty.innerHTML = `<div class="sheet-empty-ic">🔍</div><b>没有匹配的话题</b><p>换个关键词或筛选条件试试；也可以一键清空搜索和筛选，看回全部 ${list.length} 个主题。</p><div class="rec-row" style="margin-top:12px"><button class="btn ghost mini" id="emptyResetBtn" type="button">清空搜索与筛选</button></div>`;
    empty.querySelector('#emptyResetBtn').onclick = () => {
      state.search = '';
      state.status = 'all';
      state.catFilter = 'all';
      const si = $('#searchInput');
      if (si) si.value = '';
      render();
      savePos();
      toast('已清空搜索与筛选');
    };
    listBox.appendChild(empty);
  }
  const topicRow = (t) => {
    const idx = list.indexOf(t);
    const saved = isP2 ? (hasAnswer(t.id, 0) ? 1 : 0) : t.qs.filter((_, i) => hasAnswer(t.id, i)).length;
    const all = isP2 ? 1 : t.qs.length;
    const done = saved === all;
    const part = saved > 0 && !done;

    const row = el('div', 'topic' + (idx === st.topic ? ' active' : ''));
    row.innerHTML = `
      <span class="topic-num">${String(idx + 1).padStart(2, '0')}</span>
      <span class="topic-body">
        <span class="topic-name">${esc(t.name)}${hasTopicMark('weak', t.id) ? ' <span class="mark-ic weak" title="薄弱话题">⚠</span>' : ''}${hasTopicMark('new', t.id) ? ' <span class="mark-ic new" title="当季新题">🆕</span>' : ''}${hasTopicMark('keep', t.id) ? ' <span class="mark-ic keep" title="保留题">📚</span>' : ''} <em class="topic-cat">${esc(t.cat || '我的题库')}</em></span>
        <span class="topic-sub">${saved} / ${all} ${isP2 ? '篇' : '题'}已练习${t.en ? ' · ' + esc(t.en) : ''}</span>
      </span>
      <span class="tick ${done ? 'done' : part ? 'part' : ''}">${done ? '✓' : ''}</span>`;
    row.onclick = () => {
      st.topic = idx;
      if (!isP2) st.qi = 0;
      state.editing = false;
      render();
      savePos();
    };
    return row;
  };
  /* 按「大类 → 小类」分组显示，点组标题可以收起 / 展开。
     默认只展开「当前题目所在的大类」，其余先收起成一行标题；一旦有搜索/筛选就全部展开。 */
  const hasFilter = state.catFilter !== 'all' || !!state.search.trim() || state.status !== 'all';
  const curTopic = list[st.topic];
  let groupShown = 0;
  let groupSeq = 0;
  groups.forEach(g => {
    const catOrder = new Map(g.cats.map((c, i) => [c, i]));
    const items = shown
      .filter(t => g.cats.includes(t.cat || '我的题库'))
      .slice()
      .sort((a, b) => (catOrder.get(a.cat || '我的题库') ?? 99) - (catOrder.get(b.cat || '我的题库') ?? 99));
    if (!items.length) return;
    groupShown += items.length;
    const qCnt = isP2 ? items.length : items.reduce((n, t) => n + t.qs.length, 0);
    const gKey = `${kind}:${g.name}`;
    const hasActive = !!curTopic && g.cats.includes(curTopic.cat || '我的题库');
    const isCollapsed = !hasFilter && (collapsedGroups.has(gKey) || (!hasActive && !expandedGroups.has(gKey)));
    const groupEl = el('div', 'topic-group' + (isCollapsed ? ' collapsed' : ''));
    /* v3.27 键盘 / 读屏无障碍：原生 button 支持 Enter / 空格，aria-expanded 同步开合状态，
       aria-controls 指向包裹题目行的 group-body；收起时给 group-body 加 hidden，读屏与 Tab 都不会读到已收起的行 */
    const bodyId = `groupBody-${kind}-${++groupSeq}`;
    const head = el('button', 'group-head', '');
    head.type = 'button';
    head.title = `展开 / 收起「${g.name}」（Enter / 空格）`;
    head.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
    head.setAttribute('aria-controls', bodyId);
    head.innerHTML = `<span class="group-name"><span class="group-caret" aria-hidden="true">▾</span>${g.icon} ${esc(g.name)}</span>
      <span class="group-count">${items.length} ${isP2 ? '张' : '主题'} · ${qCnt} ${isP2 ? '卡' : '题'}</span>`;
    const body = el('div', 'group-body');
    body.id = bodyId;
    body.setAttribute('role', 'group');
    body.setAttribute('aria-label', `${g.name} 话题列表`);
    body.hidden = isCollapsed;
    head.onclick = () => {
      const nowCollapsed = !groupEl.classList.contains('collapsed');
      groupEl.classList.toggle('collapsed', nowCollapsed);
      head.setAttribute('aria-expanded', nowCollapsed ? 'false' : 'true');
      body.hidden = nowCollapsed;
      if (nowCollapsed) { collapsedGroups.add(gKey); expandedGroups.delete(gKey); }
      else { collapsedGroups.delete(gKey); expandedGroups.add(gKey); }
    };
    groupEl.appendChild(head);
    items.forEach(t => body.appendChild(topicRow(t)));
    groupEl.appendChild(body);
    listBox.appendChild(groupEl);
  });
  /* 兜底：万一有主题没被任何分组接住，也要显示出来 */
  if (shown.length > groupShown) {
    shown.filter(t => !groups.some(g => g.cats.includes(t.cat || '我的题库'))).forEach(t => listBox.appendChild(topicRow(t)));
  }
  /* 目录序号按「当前筛选结果」从一开始连续编号，分组/搜索后不会跳号 */
  [...listBox.querySelectorAll('.topic-num')].forEach((n, i) => { n.textContent = String(i + 1).padStart(2, '0'); });
  left.appendChild(listBox);

  /* --- 右：答题面板 --- */
  const right = el('div', 'panel');
  right.id = 'answerPanel';
  const topic = list[st.topic] || list[0];

  if (isP2) {
    right.appendChild(renderPart2Panel(topic));
  } else {
    right.appendChild(renderQPanel(topic, st));
  }

  const wrap = el('div', 'work-inner');
  wrap.style.display = 'contents';
  const frag = document.createDocumentFragment();
  frag.appendChild(left);
  frag.appendChild(right);
  return frag;
}

function renderQPanel(topic, st) {
  const qi = Math.min(st.qi, topic.qs.length - 1);
  const q = topic.qs[qi];
  const key = answerKey(topic.id, qi);
  const saved = hasAnswer(topic.id, qi);
  const html = sanitizeAnswerHTML(getAnswer(topic.id, qi));
  const hasSample = !!(q.a && String(q.a).trim());

  const box = el('div');
  const past = HIST[key] || [];
  box.innerHTML = `
    <div class="answer-head">
      <div class="answer-title">第 ${qi + 1} 题 · ${saved ? '英文答案' : (hasSample ? '参考范文' : '待练习')}
        <span>${esc(topic.name)}</span>${saved ? '' : `<span class="demo-tag">${hasSample ? '还没写自己的 · 点「编辑答案」改成你的' : '暂无参考范文 · 点「编辑答案」写下你的回答'}</span>`}
        ${past.length ? `<button class="hist-tag hist-open" type="button" id="histOpenBtn" title="点击回看最近一次复盘">上次 ${Number(past[0].total).toFixed(1)} 分 · 共练 ${past.length} 次 · 回看</button>` : ''}
      </div>
      <div class="answer-tools">
        <span class="saved-flag" id="savedFlag">${saved ? '✓ ' + savedLabel() : ''}</span>
        <button class="btn ghost fav-btn${FAV.has(key) ? ' on' : ''}" id="favBtn" type="button" title="加入重点题收藏">${FAV.has(key) ? '★ 已收藏' : '☆ 收藏'}</button>
        ${saved && hasSample ? '<button class="btn ghost" id="playSampleBtn" type="button" title="朗读参考范文">▶ 听范文</button>' : ''}
        <button class="btn ghost" id="playBtn" type="button" title="${saved ? '朗读我写的答案' : '朗读参考范文'}">${saved ? '▶ 听我的' : '▶ 听示范'}</button>
        <button class="btn ghost" id="intensiveBtn" type="button" title="把范文拆成一句一句听，可遮住原文练盲听">🎧 精听</button>
        <button class="btn" id="practiceBtn">开始练习</button>
        <button class="btn primary" id="editBtn">${state.editing ? '完成编辑' : '编辑答案'}</button>
      </div>
    </div>
    ${topicMarkRowHTML(topic.id)}

    <div class="answer-body">
      <p class="q-zh">${esc(q.zh)}</p>
      <p class="q-en">${esc(q.en)}</p>
      <div class="answer-text" id="answerText" ${state.editing ? 'contenteditable="true" spellcheck="false"' : ''}></div>
    </div>

    <div class="logic">
      <div class="logic-head">
        <span class="logic-title">答题逻辑</span>
        <span class="saved-flag">${saved ? '✓ 已保存' : ''}</span>
      </div>
      <div class="logic-body">${logicHTML()}</div>
    </div>

    <div class="answer-foot">
      <div class="left"><span>${saved ? '自动保存' : (state.editing ? '写完点右上角「完成编辑」' : (hasSample ? '下面是范文' : '写下你的回答开始练习'))}</span><span id="wcLabel">${wordCount(saved ? html : (state.editing || !hasSample ? '' : q.a))} words</span></div>
      <div>
        ${saved ? '<button class="btn ghost" id="clearBtn">清空本题</button>' : ''}
        <button class="btn ghost" id="prevQ" ${qi === 0 ? 'disabled' : ''}>← 上一题</button>
        <button class="btn ghost" id="nextQ" ${qi === topic.qs.length - 1 ? 'disabled' : ''}>下一题 →</button>
      </div>
    </div>`;

  // 内容
  const at = $('.answer-text', box);
  if (state.editing) {
    // 编辑时空白起手：范文只作参照，绝不自动当成用户答案
    at.innerHTML = saved ? html : '';
    if (!saved) at.dataset.placeholder = '在这里写下你自己的回答…';
  } else if (saved) {
    at.innerHTML = html;
  } else if (hasSample) {
    at.innerHTML = highlight(q.a).replace(/\n/g, '<br/><br/>');
  } else {
    at.innerHTML = '<div class="empty-sample">这道题还没有参考范文。点击右上角「编辑答案」写下你的回答，或点「开始练习」直接计时开口说。</div>';
  }
  if (state.editing && !saved && hasSample) {
    const ref = el('div');
    ref.className = 'sample-ref';
    ref.innerHTML = `<div class="sample-ref-head">参考范文 · 只作参照，不计入你的答案</div>
      <div class="sample-ref-body">${highlight(q.a).replace(/\n/g, '<br/><br/>')}</div>`;
    $('.answer-body', box).appendChild(ref);
  }

  // 工具条（编辑态）
  if (state.editing) {
    const tools = el('div');
    tools.style.cssText = 'display:flex;gap:6px;padding:8px 22px 0;flex-wrap:wrap';
    tools.innerHTML = `
      <button class="btn ghost" data-hl="y">黄底 表达</button>
      <button class="btn ghost" data-hl="g">绿底 语法</button>
      <button class="btn ghost" data-hl="b">蓝底 词汇</button>
      <button class="btn ghost" data-hl="none">清除高亮</button>`;
    box.insertBefore(tools, $('.answer-body', box).nextSibling);
    tools.querySelectorAll('[data-hl]').forEach(b => {
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = () => applyHighlight(b.dataset.hl);
    });
  }

  // 事件
  $('#prevQ', box).onclick = () => { st.qi = qi - 1; state.editing = false; render(); savePos(); };
  $('#nextQ', box).onclick = () => { st.qi = qi + 1; state.editing = false; render(); savePos(); };
  const clearBtn = $('#clearBtn', box);
  if (clearBtn) {
    let armed = false;
    let timer = null;
    clearBtn.onclick = () => {
      if (!armed) {                       // 第一次点：变成确认态，3 秒后自动复原
        armed = true;
        clearBtn.textContent = '再点一次，清空';
        clearBtn.style.color = 'var(--clay)';
        timer = setTimeout(() => {
          armed = false;
          clearBtn.textContent = '清空本题';
          clearBtn.style.color = '';
        }, 3000);
        return;
      }
      clearTimeout(timer);
      clearAnswer(answerKey(topic.id, qi));
      toast('已清空，恢复范文');
      render();
    };
  }
  const qPlayBtn = $('#playBtn', box);
  qPlayBtn.onclick = () => {
    const read = stripTags(saved ? html : q.a).trim();
    if (!read) { toast(saved ? '还没有可以朗读的答案' : '这道题暂无参考范文，可以先写自己的答案再点听示范'); return; }
    speak(read, qPlayBtn);
  };
  const qSampleBtn = $('#playSampleBtn', box);
  if (qSampleBtn) qSampleBtn.onclick = () => {
    const read = stripTags(q.a).trim();
    if (!read) { toast('这道题暂无参考范文'); return; }
    speak(read, qSampleBtn);
  };
  const qIntBtn = $('#intensiveBtn', box);
  if (qIntBtn) qIntBtn.onclick = () => {
    const sampleText = String(q.a || '').trim();
    if (sampleText) openIntensiveSheet(topic.name + ' · 第 ' + (qi + 1) + ' 题', sampleText, '示范答案');
    else if (saved) openIntensiveSheet(topic.name + ' · 我的答案', stripTags(html), '我的答案');
    else toast('这道题暂无参考范文可以精听，可以先写自己的答案');
  };
  $('#practiceBtn', box).onclick = () => openPractice({ topic, q, qi, sample: q.a });
  $('#favBtn', box).onclick = () => toggleFavorite(key);
  bindTopicMarkControls(box, topic.id);
  const histBtn = $('#histOpenBtn', box);
  if (histBtn) histBtn.onclick = () => openHistoryFromPanel({ p2: false, topic, qi, q, sample: q.a, rid: past[0].id });
  $('#editBtn', box).onclick = () => {
    if (state.editing) {
      // 退出编辑：有内容才落库，空白就当没写过，不拿范文顶替
      const txt = at ? at.innerHTML : '';
      if (wordCount(txt) > 0) setAnswer(topic.id, qi, txt);
      else if (store.answers[answerKey(topic.id, qi)]) clearAnswer(answerKey(topic.id, qi));
    }
    state.editing = !state.editing;
    render();
    if (state.editing) {
      const at2 = $('#answerText');
      at2 && at2.focus();
    }
  };

  if (state.editing) {
    at.addEventListener('input', () => {
      const wc = wordCount(at.innerHTML);
      $('#wcLabel', box).textContent = wc + ' words';
      if (wc > 0) {
        setAnswer(topic.id, qi, at.innerHTML);
      } else if (store.answers[answerKey(topic.id, qi)]) {
        /* 编辑时把内容全删掉 = 清空答案，立即同步删除，避免不点「完成编辑」就残留旧答案 */
        clearAnswer(answerKey(topic.id, qi));
        setSavedFlag('已清空 · 继续输入会自动保存');
      }
    });
  }

  return box;
}

function logicHTML() {
  const segs = state.view === 'part3'
    ? ['亮观点', '原因', '例子 / 让步', '收回观点']
    : ['直接回答', '一个具体细节', '一句感受收束'];
  return segs.map((s, i) => (i ? '<span class="arrow">→</span>' : '') + '<b>' + esc(s) + '</b>').join('');
}

function applyHighlight(kind) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) { toast('先选中一段文字'); return; }
  const range = sel.getRangeAt(0);
  const box = $('#answerText');
  if (!box || !box.contains(range.commonAncestorContainer)) return;
  const frag = range.extractContents();
  if (kind === 'none') {
    range.insertNode(frag);
  } else {
    const mark = document.createElement('mark');
    mark.className = kind;
    mark.appendChild(frag);
    range.insertNode(mark);
  }
  sel.removeAllRanges();
  const wc = wordCount(box.innerHTML);
  $('#wcLabel').textContent = wc + ' words';
  const { list, st } = currentData();
  const t = list[st.topic];
  setAnswer(t.id, st.qi, box.innerHTML);
}

function renderPart2Panel(topic) {
  const saved = hasAnswer(topic.id, 0);
  const html = sanitizeAnswerHTML(getAnswer(topic.id, 0));
  const past = HIST[answerKey(topic.id, 0)] || [];
  const hasSample = !!(topic.a && String(topic.a).trim());

  const box = el('div');
  box.innerHTML = `
    <div class="answer-head">
      <div class="answer-title">话题卡 · ${saved ? '英文答案' : (hasSample ? '参考范文' : '待练习')}<span>${esc(topic.name)}</span>${saved ? '' : `<span class="demo-tag">${hasSample ? '还没写自己的 · 点「编辑答案」改成你的' : '暂无参考范文 · 点「编辑答案」写下你的回答'}</span>`}${past.length ? `<button class="hist-tag hist-open" type="button" id="histOpenBtn" title="点击回看最近一次复盘">上次 ${Number(past[0].total).toFixed(1)} 分 · 共练 ${past.length} 次 · 回看</button>` : ''}</div>
      <div class="answer-tools">
        <span class="saved-flag" id="savedFlag">${saved ? '✓ ' + savedLabel() : ''}</span>
        <button class="btn ghost fav-btn${FAV.has(answerKey(topic.id, 0)) ? ' on' : ''}" id="favBtn" type="button" title="加入重点题收藏">${FAV.has(answerKey(topic.id, 0)) ? '★ 已收藏' : '☆ 收藏'}</button>
        ${saved && hasSample ? '<button class="btn ghost" id="playSampleBtn" type="button" title="朗读参考范文">▶ 听范文</button>' : ''}
        <button class="btn ghost" id="playBtn" type="button" title="${saved ? '朗读我写的答案' : '朗读参考范文'}">${saved ? '▶ 听我的' : '▶ 听示范'}</button>
        <button class="btn ghost" id="intensiveBtn" type="button" title="把范文拆成一句一句听，可遮住原文练盲听">🎧 精听</button>
        <button class="btn" id="practiceBtn">开始练习</button>
        <button class="btn primary" id="editBtn">${state.editing ? '完成编辑' : '编辑答案'}</button>
      </div>
    </div>
    ${topicMarkRowHTML(topic.id)}
    <div class="answer-body">
      <p class="q-zh">${esc(topic.cue)}</p>
      <p class="q-en">You should say:</p>
      <div class="chips" style="margin-bottom:18px">
        ${topic.bullets.map(b => `<span class="chip">${esc(b)}</span>`).join('')}
      </div>
      <div class="answer-text" id="answerText" ${state.editing ? 'contenteditable="true" spellcheck="false"' : ''}></div>
    </div>
    <div class="answer-foot">
      <div class="left"><span>${saved ? '自动保存' : '写完点右上角「完成编辑」'}</span><span id="wcLabel">${wordCount(saved ? html : (state.editing || !hasSample ? '' : topic.a))} words</span></div>
      <div>
        ${saved ? '<button class="btn ghost" id="clearBtn">清空本题</button>' : ''}
        建议说满 2 分钟 · 约 150–200 词
      </div>
    </div>`;

  const at = $('.answer-text', box);
  if (state.editing) {
    at.innerHTML = saved ? html : '';
    if (!saved) {
      at.dataset.placeholder = '在这里写下你自己的回答…';
      if (hasSample) {
        const ref = el('div');
        ref.className = 'sample-ref';
        ref.innerHTML = `<div class="sample-ref-head">参考范文 · 只作参照，不计入你的答案</div>
          <div class="sample-ref-body">${highlight(topic.a).replace(/\n/g, '<br/><br/>')}</div>`;
        $('.answer-body', box).appendChild(ref);
      }
    }
  } else if (saved) {
    at.innerHTML = html;
  } else if (hasSample) {
    at.innerHTML = highlight(topic.a).replace(/\n/g, '<br/><br/>');
  } else {
    at.innerHTML = '<div class="empty-sample">这张话题卡还没有参考范文。点击右上角「编辑答案」写下你的提纲或答案，或点「开始练习」直接开口说。</div>';
  }

  const p2PlayBtn = $('#playBtn', box);
  p2PlayBtn.onclick = () => {
    const read = stripTags(saved ? html : topic.a).trim();
    if (!read) { toast(saved ? '还没有可以朗读的答案' : '这张话题卡暂无参考范文，可以先写自己的答案再点听示范'); return; }
    speak(read, p2PlayBtn);
  };
  const p2SampleBtn = $('#playSampleBtn', box);
  if (p2SampleBtn) p2SampleBtn.onclick = () => {
    const read = stripTags(topic.a).trim();
    if (!read) { toast('这张话题卡暂无参考范文'); return; }
    speak(read, p2SampleBtn);
  };
  const p2IntBtn = $('#intensiveBtn', box);
  if (p2IntBtn) p2IntBtn.onclick = () => {
    const sampleText = String(topic.a || '').trim();
    if (sampleText) openIntensiveSheet(navName('part2') + ' · ' + topic.name, sampleText, '示范答案');
    else if (saved) openIntensiveSheet(navName('part2') + ' · 我的答案', stripTags(html), '我的答案');
    else toast('这张话题卡暂无参考范文可以精听');
  };
  const pc = $('#clearBtn', box);
  if (pc) {
    let armed = false, tm = null;
    pc.onclick = () => {
      if (!armed) {
        armed = true; pc.textContent = '再点一次，清空'; pc.style.color = 'var(--clay)';
        tm = setTimeout(() => { armed = false; pc.textContent = '清空本题'; pc.style.color = ''; }, 3000);
        return;
      }
      clearTimeout(tm);
      clearAnswer(answerKey(topic.id, 0));
      toast('已清空，恢复范文');
      render();
    };
  }
  $('#practiceBtn', box).onclick = () => openPractice({ topic, q: { zh: topic.cue, en: 'You should say: ' + topic.bullets.join(' / '), a: topic.a }, qi: 0, sample: topic.a, p2: true });
  $('#favBtn', box).onclick = () => toggleFavorite(answerKey(topic.id, 0));
  bindTopicMarkControls(box, topic.id);
  const p2HistBtn = $('#histOpenBtn', box);
  if (p2HistBtn) p2HistBtn.onclick = () => openHistoryFromPanel({ p2: true, topic, qi: 0, sample: topic.a, rid: past[0].id });
  $('#editBtn', box).onclick = () => {
    if (state.editing) {
      const txt = at ? at.innerHTML : '';
      if (wordCount(txt) > 0) setAnswer(topic.id, 0, txt);
      else if (store.answers[answerKey(topic.id, 0)]) clearAnswer(answerKey(topic.id, 0));
    }
    state.editing = !state.editing;
    render();
  };
  if (state.editing) {
    at.addEventListener('input', () => {
      const wc = wordCount(at.innerHTML);
      $('#wcLabel', box).textContent = wc + ' words';
      if (wc > 0) {
        setAnswer(topic.id, 0, at.innerHTML);
      } else if (store.answers[answerKey(topic.id, 0)]) {
        clearAnswer(answerKey(topic.id, 0));
        setSavedFlag('已清空 · 继续输入会自动保存');
      }
    });
  }
  return box;
}

/* ---------------- 练习浮层 ---------------- */
/* ---------------- 计时提示音（可在「我的设置」里关闭） ---------------- */
let soundOn = localStorage.getItem(scopedKey('manshuo.sound.v1')) !== '0';
function setSoundSetting(on) {
  soundOn = !!on;
  try { localStorage.setItem(scopedKey('manshuo.sound.v1'), soundOn ? '1' : '0'); } catch (e) {}
}
function warmAudio() {
  if (!soundOn) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!window.__beepCtx) window.__beepCtx = new AC();
    if (window.__beepCtx.state === 'suspended' && window.__beepCtx.resume) window.__beepCtx.resume();
  } catch (e) { /* 没有音频能力就安静跳过 */ }
}
function beep(freq, ms, vol) {
  if (!soundOn) return;
  try {
    warmAudio();
    const ctx = window.__beepCtx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq || 880;
    const v = vol == null ? 0.12 : vol;
    const len = (ms || 120) / 1000;
    gain.gain.value = v;
    if (gain.gain.exponentialRampToValueAtTime) gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + len);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + len + 0.02);
  } catch (e) { /* 提示音失败不影响计时 */ }
}

let practiceState = null;
let timerId = null;
let recorder = null;
let recPending = null;
let chunks = [];

function openPractice(ctx) {
  const c = Object.assign({ stage: 'ready' }, ctx);
  /* 普通练习（不是从「专项连练 / 全真模考」队列进来的）自动结束还没练完的队列 */
  if (c.focusIdx == null) { c.focusIdx = -1; c.focusTotal = 0; focusQueue = null; }
  if (c.examIdx == null) { c.examIdx = -1; c.examTotal = 0; examQueue = null; }
  practiceState = c;
  renderPracticeModal();
  $('#overlay').classList.add('show');
}

/* ---------------- 专项连练：把「最该重练的题」按分数从低到高一题一题连着练 ---------------- */
let focusQueue = null;   // { qids, idx, results, prevAvg }

function focusBadge(p) {
  if (p && p.examIdx != null && p.examIdx >= 0) {
    const part = Number(p.examPart) || 1;
    const pl = PART_META['part' + part] || PART_META.part1;
    return `<span class="focus-chip exam-chip" title="全真模考：热身快问 → 话题卡独白 → 深度讨论，三关连练一套">🎓 全真模考 ${p.examIdx + 1}/${p.examTotal} · ${pl.icon} ${esc(navName('part' + part))}</span>`;
  }
  if (!p || p.focusIdx == null || p.focusIdx < 0) return '';
  return `<span class="focus-chip" title="专项连练：把最该重练的题连着练完">🎯 专项连练 ${p.focusIdx + 1}/${p.focusTotal}</span>`;
}

function startFocusQueue(qids, prevAvg) {
  const list = (qids || []).filter(q => locateQuestion(q));
  if (!list.length) { toast('这些题暂时找不到，可能已从题库移除'); return; }
  focusQueue = { qids: list, idx: 0, results: [], prevAvg: (prevAvg == null || !isFinite(Number(prevAvg))) ? null : Number(prevAvg) };
  closeReportSheet();
  openFocusCurrent();
}

function openFocusCurrent() {
  const f = focusQueue;
  if (!f) return;
  while (f.idx < f.qids.length && !locateQuestion(f.qids[f.idx])) f.idx++;
  if (f.idx >= f.qids.length) { focusQueue = null; closePractice(); toast('专项连练的题都已不在题库里了'); return; }
  const loc = locateQuestion(f.qids[f.idx]);
  state.view = loc.view;
  const st = loc.view === 'part1' ? state.p1 : loc.view === 'part2' ? state.p2 : state.p3;
  st.topic = loc.idx;
  if (loc.part !== 2) st.qi = loc.qi;
  state.catFilter = 'all';
  state.search = '';
  state.status = 'all';
  state.editing = false;
  render();
  savePos();
  const topic = loc.topic;
  const base = { focusIdx: f.idx, focusTotal: f.qids.length };
  if (loc.part === 2) {
    openPractice(Object.assign({ topic, q: { zh: topic.cue, en: 'You should say: ' + (topic.bullets || []).join(' / '), a: topic.a }, qi: 0, sample: topic.a, p2: true }, base));
  } else {
    const q = (topic.qs || [])[loc.qi] || (topic.qs || [])[0];
    openPractice(Object.assign({ topic, q, qi: loc.qi, sample: q.a }, base));
  }
}

/* 复盘出分时把这道题的成绩记进连练队列（只记一次，回看历史不重复记） */
function focusRecordResult(p) {
  if (!p || p.focusIdx == null || p.focusIdx < 0 || p.focusRecorded || !p.report || !focusQueue) return;
  p.focusRecorded = true;
  focusQueue.results[p.focusIdx] = { qid: answerKey(p.topic.id, p.qi), total: Number(p.report.total) };
}

function openFocusSummary(p) {
  const f = focusQueue;
  if (!f || !p) return;
  const items = f.qids.map((qid, i) => {
    const res = f.results[i] || {};
    const b = questionBrief(qid);
    return { qid, total: res.total != null ? Number(res.total) : null };
  });
  const graded = items.filter(x => x.total != null);
  const avg = graded.length ? graded.reduce((a, x) => a + x.total, 0) / graded.length : null;
  p.focusSummary = { items, avg, prevAvg: f.prevAvg, done: graded.length, total: items.length };
  p.stage = 'focusDone';
  renderPracticeModal();
}

function renderFocusDoneModal(p, m) {
  const s = p.focusSummary || { items: [], avg: null, prevAvg: null, done: 0, total: 0 };
  const avg = s.avg != null ? s.avg.toFixed(1) : '—';
  const delta = (s.avg != null && s.prevAvg != null && isFinite(s.prevAvg)) ? (s.avg - s.prevAvg) : null;
  const deltaTxt = delta == null ? '第一次专项连练，这就是你的起点' : (Math.abs(delta) < 0.05 ? '和进入连练前持平，保持手感' : (delta > 0 ? `比进入连练前提高 ${delta.toFixed(1)} 分，进步了` : `比进入连练前低 ${Math.abs(delta).toFixed(1)} 分，别灰心，明天再来一轮`));
  m.innerHTML = `
    <div class="modal-head">
      <span class="modal-title">🎯 专项连练完成</span>
      <button class="modal-close" id="mClose" type="button" aria-label="关闭">×</button>
    </div>
    <div class="modal-body">
      <div class="focus-done">
        <div class="focus-done-ic">🎉</div>
        <h3>连练完成！一共练了 ${s.done} / ${s.total} 题</h3>
        <div class="focus-done-stats">
          <div><small>本次平均</small><b>${avg}</b></div>
          <div><small>进入前平均</small><b>${s.prevAvg != null && isFinite(s.prevAvg) ? Number(s.prevAvg).toFixed(1) : '—'}</b></div>
          <div><small>对比</small><b class="${delta != null && delta > 0 ? 'up' : ''}">${delta == null ? '—' : (delta > 0 ? '+' : '') + delta.toFixed(1)}</b></div>
        </div>
        <p class="focus-done-note">${esc(deltaTxt)}。刚练完的这几道题，明天还可以从学习报告里点「专项连练」再过一遍；每道题按最近一次得分计算。</p>
      </div>
      <div class="focus-done-list">
        ${s.items.map((x, i) => {
          const b = questionBrief(x.qid);
          if (!b) return `<div class="tl-row dead"><span class="tl-idx">${i + 1}</span><div class="tl-main"><b>这道题已不在题库里</b><small>${esc(x.qid)}</small></div><span class="tl-score">${x.total != null ? x.total.toFixed(1) : '—'}</span></div>`;
          return `<button class="tl-row" type="button" data-qid="${esc(x.qid)}" title="点一下回到这道题">
            <span class="tl-idx">${i + 1}</span>
            <div class="tl-main">
              <span class="tl-tags"><em class="tl-part" data-part="part${b.part}">${esc(b.partLabel)}</em><span>${esc(b.topic)}</span></span>
              <b>${esc(b.ask)}</b>
            </div>
            <span class="tl-meta"><b class="tl-score">${x.total != null ? x.total.toFixed(1) : '—'}</b><small>${x.total != null ? '本次' : '未评分'}</small></span>
          </button>`;
        }).join('')}
      </div>
      <div class="rec-row">
        <button class="btn primary" id="focusReportBtn" type="button">📊 查看学习报告</button>
        <button class="btn ghost" id="focusAgainBtn" type="button">🔁 再连练一轮</button>
        <button class="btn ghost" id="focusCloseBtn" type="button">完成，回到题目</button>
      </div>
    </div>`;
  $('#mClose').onclick = closePractice;
  $('#focusCloseBtn').onclick = closePractice;
  $('#focusReportBtn').onclick = () => { closePractice(); openProgressSheet(); };
  $('#focusAgainBtn').onclick = () => {
    const qids = s.items.map(x => x.qid);
    const prev = s.avg;
    closePractice();
    startFocusQueue(qids, prev);
  };
  m.querySelectorAll('.tl-row[data-qid]').forEach(btn => {
    btn.onclick = () => { if (jumpToQuestion(btn.dataset.qid)) { closePractice(); toast('已定位到这道题，再来一遍吧'); } };
  });
}

/* 把本次复盘整理成适合保存/打印的纯文本 */
function buildReportText(p) {
  const r = p.report || {};
  const quick = isQuickReport(p);
  const lines = [
    `【慢慢说 · 学习复盘】${quick ? '（轻练习快速点评）' : '（完整评估）'}${p.p2 ? `${navName('part2')}（Part 2）` : `${navName('part1')} / ${navName('part3')}（Part 1 / 3）`}`,
    `话题：${(p.topic && p.topic.name) || ''}`,
    `题目：${(p.q && p.q.zh) || ''}`,
    `时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    `总分：${Number(r.total).toFixed(1)} / 9（${r.engine === 'llm' ? '大模型评分' : '本地规则评分'}${quick ? ' · 轻练习快速点评' : ' · 完整评估'}）`,
  ];
  if (Array.isArray(r.dims) && r.dims.length) lines.push(r.dims.map(d => `${d.name}：${Number(d.score).toFixed(1)}`).join('  '));
  lines.push(`词数 ${r.words || 0} · 句数 ${r.sentences || 0} · 填充词 ${r.fillers || 0} 处`, '');
  if (r.fallback_reason && !/未配置模型或密钥/.test(r.fallback_reason)) lines.push(`提示：AI 点评失败已回退本地规则评分：${r.fallback_reason}`, '');
  if (p.finalText) lines.push('我所说的内容：', p.finalText, '');
  if (Array.isArray(r.good) && r.good.length) lines.push('做得好的地方：', ...r.good.map(x => '  - ' + x), '');
  if (Array.isArray(r.bad) && r.bad.length) lines.push('下一步改这里：', ...r.bad.map(x => '  - ' + x), '');
  /* v3.40：完整评估模式把逐句诊断 / 高分替换 / 逻辑优化 / 发音预估 / 考官追问也写进 .txt，与 .md 信息对齐 */
  if (!quick && Array.isArray(r.issues) && r.issues.length) {
    lines.push('', '逐句诊断：');
    r.issues.forEach(it => {
      lines.push(`  「${it.sentence || ''}」`);
      (Array.isArray(it.problems) ? it.problems : []).forEach(pb => {
        lines.push(`    - [${pb.label || pb.type || '问题'}] ${pb.text || ''}${pb.better ? ' → ' + pb.better : ''}${pb.hint ? '（' + pb.hint + '）' : ''}`);
      });
    });
  }
  if (!quick && Array.isArray(r.upgrades) && r.upgrades.length) {
    lines.push('', '高分替换：');
    r.upgrades.forEach(u => lines.push(`  - ${u.from || ''} → ${u.to || ''}${u.note ? '（' + u.note + '）' : ''}`));
  }
  if (!quick && Array.isArray(r.logic_tips) && r.logic_tips.length) {
    lines.push('', '逻辑优化：', ...r.logic_tips.map(x => '  - ' + x));
  }
  if (!quick && r.pronunciation && typeof r.pronunciation === 'object') {
    const pn = r.pronunciation;
    lines.push('', `发音预估：${Number(pn.score).toFixed(1)} / 9（${pn.label || '参考估算'}）`);
    if (Array.isArray(pn.weak_points)) pn.weak_points.forEach(x => lines.push('  - ' + x));
    if (Array.isArray(pn.tips) && pn.tips.length) lines.push('  练习建议：' + pn.tips.join(' '));
    if (pn.disclaimer) lines.push('  ' + pn.disclaimer);
  }
  if (!quick && Array.isArray(p.followups) && p.followups.length) {
    lines.push('', '考官追问：');
    p.followups.forEach((f, i) => {
      lines.push(`  ${i + 1}. ${f.question_en || ''}`, `     ${f.question_zh || ''}${f.tip ? '（' + f.tip + '）' : ''}`);
    });
  }
  if (!quick && r.rewrite) lines.push('', '改写成可背版本：', r.rewrite);
  if (!quick && p.sample) lines.push('', '参考范文：', p.sample);
  if (quick) lines.push('', '提示：当前是轻练习快速点评，只导出核心点评；需要逐句诊断 / 高分替换 / 逻辑优化 / 发音预估 / 考官追问时，在复盘页切到完整评估报告再导出。');
  return lines.join('\n') + '\n';
}

/* ---------------- 🎓 全真模考：热身快问 ×3 → 话题卡独白 ×1 → 深度讨论 ×2，三关连练一套并给模考小结 ---------------- */
let examQueue = null;   // { items: [{qid, part}], idx, results }

function examPickBuiltIn() {
  const p1Topics = (PART1 || []).filter(t => /^p1-/.test(t.id) && (t.qs || []).length >= 3);
  const p2Topics = (PART2 || []).filter(t => /^p2-/.test(t.id) && String(t.cue || '').trim());
  const p3Topics = (PART3 || []).filter(t => /^p3-/.test(t.id) && (t.qs || []).length >= 2);
  if (!p1Topics.length || !p2Topics.length || !p3Topics.length) return [];
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const t1 = pick(p1Topics), t2 = pick(p2Topics), t3 = pick(p3Topics);
  const items = [];
  /* Part 1 的 3 道题来自同一个话题（更像真实考试的开场），Part 3 连着两道 */
  (t1.qs || []).slice(0, 3).forEach((_, i) => items.push({ qid: `${t1.id}#${i}`, part: 1 }));
  items.push({ qid: `${t2.id}#0`, part: 2 });
  [0, 1].forEach(i => items.push({ qid: `${t3.id}#${i}`, part: 3 }));
  return items;
}

function startMockExam() {
  const items = examPickBuiltIn();
  if (items.length < 6) { toast('题库还没准备好，暂时无法开始模考'); return; }
  examQueue = { items, idx: 0, results: [] };
  stopSpeak(true);
  closeReportSheet();
  openExamCurrent();
}

function openExamCurrent() {
  const f = examQueue;
  if (!f) return;
  while (f.idx < f.items.length && !locateQuestion(f.items[f.idx].qid)) f.idx++;
  if (f.idx >= f.items.length) { examQueue = null; closePractice(); toast('模考的题都已不在题库里了'); return; }
  const item = f.items[f.idx];
  const loc = locateQuestion(item.qid);
  state.view = loc.view;
  const st = loc.view === 'part1' ? state.p1 : loc.view === 'part2' ? state.p2 : state.p3;
  st.topic = loc.idx;
  if (loc.part !== 2) st.qi = loc.qi;
  state.catFilter = 'all';
  state.search = '';
  state.status = 'all';
  state.editing = false;
  render();
  savePos();
  const topic = loc.topic;
  const base = { examIdx: f.idx, examTotal: f.items.length, examPart: loc.part };
  if (loc.part === 2) {
    openPractice(Object.assign({ topic, q: { zh: topic.cue, en: 'You should say: ' + (topic.bullets || []).join(' / '), a: topic.a }, qi: 0, sample: topic.a, p2: true }, base));
  } else {
    const q = (topic.qs || [])[loc.qi] || (topic.qs || [])[0];
    openPractice(Object.assign({ topic, q, qi: loc.qi, sample: q.a }, base));
  }
}

function examRecordResult(p) {
  if (!p || p.examIdx == null || p.examIdx < 0 || p.examRecorded || !p.report || !examQueue) return;
  p.examRecorded = true;
  examQueue.results[p.examIdx] = { qid: answerKey(p.topic.id, p.qi), total: Number(p.report.total), part: Number(p.examPart) || 1 };
}

function openExamSummary(p) {
  const f = examQueue;
  if (!f || !p) return;
  const items = f.items.map((it, i) => {
    const res = f.results[i] || {};
    return { qid: it.qid, part: it.part, total: res.total != null ? Number(res.total) : null };
  });
  const graded = items.filter(x => x.total != null);
  const avg = graded.length ? graded.reduce((a, x) => a + x.total, 0) / graded.length : null;
  const partAvg = {};
  [1, 2, 3].forEach(pt => {
    const arr = items.filter(x => x.part === pt && x.total != null).map(x => x.total);
    partAvg[pt] = arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
  });
  const ranked = [1, 2, 3].filter(pt => partAvg[pt] != null).sort((a, b) => partAvg[a] - partAvg[b]);
  p.examSummary = {
    items, avg, partAvg, total: items.length, done: graded.length,
    weakestPart: ranked.length ? ranked[0] : null,
    bestPart: ranked.length ? ranked[ranked.length - 1] : null,
  };
  p.stage = 'examDone';
  if (!p.examSaved) {
    p.examSaved = true;
    mockSavePromise = saveMockRecord(p, p.examSummary).catch(() => null);
  }
  renderPracticeModal();
}

/* v3.48：把模考小结（当前完成面板的 examSummary 或已保存的模考记录）拼成纯文本，供「复制小结」 */
function buildMockSummaryText(s) {
  const src = s || {};
  const items = Array.isArray(src.items) ? src.items : [];
  const avg = src.avg != null && isFinite(Number(src.avg)) ? Number(src.avg).toFixed(1) : '—';
  const pa = src.part_avg || src.partAvg || {};
  const partVal = pt => {
    const raw = pa[String(pt)] != null ? pa[String(pt)] : pa[pt];
    return raw != null && isFinite(Number(raw)) ? Number(raw) : null;
  };
  const partTxt = pt => { const v = partVal(pt); return v != null ? v.toFixed(1) : '—'; };
  const lines = [
    '【慢慢说 · 全真模考小结】',
    `平均分：${avg} / 9`,
    `完成题目：${Number(src.done) || 0}/${Number(src.total) || items.length}`,
  ];
  if (src.created_at) lines.push(`时间：${mockDateLabel(src.created_at)}`);
  lines.push('', '三部分表现：');
  [1, 2, 3].forEach(pt => lines.push(`  ${navName('part' + pt)}（Part ${pt}）：${partTxt(pt)} / 9`));
  const scored = [1, 2, 3].filter(pt => partVal(pt) != null).sort((a, b) => partVal(a) - partVal(b));
  if (scored.length) {
    lines.push(`  最弱项：${navName('part' + scored[0])}；最高项：${navName('part' + scored[scored.length - 1])}`);
  }
  lines.push('', '逐题得分：');
  let p1n = 0, p3n = 0;
  items.forEach((x, i) => {
    const pt = Number(x.part) === 2 ? 2 : Number(x.part) === 3 ? 3 : 1;
    let label;
    if (pt === 2) label = '话题卡独白';
    else if (pt === 1) { p1n++; label = `第 ${p1n} 题`; }
    else { p3n++; label = `第 ${p3n} 题`; }
    const b = questionBrief(x.qid);
    const qtxt = b ? `${b.topic} · ${b.ask}` : String(x.qid || '题目');
    lines.push(`  ${i + 1}. [${navName('part' + pt)} · ${label}] ${qtxt} —— ${x.total != null && isFinite(Number(x.total)) ? Number(x.total).toFixed(1) : '—'} 分`);
  });
  if (!items.length) lines.push('  （这条记录没有逐题明细）');
  return lines.join('\n') + '\n';
}

function renderExamDoneModal(p, m) {
  const s = p.examSummary || { items: [], avg: null, partAvg: {}, total: 0, done: 0, weakestPart: null, bestPart: null };
  const avg = s.avg != null ? s.avg.toFixed(1) : '—';
  const tgt = Number(PROF.target_band) || 0;
  const reached = s.avg != null && tgt > 0 && s.avg >= tgt;
  const weakNote = s.weakestPart != null
    ? `这次相对最弱的是「${esc(navName('part' + s.weakestPart))}」（${Number(s.partAvg[s.weakestPart]).toFixed(1)} 分）。${s.weakestPart === 1 ? '下次多练日常快问，每题坚持「直接回答 + 一个细节」。' : s.weakestPart === 2 ? 'Part 2 记得用草稿纸写 4 个关键词，按题卡要点讲满 1 分半。' : 'Part 3 试着「亮观点 → 原因 → 例子 / 让步 → 收束」四步走。'}`
    : '这次没有完整评分记录，可以再考一套试试。';
  let p1n = 0, p3n = 0;
  const rows = s.items.map((x, i) => {
    let label;
    if (x.part === 2) label = '话题卡独白';
    else if (x.part === 1) { p1n++; label = `第 ${p1n} 题`; }
    else { p3n++; label = `第 ${p3n} 题`; }
    const b = questionBrief(x.qid);
    if (!b) return `<div class="tl-row dead"><span class="tl-idx">${i + 1}</span><div class="tl-main"><b>题目已不在题库里</b><small>${esc(x.qid)}</small></div></div>`;
    const part = x.part === 2 ? 2 : x.part === 3 ? 3 : 1;
    const tag = part === 2 ? `🎴 ${label}` : `${PART_META['part' + part].icon} ${label}`;
    return `<button class="tl-row" type="button" data-qid="${esc(x.qid)}" title="点一下回到这道题，可以回看复盘再练一遍">
      <span class="tl-idx">${i + 1}</span>
      <div class="tl-main">
        <span class="tl-tags"><em class="tl-part" data-part="part${b.part}">${esc(tag)}</em><span>${esc(b.topic)}</span></span>
        <b>${esc(b.ask)}</b>
      </div>
      <span class="tl-meta"><b class="tl-score">${x.total != null ? x.total.toFixed(1) : '—'}</b><small>${x.total != null ? '本次' : '未评分'}</small></span>
    </button>`;
  }).join('');
  m.innerHTML = `
    <div class="modal-head">
      <span class="modal-title">🎓 全真模考完成</span>
      <button class="modal-close" id="mClose" type="button" aria-label="关闭">×</button>
    </div>
    <div class="modal-body">
      <div class="focus-done exam-done">
        <div class="focus-done-ic">${reached ? '🏆' : '🎓'}</div>
        <h3>三关连练完成！模考平均 <em>${avg}</em> 分</h3>
        <div class="focus-done-stats">
          <div><small>整套平均</small><b>${avg}<span class="exam-of">/9</span></b><em>${tgt ? (reached ? '已达目标 ' + tgt.toFixed(1) : '目标 ' + tgt.toFixed(1)) : '未设目标分'}</em></div>
          <div><small>完成题目</small><b>${s.done}<span class="exam-of">/${s.total}</span></b><em>${s.done === s.total ? '六题全评 ✓' : '有 ' + (s.total - s.done) + ' 题未评分'}</em></div>
          <div><small>最高部分</small><b class="up">${s.bestPart != null ? Number(s.partAvg[s.bestPart]).toFixed(1) : '—'}</b><em>${s.bestPart != null ? esc(navName('part' + s.bestPart)) : '—'}</em></div>
        </div>
        <p class="focus-done-note">${weakNote}</p>
      </div>
      <div class="exam-parts">
        ${[1, 2, 3].map(pt => {
          const mm = PART_META['part' + pt];
          const v = s.partAvg[pt];
          return `<div class="exam-part${s.weakestPart === pt ? ' weak' : ''}">
            <span class="exam-part-name"><i class="stat-ic">${mm.icon}</i>${esc(navName('part' + pt))}<small>${pt === 1 ? '3 题' : pt === 2 ? '1 张卡' : '2 题'}</small></span>
            <b>${v != null ? Number(v).toFixed(1) : '—'}</b>
            <small>${s.weakestPart === pt ? '本次最弱项' : (v != null ? '平均分' : '未评分')}</small>
          </div>`;
        }).join('')}
      </div>
      <div class="focus-done-list">${rows}</div>
      <div class="rec-row">
        <button class="btn primary" id="examReportBtn" type="button">📊 查看学习报告</button>
        <button class="btn ghost" id="examCopyBtn" type="button" title="把这次模考小结（平均分 / 三部分 / 逐题得分）复制成纯文本">📋 复制模考小结</button>
        <button class="btn ghost" id="examHistoryBtn" type="button">📜 历次模考</button>
        <button class="btn ghost" id="examAgainBtn" type="button">🎓 再考一套</button>
        <button class="btn ghost" id="examCloseBtn" type="button">完成，回到题目</button>
      </div>
      <div class="hint" style="margin-top:8px">说明：模考按「热身快问 3 题 → 话题卡 1 张 → 深度讨论 2 题」的考试顺序连练，每题沿用平时节奏（Part 1/3 准备 15 秒 · 作答 45 秒，Part 2 准备 60 秒 · 作答 120 秒）。本次成绩已自动存入「模考记录」，可在学习报告或「📜 历次模考」里对比每次进步。</div>
    </div>`;
  $('#mClose').onclick = closePractice;
  $('#examCloseBtn').onclick = closePractice;
  const examCopyBtn = document.getElementById('examCopyBtn');
  if (examCopyBtn) examCopyBtn.onclick = () => copyPlainText(buildMockSummaryText(s), '已复制模考小结');
  $('#examReportBtn').onclick = () => { closePractice(); openProgressSheet(); };
  $('#examHistoryBtn').onclick = () => { closePractice(); openMocksSheet(); };
  $('#examAgainBtn').onclick = () => { closePractice(); startMockExam(); };
  m.querySelectorAll('.tl-row[data-qid]').forEach(btn => {
    btn.onclick = () => { if (jumpToQuestion(btn.dataset.qid)) { closePractice(); toast('已定位到这道题，可以回看复盘再练一遍'); } };
  });
}

/* ---------------- 模考记录（历次模考 / 进步曲线；在线 /api/mocks，离线存本机缓存） ---------------- */
function localMocksKey() { return scopedKey('manshuo.mocks.v1'); }
function localMocksGet() {
  try { const arr = JSON.parse(localStorage.getItem(localMocksKey()) || '[]'); return Array.isArray(arr) ? arr : []; } catch (e) { return []; }
}
function localMocksSet(list) { try { localStorage.setItem(localMocksKey(), JSON.stringify((list || []).slice(0, 50))); } catch (e) {} }
let mockSavePromise = null;

async function saveMockRecord(p, s) {
  const r1 = (v) => (v != null && isFinite(Number(v))) ? Math.round(Number(v) * 10) / 10 : null;
  const payload = {
    avg: r1(s.avg), done: s.done, total: s.total,
    part_avg: { '1': r1(s.partAvg[1]), '2': r1(s.partAvg[2]), '3': r1(s.partAvg[3]) },
    items: s.items.map(x => ({ qid: x.qid, part: x.part, total: r1(x.total) })),
  };
  if (payload.avg == null) return null;
  if (API.on) {
    try {
      const r = await apiSend('POST', '/api/mocks', payload);
      if (r && r.mock) { p.mockSaved = true; p.mockId = r.mock.id; return r.mock; }
    } catch (e) { /* 保存失败不打断小结，退回本机缓存 */ }
  }
  const local = Object.assign({ id: 'local-' + Date.now(), created_at: new Date().toISOString() }, payload);
  const list = localMocksGet();
  list.unshift(local);
  localMocksSet(list);
  p.mockSaved = true;
  p.mockLocal = true;
  return local;
}

function mockDateLabel(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return String(iso).slice(0, 10);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

function mockPartsLine(m) {
  const pa = m.part_avg || {};
  return [1, 2, 3].map(pt => {
    const v = pa[String(pt)];
    return `${PART_META['part' + pt].icon} ${v != null && isFinite(Number(v)) ? Number(v).toFixed(1) : '—'}`;
  }).join(' · ');
}

async function openMocksSheet() {
  stopSpeak(true);
  cleanupIntensive();
  sheetShell('🎓 模考记录', '正在加载…', SHEET_LOADING_HTML);
  const myToken = sheetToken();
  if (mockSavePromise) { try { await mockSavePromise; } catch (e) {} }
  if (!sheetStill(myToken)) return;
  if (!API.on) { renderMocksSheet(localMocksGet(), true); return; }
  try {
    const d = await apiGet('/api/mocks?limit=50');
    if (!sheetStill(myToken)) return;
    renderMocksSheet(Array.isArray(d.mocks) ? d.mocks : [], false);
  } catch (e) {
    if (!sheetStill(myToken)) return;
    renderMocksSheet(localMocksGet(), true);
  }
}

function renderMocksSheet(mocks, offline) {
  const list = Array.isArray(mocks) ? mocks : [];
  if (!list.length) {
    const html = `<div class="sheet-empty">
      <div class="sheet-empty-ic">🎓</div>
      <b>还没有模考记录</b>
      <p>模考按「热身快问 3 题 → 话题卡 1 张 → 深度讨论 2 题」三关连练一套，练完会自动把整套平均分、三部分表现和逐题得分存在这里，方便看自己每次的进步。</p>
      <div class="rec-row" style="margin-top:14px"><button class="btn primary" id="mocksStartBtn" type="button">🎓 现在模考一套</button></div>
    </div>`;
    const box = sheetShell('🎓 模考记录', '0 次', html);
    if (box) box.querySelector('#mocksStartBtn').onclick = () => { closeReportSheet(); startMockExam(); };
    return;
  }
  const avgs = list.map(m => Number(m.avg) || 0);
  const best = Math.max(...avgs);
  const recent = avgs.slice(0, 5);
  const recentAvg = recent.reduce((a, b) => a + b, 0) / recent.length;
  const latest = avgs[0];
  const delta = list.length > 1 ? latest - avgs[1] : null;
  const top = Math.min(9, Math.max(7, Math.ceil((best + 0.3) * 2) / 2));
  const lo = Math.max(0, Math.min(5.5, Math.min(...avgs) - 1));
  const chart = list.slice(0, 10).reverse();
  const tgt = Number(PROF.target_band) || 0;
  const html = `
    ${offline ? '<div class="rp-note" style="margin:0 0 10px">离线模式：显示本机缓存的模考记录。</div>' : ''}
    <div class="rp-hero">
      <div class="rp-stat"><small>模考次数</small><b>${list.length}</b><em>${list.length > 1 ? '最近 5 次平均 ' + recentAvg.toFixed(1) : '第一次模考'}</em></div>
      <div class="rp-stat"><small>最高平均</small><b>${best.toFixed(1)}</b><em>历史最好成绩</em></div>
      <div class="rp-stat"><small>最近一次</small><b>${latest.toFixed(1)}</b><em>${tgt ? '目标 ' + tgt.toFixed(1) : '未设目标分'}</em></div>
      <div class="rp-stat"><small>对比上次</small><b class="${delta != null && delta > 0.04 ? 'up' : ''}">${delta == null ? '—' : (delta > 0.04 ? '+' : '') + delta.toFixed(1)}</b><em>${delta == null ? '还没有可对比的' : (Math.abs(delta) < 0.05 ? '和上次持平' : (delta > 0 ? '进步了' : '下次追回来'))}</em></div>
    </div>
    ${list.length > 1 ? `<div class="rp-sec">
      <div class="rp-sec-head"><h5>最近 ${chart.length} 次模考走势</h5><span>每次整套平均分</span></div>
      <div class="rp-trend">
        ${chart.map(m => {
          const v = Number(m.avg) || 0;
          const h = Math.max(8, Math.min(100, Math.round(Math.max(0, v - lo) / Math.max(0.5, top - lo) * 100)));
          const d = m.created_at ? new Date(m.created_at) : null;
          const lbl = d && !isNaN(d) ? `${d.getMonth() + 1}/${d.getDate()}` : '';
          const hit = tgt > 0 && v >= tgt;
          return `<div class="rp-bar${hit ? ' hit' : ''}" title="${esc(mockDateLabel(m.created_at))} · ${v.toFixed(1)} 分"><em>${v.toFixed(1)}</em><div class="rp-bar-col"><i style="height:${h}%"></i></div><span>${esc(lbl)}</span></div>`;
        }).join('')}
      </div>
    </div>` : ''}
    <div class="rp-sec">
      <div class="rp-sec-head"><h5>历次模考（新的在前 · 点一条看小结）</h5><span>共 ${list.length} 次${list.length >= 100 ? ' · 只保留最近 100 次' : ''}</span></div>
      <div class="mock-list">
        ${list.map((m, i) => `<button class="mock-row" type="button" data-id="${esc(String(m.id))}" title="查看这次模考的小结">
          <span class="mock-row-no">${list.length - i}</span>
          <div class="mock-row-main">
            <span class="mock-row-top"><b>${mockDateLabel(m.created_at)}</b><em>完成 ${Number(m.done) || 0}/${Number(m.total) || 6} 题</em></span>
            <small>${mockPartsLine(m)}</small>
          </div>
          <span class="mock-row-avg${tgt > 0 && Number(m.avg) >= tgt ? ' hit' : ''}">${Number(m.avg).toFixed(1)}</span>
          <span class="tl-go">看小结 →</span>
        </button>`).join('')}
      </div>
    </div>
    <div class="rec-row">
      <button class="btn primary" id="mocksStartBtn" type="button">🎓 再模考一套</button>
      <button class="btn ghost" id="mocksBackBtn" type="button">关闭</button>
    </div>`;
  const box = sheetShell('🎓 模考记录', `${list.length} 次`, html);
  if (!box) return;
  box.querySelector('#mocksStartBtn').onclick = () => { closeReportSheet(); startMockExam(); };
  box.querySelector('#mocksBackBtn').onclick = closeReportSheet;
  box.querySelectorAll('.mock-row').forEach(btn => {
    btn.onclick = () => {
      const m = list.find(x => String(x.id) === String(btn.dataset.id));
      if (m) openMockDetail(m, offline);
    };
  });
}

function openMockDetail(m, offline) {
  const avg = m.avg != null ? Number(m.avg).toFixed(1) : '—';
  const pa = m.part_avg || {};
  const vals = [1, 2, 3].map(pt => (pa[String(pt)] != null && isFinite(Number(pa[String(pt)])) ? Number(pa[String(pt)]) : null));
  const scored = [1, 2, 3].filter(pt => vals[pt - 1] != null);
  let weakest = null, bestPart = null;
  if (scored.length) {
    weakest = scored.reduce((a, b) => (vals[b - 1] < vals[a - 1] ? b : a));
    bestPart = scored.reduce((a, b) => (vals[b - 1] > vals[a - 1] ? b : a));
  }
  let p1n = 0, p3n = 0;
  const items = Array.isArray(m.items) ? m.items : [];
  const rows = items.map((x, i) => {
    let label;
    if (Number(x.part) === 2) label = '话题卡独白';
    else if (Number(x.part) === 1) { p1n++; label = `第 ${p1n} 题`; }
    else { p3n++; label = `第 ${p3n} 题`; }
    const b = questionBrief(x.qid);
    if (!b) return `<div class="tl-row dead"><span class="tl-idx">${i + 1}</span><div class="tl-main"><b>题目已不在题库里</b><small>${esc(x.qid)}</small></div><span class="tl-score">${x.total != null ? Number(x.total).toFixed(1) : '—'}</span></div>`;
    const part = Number(x.part) === 2 ? 2 : Number(x.part) === 3 ? 3 : 1;
    const tag = part === 2 ? `🎴 ${label}` : `${PART_META['part' + part].icon} ${label}`;
    return `<button class="tl-row" type="button" data-qid="${esc(x.qid)}" title="点一下回到这道题">
      <span class="tl-idx">${i + 1}</span>
      <div class="tl-main">
        <span class="tl-tags"><em class="tl-part" data-part="part${b.part}">${esc(tag)}</em><span>${esc(b.topic)}</span></span>
        <b>${esc(b.ask)}</b>
      </div>
      <span class="tl-meta"><b class="tl-score">${x.total != null ? Number(x.total).toFixed(1) : '—'}</b><small>${x.total != null ? '本次' : '未评分'}</small></span>
    </button>`;
  }).join('');
  const note = weakest
    ? `相对最弱的是「${esc(navName('part' + weakest))}」${vals[weakest - 1] != null ? '（' + vals[weakest - 1].toFixed(1) + ' 分）' : ''}${bestPart && bestPart !== weakest ? '；表现最好的是「' + esc(navName('part' + bestPart)) + '」' : ''}。`
    : '这次没有完整的三部分评分记录。';
  const html = `
    <div class="mock-detail-head">
      <button class="btn ghost mini" id="mockBackListBtn" type="button">← 返回模考记录</button>
      <span class="mock-detail-date">${esc(mockDateLabel(m.created_at))} · 完成 ${Number(m.done) || 0}/${Number(m.total) || 6} 题</span>
    </div>
    <div class="focus-done exam-done" style="padding-top:2px">
      <div class="focus-done-ic">🎓</div>
      <h3>这次模考平均 <em>${avg}</em> 分</h3>
      <p class="focus-done-note">${note}</p>
    </div>
    <div class="exam-parts">
      ${[1, 2, 3].map((pt, i) => {
        const mm = PART_META['part' + pt];
        return `<div class="exam-part${weakest === pt ? ' weak' : ''}">
          <span class="exam-part-name"><i class="stat-ic">${mm.icon}</i>${esc(navName('part' + pt))}<small>${pt === 1 ? '3 题' : pt === 2 ? '1 张卡' : '2 题'}</small></span>
          <b>${vals[i] != null ? vals[i].toFixed(1) : '—'}</b>
          <small>${weakest === pt ? '本次最弱项' : (vals[i] != null ? '平均分' : '未评分')}</small>
        </div>`;
      }).join('')}
    </div>
    ${rows ? `<div class="focus-done-list">${rows}</div>` : '<div class="sheet-empty"><b>这条记录没有逐题明细</b></div>'}
    <div class="rec-row">
      <button class="btn primary" id="mockAgainBtn" type="button">🎓 再考一套</button>
      <button class="btn ghost" id="mockCopyBtn" type="button" title="把这次模考小结（平均分 / 三部分 / 逐题得分）复制成纯文本">📋 复制小结</button>
      <button class="btn ghost" id="mockDelBtn" type="button">删除这条记录</button>
    </div>`;
  const box = sheetShell('🎓 模考详情', avg + ' 分', html);
  if (!box) return;
  box.querySelector('#mockBackListBtn').onclick = () => openMocksSheet();
  box.querySelector('#mockAgainBtn').onclick = () => { closeReportSheet(); startMockExam(); };
  const mockCopyBtn = box.querySelector('#mockCopyBtn');
  if (mockCopyBtn) mockCopyBtn.onclick = () => copyPlainText(buildMockSummaryText(m), '已复制模考小结');
  box.querySelectorAll('.tl-row[data-qid]').forEach(btn => {
    btn.onclick = () => { if (jumpToQuestion(btn.dataset.qid)) { closeReportSheet(); toast('已定位到这道题，可以回看复盘再练一遍'); } };
  });
  const delBtn = box.querySelector('#mockDelBtn');
  let armed = false, tm = null;
  delBtn.onclick = async () => {
    if (!armed) {
      armed = true; delBtn.textContent = '再点一次，确认删除'; delBtn.classList.add('saved');
      clearTimeout(tm); tm = setTimeout(() => { armed = false; if (delBtn.isConnected) { delBtn.textContent = '删除这条记录'; delBtn.classList.remove('saved'); } }, 3000);
      return;
    }
    clearTimeout(tm);
    try {
      if (API.on && !offline && typeof m.id === 'number') await apiSend('DELETE', '/api/mocks/' + m.id);
      else localMocksSet(localMocksGet().filter(x => String(x.id) !== String(m.id)));
      toast('已删除这条模考记录');
      openMocksSheet();
    } catch (e) { toast('删除失败：' + e.message); }
  };
}

/* 复盘显示模式（v3.9）：full=完整评估报告，quick=轻练习快速点评；单次可在复盘页临时切换（p.quickView） */
function isQuickReport(p) {
  if (p && p.quickView != null) return !!p.quickView;
  return PROF.review_mode === 'quick';
}

/* 把本次复盘整理成 Markdown（导出 .md，方便放进 Notion / Obsidian / 发给老师看） */
function buildReportMarkdown(p) {
  const r = p.report || {};
  const dims = Array.isArray(r.dims) && r.dims.length ? r.dims : [];
  const quick = isQuickReport(p);
  const lines = [
    `# 慢慢说 · 学习复盘${quick ? '（轻练习快速点评）' : ''}`,
    '',
    `- **练习分类**：${p.p2 ? `${navName('part2')}（Part 2）` : `${navName('part1')} / ${navName('part3')}（Part 1 / 3）`}`,
    `- **话题**：${(p.topic && p.topic.name) || ''}`,
    `- **题目**：${(p.q && p.q.zh) || ''}`,
    `- **时间**：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    `- **总分**：**${Number(r.total).toFixed(1)} / 9**（${r.engine === 'llm' ? '大模型评分' : '本地规则评分'}${quick ? ' · 轻练习快速点评' : ' · 完整评估'}）`,
    `- **统计**：${r.words || 0} words · ${r.sentences || 0} sentences · 平均句长 ${r.avgLen || 0} 词 · 填充词 ${r.fillers || 0} 处`,
    '',
  ];
  if (dims.length) {
    lines.push('## 四项能力评分', '', '| 维度 | 分数 | 说明 |', '| --- | ---: | --- |');
    dims.forEach(d => lines.push(`| ${d.name} | ${Number(d.score).toFixed(1)} | ${dimTooltip(d.name)} |`));
    lines.push('');
  }
  if (r.fallback_reason && !/未配置模型或密钥/.test(r.fallback_reason)) lines.push(`> ⚠️ AI 点评失败已回退本地规则评分：${r.fallback_reason}`, '');
  if (p.finalText) lines.push('## 我所说的内容', '', p.finalText, '');
  if (Array.isArray(r.good) && r.good.length) lines.push('## 做得好的地方', '', ...r.good.map(x => `- ${x}`), '');
  if (Array.isArray(r.bad) && r.bad.length) lines.push('## 下一步改这里', '', ...r.bad.map(x => `- ${x}`), '');
  if (!quick && Array.isArray(r.issues) && r.issues.length) {
    lines.push('## 逐句诊断', '');
    r.issues.forEach(it => {
      lines.push(`- 「${it.sentence || ''}」`);
      (Array.isArray(it.problems) ? it.problems : []).forEach(pb => {
        lines.push(`  - [${pb.label || pb.type || '问题'}] ${pb.text || ''}${pb.better ? ' → ' + pb.better : ''}${pb.hint ? '（' + pb.hint + '）' : ''}`);
      });
    });
    lines.push('');
  }
  if (!quick && Array.isArray(r.upgrades) && r.upgrades.length) {
    lines.push('## 高分替换', '');
    r.upgrades.forEach(u => lines.push(`- ${u.from || ''} → **${u.to || ''}**${u.note ? '（' + u.note + '）' : ''}`));
    lines.push('');
  }
  if (!quick && Array.isArray(r.logic_tips) && r.logic_tips.length) lines.push('## 逻辑优化', '', ...r.logic_tips.map(x => `- ${x}`), '');
  if (!quick && r.pronunciation && typeof r.pronunciation === 'object') {
    const pn = r.pronunciation;
    lines.push(`## 发音预估：${Number(pn.score).toFixed(1)} / 9（${pn.label || '参考估算'}）`, '');
    if (Array.isArray(pn.weak_points)) pn.weak_points.forEach(x => lines.push(`- ${x}`));
    if (Array.isArray(pn.tips) && pn.tips.length) lines.push('', `> 练习建议：${pn.tips.join(' ')}`);
    if (pn.disclaimer) lines.push('', `> ${pn.disclaimer}`);
    lines.push('');
  }
  if (!quick && Array.isArray(p.followups) && p.followups.length) {
    lines.push('## 考官追问', '');
    p.followups.forEach((f, i) => {
      lines.push(`${i + 1}. **${f.question_en || ''}**`, `   ${f.question_zh || ''}${f.tip ? '（' + f.tip + '）' : ''}`);
    });
    lines.push('');
  }
  if (!quick && r.rewrite) lines.push('## 改写成可背版本', '', r.rewrite, '');
  if (!quick && p.sample) lines.push('## 示范答案', '', p.sample, '');
  if (quick) lines.push('> ⚡ 当前是轻练习快速点评：只保留总分、四维与核心点评。需要逐句诊断、高分替换、逻辑优化、发音预估、考官追问与范文时，可在复盘页切到完整评估报告。', '');
  return lines.join('\n') + '\n';
}

/* 导出 / 打印 PDF：打开打印友好页面（自带 @media print 样式，浏览器「另存为 PDF」即可；不引入外部库） */
function openReportPrint(p) {
  const r = (p && p.report) || {};
  const dims = Array.isArray(r.dims) ? r.dims : [];
  const e = esc;
  const when = new Date().toLocaleString('zh-CN', { hour12: false });
  const issues = Array.isArray(r.issues) ? r.issues : [];
  const ups = Array.isArray(r.upgrades) ? r.upgrades : [];
  const tips = Array.isArray(r.logic_tips) ? r.logic_tips : [];
  const pron = (r.pronunciation && typeof r.pronunciation === 'object') ? r.pronunciation : null;
  const fus = Array.isArray(p.followups) ? p.followups : [];
  const sec = (title, body) => body ? `<section class="sec"><h2>${e(title)}</h2>${body}</section>` : '';
  const ul = arr => (Array.isArray(arr) && arr.length) ? `<ul>${arr.map(x => `<li>${e(x)}</li>`).join('')}</ul>` : '';
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>慢慢说 · 雅思口语练习报告</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;padding:26px 30px 40px;font-family:"Segoe UI","Microsoft YaHei",system-ui,-apple-system,sans-serif;color:#2f2a24;background:#faf7f1;line-height:1.7;font-size:13.5px}
  .page{max-width:760px;margin:0 auto;background:#fff;border:1px solid #e7dfd2;border-radius:14px;padding:30px 34px}
  .no-print{display:flex;justify-content:flex-end;gap:10px;max-width:760px;margin:0 auto 12px}
  .no-print button{border:0;border-radius:999px;padding:9px 18px;background:#2f5037;color:#fff;font:inherit;font-size:13px;cursor:pointer}
  h1{font-size:21px;margin:0 0 4px;letter-spacing:.02em}
  .sub{color:#8b8175;font-size:12px;margin-bottom:18px}
  .hero{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;padding:14px 16px;border-radius:12px;background:#f4efe6;margin-bottom:16px}
  .big{font-family:Georgia,"Times New Roman",serif;font-size:38px;font-weight:700;color:#2f5037;line-height:1}
  .big small{font-size:14px;color:#8b8175;font-weight:400}
  .meta{font-size:12px;color:#6f665b;text-align:right;line-height:1.65}
  .sec{margin:16px 0 0;page-break-inside:avoid}
  .sec h2{font-size:14.5px;margin:0 0 7px;padding-bottom:4px;border-bottom:1px solid #e7dfd2;color:#2f5037}
  table{width:100%;border-collapse:collapse;font-size:12.5px}
  th,td{border:1px solid #e7dfd2;padding:6px 9px;text-align:left;vertical-align:top}
  th{background:#f7f2ea;font-weight:600}
  td.num{text-align:right;font-family:Georgia,serif;width:64px}
  ul{margin:4px 0 0;padding-left:20px}
  li{margin:3px 0}
  .diag-item{padding:7px 10px;border:1px solid #eee6da;border-radius:9px;margin:6px 0;background:#fbf8f3}
  .diag-sent{font-family:Georgia,serif;font-size:12.5px;margin-bottom:3px}
  .prob{font-size:12px;margin:3px 0}
  .tag{display:inline-block;padding:1px 7px;border:1px solid #d9cfc0;border-radius:999px;font-size:11px;margin-right:4px;background:#fff}
  .wrong{color:#b4593f;text-decoration:line-through;font-family:Georgia,serif}
  .better{font-family:Georgia,serif;font-weight:600}
  .up{padding:5px 8px;border-radius:8px;background:#fbf8f3;border:1px solid #eee6da;margin:4px 0;font-size:12.5px}
  .box{padding:10px 12px;border-radius:10px;background:#fbf8f3;border:1px solid #eee6da;font-family:Georgia,"Times New Roman",serif;white-space:pre-wrap}
  .small{font-size:11.5px;color:#8b8175}
  .foot{margin-top:22px;font-size:11px;color:#9a9083;border-top:1px dashed #e0d6c8;padding-top:10px}
  @media print{
    body{background:#fff;padding:0;font-size:12px}
    .page{max-width:none;border:0;border-radius:0;padding:6mm 8mm}
    .no-print{display:none !important}
    @page{margin:12mm 10mm}
  }
</style></head><body>
<div class="no-print"><button onclick="window.print()">🖨 打印 / 另存为 PDF</button></div>
<div class="page">
  <h1>慢慢说 · 雅思口语练习报告</h1>
  <div class="sub">完整评估报告 · 导出时间 ${e(when)} · ${r.engine === 'llm' ? '大模型评分' : '本地规则评分'}${r.strictness ? ' · 严格度 ' + e(r.strictness) : ''}</div>
  <div class="hero">
    <div class="big">${Number(r.total).toFixed(1)}<small> / 9</small></div>
    <div class="meta">${e((p.topic && p.topic.name) || '')} · ${e((p.q && p.q.zh) || '')}<br>${r.words || 0} words · ${r.sentences || 0} sentences · 平均句长 ${r.avgLen || 0} 词 · 填充词 ${r.fillers || 0} 处${PROF.target_band ? '<br>目标 ' + Number(PROF.target_band).toFixed(1) + ' 分' : ''}</div>
  </div>
  ${dims.length ? sec('四项能力评分', `<table><thead><tr><th>维度</th><th>分数</th><th>说明</th></tr></thead><tbody>${dims.map(d => `<tr><td>${e(d.name)}</td><td class="num">${Number(d.score).toFixed(1)}</td><td>${e(dimTooltip(d.name))}</td></tr>`).join('')}</tbody></table>`) : ''}
  ${sec('做得好的地方', ul(r.good))}
  ${sec('下一步改这里', ul(r.bad))}
  ${sec('逐句诊断', issues.length ? issues.map(it => `<div class="diag-item"><div class="diag-sent">${e(it.sentence || '')}</div>${(Array.isArray(it.problems) ? it.problems : []).map(pb => `<div class="prob"><span class="tag">${e(pb.label || pb.type || '问题')}</span><span class="wrong">${e(pb.text || '')}</span>${pb.better ? ' → <span class="better">' + e(pb.better) + '</span>' : ''}${pb.hint ? ' <span class="small">' + e(pb.hint) + '</span>' : ''}</div>`).join('')}</div>`).join('') : '<div class="small">没发现明显问题。</div>')}
  ${sec('高分替换', ups.length ? ups.map(u => `<div class="up"><span class="wrong">${e(u.from || '')}</span> → <span class="better">${e(u.to || '')}</span>${u.note ? ' <span class="small">' + e(u.note) + '</span>' : ''}</div>`).join('') : '')}
  ${sec('逻辑优化', ul(tips))}
  ${pron ? sec(`发音预估：${Number(pron.score).toFixed(1)} / 9（${pron.label || '参考估算'}）`, ul(pron.weak_points) + (Array.isArray(pron.tips) && pron.tips.length ? `<p class="small">练习建议：${e(pron.tips.join(' '))}</p>` : '') + (pron.disclaimer ? `<p class="small">${e(pron.disclaimer)}</p>` : '')) : ''}
  ${sec('考官追问', fus.length ? fus.map((f, i) => `<div class="up"><b>${i + 1}. ${e(f.question_en || '')}</b><br>${e(f.question_zh || '')}${f.tip ? ' <span class="small">（' + e(f.tip) + '）</span>' : ''}</div>`).join('') : '')}
  ${r.rewrite ? sec('改写成可背版本', `<div class="box">${e(r.rewrite)}</div>`) : ''}
  ${p.sample ? sec('示范答案', `<div class="box">${e(p.sample)}</div>`) : ''}
  ${p.finalText ? sec('我所说的内容', `<div class="box">${e(p.finalText)}</div>`) : ''}
  <div class="foot">慢慢说 · 雅思口语练习站 · 发音预估是基于语速 / 停顿的练习方向参考，不是真实声学测评。报告内容只保存在本机。</div>
</div>
</body></html>`;
  const w = window.open('', '_blank', 'width=840,height=920');
  if (!w) { toast('浏览器拦截了导出窗口，请允许弹窗后再点一次'); return; }
  try {
    w.document.open();
    w.document.write(html);
    w.document.close();
  } catch (err) { toast('导出窗口写入失败，请重试'); return; }
  try { w.focus(); } catch (err) {}
  setTimeout(() => { try { w.print(); } catch (err) {} }, 380);
}

/* 学习报告打印 / PDF（v3.12）：打印友好页面，可在打印对话框里另存为 PDF */
function openProgressPrint(data, offline, mocks) {
  data = data || {};
  const e = esc;
  const ts = todayStats();
  const avg = data.avg_total != null ? Number(data.avg_total).toFixed(1) : '—';
  const best = data.best_total != null ? Number(data.best_total).toFixed(1) : '—';
  const tgtN = data.target_band != null ? Number(data.target_band) : (Number(PROF.target_band) || 0);
  const dims = Array.isArray(data.dims) ? data.dims : [];
  const weakest = dims.length ? dims.reduce((a, b) => (Number(b.score) < Number(a.score) ? b : a)) : null;
  const wInfo = weakest ? dimInfo(weakest.name) : null;
  const trend = Array.isArray(data.trend) ? data.trend : [];
  const parts = Array.isArray(data.by_part) ? data.by_part : [];
  const weak = Array.isArray(data.weak) ? data.weak : [];
  const heat = data.heatmap && Array.isArray(data.heatmap.days) ? data.heatmap : null;
  const achs = Array.isArray(data.achievements) ? data.achievements : [];
  const mockList = Array.isArray(mocks) ? mocks : [];
  const when = new Date().toLocaleString('zh-CN', { hour12: false });
  const sec = (title, body) => body ? `<section class="sec"><h2>${e(title)}</h2>${body}</section>` : '';
  const trendMin = trend.length ? Math.min(...trend.map(t => Number(t.total) || 0)) : 0;
  const trendTopRaw = Math.max(...trend.map(t => Number(t.total) || 0), tgtN || 0);
  const trendTop = Math.min(9, Math.max(6.5, Math.ceil((trendTopRaw + 0.2) * 2) / 2));
  const trendBase = Math.max(0, Math.min(5.5, trendMin - 1));
  const trendHTML = trend.length ? `<div class="bars">${trend.map(t => {
    const v = Number(t.total) || 0;
    const h = Math.max(8, Math.min(100, Math.round(Math.max(0, v - trendBase) / Math.max(0.5, trendTop - trendBase) * 100)));
    const dt = t.created_at ? new Date(t.created_at) : null;
    const lbl = dt && !isNaN(dt) ? (dt.getMonth() + 1) + '/' + dt.getDate() : '';
    const hit = tgtN && v >= tgtN;
    return `<div class="bar${hit ? ' hit' : ''}"><em>${v.toFixed(1)}</em><i style="height:${h}%"></i><span>${e(lbl)}</span></div>`;
  }).join('')}</div><div class="small">共 ${trend.length} 次最近复盘${tgtN ? ' · 目标线 ' + Number(tgtN).toFixed(1) + ' 分（深色为已达目标）' : ''}</div>` : '';
  const heatHTML = heat && heat.days.length ? `<div class="hm">${heat.days.map(d => `<i class="lv${Number(d.level) || 0}" title="${e(d.date)} · 练 ${Number(d.count) || 0} 题"></i>`).join('')}</div><div class="small">最近 12 周 · 已练 ${Number(data.practiced) || 0} 题 · 累计复盘 ${Number(data.reviews) || 0} 次</div>` : '';
  const achHTML = achs.length ? `<div class="achs">${achs.map(a => `<div class="ach${a.unlocked ? ' on' : ''}"><b>${e(a.icon || '🏅')} ${e(a.name)}</b>${a.unlocked ? '' : '<span>未解锁</span>'}<small>${e(a.unlocked ? a.desc : a.progress_text)}</small></div>`).join('')}</div>` : '';
  const partsHTML = parts.some(p => p.reviews) ? `<table><thead><tr><th>部分</th><th>平均分</th><th>复盘次数</th></tr></thead><tbody>${parts.map(p => `<tr><td>${e((PART_META['part' + p.part] || {}).icon || '')} ${e(navName('part' + p.part))}</td><td class="num">${p.avg != null ? Number(p.avg).toFixed(1) : '—'}</td><td class="num">${Number(p.reviews) || 0}</td></tr>`).join('')}</tbody></table>` : '';
  const weakHTML = weak.length ? `<table><thead><tr><th>部分 / 话题</th><th>题目</th><th>最近得分</th><th>差距</th></tr></thead><tbody>${weak.map(w => {
    const b = questionBrief(w.question_id);
    const score = Number(w.total).toFixed(1);
    const gap = Number(w.gap) > 0 ? '差 ' + Number(w.gap).toFixed(1) + ' 分' : '已达线';
    if (!b) return `<tr><td>—</td><td>${e(w.question_id)}（已不在题库）</td><td class="num">${score}</td><td>${e(gap)}</td></tr>`;
    return `<tr><td>${e(b.partLabel)} · ${e(b.topic)}</td><td>${e(b.ask)}</td><td class="num">${score}</td><td>${e(gap)}</td></tr>`;
  }).join('')}</tbody></table>` : '';
  const mockHTML = mockList.length ? `<table><thead><tr><th>时间</th><th>平均分</th><th>完成题数</th><th>三部分平均</th></tr></thead><tbody>${mockList.slice(0, 12).map(m => {
    const pa = (m.part_avg && typeof m.part_avg === 'object') ? m.part_avg : {};
    const pTxt = ['1', '2', '3'].map(k => pa[k] != null ? 'P' + k + ' ' + Number(pa[k]).toFixed(1) : 'P' + k + ' —').join(' / ');
    return `<tr><td>${e(mockDateLabel(m.created_at))}</td><td class="num">${(Number(m.avg) || 0).toFixed(1)}</td><td class="num">${Number(m.done) || 0} / ${Number(m.total) || 6}</td><td>${e(pTxt)}</td></tr>`;
  }).join('')}</tbody></table>` : '';
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>慢慢说 · 雅思口语学习报告</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;padding:26px 30px 40px;font-family:"Segoe UI","Microsoft YaHei",system-ui,-apple-system,sans-serif;color:#2f2a24;background:#faf7f1;line-height:1.7;font-size:13.5px}
  .page{max-width:780px;margin:0 auto;background:#fff;border:1px solid #e7dfd2;border-radius:14px;padding:30px 34px}
  .no-print{display:flex;justify-content:flex-end;gap:10px;max-width:780px;margin:0 auto 12px}
  .no-print button{border:0;border-radius:999px;padding:9px 18px;background:#2f5037;color:#fff;font:inherit;font-size:13px;cursor:pointer}
  h1{font-size:21px;margin:0 0 4px;letter-spacing:.02em}
  .sub{color:#8b8175;font-size:12px;margin-bottom:16px}
  .cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px}
  .card{padding:11px 12px;border-radius:12px;background:#f4efe6;border:1px solid #e7dfd2}
  .card small{display:block;font-size:11px;color:#8b8175}
  .card b{font-family:Georgia,"Times New Roman",serif;font-size:23px;color:#2f5037}
  .card em{display:block;font-style:normal;font-size:11px;color:#6f665b}
  .sec{margin:16px 0 0;page-break-inside:avoid}
  .sec h2{font-size:14.5px;margin:0 0 7px;padding-bottom:4px;border-bottom:1px solid #e7dfd2;color:#2f5037}
  table{width:100%;border-collapse:collapse;font-size:12.5px}
  th,td{border:1px solid #e7dfd2;padding:6px 9px;text-align:left;vertical-align:top}
  th{background:#f7f2ea;font-weight:600}
  td.num{text-align:right;font-family:Georgia,serif;width:76px;white-space:nowrap}
  .small{font-size:11.5px;color:#8b8175}
  .tip{margin-top:8px;padding:9px 11px;border-radius:10px;background:#f7f2ea;border:1px solid #e7dfd2;font-size:12.5px}
  .bars{display:flex;align-items:flex-end;gap:6px;height:110px;padding-top:14px;border-bottom:1px solid #e7dfd2}
  .bar{flex:1;min-width:14px;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;font-size:10px;color:#6f665b}
  .bar em{font-style:normal;font-family:Georgia,serif;color:#2f2a24;margin-bottom:2px}
  .bar i{display:block;width:100%;max-width:28px;background:#9db18f;border-radius:4px 4px 0 0}
  .bar.hit i{background:#2f5037}
  .bar span{margin-top:3px;white-space:nowrap}
  .hm{display:grid;grid-template-rows:repeat(7,11px);grid-auto-flow:column;grid-auto-columns:1fr;gap:3px;margin:4px 0 6px}
  .hm i{display:block;border-radius:2px;background:#efeae0}
  .hm i.lv1{background:#d9e3cf}.hm i.lv2{background:#b8cda6}.hm i.lv3{background:#86a974}.hm i.lv4{background:#3f6b4a}
  .achs{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}
  .ach{padding:6px 9px;border:1px solid #e7dfd2;border-radius:9px;background:#fbf8f3;font-size:11.5px}
  .ach.on{border-color:#9db18f;background:#f3f7ef}
  .ach b{font-size:12px;margin-right:5px}
  .ach span{font-size:10.5px;color:#9a9083}
  .ach small{display:block;color:#6f665b;font-size:11px}
  .foot{margin-top:22px;font-size:11px;color:#9a9083;border-top:1px dashed #e0d6c8;padding-top:10px}
  @media print{
    body{background:#fff;padding:0;font-size:11.5px}
    .page{max-width:none;border:0;border-radius:0;padding:6mm 8mm}
    .no-print{display:none !important}
    @page{margin:12mm 10mm}
  }
</style></head><body>
<div class="no-print"><button onclick="window.print()">🖨 打印 / 另存为 PDF</button></div>
<div class="page">
  <h1>慢慢说 · 雅思口语学习报告</h1>
  <div class="sub">导出时间 ${e(when)}${offline ? ' · 离线数据（基于本机缓存）' : ''} · 慢慢说 · 雅思口语练习站</div>
  <div class="cards">
    <div class="card"><small>平均分</small><b>${e(avg)}</b><em>${tgtN ? '目标 ' + Number(tgtN).toFixed(1) : '未设目标分'}</em></div>
    <div class="card"><small>最高分</small><b>${e(best)}</b><em>共 ${Number(data.practiced) || 0} 道题</em></div>
    <div class="card"><small>复盘次数</small><b>${Number(data.reviews) || 0}</b><em>累计完成</em></div>
    <div class="card"><small>连续打卡</small><b>${ts.streak}</b><em>今天已练 ${ts.practiced}${ts.goal ? ' / ' + ts.goal : ''} 题</em></div>
  </div>
  ${dims.length ? sec('四项能力平均分', `<table><thead><tr><th>维度</th><th>平均分</th><th>说明</th></tr></thead><tbody>${dims.map(d => `<tr><td>${e(d.name)}</td><td class="num">${Number(d.score).toFixed(1)}</td><td>${e(dimTooltip(d.name))}</td></tr>`).join('')}</tbody></table>${wInfo ? `<div class="tip"><b>下一步优先补 ${e(wInfo.short)}：</b>${e(wInfo.tip)}</div>` : ''}`) : sec('四项能力平均分', '<div class="small">暂无四维分项记录（旧记录或离线数据）。</div>')}
  ${sec('最近成绩走势', trendHTML)}
  ${sec('最近 12 周练习热力图', heatHTML)}
  ${sec('成就徽章', achHTML)}
  ${sec('全真模考记录', mockHTML)}
  ${sec('三个部分各自平均', partsHTML)}
  ${sec('最该重练的题', weakHTML)}
  <div class="foot">慢慢说 · 雅思口语练习站 · 本报告由本机数据生成，仅保存在本机；发音预估为练习方向参考，不是真实声学测评。</div>
</div>
</body></html>`;
  const w = window.open('', '_blank', 'width=860,height=940');
  if (!w) { toast('浏览器拦截了导出窗口，请允许弹窗后再点一次'); return; }
  try {
    w.document.open();
    w.document.write(html);
    w.document.close();
  } catch (err) { toast('导出窗口写入失败，请重试'); return; }
  try { w.focus(); } catch (err) {}
  setTimeout(() => { try { w.print(); } catch (err) {} }, 380);
}

/* 释放历史复盘音频的临时 blob URL */
function releaseHistAudio(p) {
  if (p && p.histAudioUrl) { try { URL.revokeObjectURL(p.histAudioUrl); } catch (e) {} }
  if (p) p.histAudioUrl = '';
}

/* 每次重新开始/跳过录音/重录时清掉上一次的录音、转写和复盘，避免串到这一次 */
function resetAttempt(p) {
  if (!p) return;
  if (p.audioUrl) { try { URL.revokeObjectURL(p.audioUrl); } catch (e) {} }
  releaseHistAudio(p);
  p.audioUrl = '';
  p.audioBlob = null;
  p.trimSourceBlob = null;
  p.trimmed = false;
  p.trimStart = 0;
  p.trimEnd = 0;
  p.audioDuration = 0;
  p.durProbing = false;
  p.trimOpen = false;
  p.playRate = 1;
  p.uploadSeq = (p.uploadSeq || 0) + 1;
  p.recordingId = null;
  p.transcript = '';
  p.speech = null;
  p.uploaded = false;
  p.asrBusy = false;
  p.report = null;
  p.history = null;
  p.finalText = '';
  p.micFailed = false;
  p.followups = [];
  p.recStarted = false;
  p.phase = '';
  p.left = 0;
  p.focusRecorded = false;
  p.examRecorded = false;
}

function closePractice() {
  const p = practiceState;
  const ta = document.getElementById('saidText');
  if (p && p.stage === 'collect' && ta && ta.value.trim()) {
    if (!window.confirm('这段还没生成复盘。关掉后草稿会留在本机，下次练这题可以恢复。确定关掉？')) return;
  }
  if (p && p.stage === 'collect') { try { clearTimeout(draftTimer); } catch (e) {} saveDraftNow(p); }
  clearInterval(timerId);
  stopSpeak(true);
  stopRecording(true);
  if (p && p.audioUrl) { try { URL.revokeObjectURL(p.audioUrl); } catch (e) {} }
  releaseHistAudio(p);
  $('#overlay').classList.remove('show');
  practiceState = null;
  focusQueue = null;   // 关掉练习浮层就结束本轮专项连练（复盘里点「下一题」时会先快照再重开）
  examQueue = null;    // 全真模考同理：复盘里点「下一关」时先快照再重开
}

/* ---------------- Part 2 草稿纸：准备 1 分钟时写关键词提纲（不评分，只存在本机，下次练同一张卡还在） ---------------- */
function p2NoteKey(topicId, qi) { return scopedKey('manshuo.p2notes.v1') + '::' + topicId + '#' + (qi || 0); }
function p2NoteGet(topicId, qi) { try { return localStorage.getItem(p2NoteKey(topicId, qi)) || ''; } catch (e) { return ''; } }
function p2NoteSet(topicId, qi, text) {
  try {
    const k = p2NoteKey(topicId, qi);
    if (text && text.trim()) localStorage.setItem(k, text.slice(0, 1500));
    else localStorage.removeItem(k);
  } catch (e) {}
}
function bindP2Notes(p) {
  const el = document.getElementById('p2Notes');
  if (!el) return;
  el.addEventListener('input', () => {
    p2NoteSet(p.topic.id, p.qi, el.value);
    const c = document.getElementById('p2NotesCount');
    if (c) c.textContent = el.value.trim() ? '已自动保存 · ' + el.value.trim().split(/\s+/).length + ' 个词' : '边写边自动保存，下次练这张卡还在';
  });
}

/* ---------------- 录音 / 转写草稿本机缓存（IndexedDB，v3.6）：刷新或关掉后能接着写 ---------------- */
const DRAFT_DB = 'manshuo_drafts_v1';
const DRAFT_STORE = 'drafts';
const DRAFT_TTL = 7 * 24 * 3600 * 1000;      // 7 天过期
const DRAFT_MAX_BLOB = 8 * 1024 * 1024;       // 音频超过 8MB 只缓存文字
function draftKeyFor(p) { return (UID || 'local') + '::' + answerKey(p.topic.id, p.qi); }
function draftIdb() {
  return new Promise((res, rej) => {
    if (!('indexedDB' in window)) { rej(new Error('no-idb')); return; }
    let r;
    try { r = indexedDB.open(DRAFT_DB, 1); } catch (e) { rej(e); return; }
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(DRAFT_STORE)) db.createObjectStore(DRAFT_STORE, { keyPath: 'key' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error || new Error('idb'));
    r.onblocked = () => rej(new Error('idb-blocked'));
  });
}
function draftPut(key, val) {
  return draftIdb().then(db => new Promise((res, rej) => {
    const tx = db.transaction(DRAFT_STORE, 'readwrite');
    tx.objectStore(DRAFT_STORE).put(Object.assign({}, val, { key, savedAt: Date.now() }));
    tx.oncomplete = () => { try { db.close(); } catch (e) {} res(true); };
    tx.onerror = () => { try { db.close(); } catch (e) {} rej(tx.error); };
    tx.onabort = () => { try { db.close(); } catch (e) {} rej(tx.error); };
  }));
}
function draftGet(key) {
  return draftIdb().then(db => new Promise((res, rej) => {
    const tx = db.transaction(DRAFT_STORE, 'readonly');
    const rq = tx.objectStore(DRAFT_STORE).get(key);
    rq.onsuccess = () => { try { db.close(); } catch (e) {} res(rq.result || null); };
    rq.onerror = () => { try { db.close(); } catch (e) {} rej(rq.error); };
  }));
}
function draftDel(key) {
  return draftIdb().then(db => new Promise((res) => {
    const tx = db.transaction(DRAFT_STORE, 'readwrite');
    tx.objectStore(DRAFT_STORE).delete(key);
    tx.oncomplete = () => { try { db.close(); } catch (e) {} res(true); };
    tx.onerror = () => { try { db.close(); } catch (e) {} res(false); };
  })).catch(() => false);
}
function fmtClock(ts) {
  try { return new Date(ts).toLocaleTimeString('zh-CN', { hour12: false }); } catch (e) { return ''; }
}
function draftStatusText(ts) {
  const el = document.getElementById('draftStatus');
  if (el) el.textContent = ts ? '草稿已自动保存 ' + fmtClock(ts) + ' · 刷新或关掉后可恢复' : '';
}
function saveDraftNow(p) {
  if (!p || !p.topic) return Promise.resolve(false);
  const ta = document.getElementById('saidText');
  const transcript = ta ? ta.value : (p.transcript || '');
  const hasText = !!(transcript && transcript.trim());
  if (!p.audioBlob && !hasText) return Promise.resolve(false);
  const blobOk = p.audioBlob && p.audioBlob.size <= DRAFT_MAX_BLOB ? p.audioBlob : null;
  const val = {
    uid: UID || '',
    qid: answerKey(p.topic.id, p.qi),
    transcript: String(transcript || '').slice(0, 8000),
    speech: p.speech || null,
    blob: blobOk,
    blobSeconds: Number(p.audioDuration) > 0 ? Number(p.audioDuration) : 0,
    blobSize: p.audioBlob ? p.audioBlob.size : 0,
    blobSkipped: !!(p.audioBlob && !blobOk),
  };
  return draftPut(draftKeyFor(p), val).then(() => {
    p.draftSavedAt = Date.now();
    draftStatusText(p.draftSavedAt);
    return true;
  }).catch(() => false);
}
let draftTimer = 0;
function scheduleDraftSave(p) {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => { if (practiceState === p && p.stage === 'collect') saveDraftNow(p); }, 650);
}
function clearDraft(p) {
  if (!p || !p.topic) return;
  try { clearTimeout(draftTimer); } catch (e) {}
  draftDel(draftKeyFor(p));
}
async function findDraft(p) {
  if (!p || !p.topic) return null;
  try {
    const d = await draftGet(draftKeyFor(p));
    if (!d) return null;
    if (!d.savedAt || Date.now() - d.savedAt > DRAFT_TTL) { await draftDel(draftKeyFor(p)); return null; }
    if (d.uid && UID && String(d.uid) !== String(UID)) return null;
    return d;
  } catch (e) { return null; }
}
function applyDraft(p, d) {
  if (!d || practiceState !== p) return;
  p.transcript = d.transcript || '';
  p.speech = d.speech || null;
  p.audioBlob = d.blob || null;
  p.blobSkipped = !!d.blobSkipped;
  p.draftBytes = d.blob ? d.blob.size : 0;
  p.uploaded = false; p.recordingId = null; p.audioDuration = 0; p.durProbing = false;
  p.trimSourceBlob = null; p.trimmed = false; p.trimStart = 0; p.trimEnd = 0; p.playRate = 1;
  p.uploadSeq = (p.uploadSeq || 0) + 1;
  if (p.audioUrl) { try { URL.revokeObjectURL(p.audioUrl); } catch (e) {} }
  p.audioUrl = '';
  p.draftRestored = true;
  p.stage = 'collect';
  renderPracticeModal();
  toast(d.blob ? '已恢复上次的录音和文字草稿' : (p.transcript ? '已恢复上次的文字草稿' : '已恢复上次草稿'));
}
async function showDraftBanner(p) {
  const d = await findDraft(p);
  if (!d || practiceState !== p || p.stage !== 'ready') return;
  p.pendingDraft = d;
  const box = document.getElementById('draftBanner');
  if (!box) return;
  const parts = [];
  if (d.blob) parts.push('录音 ' + (d.blobSeconds ? Math.round(d.blobSeconds) + ' 秒' : '已缓存'));
  else if (d.blobSkipped) parts.push('录音超过 8MB 未缓存');
  if (d.transcript && d.transcript.trim()) parts.push(d.transcript.trim().split(/\s+/).length + ' 词文字');
  parts.push('保存于 ' + fmtClock(d.savedAt));
  box.innerHTML = `<span class="draft-ic">📝</span><div class="draft-txt"><b>发现上次没做完的草稿</b><small>${esc(parts.filter(Boolean).join(' · '))}</small></div><div class="draft-acts"><button class="btn primary mini" id="draftResumeBtn" type="button">恢复草稿</button><button class="btn ghost mini" id="draftDropBtn" type="button">丢弃</button></div>`;
  box.style.display = 'flex';
  const rb = document.getElementById('draftResumeBtn');
  const db = document.getElementById('draftDropBtn');
  if (rb) rb.onclick = () => { if (practiceState === p) applyDraft(p, d); };
  if (db) db.onclick = async () => {
    await draftDel(draftKeyFor(p));
    p.pendingDraft = null;
    box.style.display = 'none';
    box.innerHTML = '';
    toast('已丢弃上次草稿');
  };
}

function renderPracticeModal() {
  const p = practiceState;
  if (!p) return;
  const m = $('#modal');

  if (p.stage === 'focusDone') {
    renderFocusDoneModal(p, m);
    return;
  }
  if (p.stage === 'examDone') {
    renderExamDoneModal(p, m);
    return;
  }

  if (p.stage === 'ready') {
    m.innerHTML = `
      <div class="modal-head">
        <span class="modal-title">练习 · ${esc(practiceKindName(p))}${focusBadge(p)}</span>
        <button class="modal-close" id="mClose" type="button" aria-label="关闭">×</button>
      </div>
      <div class="modal-body">
        <p class="practice-q">${esc(p.q.zh)}</p>
        <p class="practice-en">${esc(p.q.en)}</p>
        <div class="hint-line">建议先默读一遍，${p.p2 ? '准备 1 分钟，陈述 2 分钟' : '准备 15 秒，作答 45 秒'}；录音只存在本机。</div>
        <div id="draftBanner" class="draft-banner" style="display:none"></div>
        ${p.p2 ? `<details class="p2-prep" ${p2NoteGet(p.topic.id, p.qi) ? 'open' : ''}>
          <summary aria-controls="p2Notes" title="Enter / 空格 展开或收起草稿纸">📝 先写关键词提纲（草稿纸 · 不评分，只存在本机）</summary>
          <textarea id="p2Notes" spellcheck="false" maxlength="1500" placeholder="只写关键词：When · who · what happened · how I felt…" aria-label="Part 2 关键词提纲草稿">${esc(p2NoteGet(p.topic.id, p.qi))}</textarea>
        </details>` : ''}
        <div class="rec-row">
          <button class="btn primary" id="startBtn">开始计时并录音</button>
          <button class="btn ghost" id="skipBtn">跳过录音，直接复盘</button>
          ${p.sample && String(p.sample).trim() ? '<button class="btn ghost" id="readyReadBtn" type="button" title="先听一遍参考范文再开口">▶ 听范文</button>' : ''}
        </div>
        <div class="hint-line" style="margin-top:12px">快捷键：空格 / 回车开始 · Alt+←/→ 换题 · Ctrl/⌘+K 搜索 · ? 快捷键帮助 · Esc 关闭（输入框 / 折叠标题 / 按钮上不触发）</div>
      </div>`;
    $('#mClose').onclick = closePractice;
    bindP2Notes(p);
    const readyRead = $('#readyReadBtn');
    if (readyRead) readyRead.onclick = () => speak(p.sample, readyRead);
    $('#startBtn').onclick = () => startPracticeTimer();
    $('#skipBtn').onclick = () => {
      resetAttempt(p);
      p.stage = 'collect';
      renderPracticeModal();
    };
    showDraftBanner(p);
    return;
  }

  if (p.stage === 'running') {
    m.innerHTML = `
      <div class="modal-head">
        <span class="modal-title">${p.phase === 'prep' ? '准备时间' : '作答中'}${focusBadge(p)}</span>
        <button class="modal-close" id="mClose" type="button" aria-label="关闭">×</button>
      </div>
      <div class="modal-body">
        <p class="practice-q">${esc(p.q.zh)}</p>
        <p class="practice-en">${esc(p.q.en)}</p>
        <div style="margin:26px 0 6px" class="timer${p.phase === 'speak' && p.left <= 10 ? ' urgent' : ''}" id="timerText">${fmt(p.left)}</div>
        <div class="timer-label">${p.phase === 'prep' ? 'PREPARATION' : 'SPEAKING'}</div>
        ${p.phase === 'speak' ? `<div class="mic-wave${p.micFailed ? ' off' : ''}" id="micWave" aria-hidden="true" title="麦克风音量波形"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>` : ''}
        <div class="rec-row">${p.phase === 'prep' ? '<span style="font-size:11px;color:var(--ink-3)">先想一下，准备好就开始，不录准备时间</span>' : (p.micFailed ? '<span style="font-size:11px;color:var(--clay)">麦克风没开，作答照常计时，待会儿手动输入</span>' : '<span class="rec-dot"></span><span style="font-size:11px;color:var(--ink-3)">正在录音</span>')}</div>
        ${p.p2 ? `<div class="p2-notes${p.phase === 'speak' ? ' compact' : ''}">
          <div class="p2-notes-head"><span>📝 草稿纸 · 关键词提纲</span><small>${p.phase === 'prep' ? '不评分，只存在本机；说话时可以看着' : '看着提纲说，别照着念整句'}</small></div>
          <textarea id="p2Notes" spellcheck="false" maxlength="1500" placeholder="When · who · what happened · how I felt…" aria-label="Part 2 关键词提纲草稿">${esc(p2NoteGet(p.topic.id, p.qi))}</textarea>
          <div class="p2-notes-foot" id="p2NotesCount">${p2NoteGet(p.topic.id, p.qi).trim() ? '已自动保存 · ' + p2NoteGet(p.topic.id, p.qi).trim().split(/\s+/).length + ' 个词' : '边写边自动保存，下次练这张卡还在'}</div>
        </div>` : ''}
        <div class="rec-row">
          ${p.phase === 'prep'
            ? '<button class="btn primary" id="beginBtn">准备好了，现在开始</button>'
            : '<button class="btn primary" id="stopBtn">结束并复盘</button>'}
        </div>
      </div>`;
    $('#mClose').onclick = closePractice;
    bindP2Notes(p);
    const b = $('#beginBtn');
    if (b) b.onclick = () => beginSpeaking();
    const stopBtn = $('#stopBtn');
    if (stopBtn) stopBtn.onclick = () => finishSpeaking();
    return;
  }

  if (p.stage === 'collect') {
    m.innerHTML = `
      <div class="modal-head">
        <span class="modal-title">复盘 · 先把你说的写下来${focusBadge(p)}</span>
        <button class="modal-close" id="mClose" type="button" aria-label="关闭">×</button>
      </div>
      <div class="modal-body">
        <p class="practice-q">${esc(p.q.zh)}</p>
        <p class="practice-en">${esc(p.q.en)}</p>
        <p class="hint-line" style="margin-bottom:6px">${API.asr ? '录音会自动转写成文字，检查错词后点「生成复盘」；写多少评多少。' : '回忆刚才的表达，按原话写下来；写多长就评多长，一句话也能评。'}</p>
        <audio id="saidAudio" controls preload="metadata" style="width:100%;margin:2px 0 8px;${p.audioBlob ? '' : 'display:none'}"></audio>
        <div class="rate-row" id="saidRateRow" style="${p.audioBlob ? '' : 'display:none'}">
          <span>回放速度</span>
          <button type="button" class="rate-btn" data-rate="0.75">0.75×</button>
          <button type="button" class="rate-btn on" data-rate="1">1×</button>
          <button type="button" class="rate-btn" data-rate="1.25">1.25×</button>
          <button type="button" class="rate-btn" data-rate="1.5">1.5×</button>
        </div>
        ${p.audioBlob ? (() => {
          const dur = Number(p.audioDuration) > 0 ? Number(p.audioDuration) : 0;
          const st = dur ? Math.max(0, Math.min(Number(p.trimStart) || 0, Math.max(0, dur - 0.2))) : 0;
          const rawEn = dur ? (Number(p.trimEnd) > 0 ? Number(p.trimEnd) : dur) : 0;
          const en = dur ? Math.max(st + Math.min(0.2, dur), Math.min(rawEn, dur)) : 0;
          const avail = p.audioDuration === -1;
          return `<details class="trim-box" id="trimBox"${p.trimOpen ? ' open' : ''}>
          <summary aria-controls="trimBody" title="Enter / 空格 展开或收起裁剪面板">✂️ 裁剪录音（去掉开头 / 结尾多余部分）${p.trimmed ? ' · 已裁剪' : ''}</summary>
          <div id="trimBody">
            ${avail ? '<div class="trim-meta">这段录音读不出时长（浏览器不支持解码），不能裁剪，可直接回放 / 重录。</div>' : (!dur ? '<div class="trim-meta" id="trimMeta">正在读取录音时长，稍等…</div>' : `
            <div class="trim-grid">
              <label>开始 <input type="range" id="trimStart" min="0" max="${dur.toFixed(1)}" step="0.1" value="${st.toFixed(1)}"><b id="trimStartVal">${st.toFixed(1)}s</b></label>
              <label>结束 <input type="range" id="trimEnd" min="0" max="${dur.toFixed(1)}" step="0.1" value="${en.toFixed(1)}"><b id="trimEndVal">${en.toFixed(1)}s</b></label>
            </div>
            <div class="trim-meta" id="trimMeta">原长 ${dur.toFixed(1)} 秒 · 选中 ${(en - st).toFixed(1)} 秒${p.trimmed ? ' · 当前已是裁剪后的 WAV' : ''}</div>
            <div class="rec-row">
              <button class="btn ghost mini" id="trimPreviewBtn" type="button">▶ 试听选中片段</button>
              <button class="btn ghost mini" id="trimApplyBtn" type="button"${(en - st) < 0.2 ? ' disabled' : ''}>✂️ 应用裁剪</button>
              ${p.trimSourceBlob ? '<button class="btn ghost mini" id="trimResetBtn" type="button">↺ 还原原录音</button>' : ''}
            </div>`)}
          </div>
        </details>`;
        })() : ''}
        <textarea id="saidText" placeholder="Type what you said..." aria-label="把你刚才说的内容写下来" style="width:100%;min-height:150px;border:1px solid var(--line);border-radius:10px;background:var(--panel-2);padding:12px 14px;font-family:Georgia,serif;font-size:14px;line-height:1.9;outline:none;resize:vertical"></textarea>
        <div class="hint-line" id="asrHint" style="margin-top:8px">${p.audioBlob ? '录音已就绪' : (p.micFailed ? '麦克风没开，这次手写也可以' : '本次没有录音，可直接输入')}</div>
        <div class="hint-line draft-status" id="draftStatus">${p.draftSavedAt ? '草稿已自动保存 ' + fmtClock(p.draftSavedAt) + ' · 刷新或关掉后可恢复' : ''}</div>
        <div class="rec-row">
          <button class="btn primary" id="reportBtn">生成复盘</button>
          <button class="btn ghost" id="rerecordBtn">重录一遍</button>
          <button class="btn ghost" id="backBtn">返回</button>
        </div>
      </div>`;
    $('#mClose').onclick = closePractice;
    $('#backBtn').onclick = () => { clearDraft(p); resetAttempt(p); p.stage = 'ready'; renderPracticeModal(); };
    $('#rerecordBtn').onclick = () => { clearDraft(p); resetAttempt(p); p.stage = 'ready'; renderPracticeModal(); };

    const ta = $('#saidText');
    if (p.transcript) ta.value = p.transcript;
    ta.addEventListener('input', () => { p.transcript = ta.value; scheduleDraftSave(p); });
    if (p.blobSkipped) {
      const hint0 = document.getElementById('asrHint');
      if (hint0) hint0.textContent = '上次录音超过 8MB 没有缓存，已恢复文字；可以重录一遍';
    }
    if (p.audioBlob || (p.transcript && p.transcript.trim())) saveDraftNow(p);
    const au = $('#saidAudio');
    if (au && p.audioBlob && !au.src) {
      if (!p.audioUrl) p.audioUrl = URL.createObjectURL(p.audioBlob);
      au.src = p.audioUrl;
    }
    const curRate = Number(p.playRate) || 1;
    if (au) { try { au.playbackRate = curRate; } catch (e) {} }
    m.querySelectorAll('#saidRateRow .rate-btn').forEach(rb => {
      rb.classList.toggle('on', Number(rb.dataset.rate) === curRate);
      rb.onclick = () => {
        const rate = Number(rb.dataset.rate) || 1;
        p.playRate = rate;
        if (au) { try { au.playbackRate = rate; } catch (e) {} }
        m.querySelectorAll('#saidRateRow .rate-btn').forEach(x => x.classList.toggle('on', x === rb));
      };
    });
    /* ---- 录音裁剪：读时长 → 两个滑块 → 试听 / 应用 / 还原 ---- */
    const trimBox = $('#trimBox');
    if (trimBox) trimBox.ontoggle = () => { p.trimOpen = trimBox.open; };
    if (p.audioBlob && !p.audioDuration && !p.durProbing) {
      p.durProbing = true;
      probeAudioDuration(p.audioBlob).then(d => {
        p.durProbing = false;
        p.audioDuration = d > 0 ? d : -1;
        if (practiceState === p && p.stage === 'collect' && p.audioBlob) renderPracticeModal();
      });
    }
    const trimStart = $('#trimStart'), trimEnd = $('#trimEnd');
    if (trimStart && trimEnd && au) {
      const dur = Number(p.audioDuration) || 0;
      const syncTrim = () => {
        let a = Number(trimStart.value) || 0;
        let b = Number(trimEnd.value) || 0;
        if (b - a < 0.2) { b = Math.min(dur, a + 0.2); trimEnd.value = b.toFixed(1); }
        if (b - a < 0.2) { a = Math.max(0, b - 0.2); trimStart.value = a.toFixed(1); }
        p.trimStart = a; p.trimEnd = b;
        const sv = $('#trimStartVal'), ev = $('#trimEndVal'), meta = $('#trimMeta');
        if (sv) sv.textContent = a.toFixed(1) + 's';
        if (ev) ev.textContent = b.toFixed(1) + 's';
        if (meta) meta.textContent = `原长 ${dur.toFixed(1)} 秒 · 选中 ${(b - a).toFixed(1)} 秒${p.trimmed ? ' · 当前已是裁剪后的 WAV' : ''}`;
        const applyBtn = $('#trimApplyBtn');
        if (applyBtn) applyBtn.disabled = (b - a) < 0.2;
      };
      trimStart.oninput = syncTrim;
      trimEnd.oninput = syncTrim;
      const previewBtn = $('#trimPreviewBtn');
      if (previewBtn) previewBtn.onclick = () => {
        const a = Number(trimStart.value) || 0, b = Number(trimEnd.value) || dur;
        try {
          au.pause();
          au.currentTime = a;
          au.playbackRate = curRate;
          p.trimPreviewStopAt = b;
          au.play().catch(() => toast('试听失败，可直接点音频播放条'));
        } catch (e) { toast('试听失败，可直接点音频播放条'); }
      };
      au.ontimeupdate = () => {
        if (p.trimPreviewStopAt != null && au.currentTime >= p.trimPreviewStopAt) {
          p.trimPreviewStopAt = null;
          try { au.pause(); } catch (e) {}
        }
      };
      const applyBtn = $('#trimApplyBtn');
      if (applyBtn) applyBtn.onclick = async () => {
        if (applyBtn.disabled) return;
        const a = Number(trimStart.value) || 0;
        const b = Number(trimEnd.value) || dur;
        applyBtn.disabled = true;
        applyBtn.textContent = '裁剪中…';
        try {
          const res = await trimAudioBlob(p.audioBlob, a, b);
          if (practiceState !== p) return;
          if (!res.changed) {
            toast('没有选中可裁剪的片段，拖动开始 / 结束滑块再试');
            applyBtn.disabled = false; applyBtn.textContent = '✂️ 应用裁剪';
            return;
          }
          if (!p.trimSourceBlob) p.trimSourceBlob = p.audioBlob;
          p.audioBlob = res.blob;
          p.audioDuration = res.duration;
          p.trimmed = true;
          p.trimStart = 0; p.trimEnd = 0;
          p.playRate = curRate;
          p.uploaded = true;   // 阻止自动转写重复上传；新录音由 uploadTrimmedRecording 单独保存
          p.uploadSeq = (p.uploadSeq || 0) + 1;   // 作废可能还在路上的转写结果
          p.recordingId = null;
          if (p.audioUrl) { try { URL.revokeObjectURL(p.audioUrl); } catch (e) {} }
          p.audioUrl = '';
          renderPracticeModal();
          toast(`已裁剪为 ${res.duration.toFixed(1)} 秒 WAV，正在保存新录音…`);
          uploadTrimmedRecording(p);
        } catch (e) {
          applyBtn.disabled = false; applyBtn.textContent = '✂️ 应用裁剪';
          const msg = String((e && e.message) || '');
          toast('裁剪失败：' + (/太短/.test(msg) ? msg : '这段录音部分浏览器解不开，可以直接重录，或换 Chrome / Edge 再试'));
        }
      };
      const resetBtn = $('#trimResetBtn');
      if (resetBtn) resetBtn.onclick = () => {
        if (!p.trimSourceBlob) return;
        p.uploadSeq = (p.uploadSeq || 0) + 1;
        p.audioBlob = p.trimSourceBlob;
        p.trimSourceBlob = null;
        p.trimmed = false;
        p.trimStart = 0; p.trimEnd = 0; p.audioDuration = 0; p.durProbing = false;
        p.uploaded = true; p.recordingId = null;
        if (p.audioUrl) { try { URL.revokeObjectURL(p.audioUrl); } catch (e) {} }
        p.audioUrl = '';
        renderPracticeModal();
        toast('已还原原录音');
        uploadTrimmedRecording(p);
      };
    }
    if (API.on && p.audioBlob && !p.uploaded && !p.asrBusy) {
      p.asrBusy = true;
      runAsr(p).finally(() => { p.asrBusy = false; });
    }

    $('#reportBtn').onclick = async () => {
      const typed = ta.value.trim();
      const savedAns = stripTags(getAnswer(p.topic.id, p.qi));
      if (!typed && !savedAns) {
        toast('先把你刚才说的内容写进来，或者先写一份答案');
        return;
      }
      const text = typed || savedAns;
      p.finalText = text;
      const btn = $('#reportBtn');
      btn.disabled = true;
      btn.textContent = API.on ? '评分中…' : '生成中…';
      try {
        if (API.on) {
          p.report = await apiSend('POST', '/api/review', {
            question_id: answerKey(p.topic.id, p.qi),
            transcript: text,
            band_hint: PROF.target_band ? Number(PROF.target_band).toFixed(1) : '',
            recording_id: p.recordingId || null,
            speech: p.speech || null
          });
        } else {
          p.report = analyze(text, p.sample, p.speech);
          p.report.engine = 'rule';
        }
      } catch (e) {
        p.report = analyze(text, p.sample, p.speech);
        p.report.engine = 'rule';
        p.report.fallback_reason = '后端未响应，已在本机按规则评分';
        toast('后端未响应，已切回本地规则评分');
      }
      /* v3.29：离线 / 回退报告给一个本机 id 与时间戳，随后把完整报告存入 localStorage 供历史回看 */
      if (p.report && !p.report.id) p.report.id = newLocalReportId();
      if (p.report && !p.report.created_at) p.report.created_at = new Date().toISOString();
      /* 评分期间用户可能已经关掉浮层，不再继续更新界面 */
      if (practiceState !== p) return;
      clearDraft(p);   // 已生成复盘：清掉本机草稿
      p.draftSavedAt = 0;
      const hk = answerKey(p.topic.id, p.qi);
      (HIST[hk] = HIST[hk] || []).unshift({
        id: p.report.id,
        question_id: hk,
        total: p.report.total,
        created_at: new Date().toISOString()
      });
      p.stage = 'report';
      if (String(p.report.id || '').startsWith('local-')) { try { saveOfflineReport(p); } catch (e) {} }
      renderPracticeModal();
      refreshStats();
    };
    return;
  }

  if (p.stage === 'report') {
    const r = p.report;
    const histKey = answerKey(p.topic.id, p.qi);
    const hist = HIST[histKey] || [];
    focusRecordResult(p);
    examRecordResult(p);
    const isFocus = p.focusIdx != null && p.focusIdx >= 0;
    const isFocusLast = isFocus && p.focusIdx >= (p.focusTotal || 1) - 1;
    const isExam = p.examIdx != null && p.examIdx >= 0;
    const isExamLast = isExam && p.examIdx >= (p.examTotal || 1) - 1;
    const examPartNow = Number(p.examPart) || 1;
    const quick = isQuickReport(p);
    m.innerHTML = `
      <div class="modal-head">
        <span class="modal-title">AI 复盘 · ${esc(practiceKindName(p))}${focusBadge(p)}
          <span style="font-size:10px;color:var(--ink-3);letter-spacing:.04em;margin-left:8px">
            ${r.engine === 'llm' ? '大模型评分' : '本地规则评分'}
          </span>
          <span class="mode-badge${quick ? ' quick' : ''}" id="modeBadge">${quick ? '⚡ 轻练习快速点评' : '📋 完整评估报告'}</span>
        </span>
        <button class="modal-close" id="mClose" type="button" aria-label="关闭">×</button>
      </div>
      <div class="modal-body">
        ${isExam ? `<div class="focus-bar exam-bar"><b>🎓 全真模考 · 第 ${p.examIdx + 1} / ${p.examTotal} 题 · ${PART_META['part' + examPartNow].icon} ${esc(navName('part' + examPartNow))}</b><span>${isExamLast ? '最后一题了，答完看模考小结' : (p.examIdx === 2 ? 'Part 1 结束，下一关是话题卡独白（准备 1 分钟）' : (p.examIdx === 3 ? '话题卡结束，下一关是深度讨论 ×2' : '按考试顺序继续，别停太久'))}</span></div>` : ''}
        ${isFocus ? `<div class="focus-bar"><b>🎯 专项连练 · 第 ${p.focusIdx + 1} / ${p.focusTotal} 题</b><span>${isFocusLast ? '最后一题了，稳住！' : '练完这题接着下一道待提高题'}</span></div>` : ''}
        <div class="report-score">
          <div class="score-big">${r.total.toFixed(1)}<small> / 9</small></div>
          <div class="score-meta">${r.words} words · ${r.sentences} sentences<br/>平均句长 ${r.avgLen} 词 · 填充词 ${r.fillers} 处</div>
          <div class="score-target">${PROF.target_band
            ? (r.total >= PROF.target_band
              ? `已达到目标 ${Number(PROF.target_band).toFixed(1)} 分`
              : `目标 ${Number(PROF.target_band).toFixed(1)} 分 · 还差 ${(PROF.target_band - r.total).toFixed(1)}`)
            : ''}</div>
        </div>
        <div class="score-rows">
          ${r.dims.map(d => `
            <div class="score-row" title="${esc(dimTooltip(d.name))}">
              <span class="score-dim">${esc(d.name)}</span>
              <span class="bar"><i style="width:${Math.min(100, d.score / 9 * 100)}%"></i></span>
              <span style="text-align:right;font-family:Georgia,serif">${d.score.toFixed(1)}</span>
            </div>`).join('')}
        </div>
        <div class="hint-line" style="text-align:right;margin-top:2px">鼠标停在维度名称上可看评分说明</div>
        ${r.fallback_reason && !/未配置模型或密钥/.test(r.fallback_reason) ? `<div class="report-warn">AI 点评这次没成功，已自动回退本地规则评分：${esc(r.fallback_reason)}</div>` : ''}
        ${quick ? `<div class="report-block report-quick" id="quickSummary">
          <h4>⚡ 一句话点评<span class="hist-tip">轻练习快速点评 · 只看核心</span></h4>
          <p class="quick-line">${esc(r.good && r.good[0] ? r.good[0] : '')}${r.bad && r.bad[0] ? ' ' + esc(r.bad[0]) : ''}</p>
          <ul class="quick-points">${(r.good || []).concat(r.bad || []).slice(0, 3).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          <div class="hint-line">已折叠：逐句诊断、高分替换、逻辑优化、发音预估、考官追问、改写与范文。点下面「📋 展开完整报告」可以随时展开；在「我的设置 → 复盘显示模式」里可设为默认。</div>
        </div>` : ''}
        ${!quick ? `<div class="report-block">
          <h4>做得好的地方</h4>
          <ul>${r.good.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        </div>
        <div class="report-block">
          <h4>下一步改这里</h4>
          <ul>${r.bad.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        </div>
        <div class="report-block followup-block">
          <h4 class="report-h4">🎤 考官追问<span class="hist-tip">像真考官一样顺着你的回答往下问</span></h4>
          <div id="followupBox" class="followup-box"></div>
          <div class="rec-row">
            <button class="btn ghost mini" id="followupBtn" type="button">🎤 让考官追问</button>
            <button class="btn ghost mini" id="followupSpeakBtn" type="button">▶ 听考官读题</button>
          </div>
        </div>` : ''}
        ${!quick ? (() => {
          const dIssues = Array.isArray(r.issues) ? r.issues : [];
          const dUps = Array.isArray(r.upgrades) ? r.upgrades : [];
          const dTips = Array.isArray(r.logic_tips) ? r.logic_tips : [];
          const pron = (r.pronunciation && typeof r.pronunciation === 'object') ? r.pronunciation : null;
          if (!dIssues.length && !dUps.length && !dTips.length && !pron) return '';
          return `
        <div class="report-block diag-block">
          <h4>🔎 逐句诊断<span class="hist-tip">${r.issue_count ? `发现 ${r.issue_count} 处可改进` : '逐句扫过，没发现明显语法 / 搭配 / 中式表达问题'}</span></h4>
          ${dIssues.length ? dIssues.map(it => `
            <div class="diag-item">
              <div class="diag-sent">${esc(it.sentence || '')}</div>
              <div class="diag-probs">${(Array.isArray(it.problems) ? it.problems : []).map(pb => `
                <div class="diag-prob t-${esc(pb.type || 'grammar')}">
                  <div class="diag-line"><span class="diag-tag">${esc(pb.label || pb.type || '问题')}</span><span class="diag-wrong">${esc(pb.text || '')}</span>${pb.better ? `<span class="diag-arrow">→</span><span class="diag-better">${esc(pb.better)}</span>` : ''}</div>
                  ${pb.hint ? `<div class="diag-hint">${esc(pb.hint)}</div>` : ''}
                </div>`).join('')}</div>
            </div>`).join('') : `<div class="diag-ok">✓ 这一段没扫出明显问题，可以把注意力放到下面的替换与逻辑上。</div>`}
        </div>
        ${dUps.length ? `
        <div class="report-block up-block">
          <h4>💡 高分替换<span class="hist-tip">把普通词换成更地道的 7+ 表达</span></h4>
          <div class="up-list">${dUps.map(u => `
            <div class="up-item"><span class="up-from">${esc(u.from || '')}</span><span class="diag-arrow">→</span><span class="up-to">${esc(u.to || '')}</span>${u.note ? `<small>${esc(u.note)}</small>` : ''}</div>`).join('')}
          </div>
        </div>` : ''}
        ${dTips.length ? `
        <div class="report-block logic-block">
          <h4>🧭 逻辑优化<span class="hist-tip">按雅思「回答 → 原因 → 例子 → 收束」检查</span></h4>
          <ul>${dTips.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        </div>` : ''}
        ${pron ? `
        <div class="report-block pron-block">
          <h4 class="report-h4">🗣️ 发音预估<span class="pron-score">${Number(pron.score).toFixed(1)}</span><span class="hist-tip">${esc(pron.label || '参考估算')}</span></h4>
          <div class="pron-bar"><i style="width:${Math.min(100, Number(pron.score) / 9 * 100)}%"></i></div>
          ${Array.isArray(pron.weak_points) && pron.weak_points.length ? `<ul>${pron.weak_points.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
          ${Array.isArray(pron.tips) && pron.tips.length ? `<div class="hint-line">${pron.tips.map(x => esc(x)).join(' ')}</div>` : ''}
          ${pron.disclaimer ? `<div class="hint-line">${esc(pron.disclaimer)}</div>` : ''}
        </div>` : ''}`;
        })() : ''}
        ${!quick && r.rewrite ? `
        <div class="report-block">
          <h4 class="report-h4">改写成可背版本<button class="btn ghost mini read-btn" id="readRewriteBtn" type="button" title="朗读这段改写">▶ 朗读</button><button class="btn ghost mini read-btn${phraseHas(r.rewrite) ? ' saved' : ''}" id="saveRewriteBtn" type="button" data-phrase="${esc(r.rewrite)}" title="把这段收进我的表达本">${phraseHas(r.rewrite) ? '★ 已收藏好句' : '＋ 收进表达本'}</button></h4>
          <div class="sample-box">${esc(r.rewrite)}</div>
        </div>` : ''}
        ${!quick && p.sample && String(p.sample).trim() ? `
        <div class="report-block">
          <h4 class="report-h4">示范答案<button class="btn ghost mini read-btn" id="readSampleBtn" type="button" title="朗读示范答案">▶ 朗读范文</button><button class="btn ghost mini read-btn" id="intensiveSampleBtn" type="button" title="把范文拆成一句一句听，可遮住原文练盲听">🎧 精听</button><button class="btn ghost mini read-btn${phraseHas(p.sample) ? ' saved' : ''}" id="saveSampleBtn" type="button" data-phrase="${esc(p.sample)}" title="把这篇范文收进我的表达本">${phraseHas(p.sample) ? '★ 已收藏好句' : '＋ 收进表达本'}</button></h4>
          <div class="sample-box">${esc(p.sample)}</div>
        </div>` : ''}
        ${!quick && hist.length > 1 ? `
        <div class="report-block">
          <h4>这道题练过 ${hist.length} 次<span class="hist-tip">点分数可以回看那一次复盘</span></h4>
          <div class="hist-chips">${hist.slice(0, 8).map((h, i) => {
            const label = i === 0 ? '本次' : `第 ${hist.length - i} 次`;
            const score = Number(h.total).toFixed(1);
            return h.id
              ? `<button class="hist-chip" type="button" data-rid="${h.id}">${label} · ${score}</button>`
              : `<span class="hist-chip plain">${label} · ${score}</span>`;
          }).join('')}</div>
        </div>` : ''}
        <div class="rec-row">
          ${isExam && !isExamLast ? `<button class="btn primary" id="examNextBtn" type="button">下一关（${p.examIdx + 2}/${p.examTotal}）→</button>` : ''}
          ${isExam && isExamLast ? `<button class="btn primary" id="examDoneBtn" type="button">🎓 完成模考，看小结</button>` : ''}
          ${isFocus && !isFocusLast ? `<button class="btn primary" id="focusNextBtn" type="button">下一题（${p.focusIdx + 2}/${p.focusTotal}）→</button>` : ''}
          ${isFocus && isFocusLast ? `<button class="btn primary" id="focusDoneBtn" type="button">🎉 完成专项连练</button>` : ''}
          <button class="btn ${(isFocus || isExam) ? 'ghost' : 'primary'}" id="againBtn" type="button">再练一次</button>
          <button class="btn ghost" id="saveAnsBtn">存为我的答案</button>
          <button class="btn ghost" id="modeToggleBtn" type="button" title="临时切换轻练习快速点评 / 完整评估报告">${quick ? '📋 展开完整报告' : '⚡ 切到轻练习点评'}</button>
          <button class="btn ghost" id="copyBtn" type="button" title="${quick ? '轻练习快速点评：复制核心点评摘要' : '完整评估报告：复制完整 Markdown（含逐句诊断 / 高分替换 / 逻辑 / 发音 / 追问）'}">复制复盘</button>
          <button class="btn ghost" id="downloadBtn">导出复盘 .txt</button>
          <button class="btn ghost" id="downloadMdBtn">导出复盘 .md</button>
          <button class="btn ghost" id="downloadPdfBtn" type="button" title="打开打印友好页面，可在打印对话框里另存为 PDF">导出报告 PDF</button>
        </div>
      </div>`;
    $('#mClose').onclick = closePractice;
    const modeToggleBtn = $('#modeToggleBtn');
    if (modeToggleBtn) modeToggleBtn.onclick = () => { p.quickView = !quick; renderPracticeModal(); };
    const downloadPdfBtn = $('#downloadPdfBtn');
    if (downloadPdfBtn) downloadPdfBtn.onclick = () => openReportPrint(p);
    renderFollowupBox(p, false);
    const followupBtn = $('#followupBtn');
    if (followupBtn) followupBtn.onclick = () => askFollowup(p);
    const followupSpeakBtn = $('#followupSpeakBtn');
    if (followupSpeakBtn) followupSpeakBtn.onclick = () => {
      const list = p.followups || [];
      if (!list.length) { toast('先点「让考官追问」拿到问题'); return; }
      speak(list[list.length - 1].question_en, followupSpeakBtn);
    };
    const downloadMdBtn = $('#downloadMdBtn');
    if (downloadMdBtn) downloadMdBtn.onclick = () => {
      const blob = new Blob([buildReportMarkdown(p)], { type: 'text/markdown;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const name = `复盘-${(p.topic && p.topic.name) || '口语'}-${localDateKey()}.md`;
      a.download = name.replace(/[\\/:*?"<>|]/g, '_');
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      toast('复盘已导出为 Markdown（.md）');
    };
    const readRewriteBtn = $('#readRewriteBtn');
    if (readRewriteBtn) readRewriteBtn.onclick = () => { if (r.rewrite) speak(r.rewrite, readRewriteBtn); };
    const readSampleBtn = $('#readSampleBtn');
    if (readSampleBtn) readSampleBtn.onclick = () => { if (p.sample) speak(p.sample, readSampleBtn); };
    const saveRewriteBtn = $('#saveRewriteBtn');
    if (saveRewriteBtn) saveRewriteBtn.onclick = () => { if (r.rewrite) addPhrase(r.rewrite, '复盘改写', saveRewriteBtn); };
    const saveSampleBtn = $('#saveSampleBtn');
    if (saveSampleBtn) saveSampleBtn.onclick = () => { if (p.sample) addPhrase(p.sample, '示范答案', saveSampleBtn); };
    const intSampleBtn = $('#intensiveSampleBtn');
    if (intSampleBtn) intSampleBtn.onclick = () => { if (p.sample) openIntensiveSheet((p.topic && p.topic.name) || '示范答案', p.sample, '示范答案'); };
    const focusNextBtn = $('#focusNextBtn');
    if (focusNextBtn) focusNextBtn.onclick = () => {
      const nextIdx = (p.focusIdx || 0) + 1;
      const snap = focusQueue ? { qids: focusQueue.qids.slice(), results: focusQueue.results.slice(), prevAvg: focusQueue.prevAvg } : null;
      closePractice();
      if (snap) { focusQueue = Object.assign(snap, { idx: nextIdx }); openFocusCurrent(); }
    };
    const focusDoneBtn = $('#focusDoneBtn');
    if (focusDoneBtn) focusDoneBtn.onclick = () => openFocusSummary(p);
    const examNextBtn = $('#examNextBtn');
    if (examNextBtn) examNextBtn.onclick = () => {
      const nextIdx = (p.examIdx || 0) + 1;
      const snap = examQueue ? { items: examQueue.items.slice(), results: examQueue.results.slice() } : null;
      closePractice();
      if (snap) { examQueue = Object.assign(snap, { idx: nextIdx }); openExamCurrent(); }
    };
    const examDoneBtn = $('#examDoneBtn');
    if (examDoneBtn) examDoneBtn.onclick = () => openExamSummary(p);
    $('#downloadBtn').onclick = () => {
      const text = buildReportText(p);
      const name = `复盘-${(p.topic && p.topic.name) || '口语'}-${localDateKey()}.txt`;
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name.replace(/[\\/:*?"<>|]/g, '_');
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      toast('复盘已导出为 txt');
    };
    m.querySelectorAll('.hist-chip[data-rid]').forEach(btn => {
      btn.onclick = () => openHistoryReport(p, btn.dataset.rid);
    });
    $('#againBtn').onclick = () => { resetAttempt(p); p.stage = 'ready'; renderPracticeModal(); };
    $('#saveAnsBtn').onclick = () => {
      if (!p.finalText) { toast('这次没有文字内容，没法存'); return; }
      setAnswer(p.topic.id, p.qi, `<p>${esc(p.finalText).replace(/\n/g, '<br>')}</p>`);
      toast('已存为这道题的答案');
      render();
    };
    $('#copyBtn').onclick = () => {
      /* v3.38：完整评估复制完整 Markdown（与导出 .md / 历史复盘复制一致），轻练习快速点评只复制核心摘要 */
      if (quick) copyPlainText(r.text, '复盘已复制（轻练习精简版）');
      else copyPlainText(buildReportMarkdown(p), '复盘已复制（完整 Markdown）');
    };
    return;
  }

  /* 历史复盘详情：从「这道题练过 n 次」的分数按钮点进来 */
  if (p.stage === 'history') {
    const d = p.history || {};
    const hr = d.report || {};
    const isLocalHist = String(d.id || hr.id || '').startsWith('local-');
    const hasDetail = Array.isArray(hr.dims) && hr.dims.length;
    const totalNum = Number(hr.total != null ? hr.total : d.total);
    const when = d.created_at ? new Date(d.created_at).toLocaleString('zh-CN', { hour12: false }) : '';
    m.innerHTML = `
      <div class="modal-head">
        <span class="modal-title">历史复盘 · ${esc(practiceKindName(p))}
          <span style="font-size:10px;color:var(--ink-3);letter-spacing:.04em;margin-left:8px">${esc(when)}</span>
          ${isLocalHist ? '<span class="mode-badge" style="margin-left:6px" title="这条复盘在离线 / 后端未响应时生成，只保存在这台电脑的浏览器里">离线本机记录</span>' : ''}
        </span>
        <button class="modal-close" id="mClose" type="button" aria-label="关闭">×</button>
      </div>
      <div class="modal-body">
        <div class="report-score">
          <div class="score-big">${Number.isFinite(totalNum) ? totalNum.toFixed(1) : '—'}<small> / 9</small></div>
          <div class="score-meta">${hr.words != null
            ? `${hr.words} words · ${hr.sentences || 0} sentences<br/>平均句长 ${hr.avgLen || 0} 词 · 填充词 ${hr.fillers || 0} 处`
            : '这条记录来自备份，只保存了总分'}</div>
        </div>
        ${hasDetail ? `<div class="score-rows">
          ${hr.dims.map(x => `
            <div class="score-row" title="${esc(dimTooltip(x.name))}">
              <span class="score-dim">${esc(x.name)}</span>
              <span class="bar"><i style="width:${Math.min(100, Number(x.score) / 9 * 100)}%"></i></span>
              <span style="text-align:right;font-family:Georgia,serif">${Number(x.score).toFixed(1)}</span>
            </div>`).join('')}
        </div>` : ''}
        ${hr.fallback_reason && !/未配置模型或密钥/.test(hr.fallback_reason) ? `<div class="report-warn">当次 AI 点评没成功，已回退本地规则评分：${esc(hr.fallback_reason)}</div>` : ''}
        ${Array.isArray(hr.good) && hr.good.length ? `
        <div class="report-block">
          <h4>做得好的地方</h4>
          <ul>${hr.good.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        </div>` : ''}
        ${Array.isArray(hr.bad) && hr.bad.length ? `
        <div class="report-block">
          <h4>下一步改这里</h4>
          <ul>${hr.bad.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        </div>` : ''}
        ${historyExtrasHTML(hr)}
        ${hr.rewrite ? `
        <div class="report-block">
          <h4 class="report-h4">改写成可背版本<button class="btn ghost mini read-btn" id="histReadRewriteBtn" type="button" title="朗读这段改写">▶ 朗读</button><button class="btn ghost mini read-btn${phraseHas(hr.rewrite) ? ' saved' : ''}" id="histSaveRewriteBtn" type="button" data-phrase="${esc(hr.rewrite)}" title="把这段收进我的表达本">${phraseHas(hr.rewrite) ? '★ 已收藏好句' : '＋ 收进表达本'}</button></h4>
          <div class="sample-box">${esc(hr.rewrite)}</div>
        </div>` : ''}
        ${p.sample && String(p.sample).trim() ? `
        <div class="report-block">
          <h4 class="report-h4">示范答案<button class="btn ghost mini read-btn" id="histReadSampleBtn" type="button" title="朗读示范答案">▶ 朗读范文</button><button class="btn ghost mini read-btn" id="histIntensiveBtn" type="button" title="把范文拆成一句一句听，可遮住原文练盲听">🎧 精听</button><button class="btn ghost mini read-btn${phraseHas(p.sample) ? ' saved' : ''}" id="histSaveSampleBtn" type="button" data-phrase="${esc(p.sample)}" title="把这篇范文收进我的表达本">${phraseHas(p.sample) ? '★ 已收藏好句' : '＋ 收进表达本'}</button></h4>
          <div class="sample-box">${esc(p.sample)}</div>
        </div>` : ''}
        ${d.transcript ? `
        <div class="report-block">
          <h4>当时说的内容</h4>
          <div class="sample-box">${esc(d.transcript)}</div>
        </div>` : ''}
        ${hr.recording_id ? `
        <div class="report-block">
          <h4>当时的录音</h4>
          <div id="histAudioBox" class="hint-line" style="text-align:left">正在加载录音…</div>
        </div>` : ''}
        <div class="rec-row">
          <button class="btn primary" id="histAgainBtn" type="button" title="把这道题重新打开到准备开始的状态，历史复盘记录保留">🎯 再练这道题</button>
          <button class="btn ghost" id="histCopyBtn" type="button" title="复制这次历史复盘的 Markdown 内容">复制复盘</button>
          <button class="btn ghost" id="histMdBtn" type="button" title="把这次历史复盘导出为 Markdown">导出复盘 .md</button>
          <button class="btn ghost" id="histPdfBtn" type="button" title="打开打印友好页面，可在打印对话框里另存为 PDF">导出报告 PDF</button>
          <button class="btn ghost" id="histBackBtn" type="button">返回${p.report ? '本次复盘' : (p.fromPanel ? '题目' : '练习')}</button>
        </div>
      </div>`;
    $('#mClose').onclick = closePractice;
    /* v3.41：历史复盘详情直接「再练这道题」→ 回到 ready 状态重新开始，保留历史记录 */
    const histAgainBtn = $('#histAgainBtn');
    if (histAgainBtn) histAgainBtn.onclick = () => {
      stopSpeak(true);
      cleanupIntensive();
      releaseHistAudio(p);
      resetAttempt(p);
      p.history = null;
      p.report = null;
      p.focusIdx = -1; p.focusTotal = 0;
      p.examIdx = -1; p.examTotal = 0;
      focusQueue = null;
      examQueue = null;
      p.stage = 'ready';
      renderPracticeModal();
      toast('已回到这道题，重新开始（历史复盘记录已保留）');
    };
    /* v3.32：历史复盘详情（含离线本机记录）也能复制 / 导出 Markdown / 导出 PDF */
    const histCopyBtn = $('#histCopyBtn');
    if (histCopyBtn) histCopyBtn.onclick = () => {
      copyPlainText(buildReportMarkdown(historyReportPayload(p)), '历史复盘已复制');
    };
    const histMdBtn = $('#histMdBtn');
    if (histMdBtn) histMdBtn.onclick = () => {
      const hp = historyReportPayload(p);
      const blob = new Blob([buildReportMarkdown(hp)], { type: 'text/markdown;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const stamp = localDateKey();
      const name = `历史复盘-${(p.topic && p.topic.name) || '口语'}-${stamp}.md`;
      a.download = name.replace(/[\\/:*?"<>|]/g, '_');
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      toast('历史复盘已导出为 Markdown（.md）');
    };
    const histPdfBtn = $('#histPdfBtn');
    if (histPdfBtn) histPdfBtn.onclick = () => openReportPrint(historyReportPayload(p));
    const hReadRw = $('#histReadRewriteBtn');
    if (hReadRw) hReadRw.onclick = () => { if (hr.rewrite) speak(hr.rewrite, hReadRw); };
    const hReadSm = $('#histReadSampleBtn');
    if (hReadSm) hReadSm.onclick = () => { if (p.sample) speak(p.sample, hReadSm); };
    const hSaveRw = $('#histSaveRewriteBtn');
    if (hSaveRw) hSaveRw.onclick = () => { if (hr.rewrite) addPhrase(hr.rewrite, '复盘改写', hSaveRw); };
    const hSaveSm = $('#histSaveSampleBtn');
    if (hSaveSm) hSaveSm.onclick = () => { if (p.sample) addPhrase(p.sample, '示范答案', hSaveSm); };
    const hIntSm = $('#histIntensiveBtn');
    if (hIntSm) hIntSm.onclick = () => { if (p.sample) openIntensiveSheet((p.topic && p.topic.name) || '示范答案', p.sample, '示范答案'); };
    $('#histBackBtn').onclick = () => {
      releaseHistAudio(p);
      if (p.fromPanel) { closePractice(); return; }
      p.stage = p.report ? 'report' : 'ready';
      p.history = null;
      renderPracticeModal();
    };
    if (hr.recording_id) loadHistoryAudio(p, hr.recording_id);
    return;
  }
}

/* v3.32：把历史复盘（p.history）组装成 buildReportMarkdown / openReportPrint 能直接用的临时复盘对象 */
function historyReportPayload(p) {
  const d = (p && p.history) || {};
  const hr = Object.assign({}, d.report || {});
  if (hr.total == null) hr.total = d.total;
  if (hr.id == null && d.id != null) hr.id = d.id;
  return Object.assign({}, p, {
    report: hr,
    finalText: d.transcript || p.finalText || '',
    followups: Array.isArray(hr.followups) ? hr.followups : [],
    quickView: false,
  });
}

/* 历史复盘详情里补上逐句诊断 / 高分替换 / 逻辑优化 / 发音预估 / 考官追问（旧报告没有这些字段时自动跳过，v3.14） */
function historyExtrasHTML(hr) {
  const dIssues = Array.isArray(hr.issues) ? hr.issues : [];
  const dUps = Array.isArray(hr.upgrades) ? hr.upgrades : [];
  const dTips = Array.isArray(hr.logic_tips) ? hr.logic_tips : [];
  const pron = (hr.pronunciation && typeof hr.pronunciation === 'object') ? hr.pronunciation : null;
  const fus = Array.isArray(hr.followups) ? hr.followups : [];
  if (!dIssues.length && !dUps.length && !dTips.length && !pron && !fus.length) return '';
  let out = '';
  if (dIssues.length || dUps.length || dTips.length || pron) {
    out += `<div class="report-block diag-block">
      <h4>🔎 当次的逐句诊断<span class="hist-tip">${hr.issue_count ? `发现 ${hr.issue_count} 处可改进` : '当时逐句扫过，没发现明显问题'}</span></h4>
      ${dIssues.length ? dIssues.map(it => `
        <div class="diag-item">
          <div class="diag-sent">${esc(it.sentence || '')}</div>
          <div class="diag-probs">${(Array.isArray(it.problems) ? it.problems : []).map(pb => `
            <div class="diag-prob t-${esc(pb.type || 'grammar')}">
              <div class="diag-line"><span class="diag-tag">${esc(pb.label || pb.type || '问题')}</span><span class="diag-wrong">${esc(pb.text || '')}</span>${pb.better ? `<span class="diag-arrow">→</span><span class="diag-better">${esc(pb.better)}</span>` : ''}</div>
              ${pb.hint ? `<div class="diag-hint">${esc(pb.hint)}</div>` : ''}
            </div>`).join('')}</div>
        </div>`).join('') : ''}
      ${dUps.length ? `<div class="up-list" style="margin-top:8px">${dUps.map(u => `<div class="up-item"><span class="up-from">${esc(u.from || '')}</span><span class="diag-arrow">→</span><span class="up-to">${esc(u.to || '')}</span>${u.note ? `<small>${esc(u.note)}</small>` : ''}</div>`).join('')}</div>` : ''}
      ${dTips.length ? `<ul style="margin-top:8px">${dTips.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${pron ? `<div class="pron-block" style="margin-top:10px">
        <h4 class="report-h4">🗣️ 当次发音预估<span class="pron-score">${Number(pron.score).toFixed(1)}</span><span class="hist-tip">${esc(pron.label || '参考估算')}</span></h4>
        <div class="pron-bar"><i style="width:${Math.min(100, Number(pron.score) / 9 * 100)}%"></i></div>
        ${Array.isArray(pron.weak_points) && pron.weak_points.length ? `<ul>${pron.weak_points.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${pron.disclaimer ? `<div class="hint-line">${esc(pron.disclaimer)}</div>` : ''}
      </div>` : ''}
    </div>`;
  }
  if (fus.length) {
    out += `<div class="report-block followup-block">
      <h4 class="report-h4">🎤 当次的考官追问<span class="hist-tip">共 ${fus.length} 个</span></h4>
      <div class="followup-box">${fus.map((f, i) => `<div class="followup-card" style="margin-bottom:8px"><div class="followup-meta">${fus.length > 1 ? '第 ' + (i + 1) + ' 个追问 · ' : ''}${f.engine === 'llm' ? 'AI 考官' : '离线考官模板'}${f.keyword ? ' · 关键词：' + esc(f.keyword) : ''}</div><div class="followup-en">${esc(f.question_en || '')}</div><div class="followup-zh">${esc(f.question_zh || '')}</div>${f.tip ? `<div class="followup-tip">💡 ${esc(f.tip)}</div>` : ''}</div>`).join('')}</div>
    </div>`;
  }
  return out;
}

/* 历史复盘里按需拉取录音（带用户头，避免把用户 id/口令暴露在音频 URL 上）；v3.14 支持 0.75×–1.5× 变速回放 */
async function loadHistoryAudio(p, recordingId) {
  try {
    const r = await fetch('/api/recordings/' + recordingId + '/audio', { headers: apiHeaders(), cache: 'no-store' });
    if (!r.ok) throw await readError(r);
    const blob = await r.blob();
    if (practiceState !== p || p.stage !== 'history') return;
    const box = document.getElementById('histAudioBox');
    if (!box) return;
    releaseHistAudio(p);
    p.histAudioUrl = URL.createObjectURL(blob);
    box.className = '';
    const cur = Number(p.histRate) || 1;
    box.innerHTML = '<audio controls preload="metadata" style="width:100%;margin:2px 0 8px"></audio><div class="rate-row" id="histRateRow"><span>回放速度</span>' +
      [0.75, 1, 1.25, 1.5].map(rt => `<button type="button" class="rate-btn${rt === cur ? ' on' : ''}" data-rate="${rt}">${rt}×</button>`).join('') + '</div>';
    const au = box.querySelector('audio');
    if (au) {
      au.src = p.histAudioUrl;
      try { au.playbackRate = cur; } catch (e) {}
    }
    box.querySelectorAll('.rate-btn').forEach(rb => {
      rb.onclick = () => {
        const rate = Number(rb.dataset.rate) || 1;
        p.histRate = rate;
        if (au) { try { au.playbackRate = rate; } catch (e) {} }
        box.querySelectorAll('.rate-btn').forEach(x => x.classList.toggle('on', x === rb));
      };
    });
  } catch (e) {
    if (practiceState !== p) return;
    const box = document.getElementById('histAudioBox');
    if (box) box.textContent = (e && e.status === 404) ? '这次录音文件已不存在' : '录音加载失败：' + (e && e.message || '未知错误');
  }
}

/* ---------------- 离线复盘记录（v3.29）：离线 / 后端回退生成的完整报告也存本机，支持历史回看、追问同步与导出 ---------------- */
function offlineReportsKey() { return scopedKey('manshuo.offlineReports.v1'); }
function loadOfflineReports() {
  try {
    const raw = localStorage.getItem(offlineReportsKey());
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter(x => x && typeof x.id === 'string' && x.report && typeof x.report === 'object') : [];
  } catch (e) { return []; }
}
function saveOfflineReports(list) {
  try { localStorage.setItem(offlineReportsKey(), JSON.stringify((Array.isArray(list) ? list : []).slice(0, 30))); } catch (e) {}
}
function getOfflineReport(id) {
  const sid = String(id || '');
  return loadOfflineReports().find(x => String(x.id) === sid) || null;
}
function newLocalReportId() {
  return 'local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}
/* 把本次离线报告（含逐句诊断 / 高分替换 / 逻辑 / 发音 / 追问）存进本机；同一 id 覆盖更新 */
function saveOfflineReport(p) {
  if (!p || !p.report || !p.topic) return;
  const id = String(p.report.id || '');
  if (!id.startsWith('local-')) return;
  const r = p.report;
  const list = loadOfflineReports().filter(x => String(x.id) !== id);
  list.unshift({
    id,
    question_id: answerKey(p.topic.id, p.qi),
    transcript: p.finalText || '',
    total: r.total,
    created_at: r.created_at || new Date().toISOString(),
    p2: !!p.p2,
    report: r
  });
  saveOfflineReports(list);
}
/* 启动 / 加载服务端数据后，把本机离线复盘合并进 HIST（按时间倒序），离线也能看到「上次 x.x 分 · 回看」 */
function hydrateOfflineHist() {
  const list = loadOfflineReports();
  list.forEach(item => {
    if (!item || !item.question_id) return;
    const arr = HIST[item.question_id] = HIST[item.question_id] || [];
    if (arr.some(x => String(x.id) === String(item.id))) return;
    arr.push({ id: item.id, question_id: item.question_id, total: item.total, created_at: item.created_at, local: true });
  });
  const histTime = x => { const t = Date.parse(String((x && x.created_at) || '').replace(' ', 'T')); return Number.isFinite(t) ? t : 0; };
  Object.keys(HIST).forEach(k => HIST[k].sort((a, b) => histTime(b) - histTime(a)));
}

/* 从题目面板点「上次 x.x 分 · 回看」：直接打开最近一次复盘的完整详情（离线本机记录也能看） */
async function openHistoryFromPanel(ctx) {
  if (!ctx.rid) { toast('这条记录没有可回看的详情'); return; }
  const rid = String(ctx.rid);
  const isLocal = rid.startsWith('local-');
  if (!API.on && !isLocal) { toast('离线模式只能看本机生成的复盘记录'); return; }
  try {
    const d = isLocal ? getOfflineReport(rid) : await apiGet('/api/reports/' + encodeURIComponent(rid));
    if (!d) { toast(isLocal ? '这条离线复盘记录已不在本机缓存里' : '这条历史复盘不存在'); return; }
    const topic = ctx.topic;
    if (ctx.p2) {
      practiceState = {
        stage: 'history', p2: true, fromPanel: true, topic, qi: 0,
        q: { zh: topic.cue, en: 'You should say: ' + (topic.bullets || []).join(' / '), a: topic.a || '' },
        sample: ctx.sample || topic.a || '', history: d, report: null,
      };
    } else {
      practiceState = {
        stage: 'history', p2: false, fromPanel: true, topic, qi: ctx.qi,
        q: ctx.q, sample: ctx.sample || '', history: d, report: null,
      };
    }
    renderPracticeModal();
    $('#overlay').classList.add('show');
  } catch (e) {
    toast('读取历史复盘失败：' + e.message);
  }
}

async function openHistoryReport(p, rid) {
  const id = String(rid || '');
  const isLocal = id.startsWith('local-');
  if (!API.on && !isLocal) { toast('离线模式只能看本机生成的复盘记录'); return; }
  const btn = $('#modal').querySelector(`.hist-chip[data-rid="${id}"]`);
  if (btn) { btn.disabled = true; btn.textContent = '加载中…'; }
  try {
    const d = isLocal ? getOfflineReport(id) : await apiGet('/api/reports/' + encodeURIComponent(id));
    if (!d) { toast(isLocal ? '这条离线复盘记录已不在本机缓存里' : '这条历史复盘不存在'); if (practiceState === p && p.stage === 'report') renderPracticeModal(); return; }
    if (practiceState !== p) return;
    p.history = d;
    p.stage = 'history';
    renderPracticeModal();
  } catch (e) {
    toast('读取历史复盘失败：' + e.message);
    if (practiceState === p && p.stage === 'report') renderPracticeModal();
  }
}

function fmt(sec) {
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function startPracticeTimer() {
  const p = practiceState;
  if (!p) return;
  stopSpeak(true);
  resetAttempt(p);
  p.stage = 'running';
  p.phase = 'prep';
  p.left = p.p2 ? 60 : 15;
  renderPracticeModal();

  warmAudio();
  clearInterval(timerId);
  timerId = setInterval(() => {
    if (!practiceState || practiceState !== p || p.stage !== 'running') return;
    p.left--;
    const t = $('#timerText');
    if (t) {
      t.textContent = fmt(Math.max(0, p.left));
      t.classList.toggle('urgent', p.left <= 10 && p.left > 0);
    }
    if (p.phase === 'speak' && p.left > 0 && p.left <= 5) beep(660, 70, 0.07);
    if (p.left <= 0) {
      if (p.phase === 'prep') beginSpeaking();
      else { beep(440, 380, 0.16); finishSpeaking(); }
    }
  }, 1000);
}

/* 准备时间结束（或用户点「准备好了」）：开始录音、进入作答 */
function beginSpeaking() {
  const p = practiceState;
  if (!p || p.stage !== 'running' || p.phase === 'speak') return;
  p.phase = 'speak';
  p.left = p.p2 ? 120 : 45;
  beep(880, 140, 0.12);
  if (!p.recStarted) { p.recStarted = true; startRecording(); }
  renderPracticeModal();
}

/* 作答结束：先停录音，拿到音频再进复盘页，顺便自动转写 */
async function finishSpeaking() {
  clearInterval(timerId);
  const p = practiceState;
  if (!p || p.stage !== 'running') return;
  p.stage = 'collect';
  p.asrBusy = true;
  renderPracticeModal();
  const hint = document.getElementById('asrHint');
  if (hint) hint.textContent = p.recStarted ? '正在收录音频…' : '这次没开录音，手写一下也可以';

  const blob = await stopRecording(true);
  if (practiceState !== p || p.stage !== 'collect') return;
  if (blob) { p.audioBlob = blob; p.uploaded = false; }
  const au = document.getElementById('saidAudio');
  if (au && p.audioBlob) {
    if (p.audioUrl) { try { URL.revokeObjectURL(p.audioUrl); } catch (e) {} }
    p.audioUrl = URL.createObjectURL(p.audioBlob);
    au.src = p.audioUrl;
    au.style.display = '';
  }
  if (!p.audioBlob) {
    p.asrBusy = false;
    if (hint) hint.textContent = p.micFailed ? '麦克风没开，这次手写也可以' : '这次没有录到声音，手写一下也可以';
    return;
  }
  if (!API.on) {
    p.asrBusy = false;
    if (hint) hint.textContent = '录音已就绪（后端没连上，转写不可用）；听一遍再手写更稳';
    return;
  }
  if (hint) hint.textContent = '录音已就绪，正在识别…';
  await runAsr(p);
  p.asrBusy = false;
}

/* 练习浮层键盘快捷键：空格/回车 开始计时、跳到作答、结束作答；焦点在按钮/输入框时不拦截 */
document.addEventListener('keydown', (e) => {
  if (e.key !== ' ' && e.key !== 'Enter') return;
  const p = practiceState;
  if (!p || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  /* v3.27：summary（Part2 草稿纸 / 裁剪录音）与 role=button 也要让原生 Enter / 空格生效，不能被练习快捷键抢走 */
  if (t && t.closest && t.closest('button, a, input, textarea, select, summary, [role="button"], [contenteditable="true"]')) return;
  if (document.getElementById('loginOverlay')?.classList.contains('show')) return;
  if (p.stage === 'ready') { e.preventDefault(); startPracticeTimer(); }
  else if (p.stage === 'running' && p.phase === 'prep') { e.preventDefault(); beginSpeaking(); }
  else if (p.stage === 'running' && p.phase === 'speak') { e.preventDefault(); finishSpeaking(); }
});

let recToken = 0;   // 每次开始/停止录音自增，作废还没返回的麦克风授权请求

/* 录音时的麦克风音量波形：用 AnalyserNode 实时取音量驱动 #micWave 的竖条；没有 AudioContext 时退回 CSS 动画 */
let micWave = { ctx: null, raf: 0, stream: null, src: null, analyser: null };
function stopMicWave() {
  if (micWave.raf) { try { cancelAnimationFrame(micWave.raf); } catch (e) {} micWave.raf = 0; }
  try { if (micWave.src) micWave.src.disconnect(); } catch (e) {}
  try { if (micWave.analyser) micWave.analyser.disconnect(); } catch (e) {}
  try { if (micWave.ctx && micWave.ctx.state !== 'closed') micWave.ctx.close(); } catch (e) {}
  micWave = { ctx: null, raf: 0, stream: null, src: null, analyser: null };
  const box = document.getElementById('micWave');
  if (box) { box.classList.remove('active', 'live'); Array.from(box.children).forEach(c => { c.style.height = ''; }); }
}
function startMicWave(stream) {
  stopMicWave();
  const box = document.getElementById('micWave');
  if (!box) return;
  box.classList.add('active');
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;   // 保留 CSS 动画
  try {
    const ctx = new AC();
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.72;
    src.connect(analyser);
    micWave.ctx = ctx; micWave.stream = stream; micWave.src = src; micWave.analyser = analyser;
    const data = new Uint8Array(analyser.frequencyBinCount);
    const paint = () => {
      const el = document.getElementById('micWave');
      if (!el || !micWave.analyser) { stopMicWave(); return; }
      if (!el.classList.contains('live')) el.classList.add('active', 'live');
      try {
        micWave.analyser.getByteFrequencyData(data);
        const bars = el.children;
        const n = bars.length;
        for (let i = 0; i < n; i++) {
          const v = data[Math.min(data.length - 1, Math.floor(i * data.length / n))] || 0;
          bars[i].style.height = (14 + Math.min(86, Math.round(v / 255 * 110))) + '%';
        }
      } catch (e) {}
      micWave.raf = requestAnimationFrame(paint);
    };
    paint();
  } catch (e) { /* 忽略，退回 CSS 动画 */ }
}

function startRecording() {
  const p = practiceState;
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    if (p) p.micFailed = true;
    toast('这个浏览器不支持录音，练习照常计时，答案手动输入即可');
    return;
  }
  const token = ++recToken;
  navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
    /* 等待授权期间用户可能已经结束/关闭/重练：把拿到的麦克风立即关掉，绝不后台偷录 */
    if (token !== recToken || practiceState !== p || !p || p.stage !== 'running' || p.phase !== 'speak') {
      stream.getTracks().forEach(t => t.stop());
      return;
    }
    chunks = [];
    const rec = new MediaRecorder(stream);
    recorder = rec;
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      stopMicWave();
      const blob = new Blob(chunks, { type: (chunks[0] && chunks[0].type) || 'audio/webm' });
      stream.getTracks().forEach(t => t.stop());
      if (practiceState === p && blob.size > 0) {
        p.audioBlob = blob;
        p.uploaded = false;
      }
      const done = recPending; recPending = null;
      if (done) done(blob.size > 0 ? blob : null);
    };
    rec.start();
    startMicWave(stream);
  }).catch(() => {
    if (token !== recToken || practiceState !== p) return;
    stopMicWave();
    if (p) p.micFailed = true;
    toast('麦克风没给权限：练习照常计时，只是不录音（允许后刷新页面即可）');
    if (practiceState === p && p.stage === 'running' && p.phase === 'speak') renderPracticeModal();
  });
}

/* 停止录音并等音频真正生成，返回 Blob 或 null */
function stopRecording(silent) {
  recToken++;  // 作废还没完成的 getUserMedia
  stopMicWave();
  return new Promise(resolve => {
    const rec = recorder;
    recorder = null;
    if (!rec || rec.state === 'inactive') return resolve(null);
    recPending = resolve;
    try { rec.stop(); } catch (e) { recPending = null; resolve(null); }
    if (!silent) toast('录音已保存在本机');
    setTimeout(() => {
      if (recPending === resolve) { recPending = null; resolve(null); }
    }, 3000);
  });
}

function audioExt(blob) {
  const t = String((blob && blob.type) || '').toLowerCase();
  if (t.includes('mp4') || t.includes('m4a')) return 'm4a';
  if (t.includes('mpeg') || t.includes('mp3')) return 'mp3';
  if (t.includes('ogg')) return 'ogg';
  if (t.includes('wav')) return 'wav';
  return 'webm';
}

/* ---------------- 录音裁剪（v3.4）：AudioContext 解码 + 16-bit 单声道 WAV 重编码 ---------------- */
function probeAudioDuration(blob) {
  return new Promise(resolve => {
    if (!blob || typeof Audio === 'undefined') { resolve(0); return; }
    let url = '';
    try { url = URL.createObjectURL(blob); } catch (e) { resolve(0); return; }
    const a = new Audio();
    let done = false;
    const finish = d => {
      if (done) return;
      done = true;
      try { URL.revokeObjectURL(url); } catch (e) {}
      resolve(d);
    };
    a.preload = 'metadata';
    a.onloadedmetadata = () => finish(isFinite(a.duration) && a.duration > 0 ? a.duration : 0);
    a.onerror = () => finish(0);
    setTimeout(() => finish(0), 4000);
    a.src = url;
  });
}

async function blobToAudioBuffer(blob) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) throw new Error('当前浏览器不支持音频裁剪');
  const buf = await blob.arrayBuffer();
  /* 尽量按 16 kHz 单声道解码：口语识别足够清楚，编辑后的 WAV 只有 ~32KB/秒，2 分钟录音约 3.8MB */
  let ctx;
  try { ctx = new AC({ sampleRate: 16000 }); } catch (e) { ctx = new AC(); }
  try {
    return await new Promise((res, rej) => {
      let p;
      try { p = ctx.decodeAudioData(buf.slice(0), res, rej); } catch (e) { rej(e); return; }
      if (p && typeof p.catch === 'function') p.catch(rej);
    });
  } finally {
    try { ctx.close(); } catch (e) {}
  }
}

function writeAscii(dv, off, s) { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); }

/* 把 AudioBuffer 的 [startSec, endSec) 区间编码成 16-bit 单声道 WAV（体积小、各浏览器都能播） */
function audioBufferToWav(buffer, startSec, endSec) {
  const sr = buffer.sampleRate;
  const s0 = Math.max(0, Math.floor(Math.max(0, startSec) * sr));
  const s1 = Math.min(buffer.length, Math.floor(Math.min(buffer.duration, endSec) * sr));
  const len = Math.max(1, s1 - s0);
  const chs = Math.min(2, buffer.numberOfChannels || 1);
  const out = new ArrayBuffer(44 + len * 2);
  const dv = new DataView(out);
  writeAscii(dv, 0, 'RIFF'); dv.setUint32(4, 36 + len * 2, true); writeAscii(dv, 8, 'WAVE');
  writeAscii(dv, 12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  writeAscii(dv, 36, 'data'); dv.setUint32(40, len * 2, true);
  const chans = [];
  for (let c = 0; c < chs; c++) {
    const n = buffer.numberOfChannels || 1;
    chans.push(buffer.getChannelData(Math.min(c, n - 1)));
  }
  let off = 44;
  for (let i = s0; i < s1; i++) {
    let v = 0;
    for (let c = 0; c < chans.length; c++) v += chans[c][i] || 0;
    v /= chans.length;
    v = Math.max(-1, Math.min(1, v));
    dv.setInt16(off, v < 0 ? v * 0x8000 : v * 0x7FFF, true);
    off += 2;
  }
  return new Blob([out], { type: 'audio/wav' });
}

async function trimAudioBlob(blob, startSec, endSec) {
  const buf = await blobToAudioBuffer(blob);
  const dur = buf.duration;
  const a = Math.max(0, Math.min(Number(startSec) || 0, dur));
  const b = Math.max(0, Math.min(Number(endSec) || dur, dur));
  const st = Math.min(a, b);
  const en = Math.max(a, b);
  if (en - st < 0.2) throw new Error('裁剪后的片段太短（至少保留 0.2 秒）');
  if (en - st > dur - 0.05) {
    /* 几乎没裁：仍重新编码成 wav 没必要，直接返回原录音 */
    if (st <= 0.02 && en >= dur - 0.02) return { blob, duration: dur, changed: false };
  }
  const outBlob = audioBufferToWav(buf, st, en);
  return { blob: outBlob, duration: en - st, changed: true };
}

/* 裁剪后把新录音重新挂到本次练习（不走自动转写，不覆盖用户已经改过的文字） */
async function uploadTrimmedRecording(p) {
  if (!API.on || !p || !p.audioBlob || !p.topic) return;
  p.uploadSeq = (p.uploadSeq || 0) + 1;
  const seq = p.uploadSeq;
  try {
    const fd = new FormData();
    fd.append('question_id', answerKey(p.topic.id, p.qi));
    fd.append('audio', p.audioBlob, 'take.' + audioExt(p.audioBlob));
    const r = await apiSend('POST', '/api/practice', fd, true);
    if (practiceState !== p || (p.uploadSeq || 0) !== seq) return;
    p.recordingId = r.recording_id || p.recordingId || null;
    if (r.speech) p.speech = r.speech;
    p.uploaded = true;
  } catch (e) { /* 上传失败也不影响本地裁剪后的复盘 */ }
}

/* 上传录音 → 服务端转写 */
async function runAsr(p) {
  const hint = document.getElementById('asrHint');
  if (hint) hint.textContent = '正在上传录音并识别…';
  const taBefore = document.getElementById('saidText') ? document.getElementById('saidText').value.trim() : '';
  const seq = p.uploadSeq || 0;
  const fd = new FormData();
  fd.append('question_id', answerKey(p.topic.id, p.qi));
  fd.append('audio', p.audioBlob, 'take.' + audioExt(p.audioBlob));
  try {
    const r = await apiSend('POST', '/api/practice', fd, true);
    /* 上传期间用户裁剪 / 重录了：这次识别结果作废，避免串到新录音上 */
    if ((p.uploadSeq || 0) !== seq) return;
    p.uploaded = true;
    if (practiceState !== p) return;
    p.recordingId = r.recording_id || null;
    p.transcript = r.transcript || '';
    p.speech = r.speech || p.speech || null;
    const ta = document.getElementById('saidText');
    /* 识别期间用户已经手动打字的话，不覆盖他的输入 */
    if (ta && p.transcript && (!ta.value.trim() || ta.value.trim() === taBefore)) ta.value = p.transcript;
    if (hint) {
      const sp = r.speech;
      const extra = sp ? ` · 语速 ${sp.wpm} 词/分 · 停顿 ${sp.pauses} 次 · ${sp.seconds}s` : '';
      hint.textContent = p.transcript
        ? '✓ 已自动转写' + extra + '，改掉个别错词就能复盘'
        : (r.asr && r.asr.enabled ? '转写失败，请手动补充：' + ((r.asr && r.asr.error) || '') : '录音已存档；未开启语音转写，请手动输入');
    }
    if (practiceState === p && p.stage === 'collect') saveDraftNow(p);
  } catch (e) {
    if ((p.uploadSeq || 0) !== seq) return;
    p.uploaded = true;
    if (practiceState === p && hint) hint.textContent = '录音上传失败，请手动输入';
  }
}

/* ---------------- 复盘分析 ---------------- */
/* 与后端 scoring.find_fillers 保持一致：实义动词 like 不算填充词 */
function findFillers(t) {
  const hits = t.match(/\b(um+|uh+|er+|ah+|you know|i mean|sort of|kind of|basically|actually)\b/gi) || [];
  const re = /\blike\b/gi;
  let m;
  while ((m = re.exec(t))) {
    const before = t.slice(0, m.index).replace(/\s+$/, '');
    const after = t.slice(m.index + m[0].length).replace(/^\s+/, '');
    if ((before.endsWith(',') && after.startsWith(',')) || after.startsWith(',') ||
        (before.endsWith(',') && /^[.!?]/.test(after))) hits.push('like');
  }
  return hits;
}

/* ---------------- 考官追问（v3.7）：大模型 / 服务端离线模板 + 本地离线兜底 + 打字机动画 ---------------- */
const FU_STOP = new Set('this that these those there their them then than they with from your yours about would could should really because which while where when what have has had been being were was are is am will just very much many some more most also like people think thing things good well make makes made take takes took time times know want need such only even still into over after before every always usually often sometimes never here other another first last year years day days going gets got can cannot dont im its you yourself myself'.split(' '));
function localFollowup(p, asked) {
  const text = String((p && (p.finalText || p.transcript)) || '');
  const words = (text.toLowerCase().match(/[a-z][a-z'’-]{3,}/g) || []).map(w => w.replace(/^['’-]+|['’-]+$/g, '')).filter(w => w.length >= 4 && !FU_STOP.has(w));
  const freq = {};
  words.forEach(w => { const b = w.length > 6 && w.endsWith('ing') ? w.slice(0, -3) : (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w); if (b.length >= 4 && !FU_STOP.has(b)) freq[b] = (freq[b] || 0) + 1; });
  const kws = Object.keys(freq).sort((a, b) => (freq[b] * 2 + Math.min(b.length, 10)) - (freq[a] * 2 + Math.min(a.length, 10)));
  const kwsUse = kws.slice(0, 3).length ? kws.slice(0, 3) : ['that'];
  const part = p && p.p2 ? 2 : (p && p.part === 3 ? 3 : (p && p.part === 1 ? 1 : (state.view === 'part3' ? 3 : 1)));
  const tpl = part === 2 ? [
    ['You talked about {kw}. Why was that experience so memorable for you?', '你讲到了 {kw}。为什么那段经历让你印象这么深？', '抓一个细节：当时的画面 / 一句话 / 一种感受。'],
    ['What would you do differently if you could experience {kw} again?', '如果能重新经历一次 {kw}，你会有什么不同的做法？', '用 If I could…, I would… 的虚拟语气。'],
    ['How did {kw} affect the people who were with you?', '当时的 {kw} 对和你在一起的人有什么影响？', '把镜头分一点给别人，答案会更立体。'],
  ] : part === 3 ? [
    ['Why do you think {kw} has become more common in recent years?', '你觉得为什么近年来 {kw} 越来越常见？', '用「观点 → 原因 → 例子 → 让步」四步展开。'],
    ['How might {kw} change in the future?', '未来 {kw} 可能会发生什么变化？', '用 I think it will… 预测，并补一句原因。'],
    ['What are the advantages and disadvantages of {kw}?', '{kw} 有什么优点和缺点？', '用 On the one hand… On the other hand… 做平衡。'],
    ['Should schools or governments pay more attention to {kw}? Why?', '学校或政府应该更重视 {kw} 吗？为什么？', '给出一个具体建议（for example, schools could…）。'],
  ] : [
    ['You mentioned {kw}. Could you tell me a bit more about it?', '你提到了 {kw}，能再多说一点吗？', '用 2–3 句补一个具体细节：什么时候、和谁。'],
    ['Why is {kw} important to you?', '为什么 {kw} 对你很重要？', '先给直接原因，再补一个小例子。'],
    ['How often do you do or experience {kw}? Has it changed since you were younger?', '你多久会有一次 {kw} 相关的经历？和小时候相比有变化吗？', '用 usually / these days 对比过去，注意时态。'],
    ['Is {kw} something you would recommend to a friend? Why or why not?', '你会把 {kw} 推荐给朋友吗？为什么？', '先表态，再给理由和一个让步。'],
  ];
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const askedSet = new Set((asked || []).map(norm));
  for (const kw of kwsUse) {
    for (const [en, zh, tip] of tpl) {
      const q = en.replace(/\{kw\}/g, kw);
      if (!askedSet.has(norm(q))) return { question_en: q, question_zh: zh.replace(/\{kw\}/g, kw), tip, engine: 'rule', part, keyword: kw, source: 'local' };
    }
  }
  /* 关键词模板都问过后，用通用追问池继续换角度；每次都避开已经问过的，保证连点不重复（v3.29） */
  const genericPool = [
    ['Can you give me a specific example about that?', '能结合你自己的经历，再具体说说吗？', '给一个真实的小例子，比泛泛而谈更加分。'],
    ["What would you add if you had one more minute to answer?", '如果再多给你一分钟，你会补充什么？', '补一个细节或一句让步，让回答更完整。'],
    ['How has your answer changed compared with a few years ago?', '和几年前相比，你的看法或做法有什么变化？', '用 used to… / these days… 做对比。'],
    ["Is there another side to this that you haven't mentioned?", '还有没有你没提到的另一面？', '用 That said… / On the other hand… 做让步。'],
    ['What made you choose to talk about that point?', '你为什么选择讲这一点？', '给一个具体原因，再用一句话收束。'],
    ['If you had to explain it to a child, how would you put it?', '如果讲给一个小朋友听，你会怎么说？', '用简单词和具体画面把意思说清楚。'],
  ];
  for (const [en, zh, tip] of genericPool) {
    if (!askedSet.has(norm(en))) return { question_en: en, question_zh: zh, tip, engine: 'rule', part, keyword: kwsUse[0], source: 'local' };
  }
  const g = genericPool[(asked || []).length % genericPool.length];
  let en2 = "Let's go deeper: " + g[0];
  let round = 1;
  while (askedSet.has(norm(en2))) { round++; en2 = `Let's go deeper (${round}): ` + g[0]; }
  return { question_en: en2, question_zh: g[1], tip: g[2], engine: 'rule', part, keyword: kwsUse[0], source: 'local' };
}
function renderFollowupBox(p, animate) {
  const box = document.getElementById('followupBox');
  const speakBtn = document.getElementById('followupSpeakBtn');
  if (!box) return;
  const list = (p && Array.isArray(p.followups)) ? p.followups : [];
  if (speakBtn) speakBtn.disabled = !list.length;
  if (!list.length) {
    box.innerHTML = '<div class="followup-empty">点「让考官追问」，考官会顺着你刚才的回答追问一个问题（Part 3 风格）；可以连点几个，练临场反应。</div>';
    return;
  }
  const f = list[list.length - 1];
  const srcTag = f.engine === 'llm' ? 'AI 考官' : '离线考官模板';
  box.innerHTML = `<div class="followup-card">
    <div class="followup-meta">${list.length > 1 ? '第 ' + list.length + ' 个追问' : '考官追问'} · ${esc(srcTag)}${f.keyword ? ' · 关键词：' + esc(f.keyword) : ''}</div>
    <div class="followup-en" id="followupEn"></div>
    <div class="followup-zh">${esc(f.question_zh || '')}</div>
    ${f.tip ? `<div class="followup-tip">💡 ${esc(f.tip)}</div>` : ''}
    ${f.fallback_reason ? `<div class="hint-line">${esc(f.fallback_reason)}</div>` : ''}
  </div>`;
  const enEl = document.getElementById('followupEn');
  const full = String(f.question_en || '');
  if (!enEl) return;
  if (!animate) { enEl.textContent = full; return; }
  let i = 0;
  enEl.textContent = '';
  enEl.classList.add('typing');
  const timer = setInterval(() => {
    if (!enEl.isConnected || practiceState !== p) { clearInterval(timer); return; }
    i = Math.min(full.length, i + Math.max(1, Math.ceil(full.length / 36)));
    enEl.textContent = full.slice(0, i);
    if (i >= full.length) { clearInterval(timer); enEl.classList.remove('typing'); }
  }, 30);
}
async function askFollowup(p) {
  const text = String((p && (p.finalText || p.transcript)) || '').trim();
  if (!text) { toast('先写 / 说一点内容再让考官追问'); return; }
  const btn = document.getElementById('followupBtn');
  if (btn) { btn.disabled = true; btn.textContent = '考官思考中…'; }
  const asked = (p.followups || []).map(f => f.question_en);
  let f = null;
  try {
    if (API.on) f = await apiSend('POST', '/api/followup', { question_id: answerKey(p.topic.id, p.qi), transcript: text, asked });
    else f = localFollowup(p, asked);
  } catch (e) {
    f = localFollowup(p, asked);
    f.fallback_reason = '后端未响应，已用本机离线追问模板';
  }
  if (practiceState !== p) return;
  p.followups = Array.isArray(p.followups) ? p.followups : [];
  p.followups.push(f);
  renderFollowupBox(p, true);
  const b2 = document.getElementById('followupBtn');
  if (b2) { b2.disabled = false; b2.textContent = '🎤 换一个追问'; }
  /* v3.14：把考官追问补存进本次复盘，之后在历史复盘详情里也能回看；v3.29 离线本机报告同步更新缓存 */
  if (p.report && String(p.report.id || '').startsWith('local-')) {
    p.report.followups = p.followups.slice();
    try { saveOfflineReport(p); } catch (e) {}
  } else if (API.on && p.report && p.report.id) {
    apiSend('PUT', '/api/reports/' + p.report.id + '/followups', { followups: p.followups }).catch(() => {});
  }
}

function analyze(text, sample, speech) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  const words = (t.match(/[A-Za-z][A-Za-z'’-]*/g) || []);
  const n = words.length;
  const sents = t.split(/(?<=[.!?])\s+/).filter(s => s.trim().length > 2);
  const avgLen = sents.length ? Math.round(n / sents.length) : n;

  const fillersList = findFillers(t);
  const connectors = (t.match(/\b(however|although|though|because|so that|that said|as far as|on balance|to a large extent|for example|for instance|in other words|the main reason|what's more|meanwhile|whereas)\b/gi) || []);
  const uniq = new Set(words.map(w => w.toLowerCase())).size;
  const longWords = words.filter(w => w.length >= 8).length;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const fluency = clamp(5.6 + Math.min(n, 160) / 160 * 1.2 - (fillersList.length / Math.max(n, 1)) * 18, 4.5, 8.5)
    - (n > 0 && n < 25 ? 0.6 : 0);
  const vocab = clamp(5.8 + (uniq / Math.max(n, 1)) * 2.2 + Math.min(longWords / Math.max(n, 1), .2) * 5, 4.5, 8.8);
  const grammar = clamp(5.9 + Math.min(connectors.length, 5) * .22 + (avgLen >= 8 && avgLen <= 22 ? .35 : -.15), 4.5, 8.6);
  const structure = clamp(5.7 + Math.min(connectors.length, 4) * .3 + (n >= 40 && n <= 190 ? .45 : 0) + (/\b(i'd say|as far as i'm concerned|the main reason|on balance|so yeah|all in all)\b/i.test(t) ? .35 : 0), 4.5, 8.8);

  const dims = [
    { name: '流利度 Fluency', score: +fluency.toFixed(1) },
    { name: '词汇 Lexical', score: +vocab.toFixed(1) },
    { name: '语法 Grammar', score: +grammar.toFixed(1) },
    { name: '结构 Structure', score: +structure.toFixed(1) }
  ];
  const total = dims.reduce((a, d) => a + d.score, 0) / dims.length;

  const good = [];
  if (n >= 40) good.push(`长度合适：${n} 词，已经能撑满作答时间，不会出现冷场。`);
  if (connectors.length >= 2) good.push(`用了 ${connectors.length} 处逻辑连接（however / because / that said 等），答案有推进感。`);
  if (avgLen >= 8) good.push(`平均句长 ${avgLen} 词，句子不是“主谓宾”一刀切，有复合句意识。`);
  if (uniq / Math.max(n, 1) > .55) good.push('用词重复率低，同一个意思换着说法，听起来不背稿。');
  if (!good.length) good.push('愿意开口就是进步，先把答案写完整，再去抠细节。');

  const bad = [];
  if (fillersList.length) bad.push(`出现了 ${fillersList.length} 处填充词（um / like / you know），下一轮试着用半秒停顿代替。`);
  if (connectors.length < 2) bad.push('缺少显性逻辑词，建议至少补一个原因（the main reason is that…）和一个转折（that said…）。');
  if (n < 40) bad.push(`只有 ${n} 词，回答偏短。补一个具体细节：时间、地点、数字，比形容词有用。`);
  if (n > 200) bad.push(`写了 ${n} 词，考场上说不完；删掉重复解释，留一个最强的例子即可。`);
  if (!bad.length) bad.push('细节还可以更具体：把 “a lot of food” 换成 “a bowl of noodles with chili oil”。');

  /* v3.28 纯离线复盘增强：补齐逐句诊断 / 高分替换 / 逻辑优化 / 发音预估（规则与 server/scoring.py 对齐） */
  const extras = (typeof offlineReviewExtras === 'function')
    ? offlineReviewExtras(t, speech || null, 'standard')
    : { issues: [], issue_count: 0, upgrades: [], logic_tips: [], pronunciation: null };
  return Object.assign({
    total, words: n, sentences: sents.length, avgLen,
    fillers: fillersList.length, dims, good: good.slice(0, 3), bad: bad.slice(0, 3),
    text: `【复盘】${total.toFixed(1)}/9 ｜ ${n} 词 · ${sents.length} 句\n` +
      dims.map(d => `${d.name}: ${d.score}`).join('  ') + '\n\n改进：\n- ' + bad.join('\n- ')
  }, extras);
}

/* ---------------- 导出 ---------------- */
function exportText() {
  const { list, st, kind } = currentData();
  const t = list[st.topic];
  if (!t) { toast('当前没有可导出的话题'); return; }
  let out = '';
  if (kind === 'p2') {
    const mine = answerPlainText(getAnswer(t.id, 0));
    out = `${t.name}${t.en ? ' · ' + t.en : ''}\n${t.cue}\n\nYou should say:\n- ` +
      (t.bullets || []).join('\n- ') + `\n\n参考范文：\n${String(t.a || '').trim()}\n`;
    if (mine) out += `\n我的答案：\n${mine}\n`;
  } else {
    out = `${t.name}${t.en ? ' · ' + t.en : ''}\n\n` + t.qs.map((q, i) => {
      const mine = answerPlainText(getAnswer(t.id, i));
      return `${i + 1}. ${q.zh}\n   ${q.en}\n   参考范文：${String(q.a || '').trim()}\n` +
        (mine ? `   我的答案：${mine.replace(/\n/g, '\n   ')}\n` : '');
    }).join('\n');
  }
  const blob = new Blob([out], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `题目文本-${(t.name || 'topic')}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast('已导出当前话题（含我的答案）');
}

/* 导出全部答案：优先走服务端，拿不到就用浏览器里存的 */
async function exportAllAnswers() {
  let text = '';
  if (API.on) {
    try {
      const r = await fetch('/api/export/answers', { headers: apiHeaders(), cache: 'no-store' });
      if (r.ok) text = await r.text();
    } catch (e) {}
  }
  if (!text) {
    const keys = Object.keys(store.answers || {});
    if (!keys.length) { toast('还没有保存任何答案'); return; }
    text = keys.map(k => `### ${k}\n${stripTags(store.answers[k])}\n`).join('\n');
  }
  if (!/答案|###/.test(text)) { toast('还没有保存任何答案'); }
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `我的口语答案-${ME ? ME.name + '-' : ''}${localDateKey()}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast('已导出全部答案');
}

/* ---------------- 模型与密钥面板 ---------------- */
const AIState = { providers: [], current: null };

async function loadAI() {
  try {
    const d = await apiGet('/api/ai');
    AIState.providers = d.providers || [];
    AIState.current = d.current || null;
    API.llm = !!(d.current && d.current.ready);
    paintAIDot();
    return d;
  } catch (e) {
    return null;
  }
}

function paintAIDot() {
  const dot = document.getElementById('aiDot');
  if (!dot) return;
  const c = AIState.current;
  const on = !!(c && c.ready);
  dot.classList.toggle('on', on);
  dot.title = c ? (on ? `已接入 ${c.provider_label} · ${c.model}` : '还没有填写密钥') : '';
}

async function openAI() {
  if (!API.on) { toast('后端没连上，先启动服务再设置模型'); return; }
  if (!AIState.providers.length) await loadAI();
  if (!AIState.current) { toast('拿不到后端配置'); return; }
  renderAI();
  document.getElementById('aiOverlay').classList.add('show');
}

function closeAI() {
  document.getElementById('aiOverlay').classList.remove('show');
}

function renderAI() {
  const c = AIState.current;
  const box = document.getElementById('aiModal');
  const opts = AIState.providers.map(p =>
    `<option value="${p.id}" ${p.id === c.provider ? 'selected' : ''}>${p.label}${p.note ? ' · ' + p.note : ''}</option>`
  ).join('');

  box.innerHTML = `
    <div class="modal-head">
      <span class="modal-title">模型与密钥<span class="ai-badge-cur">${c.ready ? '已接入 ' + c.provider_label : '未接入'}</span></span>
      <button class="modal-close" id="aiClose" type="button" aria-label="关闭">×</button>
    </div>
    <div class="ai-body">
      <p class="ai-lead">这里的模型和 Key 只属于<b>${esc(ME ? ME.name : '当前用户')}</b>，换个人就是另一份，互不影响。保存后立刻生效，不用改文件、不用重启。密钥只存在本机数据库，页面只显示掩码。</p>
      ${c.has_key ? '' : '<p class="ai-lead" style="color:#8C6A3F">你还没有填 Key：现在复盘走本地规则打分，填上你自己的 Key 就会换成 AI 点评。</p>'}

      <div class="ai-field">
        <label>模型服务商</label>
        <select id="aiProvider" aria-label="模型服务商">${opts}</select>
      </div>

      <div class="ai-field">
        <label>API Key ${c.has_key ? `<span class="hint" style="display:inline">（已保存 ${c.key_hint}，留空表示不修改）</span>` : ''}</label>
        <div class="ai-key-row">
          <input id="aiKey" type="password" autocomplete="off" placeholder="${c.has_key ? '不填则保留原来的密钥' : 'sk-...'}" aria-label="API Key（只保存在本机，留空表示不修改）">
          <button class="ai-btn" id="aiKeyToggle" type="button">显示</button>
          <button class="ai-btn" id="aiClearKey" type="button">清空</button>
        </div>
      </div>

      <div class="ai-grid2">
        <div class="ai-field">
          <label>Base URL</label>
          <input id="aiBase" value="${c.base_url || ''}" placeholder="https://api.deepseek.com/v1" aria-label="API Base URL">
        </div>
        <div class="ai-field">
          <label>模型名</label>
          <input id="aiModel" value="${c.model || ''}" placeholder="deepseek-chat" list="aiModelList" aria-label="模型名">
          <datalist id="aiModelList">${(c.model_options || []).map(m => `<option value="${m}">`).join('')}</datalist>
        </div>
      </div>

      <div class="ai-sep"></div>

      <div class="ai-sec-title">
        <span>语音转写（可选）</span>
      </div>
      <div class="ai-field">
        <label>转写方式</label>
        <select id="aiAsrMode" aria-label="语音转写方式">
          <option value="off" ${c.asr_mode === 'off' ? 'selected' : ''}>关闭（说完自己打字）</option>
          <option value="local" ${c.asr_mode === 'local' ? 'selected' : ''}>本地离线 · 免费、不要 Key、录音不出本机</option>
          <option value="cloud" ${c.asr_mode === 'cloud' ? 'selected' : ''}>云端 API（OpenAI 兼容）</option>
        </select>
        <div class="hint">本地模式在你 CPU 上跑，不要 Key、录音不出本机，还顺带算出语速和停顿。${c.asr_local_installed ? '已检测到本地模型（data/models/base.en），可直接使用。' : '当前未检测到本地模型（data/models/base.en，约 145MB），本地转写暂不可用；请从发布包获取或放入模型文件。'}</div>
      </div>
      <div id="aiAsrCloud">
        <div class="ai-grid2">
          <div class="ai-field">
            <label>转写接口 Base URL</label>
            <input id="aiAsrBase" value="${c.asr_base_url || ''}" placeholder="留空则用上面的 Base URL" aria-label="转写接口 Base URL">
          </div>
          <div class="ai-field">
            <label>转写模型</label>
            <input id="aiAsrModel" value="${c.asr_model || 'whisper-1'}" aria-label="转写模型名">
          </div>
        </div>
        <div class="ai-field">
          <label>转写 Key ${c.asr_has_key ? '（已保存，留空表示不修改）' : ''}</label>
          <input id="aiAsrKey" type="password" autocomplete="off" placeholder="留空则复用上面的 API Key" aria-label="转写 Key（留空则复用上面的 API Key）">
          <div class="hint">DeepSeek / 豆包 / 通义 都没有 OpenAI 兼容的转写接口。要云端就用：硅基流动 <b>https://api.siliconflow.cn/v1</b> + <b>FunAudioLLM/SenseVoiceSmall</b>，或 Groq <b>https://api.groq.com/openai/v1</b> + <b>whisper-large-v3</b>。</div>
        </div>
      </div>

      <div class="ai-foot">
        <button class="ai-btn primary" id="aiSave" type="button">保存</button>
        <button class="ai-btn" id="aiTest" type="button">测试连接</button>
        <span class="ai-status" id="aiStatus"></span>
      </div>
    </div>`;

  const $ai = id => document.getElementById(id);
  $ai('aiClose').onclick = closeAI;

  $ai('aiProvider').onchange = (e) => {
    const p = AIState.providers.find(x => x.id === e.target.value);
    if (!p) return;
    $ai('aiBase').value = p.base_url || '';
    $ai('aiModel').value = p.model || '';
    setAIStatus(p.note || '', '');
  };

  const syncAsrCloud = () => {
    const c2 = document.getElementById('aiAsrCloud');
    if (c2) c2.style.display = $ai('aiAsrMode').value === 'cloud' ? '' : 'none';
  };
  $ai('aiAsrMode').onchange = syncAsrCloud;
  syncAsrCloud();

  $ai('aiKeyToggle').onclick = () => {
    const inp = $ai('aiKey');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    $ai('aiKeyToggle').textContent = show ? '隐藏' : '显示';
  };

  $ai('aiClearKey').onclick = async () => {
    try {
      const d = await apiSend('DELETE', '/api/ai/key');
      AIState.current = d.current;
      API.llm = !!d.current.ready;
      paintAIDot();
      setSync(API.llm ? '✓ 后端已连接 · AI 复盘在线' : '✓ 后端已连接 · 复盘走本地规则', 'ok');
      renderAI();
      setAIStatus('密钥已清空', 'ok');
    } catch (e) {
      setAIStatus('清空失败：' + e.message, 'err');
    }
  };

  $ai('aiSave').onclick = async () => {
    const mode = $ai('aiAsrMode').value;
    const body = {
      provider: $ai('aiProvider').value,
      base_url: $ai('aiBase').value.trim(),
      model: $ai('aiModel').value.trim(),
      asr: {
        enabled: mode === 'cloud',
        local: mode === 'local',
        base_url: $ai('aiAsrBase').value.trim(),
        model: $ai('aiAsrModel').value.trim()
      }
    };
    const key = $ai('aiKey').value.trim();
    if (key) body.api_key = key;
    const asrKey = $ai('aiAsrKey').value.trim();
    if (asrKey) body.asr.api_key = asrKey;

    /* 保存前先做基本校验，避免把明显填错的地址/模型名存进去 */
    if (!/^https?:\/\/\S+/i.test(body.base_url)) {
      setAIStatus('Base URL 需要以 http:// 或 https:// 开头', 'err');
      $ai('aiBase').focus();
      return;
    }
    if (!body.model) {
      setAIStatus('请填写模型名（豆包方舟填接入点 ID，形如 ep-xxxx）', 'err');
      $ai('aiModel').focus();
      return;
    }
    if (mode === 'cloud') {
      if (body.asr.base_url && !/^https?:\/\/\S+/i.test(body.asr.base_url)) {
        setAIStatus('转写接口 Base URL 需要以 http:// 或 https:// 开头', 'err');
        $ai('aiAsrBase').focus();
        return;
      }
      if (!body.asr.model) {
        setAIStatus('请填写转写模型名（如 whisper-1 / SenseVoiceSmall）', 'err');
        $ai('aiAsrModel').focus();
        return;
      }
    }

    setAIStatus('保存中…', '');
    try {
      const d = await apiSend('PUT', '/api/ai', body);
      AIState.current = d.current;
      API.llm = !!d.current.ready;
      API.asr = !!d.current.asr_ready;
      paintAIDot();
      setSync(API.llm ? '✓ 后端已连接 · AI 复盘在线' : '✓ 后端已连接 · 复盘走本地规则', 'ok');
      renderAI();
      const asrMode = AIState.current.asr_mode;
      const asrTxt = asrMode === 'local' ? '，转写走本地（首次识别会下载模型）'
        : asrMode === 'cloud' ? '，转写走云端' : '';
      setAIStatus((API.llm ? '已保存，复盘会走 ' + AIState.current.provider_label : '已保存，但还缺密钥') + asrTxt, 'ok');
    } catch (e) {
      setAIStatus('保存失败：' + e.message, 'err');
    }
  };

  $ai('aiTest').onclick = async () => {
    setAIStatus('正在请求模型…', '');
    try {
      const d = await apiSend('POST', '/api/ai/test', {});
      if (d.ok) setAIStatus(`连通 ✓ ${d.model} · ${d.ms}ms · 回复「${d.reply}」`, 'ok');
      else setAIStatus('失败：' + (d.error || '未知错误'), 'err');
    } catch (e) {
      setAIStatus('请求失败：' + e.message, 'err');
    }
  };
}

function setAIStatus(text, tone) {
  const n = document.getElementById('aiStatus');
  if (!n) return;
  n.textContent = text || '';
  n.className = 'ai-status' + (tone ? ' ' + tone : '');
}

document.addEventListener('click', (e) => {
  if (e.target.closest('#aiOpen')) openAI();
  if (e.target.id === 'aiOverlay') closeAI();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.getElementById('aiOverlay')?.classList.contains('show')) closeAI();
});

/* ---------------- 我的设置 / 我的题库 ---------------- */
const PROF = { exam_date: '', target_band: 6.5, daily_goal: 5, theme: 'warm', nav_names: {}, voice: { lang: 'en-US', rate: 0.92, name: '' }, scoring_strict: 'standard', auto_play: false, review_mode: 'full', topic_marks: { weak: [], new: [], keep: [] } };
/* 每日任务可选题数：默认 5 题，其它随时可选（首页今日条和设置面板都从这儿取） */
const GOAL_OPTIONS = [1, 2, 3, 5, 8, 10, 15, 20];
const BANK = [];

/* 4 套配色主题：只换颜色，不换布局；存在 profile.theme 里，跟人走 */
const THEME_LIST = [
  { id: 'warm',   name: '暖阳米', desc: '温和纸感 · 默认', c1: '#F6F2E5', c2: '#6F8660', c3: '#B4795C' },
  { id: 'forest', name: '青竹林', desc: '清透草木绿',     c1: '#EEF3E6', c2: '#4F7A55', c3: '#A2774D' },
  { id: 'ocean',  name: '海盐蓝', desc: '安静雾蓝',       c1: '#EDF2F5', c2: '#4E7C94', c3: '#B07762' },
  { id: 'dusk',   name: '暮霞紫', desc: '柔和暮色',       c1: '#F5EFF2', c2: '#8A6B8E', c3: '#B57A5B' }
];
function applyTheme() {
  const ok = THEME_LIST.some(t => t.id === PROF.theme);
  document.documentElement.dataset.theme = ok ? PROF.theme : 'warm';
}

async function loadProfile() {
  if (!API.on) {
    try {
      const local = localStorage.getItem(profileKey());
      if (local) Object.assign(PROF, JSON.parse(local));
    } catch (e) { /* 忽略损坏的缓存 */ }
    PROF.topic_marks = normMarks(PROF.topic_marks);
    applyTheme();
    return;
  }
  try {
    const d = await apiGet('/api/profile');
    Object.assign(PROF, d.profile || {});
    PROF.topic_marks = normMarks(PROF.topic_marks);
    localStorage.setItem(profileKey(), JSON.stringify(PROF));
  } catch (e) { /* 忽略，用默认值 */ }
  applyTheme();
}

async function loadBank() {
  if (!API.on) return;
  try {
    const d = await apiGet('/api/topics/export?scope=mine');
    mergeBankTopics(d.topics || []);
    paintBankDot();
  } catch (e) { /* 忽略 */ }
}

function mergeBankTopics(list) {
  list.forEach(t => {
    const part = Number(t.part);
    const arr = part === 1 ? PART1 : part === 2 ? PART2 : PART3;
    if (!arr || arr.some(x => x.id === t._id)) return;
    const topic = { id: t._id, name: t.name, en: t.en || '', part, custom: true, cat: t.cat || '我的题库', cat_en: t.cat_en || 'My Topics' };
    if (part === 2) {
      topic.cue = t.cue || t.name;
      topic.bullets = t.bullets || [];
      topic.a = t.sample || '';
      topic.qs = [{ zh: topic.cue, en: 'You should say: ' + topic.bullets.join(' / '), a: topic.a }];
    } else {
      topic.qs = (t.questions || []).map(q => ({ zh: q.zh, en: q.en || '', a: q.sample || '' }));
    }
    arr.push(topic);
    BANK.push(topic);
  });
}

function paintBankDot() {
  const dot = document.getElementById('bankDot');
  if (dot) dot.classList.toggle('on', BANK.length > 0);
}

/* 自建主题 id 形如 u{uid}c{part}-{序号}；兼容旧格式 c{part}-xx */
function customPartOf(id) {
  const m = /^u\d+c([123])-/.exec(String(id || '')) || /^c([123])-/.exec(String(id || ''));
  return m ? Number(m[1]) : 1;
}

function openSettings(focusNav) {
  renderSettings();
  document.getElementById('setOverlay').classList.add('show');
  if (typeof focusNav === 'string') {
    const inp = document.querySelector(`#setModal [data-nav="${focusNav}"]`);
    if (inp) setTimeout(() => { try { inp.scrollIntoView({ block: 'center' }); inp.focus(); inp.select(); } catch (e) {} }, 30);
  }
}
function closeSettings() {
  document.getElementById('setOverlay').classList.remove('show');
  stopSpeak(true);        // 试听没播完就关掉设置：别继续念
  onVoicesChanged = () => {};
  applyTheme();   // 没点保存就关掉：把刚才点主题时的预览色退回去
}

function todayCount() {
  return todayStats().practiced;
}

function renderSettings() {
  const box = document.getElementById('setModal');
  const bands = [5, 5.5, 6, 6.5, 7, 7.5, 8];
  const goals = GOAL_OPTIONS;
  const customNames = (PROF.nav_names && typeof PROF.nav_names === 'object') ? PROF.nav_names : {};
  const vp = voicePref();
  box.innerHTML = `
    <div class="modal-head">
      <span class="modal-title">我的设置<span class="ai-badge-cur">${examBadgeText()}</span></span>
      <button class="modal-close" id="setClose" type="button" aria-label="关闭">×</button>
    </div>
    <div class="ai-body">
      <p class="ai-lead">这些只影响你自己的显示：称呼、考试倒计时、目标分数、每天想练几题。数据都在本机。</p>

      <div class="ai-grid2">
        <div class="ai-field">
          <label>我的称呼</label>
          <input id="setName" type="text" maxlength="20" value="${esc(ME ? ME.name : '')}" placeholder="比如 小魏" aria-label="我的称呼（最多 20 个字）">
        </div>
        <div class="ai-field">
          <label>考试日期</label>
          <input id="setExam" type="date" value="${PROF.exam_date || ''}" aria-label="考试日期">
        </div>
        <div class="ai-field">
          <label>目标分数</label>
          <select id="setBand" aria-label="目标分数">${bands.map(b => `<option value="${b}" ${Number(PROF.target_band) === b ? 'selected' : ''}>${b.toFixed(1)}</option>`).join('')}</select>
        </div>
        <div class="ai-field">
          <label>每天目标（题）</label>
          <select id="setGoal" aria-label="每天目标题数">${goals.map(g => `<option value="${g}" ${Number(PROF.daily_goal) === g ? 'selected' : ''}>${g} 题</option>`).join('')}</select>
        </div>
        <div class="ai-field">
          <label>复盘显示模式</label>
          <select id="setReviewMode" aria-label="复盘显示模式" title="完整评估报告包含逐句诊断、高分替换、逻辑优化、发音预估、考官追问等；轻练习快速点评只保留总分、四维与核心点评">
            <option value="full" ${(PROF.review_mode || 'full') === 'full' ? 'selected' : ''}>📋 完整评估报告</option>
            <option value="quick" ${PROF.review_mode === 'quick' ? 'selected' : ''}>⚡ 轻练习快速点评</option>
          </select>
        </div>
        <div class="ai-field">
          <label>打分严格度</label>
          <select id="setStrict" aria-label="打分严格度" title="只影响复盘评分：宽松整体 +0.4，严格整体 −0.4（本地规则）；大模型也会按对应口吻点评">
            <option value="lenient" ${PROF.scoring_strict === 'lenient' ? 'selected' : ''}>宽松 · 多鼓励（+0.4）</option>
            <option value="standard" ${(PROF.scoring_strict || 'standard') === 'standard' ? 'selected' : ''}>标准 · 贴近官方</option>
            <option value="strict" ${PROF.scoring_strict === 'strict' ? 'selected' : ''}>严格 · 专挑毛病（−0.4）</option>
          </select>
        </div>
        <div class="ai-field">
          <label>计时提示音</label>
          <label class="sound-toggle">
            <input type="checkbox" id="setSound" ${soundOn ? 'checked' : ''}>
            <span>开始作答、最后 5 秒和结束时响铃</span>
          </label>
        </div>
        <div class="ai-field">
          <label>自动朗读</label>
          <label class="sound-toggle">
            <input type="checkbox" id="setAutoPlay" ${PROF.auto_play ? 'checked' : ''}>
            <span>切换到新题目时自动朗读范文</span>
          </label>
        </div>
      </div>

      <div class="hint">改名只改显示名字，练习记录跟着人走；换人点左下角名字。打分严格度只影响复盘评分（宽松整体 +0.4 / 严格整体 −0.4，AI 复盘按对应口吻点评）；自动朗读会在换到下一道有范文的题时生效（部分浏览器需要先点过页面才允许出声）。</div>

      <div class="hint" style="margin-top:4px">今天已经练了 ${todayCount()} 题${PROF.daily_goal ? ' / 目标 ' + PROF.daily_goal + ' 题' : ''}${PROF.daily_goal && todayCount() >= PROF.daily_goal ? ' · 今日目标达成 ✓' : ''}（同一道题多次复盘只算 1 题）。</div>

      <div class="ai-sep"></div>
      <div class="ai-sec-title"><span>页面主题</span></div>
      <div class="theme-picks">
        ${THEME_LIST.map(t => `<label class="theme-pick">
          <input type="radio" name="themePick" value="${t.id}" ${(PROF.theme || 'warm') === t.id ? 'checked' : ''}>
          <span class="theme-swatch" style="background:linear-gradient(135deg,${t.c1} 0 48%,${t.c2} 48% 78%,${t.c3} 78%)"></span>
          <span class="theme-name">${t.name}<small>${t.desc}</small></span>
        </label>`).join('')}
      </div>
      <div class="hint" style="margin-top:6px">点一下就能预览整套配色，点「保存设置」后生效；换电脑恢复备份也会带上。</div>

      <div class="ai-sep"></div>
      <div class="ai-sec-title"><span>朗读音色（免费 · 浏览器自带语音，不花 token）</span><button class="ai-btn ghost" id="voiceTest" type="button" title="用当前选的口音和语速试听一句">▶ 试听</button></div>
      <div class="hint" style="margin:-2px 0 10px">听示范、朗读范文都走浏览器自带的语音合成：不联网、不消耗任何模型 token。选一个口音就会自动挑系统里最自然的英文声音；也可以直接指定某个系统音色。点「试听」马上听效果，点「保存设置」记住选择。</div>
      <div class="voice-accs" id="voiceAccs">
        ${VOICE_ACCS.map(a => `<label class="voice-chip">
          <input type="radio" name="voiceAcc" value="${a.id}" ${vp.lang === a.id ? 'checked' : ''}>
          <span><b>${a.name}</b><small>${a.hint}</small></span>
        </label>`).join('')}
      </div>
      <div class="ai-grid2" style="margin-top:10px">
        <div class="ai-field">
          <label>语速</label>
          <select id="setVoiceRate" aria-label="朗读语速">${(VOICE_RATES.some(r => Math.abs(r.v - vp.rate) < 0.03) ? VOICE_RATES : VOICE_RATES.concat([{ v: vp.rate, name: '当前 ' + vp.rate + '×' }])).map(r => `<option value="${r.v}" ${Math.abs(r.v - vp.rate) < 0.03 ? 'selected' : ''}>${r.name}</option>`).join('')}</select>
        </div>
        <div class="ai-field">
          <label>具体系统音色（可选）</label>
          <select id="setVoiceName" aria-label="具体系统音色（可选）"></select>
        </div>
      </div>
      <div class="hint" id="voiceHint" style="margin-top:6px"></div>

      <div class="ai-sep"></div>
      <div class="ai-sec-title"><span>导航名字（左边 5 个入口）</span><button class="ai-btn ghost" id="navReset" type="button" style="padding:2px 8px;font-size:10.5px">恢复默认</button></div>
      <div class="hint" style="margin:-2px 0 10px">可以给 5 个入口起自己顺口的名字，比如把「口语要点」改成「答题笔记」，最多 12 个字；留空就用默认名。只改显示，题库和记录都不变。</div>
      <div class="navname-grid">
        ${NAV.map(n => `<label class="navname-field">
          <span class="navname-orig"><em>${n.num}</em>${esc(n.title)}</span>
          <input data-nav="${n.id}" type="text" maxlength="12" value="${esc(customNames[n.id] || '')}" placeholder="${esc(n.title)}" autocomplete="off" aria-label="自定义导航名字：${esc(n.title)}">
        </label>`).join('')}
      </div>

      <div class="ai-sep"></div>
      <div class="ai-sec-title"><span>我的数据</span></div>
      <div class="ai-foot" style="margin-top:0">
        <button class="ai-btn" id="backupBtn" type="button">导出我的数据（JSON）</button>
        <button class="ai-btn" id="restoreBtn" type="button">从备份恢复</button>
        <input type="file" id="restoreFile" accept=".json" style="display:none" aria-label="选择备份 JSON 文件">
        <button class="ai-btn" id="clearPracticeBtn" type="button" style="color:#B4593F" title="清空答案、复盘、录音、收藏、表达本、模考记录，保留账号、设置与自建题库">清空我的练习记录</button>
      </div>
      <div class="hint">导出的是答案 + 历史复盘（含逐句诊断 / 发音预估 / 考官追问）+ 收藏 + 表达本 + <b>模考记录</b> + 设置，换电脑或重装后能恢复。录音文件不包含在内。「清空我的练习记录」会删除答案、历史复盘、录音、收藏、表达本和模考记录，<b>保留账号、设置与自建题库</b>，删了拿不回来（建议先导出备份或先点底部「导出我的数据」）。</div>

      <div class="ai-foot" style="margin-top:18px">
        <button class="ai-btn primary" id="setSave" type="button">保存设置</button>
        <button class="ai-btn" id="onboardBtn" type="button">新手引导</button>
        <button class="ai-btn" id="setShortcutsBtn" type="button" title="查看全局快捷键与练习按键">⌨️ 快捷键帮助</button>
        <span class="ai-status" id="setStatus"></span>
      </div>
    </div>`;

  const $s = id => document.getElementById(id);
  $s('setClose').onclick = closeSettings;
  $s('onboardBtn').onclick = () => { closeSettings(); openOnboarding(); };
  const scHelpBtn = $s('setShortcutsBtn');
  if (scHelpBtn) scHelpBtn.onclick = () => { closeSettings(); openShortcutHelp(); };
  $s('navReset').onclick = () => {
    /* v3.52：把 5 个导航名字输入框都填回默认名（保存时与默认名相同的不会写入 nav_names），并 toast 提醒要点保存 */
    const navInputs = Array.from(box.querySelectorAll('[data-nav]'));
    const hadCustom = navInputs.some(inp => {
      const v = (inp.value || '').replace(/\s+/g, ' ').trim();
      return !!v && v !== defaultNavTitle(inp.dataset.nav);
    });
    navInputs.forEach(inp => { inp.value = defaultNavTitle(inp.dataset.nav); });
    const msg = hadCustom ? '已恢复默认导航名字，点「保存设置」生效' : '当前已经是默认导航名字，点「保存设置」生效';
    status(msg, '');
    toast(msg);
  };
  box.querySelectorAll('input[name="themePick"]').forEach(r => {
    r.addEventListener('change', () => { if (r.checked) document.documentElement.dataset.theme = r.value; });
  });
  box.querySelectorAll('[data-nav]').forEach(inp => {
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); $s('setSave').click(); } });
  });

  /* 朗读音色：口音 chips + 语速 + 具体系统音色；试听用当前选择，保存后才写入 profile */
  const voicePick = { lang: vp.lang, rate: vp.rate, name: vp.name };
  const voiceNameSel = $s('setVoiceName');
  const voiceHint = $s('voiceHint');
  const renderVoicePicker = () => {
    const vs = englishVoices();
    const cur = vs.some(v => v.name === voicePick.name) ? voicePick.name : '';
    voicePick.name = cur;
    voiceNameSel.innerHTML = `<option value="">自动挑选最合适的${voicePick.lang === 'auto' ? '' : '（' + voicePick.lang + '）'}</option>` +
      vs.map(v => `<option value="${esc(v.name)}" ${v.name === cur ? 'selected' : ''}>${esc(voiceLabel(v))}</option>`).join('');
    const picked = matchVoice(voicePick);
    voiceHint.innerHTML = !('speechSynthesis' in window)
      ? '这个浏览器不支持朗读，建议用 Edge 或 Chrome 打开。'
      : (vs.length
        ? `系统里检测到 <b>${vs.length}</b> 个英文音色，现在会使用：<b>${esc(picked ? picked.name : '系统默认英文声音')}</b>${picked && picked.localService === false ? '（在线音色，需要联网）' : '（本机音色，离线也能读）'}`
        : '浏览器还没返回系统音色：点一下「试听」通常就会加载出来；如果一直没有，刷新页面或换 Edge / Chrome。');
  };
  renderVoicePicker();
  onVoicesChanged = () => { if (document.getElementById('setModal') && document.getElementById('setVoiceName')) renderVoicePicker(); };
  box.querySelectorAll('input[name="voiceAcc"]').forEach(r => {
    r.addEventListener('change', () => {
      if (!r.checked) return;
      voicePick.lang = r.value;
      if (voicePick.name) {
        const hit = englishVoices().find(v => v.name === voicePick.name);
        if (hit && voicePick.lang !== 'auto' && !String(hit.lang || '').replace('_', '-').toLowerCase().startsWith(voicePick.lang.toLowerCase())) voicePick.name = '';
      }
      renderVoicePicker();
    });
  });
  voiceNameSel.addEventListener('change', () => {
    voicePick.name = voiceNameSel.value || '';
    if (voicePick.name) {
      const hit = englishVoices().find(v => v.name === voicePick.name);
      if (hit) {
        const lang = String(hit.lang || '').replace('_', '-').toLowerCase();
        const acc = VOICE_ACCS.find(a => a.id.toLowerCase() === lang);
        if (acc) { voicePick.lang = acc.id; const rd = box.querySelector(`input[name="voiceAcc"][value="${acc.id}"]`); if (rd) rd.checked = true; }
      }
    }
    renderVoicePicker();
  });
  $s('setVoiceRate').addEventListener('change', () => { voicePick.rate = Number($s('setVoiceRate').value) || 0.92; });
  $s('voiceTest').onclick = () => {
    const acc = box.querySelector('input[name="voiceAcc"]:checked');
    if (acc) voicePick.lang = acc.value;
    voicePick.rate = Number($s('setVoiceRate').value) || 0.92;
    voicePick.name = voiceNameSel.value || '';
    speak(VOICE_TEST_TEXT, $s('voiceTest'), { pref: Object.assign({}, voicePick) });
  };

  const status = (t, tone) => {
    const n = $s('setStatus');
    n.textContent = t || '';
    n.className = 'ai-status' + (tone ? ' ' + tone : '');
  };

  $s('setSave').onclick = async () => {
    setSoundSetting($s('setSound').checked);
    const wantName = ($s('setName').value || '').trim();
    const navPatch = {};
    box.querySelectorAll('[data-nav]').forEach(inp => {
      const id = inp.dataset.nav;
      const v = (inp.value || '').replace(/\s+/g, ' ').trim().slice(0, 12);
      if (v && v !== defaultNavTitle(id)) navPatch[id] = v;
    });
    const pickedTheme = box.querySelector('input[name="themePick"]:checked');
    const pickedAcc = box.querySelector('input[name="voiceAcc"]:checked');
    const patch = {
      exam_date: $s('setExam').value,
      target_band: Number($s('setBand').value),
      daily_goal: Number($s('setGoal').value),
      nav_names: navPatch,
      theme: pickedTheme ? pickedTheme.value : (PROF.theme || 'warm'),
      scoring_strict: (document.getElementById('setStrict') && document.getElementById('setStrict').value) || PROF.scoring_strict || 'standard',
      auto_play: !!(document.getElementById('setAutoPlay') && document.getElementById('setAutoPlay').checked),
      review_mode: (document.getElementById('setReviewMode') && document.getElementById('setReviewMode').value) || PROF.review_mode || 'full',
      voice: {
        lang: pickedAcc ? pickedAcc.value : (voicePick.lang || 'en-US'),
        rate: Number($s('setVoiceRate').value) || 0.92,
        name: $s('setVoiceName').value || ''
      }
    };
    status('保存中…', '');
    try {
      if (API.on) {
        if (wantName && (!ME || wantName !== ME.name)) {
          const r = await apiSend('PATCH', '/api/users/' + (ME ? ME.id : UID), { name: wantName });
          ME = Object.assign({}, ME || {}, r.user || { name: wantName });
          paintUserChip();
        } else if (!wantName) {
          status('名字不能为空', 'err');
          return;
        }
        const d = await apiSend('PUT', '/api/profile', patch);
        Object.assign(PROF, d.profile || {});
      } else {
        Object.assign(PROF, patch);
      }
      localStorage.setItem(profileKey(), JSON.stringify(PROF));
      examDate = PROF.exam_date || '';
      localStorage.setItem(examKey(), examDate);
      applyTheme();
      render();
      renderSettings();
      status('已保存', 'ok');
    } catch (e) {
      status('保存失败：' + e.message, 'err');
    }
  };

  $s('backupBtn').onclick = async () => {
    try {
      const d = API.on ? await apiGet('/api/backup') : { answers: store.answers, profile: PROF };
      d.owner = ME ? ME.name : '';
      downloadJSON(d, `慢慢说-备份-${ME ? ME.name + '-' : ''}${localDateKey()}.json`);
      status('已导出备份（含历史复盘）', 'ok');
    } catch (e) { status('导出失败：' + e.message, 'err'); }
  };

  $s('restoreBtn').onclick = () => $s('restoreFile').click();
  $s('restoreFile').onchange = async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!API.on) { status('后端没连上，先启动服务', 'err'); return; }
      if (data.user && ME && data.user.id && data.user.id !== ME.id) {
        const okGo = window.confirm(`这份备份是「${data.user.name}」的，确定恢复到当前用户「${ME.name}」吗？两份记录会合在一起。`);
        if (!okGo) { ev.target.value = ''; return; }
      }
      const r = await apiSend('POST', '/api/restore', {
        answers: data.answers || {},
        profile: data.profile || null,
        reports: data.reports || [],
        favorites: data.favorites || [],
        phrases: data.phrases || [],
        mocks: Array.isArray(data.mocks) ? data.mocks : []
      });
      const buildRestoreMsg = (res) => {
        const parts = [`${res.restored || 0} 条答案`, `${res.reports || 0} 条历史复盘`];
        if (res.favorites) parts.push(`${res.favorites} 条收藏`);
        if (res.phrases) parts.push(`${res.phrases} 句好句`);
        if (res.mocks) parts.push(`${res.mocks} 条模考记录`);
        return '恢复成功：' + parts.join('、');
      };
      const restoreMsg = buildRestoreMsg(r);
      status(restoreMsg, 'ok');
      const s = await apiGet('/api/state');
      SERVER_STATS = s.stats || SERVER_STATS;
      FAV.clear();
      (s.favorites || []).forEach(k => FAV.add(k));
      saveFavLocal();
      PHRASE_BOOK = Array.isArray(s.phrases) ? s.phrases.filter(x => x && typeof x.text === 'string') : [];
      savePhrasesLocal();
      paintPhrasesDot();
      const flat = {};
      Object.keys(s.answers || {}).forEach(k => { flat[k] = sanitizeAnswerHTML(s.answers[k].content || ''); });
      store.answers = Object.assign({}, store.answers, flat);
      saveStore();
      Object.keys(HIST).forEach(k => delete HIST[k]);
      (s.reports || []).forEach(rr => {
        if (!rr || !rr.question_id) return;
        (HIST[rr.question_id] = HIST[rr.question_id] || []).push(rr);
      });
      hydrateOfflineHist();
      await loadProfile();
      if (Array.isArray(data.mocks) && data.mocks.length) { try { localMocksSet(data.mocks); } catch (e) {} }
      try { refreshStats(); } catch (e) {}
      render();
      renderSettings();
      const stRestore = document.getElementById('setStatus');
      if (stRestore) { stRestore.textContent = restoreMsg; stRestore.className = 'ai-status ok'; }
      toast(restoreMsg);
    } catch (e) { status('恢复失败：' + e.message, 'err'); }
    ev.target.value = '';
  };

  /* 清空我的练习记录（v3.13）：两步确认；删除答案 / 复盘 / 录音 / 收藏 / 表达本 / 模考记录，保留账号、设置、AI 配置与自建题库 */
  $s('clearPracticeBtn').onclick = async () => {
    const btn = $s('clearPracticeBtn');
    if (btn.dataset.confirm !== '1') {
      btn.dataset.confirm = '1';
      btn.textContent = '再点一次，确认清空';
      btn.style.color = '#B42318';
      status('将清空答案、历史复盘、录音、收藏、表达本和模考记录；账号、设置与自建题库保留。再点一次确认', '');
      setTimeout(() => {
        if (btn.isConnected && btn.dataset.confirm === '1') {
          btn.dataset.confirm = '';
          btn.textContent = '清空我的练习记录';
          btn.style.color = '#B4593F';
        }
      }, 4000);
      return;
    }
    btn.dataset.confirm = '';
    btn.disabled = true;
    btn.textContent = '清空中…';
    try {
      let clearedTxt = '';
      if (API.on) {
        const r = await apiSend('DELETE', '/api/practice-data');
        const c = (r && r.cleared) || {};
        clearedTxt = `删除 ${c.answers || 0} 条答案、${c.reports || 0} 条复盘、${c.favorites || 0} 条收藏、${c.phrases || 0} 句好句、${c.mocks || 0} 条模考记录`;
        SERVER_STATS = (r && r.stats) || null;
      } else {
        clearedTxt = '已清空本机练习记录（离线模式）';
      }
      /* 同步清理浏览器缓存：答案 / 待同步队列 / 收藏 / 表达本 / 历史分数 / 离线模考记录 */
      store.answers = {};
      saveStore();
      pendingAnswers.clear();
      try { savePendingMap({}); } catch (e) {}
      FAV.clear();
      saveFavLocal();
      PHRASE_BOOK = [];
      savePhrasesLocal();
      paintPhrasesDot();
      Object.keys(HIST).forEach(k => delete HIST[k]);
      try { localMocksSet([]); } catch (e) {}
      try { localStorage.removeItem(offlineReportsKey()); } catch (e) {}
      try { refreshStats(); } catch (e) {}
      render();
      renderSettings();
      const st2 = document.getElementById('setStatus');
      if (st2) { st2.textContent = '✓ 已清空练习记录：' + clearedTxt + '（账号与设置已保留）'; st2.className = 'ai-status ok'; }
      toast('已清空练习记录，账号与设置已保留');
    } catch (e) {
      btn.disabled = false;
      btn.textContent = '清空我的练习记录';
      btn.style.color = '#B4593F';
      status('清空失败：' + e.message, 'err');
    }
  };

  if (!API.on) status('后端没连上，设置只存在这台浏览器', '');
}

function examDaysLeft() {
  if (!PROF.exam_date) return null;
  const exam = new Date(PROF.exam_date + 'T00:00:00');
  const d = new Date();
  return Math.ceil((exam - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
}

function examBadgeText() {
  const n = examDaysLeft();
  if (n == null) return '还没设考试日期';
  if (n > 0) return `距考试 ${n} 天`;
  if (n === 0) return '考试就是今天';
  return `考试已过 ${Math.abs(n)} 天`;
}

function downloadJSON(obj, name) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

function openBank() {
  if (!API.on) { toast('后端没连上，导入题库要先启动服务'); return; }
  renderBank();
  document.getElementById('bankOverlay').classList.add('show');
}
function closeBank() {
  document.getElementById('bankOverlay').classList.remove('show');
}

/* 窄屏抽屉：侧栏隐藏后，题库 / 设置 / 模型 / 换人都在这里 */
function openMenu() {
  const card = document.getElementById('menuCard');
  card.innerHTML = `
    <div class="modal-head">
      <span class="modal-title">菜单<span class="ai-badge-cur">${esc(ME ? ME.name : '未登录')}</span></span>
      <button class="modal-close" id="menuClose" type="button" aria-label="关闭">×</button>
    </div>
    <div class="menu-list">
      <button class="menu-item" data-act="nav:notes" type="button">📝 ${esc(navName('notes'))}<span>答题法则 · 英文示例</span></button>
      <button class="menu-item" data-act="nav:part1" type="button">☕ ${esc(navName('part1'))}<span>Part 1 · 第 1 关 · 日常快问快答</span></button>
      <button class="menu-item" data-act="nav:part2" type="button">🎴 ${esc(navName('part2'))}<span>Part 2 · 第 2 关 · 抽卡独白 2 分钟</span></button>
      <button class="menu-item" data-act="nav:part3" type="button">💬 ${esc(navName('part3'))}<span>Part 3 · 第 3 关 · 顺着话题谈观点</span></button>
      <button class="menu-item" data-act="nav:exp" type="button">✨ ${esc(navName('exp'))}<span>44 条句型 · 可朗读 / 复制 / 收藏</span></button>
      <button class="menu-item" data-act="progress" type="button">学习报告<span>四维能力 · 成绩走势 · 待提高</span></button>
      <button class="menu-item" data-act="phrases" type="button">我的表达本<span>收藏的好句 · 点击可朗读</span></button>
      <button class="menu-item" data-act="song" type="button">🎧 每日一听英文歌<span>每天一首 + 3 个表达</span></button>
      <button class="menu-item" data-act="speed" type="button">⚡ 60 秒快问快答<span>热身小游戏 · 和自己比数量</span></button>
      <button class="menu-item" data-act="exam" type="button">🎓 全真模考<span>热身快问 → 话题卡 → 深度讨论</span></button>
      <button class="menu-item" data-act="mocks" type="button">📜 模考记录<span>历次模考 · 进步曲线</span></button>
      <button class="menu-item" data-act="vocab" type="button">📚 话题词伙<span>18 个话题 · 144 个地道表达</span></button>
      <button class="menu-item" data-act="bank" type="button">我的题库<span>导入 / 导出 / 删除</span></button>
      <button class="menu-item" data-act="set" type="button">我的设置<span>导航名字 · 主题 · 考试日期</span></button>
      <button class="menu-item" data-act="ai" type="button">模型与密钥<span>${API.llm ? '已接入' : '还没填 Key'}</span></button>
      <button class="menu-item" data-act="user" type="button">切换 / 新建用户<span>各记各的</span></button>
      <button class="menu-item" data-act="export" type="button">导出全部答案<span>.txt</span></button>
      <button class="menu-item" data-act="onboard" type="button">新手引导<span>一步一步教你怎么用</span></button>
      <button class="menu-item" data-act="help" type="button">⌨️ 快捷键帮助<span>Ctrl/⌘+K 搜索 · ? 帮助 · Alt+←/→ 换题 · F 收藏</span></button>
    </div>`;
  document.getElementById('menuOverlay').classList.add('show');
  document.getElementById('menuClose').onclick = closeMenu;
  card.querySelectorAll('[data-act]').forEach(b => {
    b.onclick = () => {
      const act = b.dataset.act;
      closeMenu();
      if (act.startsWith('nav:')) {
        const v = act.slice(4);
        if (['notes', 'part1', 'part2', 'part3', 'exp'].includes(v)) {
          state.view = v;
          state.editing = false;
          render();
          savePos();
          try { window.scrollTo(0, 0); } catch (e) {}
        }
        return;
      }
      if (act === 'progress') openProgressSheet();
      if (act === 'phrases') openPhrasesSheet();
      if (act === 'song') openDailySong();
      if (act === 'speed') openSpeedGame();
      if (act === 'exam') startMockExam();
      if (act === 'mocks') openMocksSheet();
      if (act === 'vocab') openVocabSheet();
      if (act === 'bank') openBank();
      if (act === 'set') openSettings();
      if (act === 'ai') openAI();
      if (act === 'user') showLogin();
      if (act === 'export') exportAllAnswers();
      if (act === 'onboard') openOnboarding();
      if (act === 'help') openShortcutHelp();
    };
  });
}
function closeMenu() {
  document.getElementById('menuOverlay').classList.remove('show');
}

/* ---------------- 我的表达本（收藏好句 / 句型） ---------------- */
async function addPhrase(text, source, btn) {
  const clean = normPhrase(text).slice(0, 1200);
  if (!clean) { toast('没有可以收藏的句子'); return false; }
  if (phraseHas(clean)) { toast('这句已经在你的表达本里了'); if (btn) paintPhraseBtn(btn); return true; }
  try {
    if (API.on) {
      const r = await apiSend('POST', '/api/phrases', { text: clean, source: source || '' });
      if (r && r.item && !PHRASE_BOOK.some(p => p.id === r.item.id)) PHRASE_BOOK.unshift(r.item);
      toast(r && r.existed ? '这句已经在你的表达本里了' : '已收进「我的表达本」，在左下角随时可以翻出来听');
    } else {
      PHRASE_BOOK.unshift({ id: Date.now() + Math.floor(Math.random() * 1000), text: clean, source: source || '手动收藏', created_at: new Date().toISOString() });
      toast('已收进本机表达本（离线模式只保存在这个浏览器）');
    }
    savePhrasesLocal();
    paintPhrasesDot();
    if (btn) paintPhraseBtn(btn);
    return true;
  } catch (e) { toast('收藏失败：' + e.message); return false; }
}
function paintPhraseBtn(btn) {
  if (!btn) return;
  const saved = phraseHas(btn.dataset.phrase || '');
  btn.textContent = saved ? '★ 已收藏好句' : '＋ 收进表达本';
  btn.classList.toggle('saved', saved);
}
async function removePhrase(id) {
  if (API.on && typeof id === 'number' && id < 1e12) {
    try { await apiSend('DELETE', '/api/phrases/' + id); } catch (e) { toast('删除失败：' + e.message); return false; }
  }
  PHRASE_BOOK = PHRASE_BOOK.filter(p => p.id !== id);
  savePhrasesLocal();
  paintPhrasesDot();
  return true;
}
async function refreshPhrases() {
  if (!API.on) { loadPhrasesLocal(); return; }
  try {
    const d = await apiGet('/api/phrases');
    PHRASE_BOOK = Array.isArray(d.phrases) ? d.phrases : [];
    savePhrasesLocal();
  } catch (e) { /* 保留本地缓存 */ }
  paintPhrasesDot();
}
const PHRASE_SRC_LABEL = { '复盘改写': '复盘 · 改写', '示范答案': '示范答案', '高分表达': '高分表达', '话题词伙': '话题 · 词伙', '每日一听': '每日一听', '手动收藏': '手动添加' };
let phQuery = '';
let phSource = 'all';
let phSort = 'new';   // v3.42：new 最新收藏在前 / old 最早收藏在前 / source 按来源分组
function fmtPhraseWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}
function phraseTimeMs(p) {
  const t = Date.parse((p && p.created_at) || '');
  return Number.isFinite(t) ? t : 0;
}
function phraseSortLabel(s) {
  return s === 'old' ? '最早收藏在前' : s === 'source' ? '按来源分组' : '最新收藏在前';
}
function openPhrasesSheet() {
  stopSpeak(true);
  cleanupIntensive();
  phQuery = '';
  phSource = 'all';
  renderPhrasesSheet();
  if (API.on) {
    const myToken = sheetToken();
    refreshPhrases().then(() => { if (sheetStill(myToken)) renderPhrasesSheet(); });
  }
}
function renderPhrasesSheet() {
  const rawList = PHRASE_BOOK.slice();
  const srcLabel = s => PHRASE_SRC_LABEL[s] || s || '收藏';
  const idNum = x => { const n = Number(x && x.id); return Number.isFinite(n) ? n : 0; };
  const sortLabel = phraseSortLabel(phSort);
  const list = rawList.slice().sort((a, b) => {
    if (phSort === 'old') return (phraseTimeMs(a) - phraseTimeMs(b)) || (idNum(a) - idNum(b));
    if (phSort === 'source') {
      return srcLabel(a.source).localeCompare(srcLabel(b.source), 'zh-CN') || (phraseTimeMs(b) - phraseTimeMs(a)) || (idNum(b) - idNum(a));
    }
    return (phraseTimeMs(b) - phraseTimeMs(a)) || (idNum(b) - idNum(a));
  });
  const q = phQuery.trim().toLowerCase();
  const srcs = Array.from(new Set(rawList.map(p => p.source || '').filter(Boolean)));
  if (phSource !== 'all' && !srcs.includes(phSource)) phSource = 'all';
  const shown = list.filter(p => (phSource === 'all' || (p.source || '') === phSource)
    && (!q || (String(p.text || '') + ' ' + srcLabel(p.source)).toLowerCase().includes(q)));
  const filtering = !!q || phSource !== 'all';
  const html = `
    <span id="phrasesSheetMark" style="display:none"></span>
    <p class="ai-lead">复盘里的「可背版本」「示范答案」「高分表达」「话题词伙」「每日一听」里点 ＋ 收进来的好句都在这里。点句子或「▶ 朗读」用你选好的朗读音色念一遍，考前翻一翻特别有用；在线时跟着账号走，也随备份一起迁移。</p>
    <div class="ph-add">
      <input id="phInput" type="text" maxlength="1200" placeholder="也可以手动贴一句好句或自己写的金句…" autocomplete="off" aria-label="手动添加一句好句">
      <button class="btn primary mini" id="phAddBtn" type="button">＋ 收藏</button>
    </div>
    ${list.length ? `
    <div class="ph-tools"><span>${filtering ? `筛选出 <b>${shown.length}</b> / ${list.length} 句` : `共 <b>${list.length}</b> 句`} · 排序：${esc(sortLabel)} · 点句子就能听</span><button class="btn ghost mini" id="phExport" type="button" title="按当前搜索、来源筛选和排序导出 .txt">↓ 导出 .txt</button></div>
    <div class="ph-filter">
      <input id="phSearch" type="search" value="${esc(phQuery)}" placeholder="搜索句子或中文意思…" autocomplete="off" aria-label="搜索表达本">
      <select id="phSourceSel" aria-label="按来源筛选">
        <option value="all" ${phSource === 'all' ? 'selected' : ''}>全部来源（${list.length}）</option>
        ${srcs.map(s => `<option value="${esc(s)}" ${phSource === s ? 'selected' : ''}>${esc(srcLabel(s))}（${list.filter(p => (p.source || '') === s).length}）</option>`).join('')}
      </select>
      <select id="phSortSel" aria-label="表达本排序方式" title="调整表达本排序（搜索、来源筛选和导出都会按当前排序）">
        <option value="new" ${phSort === 'new' ? 'selected' : ''}>最新收藏在前</option>
        <option value="old" ${phSort === 'old' ? 'selected' : ''}>最早收藏在前</option>
        <option value="source" ${phSort === 'source' ? 'selected' : ''}>按来源分组</option>
      </select>
      ${filtering ? '<button class="btn ghost mini" id="phClear" type="button" title="清空搜索和来源筛选">清空筛选</button>' : ''}
    </div>
    ${shown.length ? `<div class="ph-list">
      ${shown.map((p, i) => `
        <div class="ph-row" data-id="${esc(JSON.stringify(p.id))}">
          <span class="ph-idx">${i + 1}</span>
          <div class="ph-body">
            <p class="ph-text" title="点一下朗读">${esc(p.text)}</p>
            <small>${esc(srcLabel(p.source))}${fmtPhraseWhen(p.created_at) ? ' · ' + esc(fmtPhraseWhen(p.created_at)) : ''}</small>
          </div>
          <button class="ph-play btn ghost mini" type="button" title="朗读这句">▶ 朗读</button>
          <button class="ph-copy btn ghost mini" type="button" title="复制这句">复制</button>
          <button class="ph-del btn ghost mini" type="button" title="从表达本移除">删除</button>
        </div>`).join('')}
    </div>` : `
    <div class="sheet-empty">
      <div class="sheet-empty-ic">🔍</div>
      <b>没有匹配的句子</b>
      <p>换个关键词或来源试试，或者清空筛选看全部 ${list.length} 句。</p>
      <button class="btn ghost mini" id="phResetFilter" type="button">清空筛选</button>
    </div>`}` : `
    <div class="sheet-empty">
      <div class="sheet-empty-ic">📒</div>
      <b>表达本还是空的</b>
      <p>复盘报告里的「改写成可背版本 / 示范答案」旁边有「＋ 收进表达本」，左侧「高分表达」每句后面也有 ＋。把打动你的好句收进来，口语考试前翻两遍。</p>
      <div class="rec-row" style="margin-top:14px"><button class="btn primary" id="phGoExpBtn" type="button">去「高分表达」挑句子</button></div>
    </div>`}`;
  const box = sheetShell('📒 我的表达本', filtering ? `${shown.length} / ${list.length} 句` : `${list.length} 句`, html);
  if (!box) return;
  /* v3.22 搜索 + 来源筛选 */
  const searchEl = box.querySelector('#phSearch');
  if (searchEl) {
    let composing = false;
    const applySearch = () => {
      if (phQuery === searchEl.value) return;
      phQuery = searchEl.value;
      const sc = box.querySelector('.sheet-body')?.scrollTop || 0;
      renderPhrasesSheet();
      const ne = document.querySelector('#phSearch');
      if (ne) { try { ne.focus(); ne.setSelectionRange(ne.value.length, ne.value.length); } catch (e) {} }
      const sb = document.querySelector('#sheetModal .sheet-body');
      if (sb) sb.scrollTop = Math.min(sc, 160);
    };
    searchEl.addEventListener('compositionstart', () => { composing = true; });
    searchEl.addEventListener('compositionend', () => { composing = false; applySearch(); });
    searchEl.addEventListener('input', () => { if (!composing) applySearch(); });
  }
  const srcSel = box.querySelector('#phSourceSel');
  if (srcSel) srcSel.onchange = () => { phSource = srcSel.value || 'all'; renderPhrasesSheet(); };
  const sortSel = box.querySelector('#phSortSel');
  if (sortSel) sortSel.onchange = () => { phSort = sortSel.value || 'new'; renderPhrasesSheet(); };
  box.querySelectorAll('#phClear, #phResetFilter').forEach(btn => {
    btn.onclick = () => { phQuery = ''; phSource = 'all'; renderPhrasesSheet(); };
  });
  const phGoExp = box.querySelector('#phGoExpBtn');
  if (phGoExp) phGoExp.onclick = () => {
    closeReportSheet();
    state.view = 'exp';
    state.editing = false;
    render();
    savePos();
    toast('在「高分表达」里点句子旁的 ＋ 就能收进表达本');
  };
  const input = box.querySelector('#phInput');
  const addBtn = box.querySelector('#phAddBtn');
  const doAdd = async () => {
    const v = normPhrase(input.value);
    if (!v) { toast('先写一句想收藏的话'); input.focus(); return; }
    addBtn.disabled = true;
    const ok = await addPhrase(v, '手动收藏');
    addBtn.disabled = false;
    if (ok) renderPhrasesSheet();
  };
  addBtn.onclick = doAdd;
  input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); doAdd(); } });
  let armed = null, tm = null;
  box.querySelectorAll('.ph-row').forEach(row => {
    let id;
    try { id = JSON.parse(row.dataset.id); } catch (e) { id = row.dataset.id; }
    const ph = PHRASE_BOOK.find(p => String(p.id) === String(id));
    if (!ph) return;
    const textEl = row.querySelector('.ph-text');
    const playBtn = row.querySelector('.ph-play');
    const copyBtn = row.querySelector('.ph-copy');
    const delBtn = row.querySelector('.ph-del');
    /* v3.45：点句子朗读也支持键盘（Tab 聚焦 + Enter / 空格） */
    textEl.setAttribute('role', 'button');
    textEl.tabIndex = 0;
    textEl.title = '点一下或按回车 / 空格朗读';
    textEl.setAttribute('aria-label', '朗读：' + ph.text);
    const speakRow = () => speak(ph.text, playBtn);
    textEl.onclick = speakRow;
    textEl.onkeydown = (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); speakRow(); }
    };
    playBtn.onclick = speakRow;
    if (copyBtn) copyBtn.onclick = (ev) => { ev.stopPropagation(); copyPlainText(ph.text, '已复制这句表达'); };
    delBtn.onclick = async () => {
      if (armed !== ph.id) {
        armed = ph.id;
        delBtn.textContent = '确认删除';
        delBtn.classList.add('armed');
        clearTimeout(tm);
        tm = setTimeout(() => { armed = null; if (delBtn.isConnected) { delBtn.textContent = '删除'; delBtn.classList.remove('armed'); } }, 3000);
        return;
      }
      clearTimeout(tm);
      stopSpeak(true);
      if (await removePhrase(ph.id)) {
        toast('已从表达本移除');
        const sc = box.querySelector('.sheet-body')?.scrollTop || 0;
        renderPhrasesSheet();
        const sb = document.querySelector('#sheetModal .sheet-body');
        if (sb) sb.scrollTop = sc;
      }
    };
  });
  const ex = box.querySelector('#phExport');
  if (ex) ex.onclick = () => {
    const lines = ['【慢慢说 · 我的表达本】', (filtering ? `筛选 ${shown.length} 句（共 ${PHRASE_BOOK.length} 句）` : `共 ${PHRASE_BOOK.length} 句`) + ` · 排序：${sortLabel} · 导出于 ${new Date().toLocaleString('zh-CN', { hour12: false })}`, ''];
    shown.forEach((p, i) => {
      lines.push(`${i + 1}. ${p.text}`);
      const meta = [PHRASE_SRC_LABEL[p.source] || p.source || '', fmtPhraseWhen(p.created_at)].filter(Boolean).join(' · ');
      if (meta) lines.push(`   （${meta}）`);
      lines.push('');
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `慢慢说-我的表达本-${localDateKey()}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    toast(`表达本已导出为 txt（${sortLabel}）`);
  };
}

/* ---------------- 每日一听英文歌（歌单数据在 web/extras.js 的 SONG_DAILY） ---------------- */
function dayOfYearNum(d) {
  return Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(d.getFullYear(), 0, 0)) / 86400000);
}
function songIndexForDate(d) {
  if (typeof SONG_DAILY === 'undefined' || !SONG_DAILY.length) return 0;
  const n = SONG_DAILY.length;
  return ((dayOfYearNum(d) % n) + n) % n;
}
let songShowing = null;   // 当前卡片显示的歌曲下标；null = 今天推荐的那首

/* 每日一听打卡：按日期记「今天听过这首歌」，只存在本机（按用户隔离），给本周歌单打勾 */
function songDoneKey() { return scopedKey('manshuo.songs.done.v1'); }
function songDoneMap() {
  try { const o = JSON.parse(localStorage.getItem(songDoneKey()) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; }
}
function songDoneToggle(dateKey) {
  const m = songDoneMap();
  if (m[dateKey]) delete m[dateKey]; else m[dateKey] = 1;
  try { localStorage.setItem(songDoneKey(), JSON.stringify(m)); } catch (e) {}
  return !!m[dateKey];
}
/* 连续听歌天数：从今天（今天还没打卡就从昨天）往前数连续打卡的天数 */
function songStreak(doneMap) {
  let day = new Date();
  const keyOf = (d) => localDateKey(d);
  if (!doneMap[keyOf(day)]) day.setDate(day.getDate() - 1);
  let n = 0;
  for (let i = 0; i < 366; i++) {
    if (!doneMap[keyOf(day)]) break;
    n++;
    day.setDate(day.getDate() - 1);
  }
  return n;
}

function openDailySong(idx) {
  stopSpeak(true);
  cleanupIntensive();
  if (typeof SONG_DAILY === 'undefined' || !SONG_DAILY.length) { toast('歌单还没准备好'); return; }
  songShowing = (typeof idx === 'number') ? (((idx % SONG_DAILY.length) + SONG_DAILY.length) % SONG_DAILY.length) : null;
  renderDailySong();
}

function renderDailySong() {
  if (typeof SONG_DAILY === 'undefined' || !SONG_DAILY.length) { toast('歌单还没准备好'); return; }
  const n = SONG_DAILY.length;
  const now = new Date();
  const todayIdx = songIndexForDate(now);
  const idx = songShowing == null ? todayIdx : songShowing;
  const s = SONG_DAILY[idx];
  const isToday = idx === todayIdx;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const weekLabels = ['一', '二', '三', '四', '五', '六', '日'];
  const doneMap = songDoneMap();
  const todayKey = localDateKey(now);
  const todayDone = !!doneMap[todayKey];
  const week = weekLabels.map((lb, i) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const si = songIndexForDate(d);
    return { lb, si, song: SONG_DAILY[si], today: d.toDateString() === now.toDateString(), done: !!doneMap[localDateKey(d)] };
  });
  const weekDoneN = week.filter(w => w.done).length;
  const listenStreak = songStreak(doneMap);
  const html = `
    <div class="song-hero">
      <div class="song-disc" aria-hidden="true"><span>♪</span></div>
      <div class="song-info">
        <span class="song-kicker">${isToday ? '今日一听 · 英文歌' : '换一首听 · 英文歌'} · 第 ${idx + 1} / ${n} 首</span>
        <h3>${esc(s.t)}</h3>
        <p class="song-artist">${esc(s.a)} · ${s.y}</p>
        <div class="song-tags"><span>${esc(s.mood)}</span><span>${esc(s.level)}</span><span>${esc(s.theme)}</span></div>
      </div>
    </div>
    <div class="song-why"><b>🌟 为什么推荐在备考时听</b><p>${esc(s.why)}</p></div>
    <div class="song-tip"><b>🎧 今天这样听</b><p>${esc(s.tip)}</p></div>
    <div class="rp-sec-head song-ph-head"><h5>值得记下的 3 个表达</h5><span>点「▶ 朗读」听发音，点「复制」复制表达，点「＋ 收藏」收进我的表达本</span></div>
    <div class="song-phrases">
      ${s.phrases.map(([en, zh], i) => {
        const saved = phraseHas(en);
        return `<div class="song-ph">
          <div class="song-ph-tx"><b>${esc(en)}</b><small>${esc(zh)}</small></div>
          <button class="btn ghost mini sp-play" type="button" data-i="${i}" title="朗读这个表达">▶ 朗读</button>
          <button class="btn ghost mini sp-copy" type="button" data-i="${i}" title="复制这个表达（英文 + 中文）">复制</button>
          <button class="btn ghost mini sp-save${saved ? ' saved' : ''}" type="button" data-phrase="${esc(en)}" title="收进我的表达本">${saved ? '★ 已收藏' : '＋ 收藏'}</button>
        </div>`;
      }).join('')}
    </div>
    <div class="song-actions">
      <button class="btn ghost mini" id="songCopyAllBtn" type="button" title="把这首歌值得记的 3 个表达一起复制成纯文本">📋 复制 3 个表达</button>
      <button class="btn ghost mini${todayDone ? ' saved' : ''}" id="songDoneBtn" type="button" title="今天听过这首歌就点一下，给本周歌单打个卡">${todayDone ? '✓ 今天听过了' : '○ 今天听过了'}</button>
      <button class="btn ghost mini" id="songNextBtn" type="button" title="换一首别的歌">🔁 换一首</button>
      ${!isToday ? '<button class="btn ghost mini" id="songTodayBtn" type="button" title="回到今天推荐的那首">↩ 回到今日推荐</button>' : ''}
      <a class="btn ghost mini" href="https://www.youtube.com/results?search_query=${encodeURIComponent(s.search)}" target="_blank" rel="noopener noreferrer" title="在新标签页搜索正版歌曲">🔍 去 YouTube 搜这首歌</a>
    </div>
    <div class="song-note">歌曲音频受版权保护，这里只提供学习卡片、不内嵌音频；「朗读」用的是你设置好的浏览器语音合成，不花 token。歌曲信息仅供学习推荐，请到正版平台收听。</div>
    ${weekDoneN >= 7 ? '<div class="song-reward">🎉 本周 7 天歌单全部打卡完成！给自己一点掌声，周末挑一首最喜欢的英文歌循环听吧。</div>' : (weekDoneN >= 5 ? `<div class="song-reward soft">就快集满一周啦：已听 ${weekDoneN} / 7 天，再坚持 ${7 - weekDoneN} 天就完成本周歌单 🎧</div>` : '')}
    <div class="song-week">
      <b>📅 本周歌单${weekDoneN ? ` · 已听打卡 ${weekDoneN} / 7` : ' · 听完点「今天听过了」打个卡'}${listenStreak ? ` · 连续听歌 ${listenStreak} 天 🔥` : ''}</b>
      <div class="song-week-list">
        ${week.map(w => `<button class="song-week-chip${w.today ? ' today' : ''}${w.si === idx ? ' on' : ''}${w.done ? ' done' : ''}" type="button" data-idx="${w.si}" title="周${w.lb}：${esc(w.song.a)} · ${esc(w.song.t)}${w.done ? ' · 已听 ✓' : ''}"><em>周${w.lb}${w.done ? ' ✓' : ''}</em><span>${esc(w.song.t)}</span></button>`).join('')}
      </div>
    </div>`;
  const box = sheetShell('🎧 每日一听 · 英文歌', `${isToday ? '今日推荐' : '换一首'} · ${idx + 1}/${n}`, html);
  if (!box) return;
  box.querySelectorAll('.sp-play').forEach(btn => {
    btn.onclick = () => { const pair = s.phrases[Number(btn.dataset.i)]; if (pair) speak(pair[0], btn); };
  });
  /* v3.47：每日一听 3 个表达逐个复制 / 一键复制 3 条 */
  box.querySelectorAll('.sp-copy').forEach(btn => {
    btn.onclick = () => {
      const pair = s.phrases[Number(btn.dataset.i)];
      if (pair) copyPlainText(pair[0] + ' — ' + pair[1], '已复制这个表达');
    };
  });
  const songCopyAllBtn = box.querySelector('#songCopyAllBtn');
  if (songCopyAllBtn) songCopyAllBtn.onclick = () => {
    const text = [`🎧 ${s.t} — ${s.a}`, '', ...s.phrases.map(([en, zh], i) => `${i + 1}. ${en} —— ${zh}`)].join('\n');
    copyPlainText(text, '已复制这首歌的 3 个表达');
  };
  box.querySelectorAll('.sp-save').forEach(btn => {
    btn.onclick = async () => {
      const ok = await addPhrase(btn.dataset.phrase, '每日一听');
      if (ok) { btn.textContent = '★ 已收藏'; btn.classList.add('saved'); }
    };
  });
  const doneBtn = box.querySelector('#songDoneBtn');
  if (doneBtn) doneBtn.onclick = () => {
    const on = songDoneToggle(todayKey);
    renderDailySong();
    toast(on ? '已打卡：今天听过英文歌啦 🎧' : '已取消今天的听歌打卡');
  };
  const nextBtn = box.querySelector('#songNextBtn');
  if (nextBtn) nextBtn.onclick = () => { stopSpeak(true); songShowing = (idx + 1) % n; renderDailySong(); };
  const todayBtn = box.querySelector('#songTodayBtn');
  if (todayBtn) todayBtn.onclick = () => { stopSpeak(true); songShowing = null; renderDailySong(); };
  box.querySelectorAll('.song-week-chip').forEach(ch => {
    ch.onclick = () => { stopSpeak(true); songShowing = Number(ch.dataset.idx); renderDailySong(); };
  });
}

/* ---------------- 逐句精听：把范文 / 示范答案拆成一句一句听，可遮住原文练盲听 ---------------- */
function splitSentences(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const parts = clean.match(/[^.!?]+[.!?]+["”’)]*|[^.!?]+$/g) || [clean];
  const out = [];
  parts.forEach(p => {
    p = p.trim();
    if (!p) return;
    if (p.length <= 190) { out.push(p); return; }
    const bits = p.split(/(?<=[;,])\s+/);
    let buf = '';
    bits.forEach(b => {
      if (buf && (buf + ' ' + b).length > 190) { out.push(buf.trim()); buf = b; }
      else buf = (buf ? buf + ' ' : '') + b;
    });
    if (buf.trim()) out.push(buf.trim());
  });
  return out;
}

function openIntensiveSheet(title, text, source) {
  stopSpeak(true);
  cleanupIntensive();
  const sents = splitSentences(text);
  if (!sents.length) { toast('这里还没有可以精听的范文'); return; }
  const sampleText = normPhrase(text).slice(0, 1200);
  const saved = phraseHas(sampleText);
  const shadow = { rec: null, stream: null, recs: {}, activeIdx: -1, playingIdx: -1, audio: null, startedAt: 0, closed: false };
  let intToken = 0, intAllOn = false, intSingleIdx = -1;   // v3.10：逐句高亮 + 连播停止
  const opsHTML = (i) => {
    const rec = shadow.recs[i];
    const recActive = shadow.activeIdx === i && shadow.rec;
    const playing = shadow.playingIdx === i;
    const singleOn = !intAllOn && intSingleIdx === i;
    return `<button class="btn ghost mini int-play${singleOn ? ' speaking' : ''}" type="button" data-i="${i}" title="${singleOn ? '停止朗读这一句' : '听示范朗读这一句'}">${singleOn ? '■ 停止' : '▶ 听'}</button>
      ${rec ? `<button class="btn ghost mini int-mine${playing ? ' speaking' : ''}" type="button" data-i="${i}" title="听我自己的跟读录音">${playing ? '■ 停止' : '▶ 我的'}</button>` : ''}
      <button class="btn ghost mini int-rec${recActive ? ' speaking' : ''}" type="button" data-i="${i}" title="录下自己的跟读，再和示范对比">${recActive ? '■ 停止' : (rec ? '🎤 重录' : '🎤 跟读')}</button>
      ${rec ? `<button class="btn ghost mini int-recdel" type="button" data-i="${i}" title="删掉这一段跟读录音">×</button>` : ''}
      <button class="btn ghost mini int-reveal" type="button" data-i="${i}" title="显示这一句的原文" hidden>看原文</button>`;
  };
  const html = `
    <p class="ai-lead">把范文拆成 <b>${sents.length}</b> 句，一句一句听、一句一句跟读。打开「遮住原文」后每句先盲听、试着复述或写下关键词，再点「看原文」核对；<b>点「🎤 跟读」录下自己的声音</b>，再点「▶ 我的」和「▶ 听」交替对比，模仿示范的语音语调——这就是口语课上常用的精听 + 影子跟读。</p>
    <div class="int-bar">
      <button class="btn ghost mini" id="intAllBtn" type="button" title="从头连播整篇范文">▶ 连播全文</button>
      <button class="btn ghost mini${saved ? ' saved' : ''}" id="intSaveBtn" type="button" data-phrase="${esc(sampleText)}" title="把这篇范文收进我的表达本">${saved ? '★ 已收藏好句' : '＋ 收进表达本'}</button>
      <button class="btn ghost mini" id="intSpeedBtn" type="button" title="放慢语速听清每个词（朗读和连播都会变慢）">🐢 慢速 0.75×</button>
      <label class="int-blind-toggle"><input type="checkbox" id="intBlind"><span>🙈 遮住原文（盲听）</span></label>
    </div>
    <div class="int-list" id="intList">
      ${sents.map((s, i) => `<div class="int-row" data-i="${i}">
        <span class="int-no">${i + 1}</span>
        <div class="int-main">
          <p class="int-text">${esc(s)}</p>
          <p class="int-mask">已遮住原文 · 先盲听，再点右侧「看原文」核对</p>
          <p class="int-rec-info">已录 <span>0</span> 秒 · 再点「▶ 我的」听听自己</p>
        </div>
        <div class="int-ops">${opsHTML(i)}</div>
      </div>`).join('')}
    </div>
    <div class="hint" style="margin-top:10px;text-align:left">💡 跟读三步：先「▶ 听」2 遍抓语音语调 →「🎤 跟读」录下自己这一句 →「▶ 我的」和「▶ 听」交替对比。跟读录音只保存在当前页面，关掉就清空；朗读用的是你在设置里选好的音色。</div>`;
  const box = sheetShell('🎧 逐句精听', title || '参考范文', html);
  if (!box) return;
  const blindEl = box.querySelector('#intBlind');
  const listEl = box.querySelector('#intList');
  let intSlow = false;
  const clearRowPlaying = () => box.querySelectorAll('.int-row.playing').forEach(r => r.classList.remove('playing'));
  const stopIntSpeech = () => {
    intToken++;
    clearRowPlaying();
    const ab = box.querySelector('#intAllBtn');
    if (ab) { ab.textContent = '▶ 连播全文'; ab.classList.remove('speaking'); }
    const old = intSingleIdx;
    intAllOn = false; intSingleIdx = -1;
    if (old >= 0) paintRow(old);
    try { stopSpeak(true); } catch (e) {}
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
  };
  /* 逐句朗读队列：高亮当前句（示范回答逐句高亮），连播可再点一次停止 */
  const speakSeq = (idxs, allBtn) => {
    if (!('speechSynthesis' in window) || !window.SpeechSynthesisUtterance) { toast('当前浏览器不支持朗读，建议用 Edge 或 Chrome 打开'); return; }
    const wasAll = !!(allBtn && intAllOn);
    stopIntSpeech();
    if (wasAll) return;
    const token = intToken;
    const synth = window.speechSynthesis;
    const pref = Object.assign({}, voicePref());
    if (intSlow) pref.rate = Math.max(0.6, Math.min(1.3, pref.rate * 0.75));
    if (allBtn) { intAllOn = true; allBtn.textContent = '■ 停止连播'; allBtn.classList.add('speaking'); }
    else { intSingleIdx = idxs[0]; paintRow(idxs[0]); }
    let pos = 0;
    const finish = () => {
      if (token !== intToken) return;
      intToken++;
      clearRowPlaying();
      const ab = box.querySelector('#intAllBtn');
      if (ab) { ab.textContent = '▶ 连播全文'; ab.classList.remove('speaking'); }
      const old = intSingleIdx;
      intAllOn = false; intSingleIdx = -1;
      if (old >= 0) paintRow(old);
    };
    const next = () => {
      if (token !== intToken) return;
      if (pos >= idxs.length) { finish(); return; }
      const i = idxs[pos++];
      clearRowPlaying();
      const row = box.querySelector(`.int-row[data-i="${i}"]`);
      if (row) {
        row.classList.add('playing');
        try { row.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
      }
      const u = new window.SpeechSynthesisUtterance(sents[i]);
      let picked = null;
      try { picked = matchVoice(pref); } catch (e) {}
      if (picked) u.voice = picked;
      u.lang = picked ? picked.lang : (pref.lang === 'auto' ? 'en-US' : pref.lang);
      u.rate = pref.rate; u.pitch = 1;
      u.onend = () => { if (token !== intToken) return; next(); };
      u.onerror = (ev) => {
        if (token !== intToken) return;
        const err = ev && ev.error;
        if (err === 'interrupted' || err === 'canceled') return;
        next();
      };
      try { synth.speak(u); } catch (e) { finish(); }
    };
    try { if (synth.paused) synth.resume(); } catch (e) {}
    next();
  };

  const applyBlind = () => {
    box.querySelectorAll('.int-row').forEach(row => {
      const rev = row.querySelector('.int-reveal');
      if (!rev) return;
      if (!blindEl.checked) { rev.hidden = true; return; }
      const revealed = row.classList.contains('revealed');
      rev.hidden = false;
      rev.textContent = revealed ? '再遮住' : '看原文';
    });
  };
  const stopShadowPlay = () => {
    if (shadow.audio) { try { shadow.audio.pause(); } catch (e) {} shadow.audio = null; }
    shadow.playingIdx = -1;
  };
  const paintRow = (i) => {
    const row = box.querySelector(`.int-row[data-i="${i}"]`);
    if (!row) return;
    const ops = row.querySelector('.int-ops');
    if (ops) ops.innerHTML = opsHTML(i);
    const info = row.querySelector('.int-rec-info');
    const rec = shadow.recs[i];
    if (info) {
      info.classList.toggle('show', !!rec);
      const span = info.querySelector('span');
      if (span) span.textContent = rec ? String(rec.sec) : '0';
    }
    applyBlind();
    const play = row.querySelector('.int-play');
    if (play) play.onclick = () => {
      if (row.classList.contains('playing')) { stopIntSpeech(); return; }
      speakSeq([i], null);
    };
    const rev = row.querySelector('.int-reveal');
    if (rev) rev.onclick = () => { row.classList.toggle('revealed'); applyBlind(); };
    const mine = row.querySelector('.int-mine');
    if (mine) mine.onclick = () => {
      const r = shadow.recs[i];
      if (!r) return;
      if (shadow.playingIdx === i) { stopShadowPlay(); paintRow(i); return; }
      stopShadowPlay();
      stopSpeak(true);
      const au = new Audio(r.url);
      shadow.audio = au;
      shadow.playingIdx = i;
      paintRow(i);
      au.onended = () => { if (shadow.playingIdx === i) { shadow.playingIdx = -1; paintRow(i); } };
      au.onerror = () => { if (shadow.playingIdx === i) { shadow.playingIdx = -1; paintRow(i); toast('这段录音播放失败，可以重录一次'); } };
      try {
        const pr = au.play();
        if (pr && pr.catch) pr.catch(() => { if (shadow.playingIdx === i) { shadow.playingIdx = -1; paintRow(i); toast('这段录音播放失败，可以重录一次'); } });
      } catch (e) { shadow.playingIdx = -1; paintRow(i); toast('这段录音播放失败，可以重录一次'); }
    };
    const recBtn = row.querySelector('.int-rec');
    if (recBtn) recBtn.onclick = () => {
      if (shadow.activeIdx === i && shadow.rec) { try { shadow.rec.stop(); } catch (e) {} return; }
      startShadowRec(i);
    };
    const del = row.querySelector('.int-recdel');
    if (del) del.onclick = () => {
      const r = shadow.recs[i];
      if (r && r.url) { try { URL.revokeObjectURL(r.url); } catch (e) {} }
      delete shadow.recs[i];
      if (shadow.playingIdx === i) stopShadowPlay();
      paintRow(i);
      toast('已删掉这一段跟读录音');
    };
  };
  const startShadowRec = async (i) => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      toast('这个浏览器不支持录音，可以先用「▶ 听」跟读模仿'); return;
    }
    stopShadowPlay();
    stopSpeak(true);
    if (shadow.rec && shadow.activeIdx !== i) { try { shadow.rec.stop(); } catch (e) {} }
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      toast('麦克风没开或没给权限（点地址栏左侧的麦克风图标允许即可），也可以先点「▶ 听」跟读模仿');
      return;
    }
    if (shadow.closed || !document.getElementById('intList')) { try { stream.getTracks().forEach(t => t.stop()); } catch (e) {} return; }
    let mr;
    try { mr = new window.MediaRecorder(stream); } catch (e) { try { stream.getTracks().forEach(t => t.stop()); } catch (e2) {} toast('这个浏览器不支持录音，可以先用「▶ 听」跟读模仿'); return; }
    const audioChunks = [];
    shadow.stream = stream;
    shadow.rec = mr;
    shadow.activeIdx = i;
    shadow.startedAt = Date.now();
    mr.ondataavailable = (ev) => { if (ev.data && ev.data.size) audioChunks.push(ev.data); };
    mr.onstop = () => {
      try { stream.getTracks().forEach(t => t.stop()); } catch (e) {}
      if (shadow.rec === mr) { shadow.rec = null; shadow.stream = null; shadow.activeIdx = -1; }
      if (shadow.closed) return;
      const old = shadow.recs[i];
      if (old && old.url) { try { URL.revokeObjectURL(old.url); } catch (e) {} }
      if (audioChunks.length) {
        const blob = new Blob(audioChunks, { type: mr.mimeType || 'audio/webm' });
        shadow.recs[i] = { url: URL.createObjectURL(blob), blob, sec: Math.max(1, Math.round((Date.now() - shadow.startedAt) / 1000)) };
        paintRow(i);
        toast('录好了！点「▶ 我的」听听自己，再和「▶ 听」对比一下');
      } else {
        delete shadow.recs[i];
        paintRow(i);
      }
    };
    try { mr.start(); } catch (e) {
      try { stream.getTracks().forEach(t => t.stop()); } catch (e2) {}
      shadow.rec = null; shadow.stream = null; shadow.activeIdx = -1;
      toast('录音没启动成功，可以再点一次「🎤 跟读」'); return;
    }
    paintRow(i);
    toast('正在录第 ' + (i + 1) + ' 句，读完点「■ 停止」');
  };
  sents.forEach((_, i) => paintRow(i));

  blindEl.onchange = () => { listEl.classList.toggle('blind', blindEl.checked); applyBlind(); };
  const speedBtn = box.querySelector('#intSpeedBtn');
  if (speedBtn) speedBtn.onclick = () => {
    intSlow = !intSlow;
    speedBtn.textContent = intSlow ? '🐇 恢复原速' : '🐢 慢速 0.75×';
    speedBtn.classList.toggle('saved', intSlow);
    toast(intSlow ? '已切换慢速 0.75×，适合逐词模仿语调' : '已恢复你在设置里选定的朗读语速');
  };
  box.querySelector('#intAllBtn').onclick = () => speakSeq(sents.map((_, i) => i), box.querySelector('#intAllBtn'));
  box.querySelector('#intSaveBtn').onclick = () => addPhrase(sampleText, source || '示范答案', box.querySelector('#intSaveBtn'));

  intensiveCleanup = () => {
    shadow.closed = true;
    intToken++;
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
    try { if (shadow.rec && shadow.rec.state !== 'inactive') shadow.rec.stop(); } catch (e) {}
    try { if (shadow.stream) shadow.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    try { if (shadow.audio) shadow.audio.pause(); } catch (e) {}
    Object.values(shadow.recs).forEach(r => { if (r && r.url) { try { URL.revokeObjectURL(r.url); } catch (e) {} } });
    shadow.recs = {}; shadow.rec = null; shadow.stream = null; shadow.audio = null; shadow.playingIdx = -1; shadow.activeIdx = -1;
  };
}

/* ---------------- ⚡ 60 秒快问快答：热身小游戏（不录音、不评分，只和自己比数量） ---------------- */
let speedGame = null;
function speedBestKey() { return scopedKey('manshuo.speed.best.v1'); }
function speedBestGet() { try { return Number(localStorage.getItem(speedBestKey())) || 0; } catch (e) { return 0; } }
function speedBestSet(n) { try { localStorage.setItem(speedBestKey(), String(n)); } catch (e) {} }
function stopSpeedTimer() {
  if (speedGame && speedGame.timer) { clearInterval(speedGame.timer); speedGame.timer = null; }
}
function speedPool() {
  const items = [];
  (PART1 || []).forEach(t => {
    if (t.part && Number(t.part) !== 1) return;
    (t.qs || []).forEach((q, qi) => { if (q && q.zh && q.zh.length <= 34) items.push({ topic: t, q, qi }); });
  });
  return items;
}
function openSpeedGame() {
  stopSpeak(true);
  cleanupIntensive();
  stopSpeedTimer();
  const pool = speedPool();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  if (!pool.length) { toast('题库里没有可以快问快答的题'); return; }
  speedGame = { pool, idx: 0, count: 0, skipped: 0, left: 60, timer: null, running: false, stage: 'intro', best: speedBestGet(), bestBefore: speedBestGet() };
  renderSpeedGame();
}

function renderSpeedGame() {
  const g = speedGame;
  if (!g) return;
  if (g.stage === 'intro') {
    const html = `
      <p class="ai-lead">60 秒内屏幕会一道道弹出热身快问，<b>大声用 2–3 句回答</b>，说完点「下一题」。不录音、不评分，只和自己比数量——专治「开口前想太多」。</p>
      <div class="speed-intro">
        <div class="speed-best"><small>历史最佳</small><b>${g.best ? g.best + ' 题' : '还没玩过'}</b><em>${g.best ? '60 秒内答完的题数' : '第一次玩先定个小目标：5 题'}</em></div>
        <ul class="speed-rules">
          <li><b>直接答</b>：先给一句正面回答，再补一个细节或原因。</li>
          <li><b>别纠结</b>：语法小错先不管，说不下去就换简单词。</li>
          <li><b>超时也不怕</b>：60 秒到了自动停，随时能再来一局。</li>
        </ul>
      </div>
      <div class="rec-row">
        <button class="btn primary" id="speedStartBtn" type="button">▶ 开始 60 秒</button>
        <button class="btn ghost" id="speedCloseBtn" type="button">先不玩</button>
      </div>`;
    const box = sheetShell('⚡ 60 秒快问快答', '热身小游戏', html);
    if (!box) return;
    box.querySelector('#speedStartBtn').onclick = () => {
      g.stage = 'running'; g.running = true; g.left = 60; g.count = 0; g.skipped = 0; g.idx = 0;
      renderSpeedGame();
    };
    box.querySelector('#speedCloseBtn').onclick = closeReportSheet;
    return;
  }
  if (g.stage === 'running') {
    const item = g.pool[g.idx % g.pool.length];
    const html = `
      <div class="speed-head">
        <div class="speed-clock"><b id="speedTime">${Math.max(0, g.left)}</b><small>秒</small></div>
        <div class="speed-meter"><span>已答 <b id="speedCount">${g.count}</b> 题${g.best ? ' · 最佳 ' + g.best + ' 题' : ''}</span><div class="speed-bar"><i id="speedBarFill" style="width:${Math.max(0, g.left / 60 * 100)}%"></i></div></div>
      </div>
      <div class="speed-card">
        <span class="speed-tag">${PART_META.part1.icon} ${esc(navName('part1'))} · 快问快答</span>
        <p class="speed-q-zh">${esc(item.q.zh)}</p>
        <p class="speed-q-en">${esc(item.q.en || '')}</p>
        <div class="speed-tip">直接回答 + 一个细节 / 原因 / 感受，2–3 句就点「下一题」</div>
      </div>
      <div class="rec-row">
        <button class="btn primary" id="speedNextBtn" type="button">下一题 →</button>
        <button class="btn ghost" id="speedSkipBtn" type="button" title="跳过这道题，不计入数量">跳过</button>
        <button class="btn ghost" id="speedStopBtn" type="button">提前结束</button>
      </div>`;
    const box = sheetShell('⚡ 60 秒快问快答', '第 ' + (g.idx + 1) + ' 题', html);
    if (!box) return;
    box.querySelector('#speedNextBtn').onclick = () => { g.count++; g.idx++; renderSpeedGame(); };
    box.querySelector('#speedSkipBtn').onclick = () => { g.skipped++; g.idx++; renderSpeedGame(); };
    box.querySelector('#speedStopBtn').onclick = () => finishSpeedGame();
    if (!g.timer) {
      g.timer = setInterval(() => {
        if (!speedGame || speedGame !== g || !g.running) return;
        g.left--;
        const t = document.getElementById('speedTime');
        const b = document.getElementById('speedBarFill');
        if (t) t.textContent = String(Math.max(0, g.left));
        if (b) b.style.width = Math.max(0, g.left / 60 * 100) + '%';
        if (g.left <= 0) finishSpeedGame();
      }, 1000);
    }
    return;
  }
  if (g.stage === 'done') {
    const isNew = g.count > g.bestBefore && g.count > 0;
    const html = `
      <div class="focus-done speed-done">
        <div class="focus-done-ic">${isNew ? '🏆' : (g.count >= 5 ? '🎉' : '💪')}</div>
        <h3>${g.skipped >= 3 && g.count === 0 ? '没关系，先开口就是胜利' : '60 秒时间到！'}</h3>
        <div class="focus-done-stats">
          <div><small>本题答完</small><b>${g.count} 题</b></div>
          <div><small>${isNew ? '新纪录' : '历史最佳'}</small><b class="${isNew ? 'up' : ''}">${g.best} 题</b></div>
          <div><small>跳过</small><b>${g.skipped} 题</b></div>
        </div>
        <p class="focus-done-note">${isNew ? '刷新了个人最佳！' : (g.best && g.count < g.best ? `离最佳还差 ${g.best - g.count} 题，下次试试先给一句直接回答再补细节。` : '开口速度就是这样一点点练出来的，明天再来一局。')}</p>
      </div>
      <div class="rec-row">
        <button class="btn primary" id="speedAgainBtn" type="button">🔁 再来一局</button>
        <button class="btn ghost" id="speedDoneBtn" type="button">完成，回到题目</button>
      </div>`;
    const box = sheetShell('⚡ 60 秒快问快答', '时间到', html);
    if (!box) return;
    box.querySelector('#speedAgainBtn').onclick = () => openSpeedGame();
    box.querySelector('#speedDoneBtn').onclick = closeReportSheet;
  }
}

function finishSpeedGame() {
  const g = speedGame;
  if (!g || g.stage !== 'running') return;
  stopSpeedTimer();
  g.running = false;
  g.stage = 'done';
  if (g.count > g.best) { g.best = g.count; }
  speedBestSet(g.best);
  renderSpeedGame();
  if (g.count > g.bestBefore && g.count > 0) setTimeout(() => toast(`🏆 60 秒快问快答新纪录：${g.count} 题！`), 300);
}

function openVocabSheet(idx) {
  stopSpeak(true);
  cleanupIntensive();
  vocabPackIdx = (typeof idx === 'number') ? (((idx % VOCAB_PACKS.length) + VOCAB_PACKS.length) % VOCAB_PACKS.length) : (vocabPackIdx || 0);
  renderVocabSheet();
}

let vocabPackIdx = 0;

function renderVocabSheet() {
  if (typeof VOCAB_PACKS === 'undefined' || !VOCAB_PACKS.length) { toast('词伙包还没准备好'); return; }
  const packs = VOCAB_PACKS;
  const pidx = Math.max(0, Math.min(packs.length - 1, vocabPackIdx || 0));
  const pack = packs[pidx];
  const total = packs.reduce((n, p) => n + (p.items || []).length, 0);
  const html = `
    <p class="ai-lead">按口语高频话题整理的 <b>${packs.length}</b> 个话题、<b>${total}</b> 个地道词伙与常用句。每个词伙配了中文意思和一句可以直接用的英文例句：点「▶ 词伙」「▶ 例句」听发音，点「＋ 收藏」收进我的表达本，考前翻两遍就能自然用出来。</p>
    <div class="vocab-packs" role="tablist" aria-label="话题词伙分类">
      ${packs.map((p, i) => `<button class="vocab-pack${i === pidx ? ' on' : ''}" type="button" data-i="${i}" title="${esc(p.name)}（${(p.items || []).length} 个）"><span>${p.icon || '📚'}</span><b>${esc(String(p.name).split(' · ')[0])}</b></button>`).join('')}
    </div>
    <div class="vocab-head">
      <div><b>${pack.icon || '📚'} ${esc(pack.name)}</b><small>${esc(pack.tag || 'Part 1 / 2 / 3')} · ${(pack.items || []).length} 个表达</small></div>
      <div class="vocab-head-ops" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span style="font-size:10px;color:var(--ink-3);letter-spacing:.02em">点「▶ 词伙 / ▶ 例句」听发音</span>
        <button class="btn ghost mini" id="vocabCopyGroupBtn" type="button" title="把当前话题的 8 个词伙（英文 / 中文 / 例句）一起复制成纯文本">📋 复制本组</button>
      </div>
    </div>
    <div class="vocab-list">
      ${(pack.items || []).map(([en, zh, ex], i) => {
        const saved = phraseHas(en + ' — ' + zh);
        return `<div class="vocab-row">
          <span class="vocab-no">${i + 1}</span>
          <div class="vocab-main">
            <div class="vocab-top"><b>${esc(en)}</b><small>${esc(zh)}</small></div>
            <p class="vocab-ex">${esc(ex || '')}</p>
          </div>
          <div class="vocab-ops">
            <button class="btn ghost mini vp-play" type="button" data-i="${i}" data-kind="en" title="朗读词伙">▶ 词伙</button>
            <button class="btn ghost mini vp-play" type="button" data-i="${i}" data-kind="ex" title="朗读例句">▶ 例句</button>
            <button class="btn ghost mini vp-save${saved ? ' saved' : ''}" type="button" data-i="${i}" title="把词伙和中文意思收进我的表达本">${saved ? '★ 已收藏' : '＋ 收藏'}</button>
          </div>
        </div>`;
      }).join('')}
    </div>
    <div class="hint" style="margin-top:10px;text-align:left">💡 用法建议：先挑 3 个今天就能用上的词伙，各造一句和自己有关的话；下次练对应话题时，刻意把它们说出口。</div>`;
  const box = sheetShell('📚 话题词伙', `${packs.length} 个话题 · ${total} 个表达`, html);
  if (!box) return;
  box.querySelectorAll('.vocab-pack').forEach(btn => {
    btn.onclick = () => { stopSpeak(true); vocabPackIdx = Number(btn.dataset.i) || 0; renderVocabSheet(); };
  });
  /* v3.49：把当前话题的 8 个词伙（英文 — 中文 + 例句）一起复制成纯文本 */
  const vocabCopyGroupBtn = box.querySelector('#vocabCopyGroupBtn');
  if (vocabCopyGroupBtn) vocabCopyGroupBtn.onclick = () => {
    const items = Array.isArray(pack.items) ? pack.items : [];
    const lines = [`【慢慢说 · 话题词伙】${pack.name}（${pack.tag || 'Part 1 / 2 / 3'}）`, ''];
    items.forEach(([en, zh, ex], i) => {
      lines.push(`${i + 1}. ${en} — ${zh}`);
      if (ex) lines.push(`   例句：${ex}`);
    });
    copyPlainText(lines.join('\n'), `已复制本组 ${items.length} 个词伙`);
  };
  box.querySelectorAll('.vp-play').forEach(btn => {
    btn.onclick = () => {
      const it = pack.items[Number(btn.dataset.i)];
      if (!it) return;
      if (btn.dataset.kind === 'ex') speak(it[2], btn); else speak(it[0], btn);
    };
  });
  box.querySelectorAll('.vp-save').forEach(btn => {
    btn.onclick = async () => {
      const it = pack.items[Number(btn.dataset.i)];
      if (!it) return;
      const ok = await addPhrase(it[0] + ' — ' + it[1], '话题词伙');
      if (ok) { btn.textContent = '★ 已收藏'; btn.classList.add('saved'); }
    };
  });
}

/* 跳到某个自建主题（导入成功后 / 列表里点「去练习」），清掉筛选并展开它所在的「更多类别」分组 */
function focusTopicById(id, part) {
  const p = Number(part) === 2 ? 2 : Number(part) === 3 ? 3 : 1;
  const arr = p === 2 ? PART2 : p === 3 ? PART3 : PART1;
  const idx = arr.findIndex(x => x.id === id);
  if (idx < 0) return false;
  state.view = p === 2 ? 'part2' : p === 3 ? 'part3' : 'part1';
  const st = p === 2 ? state.p2 : p === 3 ? state.p3 : state.p1;
  st.topic = idx;
  if (p !== 2) st.qi = 0;
  state.catFilter = 'all';
  state.search = '';
  state.status = 'all';
  state.editing = false;
  render();
  savePos();
  return true;
}

/* v3.36：导入面板「填入示例 JSON」用的双示例（part 1 快问 + part 2 话题卡），只填充不直接导入 */
const BANK_IMPORT_SAMPLE = {
  topics: [
    {
      part: 1,
      name: '示例：我的专业',
      en: 'My Major',
      questions: [
        { zh: '你为什么选这个专业？', en: 'Why did you choose your major?', sample: 'I chose it mainly because I have always been curious about how things work, and the courses let me build real projects step by step.' },
        { zh: '你觉得这个专业最难的地方是什么？', en: 'What is the hardest part of your major?', sample: 'The hardest part is probably the group projects, because everyone has a different schedule and we have to communicate clearly to finish on time.' }
      ]
    },
    {
      part: 2,
      name: '示例：一次难忘的旅行',
      en: 'A memorable trip',
      cue: 'Describe a trip you will never forget.',
      bullets: ['where you went', 'who you went with', 'what you did there', 'why it was memorable'],
      sample: "I'd like to talk about a trip to Hangzhou with my parents last autumn. We walked around West Lake, tried local tea and watched the sunset. It was memorable because I had not travelled with my parents for years, and we really slowed down and enjoyed each other's company."
    }
  ]
};

function renderBank() {
  const box = document.getElementById('bankModal');
  const mine = BANK.length;
  const curViewPart = state.view === 'part2' ? 2 : state.view === 'part3' ? 3 : 1;
  const partLabel = (p) => `${PART_META['part' + p].icon} ${esc(navName('part' + p))}`;
  box.innerHTML = `
    <div class="modal-head">
      <span class="modal-title">我的题库<span class="ai-badge-cur">${mine} 个自建主题</span></span>
      <button class="modal-close" id="bkClose" type="button" aria-label="关闭">×</button>
    </div>
    <div class="ai-body">
      <p class="ai-lead">每个主题按 <code>part</code> 归到三个练习分类之一：<b>1 = ${partLabel(1)}（Part 1）</b>、<b>2 = ${partLabel(2)}（Part 2）</b>、<b>3 = ${partLabel(3)}（Part 3）</b>。导入后会自动跳到对应分类并选中新题，归在「📦 更多类别 · 我的题库」分组里，和内置题一样能练、能复盘、能导出。</p>

      <div class="bk-target">
        <label for="bkTargetPart">JSON 里没写 <code>part</code> 的题，统一归到</label>
        <select id="bkTargetPart" aria-label="默认导入到哪个练习分类">
          <option value="1" ${curViewPart === 1 ? 'selected' : ''}>☕ ${esc(navName('part1'))}（Part 1 · 快问快答）</option>
          <option value="2" ${curViewPart === 2 ? 'selected' : ''}>🎴 ${esc(navName('part2'))}（Part 2 · 话题卡独白）</option>
          <option value="3" ${curViewPart === 3 ? 'selected' : ''}>💬 ${esc(navName('part3'))}（Part 3 · 深度讨论）</option>
        </select>
      </div>

      <div class="ai-foot" style="margin-top:12px">
        <button class="ai-btn" id="bkTpl" type="button">下载模板</button>
        <button class="ai-btn" id="bkSample" type="button" title="把 part 1 快问 + part 2 话题卡示例填进下方输入框，先看预览再点「导入」">填入示例 JSON</button>
        <button class="ai-btn" id="bkExport" type="button">导出我的题库</button>
        <button class="ai-btn" id="bkFile" type="button">选文件导入</button>
        <input type="file" id="bkFileInput" accept=".json" style="display:none" aria-label="选择题库 JSON 文件">
        <span class="ai-status" id="bkStatus"></span>
      </div>

      <div class="ai-field" style="margin-top:14px">
        <label>或者直接粘贴 JSON（格式见模板）</label>
        <textarea id="bkText" spellcheck="false" placeholder='{"topics":[{"part":1,"name":"我的专业","questions":[{"zh":"你为什么选这个专业？","sample":"I chose it because ..."}]}]}' aria-label="粘贴或编辑题库 JSON" style="width:100%;min-height:130px;border:1px solid var(--line);border-radius:10px;background:var(--panel-2);padding:10px 12px;font-family:ui-monospace,Consolas,monospace;font-size:12px;line-height:1.7;outline:none;resize:vertical"></textarea>
      </div>
      <div class="bk-preview" id="bkPreview">粘贴 JSON 或选文件后，这里会实时显示每个主题将归到哪个分类。</div>
      <div class="ai-foot" style="margin-top:8px">
        <button class="ai-btn primary" id="bkImport" type="button">导入</button>
        <span class="hint" style="margin:0">part 1/3 用 questions，part 2 用 cue + bullets；最多一次 100 个主题。</span>
      </div>

      <div class="ai-sep"></div>
      <div class="ai-sec-title"><span>我导入的主题（点「去练习」直接定位）</span></div>
      <div id="bkList" style="max-height:220px;overflow:auto">
        ${mine ? BANK.map(t => {
          const p = Number(t.part) || customPartOf(t.id);
          return `
          <div class="bk-row">
            <span class="bk-part" title="对应 Part ${p}">${PART_META['part' + p].icon} ${esc(navName('part' + p))}</span>
            <span class="bk-name">${esc(t.name)}</span>
            <span class="bk-count">${(t.qs || []).length} ${p === 2 ? '篇' : '题'}</span>
            <button class="ai-btn bk-go" data-id="${esc(t.id)}" data-part="${p}" type="button">去练习</button>
            <button class="ai-btn bk-del" data-id="${esc(t.id)}" type="button">删除</button>
          </div>`;
        }).join('') : '<div class="sheet-empty" style="padding:16px 10px 12px"><div class="sheet-empty-ic">📥</div><b>还没有导入过自建主题</b><p>点上方「下载模板」照着示例填，或直接粘贴 JSON /「选文件导入」；内置题库不受影响。</p></div>'}
      </div>
    </div>`;

  const $b = id => document.getElementById(id);
  const targetPart = () => {
    const v = Number($b('bkTargetPart').value);
    return v === 2 || v === 3 ? v : 1;
  };
  const status = (t, tone) => {
    const n = $b('bkStatus');
    n.textContent = t || '';
    n.className = 'ai-status' + (tone ? ' ' + tone : '');
  };
  const updatePreview = () => {
    const pv = $b('bkPreview');
    if (!pv) return;
    const raw = $b('bkText').value.trim();
    if (!raw) {
      pv.className = 'bk-preview';
      pv.textContent = '粘贴 JSON 或选文件后，这里会实时显示每个主题将归到哪个分类。';
      return;
    }
    let data;
    try { data = JSON.parse(raw); } catch (e) {
      pv.className = 'bk-preview bad';
      pv.textContent = 'JSON 还没写对：' + String(e.message || '').slice(0, 80) + '（对照「下载模板」检查引号和逗号后会自动刷新预览）';
      return;
    }
    const rawTopics = Array.isArray(data) ? data : (data && data.topics) || [];
    if (!Array.isArray(rawTopics) || !rawTopics.length) {
      pv.className = 'bk-preview bad';
      pv.textContent = '里面没有 topics 数组，或者 topics 是空的 —— 点「下载模板」看看标准格式。';
      return;
    }
    const count = { 1: 0, 2: 0, 3: 0 };
    let filled = 0, badPart = 0, badName = 0;
    const names = [];
    rawTopics.forEach(t => {
      if (!t || typeof t !== 'object' || Array.isArray(t)) { badPart++; return; }
      const raw = t.part;
      const missing = raw === undefined || raw === null || raw === '';
      const pn = missing ? targetPart() : Number(raw);
      if (missing) filled++;
      if (pn === 1 || pn === 2 || pn === 3) count[pn]++; else badPart++;
      if (!String(t.name || '').trim()) badName++;
      if (names.length < 4 && String(t.name || '').trim()) names.push(String(t.name).trim());
    });
    const bits = [1, 2, 3].filter(p => count[p]).map(p => `${partLabel(p)} <b>${count[p]}</b> 个`);
    pv.className = 'bk-preview' + (badPart || badName ? ' bad' : '');
    const warn = [
      badPart ? `${badPart} 个主题的 part 不是 1/2/3` : '',
      badName ? `${badName} 个主题缺 name` : ''
    ].filter(Boolean);
    pv.innerHTML = `<div class="bk-pv-head">将导入 <b>${rawTopics.length}</b> 个主题：${bits.join(' · ') || '（暂时没有可归类的主题）'}</div>
      <div class="bk-pv-sub">${filled ? `其中 ${filled} 个没写 part，按上面选的归到「${partLabel(targetPart())}」；` : ''}导入后会出现在对应分类的「📦 更多类别 · 我的题库」里${names.length ? '：' + names.map(esc).join('、') + (rawTopics.length > names.length ? '…' : '') : ''}${warn.length ? ` · <em>⚠ ${warn.join('，')}</em>` : ''}</div>`;
  };
  $b('bkClose').onclick = closeBank;
  $b('bkText').addEventListener('input', updatePreview);
  $b('bkTargetPart').addEventListener('change', updatePreview);

  $b('bkTpl').onclick = async () => {
    try {
      const d = await apiGet('/api/topics/template');
      downloadJSON(d, '慢慢说-题库模板.json');
      status('模板已下载', 'ok');
    } catch (e) { status('下载失败：' + e.message, 'err'); }
  };

  $b('bkSample').onclick = () => {
    $b('bkText').value = JSON.stringify(BANK_IMPORT_SAMPLE, null, 2);
    updatePreview();
    status('已填入示例 JSON：确认上方预览无误后，点「导入」才会真正加入题库', 'ok');
    try { $b('bkText').focus(); $b('bkText').setSelectionRange(0, 0); $b('bkText').scrollTop = 0; } catch (e) {}
  };

  $b('bkExport').onclick = async () => {
    try {
      const d = await apiGet('/api/topics/export?scope=mine');
      if (!d.topics || !d.topics.length) { status('还没导入过题库', ''); return; }
      downloadJSON(d, '慢慢说-我的题库.json');
      status('已导出', 'ok');
    } catch (e) { status('导出失败：' + e.message, 'err'); }
  };

  $b('bkFile').onclick = () => $b('bkFileInput').click();
  $b('bkFileInput').onchange = async (ev) => {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    $b('bkText').value = await f.text();
    ev.target.value = '';
    updatePreview();
    status('文件已读取，确认预览无误后点「导入」', '');
  };

  $b('bkImport').onclick = async () => {
    let data;
    const raw = $b('bkText').value.trim();
    if (!raw) { status('先把 JSON 贴进来，或点「选文件导入」', 'err'); return; }
    try {
      data = JSON.parse(raw);
    } catch (e) {
      status('JSON 格式不对：' + e.message.slice(0, 60), 'err');
      return;
    }
    const rawTopics = Array.isArray(data) ? data : (data.topics || []);
    if (!rawTopics.length) { status('里面没有 topics 数组', 'err'); return; }
    /* 没写 part 的主题按上面选的默认分类补上；写了的保持原样 */
    const defPart = targetPart();
    const topics = rawTopics.map(t => {
      if (!t || typeof t !== 'object' || Array.isArray(t)) return t;
      if (t.part === undefined || t.part === null || t.part === '') return Object.assign({}, t, { part: defPart });
      return t;
    });
    status('导入中…', '');
    try {
      const r = await apiSend('POST', '/api/topics/import', { topics });
      mergeBankTopics(topics.map((t, i) => ({
        _id: (r.imported[i] || {}).id,
        part: t.part,
        name: (r.imported[i] || {}).name || t.name,
        en: t.en,
        cue: t.cue,
        bullets: t.bullets,
        sample: t.sample,
        questions: t.questions || t.qs || []
      })));
      paintBankDot();
      if (r.stats) SERVER_STATS = r.stats;
      const okMsg = `导入成功：${r.count} 个主题`;
      /* 导入后直接跳到第一个新主题，所在的「更多类别」分组会自动展开，不会让用户找不到 */
      const firstImp = r.imported && r.imported[0];
      if (firstImp && firstImp.id) focusTopicById(firstImp.id, topics[0].part);
      renderBank();
      const fresh = document.getElementById('bkStatus');
      if (fresh) { fresh.textContent = okMsg; fresh.className = 'ai-status ok'; }
    } catch (e) {
      status('导入失败：' + e.message + '（检查 JSON 格式和字段后可以再点一次「导入」重试）', 'err');
    }
  };

  box.querySelectorAll('.bk-go').forEach(btn => {
    btn.onclick = () => {
      if (focusTopicById(btn.dataset.id, btn.dataset.part)) {
        closeBank();
        toast('已定位到「' + (btn.closest('.bk-row')?.querySelector('.bk-name')?.textContent || '新题') + '」');
      }
    };
  });

  box.querySelectorAll('.bk-del').forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.id;
      if (btn.dataset.confirm !== '1') {
        btn.dataset.confirm = '1';
        btn.textContent = '确定删除？';
        setTimeout(() => { if (btn.isConnected) { btn.dataset.confirm = ''; btn.textContent = '删除'; } }, 3000);
        return;
      }
      try {
        const delRes = await apiSend('DELETE', '/api/topics/' + encodeURIComponent(id));
        if (delRes && delRes.stats) SERVER_STATS = delRes.stats;
        const arrs = [PART1, PART2, PART3];
        arrs.forEach(arr => {
          for (let i = arr.length - 1; i >= 0; i--) if (arr[i].id === id) arr.splice(i, 1);
        });
        for (let i = BANK.length - 1; i >= 0; i--) if (BANK[i].id === id) BANK.splice(i, 1);
        Object.keys(HIST).forEach(k => { if (k.startsWith(id + '#')) delete HIST[k]; });
        Array.from(FAV).forEach(k => { if (k.startsWith(id + '#')) FAV.delete(k); });
        saveFavLocal();
        if (store.answers) {
          Object.keys(store.answers).forEach(k => { if (k.startsWith(id + '#')) delete store.answers[k]; });
          saveStore();
        }
        paintBankDot();
        renderBank();
        render();
      } catch (e) { status('删除失败：' + e.message, 'err'); }
    };
  });

  if (!BANK.length) paintBankDot();
}

document.addEventListener('click', (e) => {
  if (e.target.closest('#setOpen')) openSettings();
  if (e.target.closest('#bankOpen')) openBank();
  if (e.target.closest('#phrasesOpen')) openPhrasesSheet();
  if (e.target.closest('#dailySongBtn')) openDailySong();
  if (e.target.closest('#mockBtn')) startMockExam();
  if (e.target.closest('#vocabOpenBtn2')) openVocabSheet();
  if (e.target.closest('#topMenu')) openMenu();
  if (e.target.id === 'setOverlay') closeSettings();
  if (e.target.id === 'bankOverlay') closeBank();
  if (e.target.id === 'sheetOverlay') closeReportSheet();
  if (e.target.id === 'menuOverlay') closeMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (document.getElementById('sheetOverlay')?.classList.contains('show')) { closeReportSheet(); return; }
  if (document.getElementById('aiOverlay')?.classList.contains('show')) { try { closeAI(); } catch (err) {} return; }
  if (document.getElementById('setOverlay')?.classList.contains('show')) closeSettings();
  if (document.getElementById('bankOverlay')?.classList.contains('show')) closeBank();
  if (document.getElementById('menuOverlay')?.classList.contains('show')) closeMenu();
});

/* ---------------- 无障碍焦点管理（v3.15）：弹层打开时焦点移入、关闭后还原、Tab 在弹层内循环 ---------------- */
(function setupA11yFocus() {
  if (typeof MutationObserver === 'undefined') return;
  const ids = ['overlay', 'aiOverlay', 'setOverlay', 'bankOverlay', 'sheetOverlay', 'menuOverlay', 'loginOverlay', 'onboardOverlay'];
  const PRIORITY = ['onboardOverlay', 'loginOverlay', 'menuOverlay', 'sheetOverlay', 'aiOverlay', 'setOverlay', 'bankOverlay', 'overlay'];
  const state = { open: null, prev: null, timer: 0 };
  const isOpen = el => !!(el && el.classList.contains('show'));
  const pickTop = () => {
    for (const id of PRIORITY) {
      const el = document.getElementById(id);
      if (isOpen(el)) return el;
    }
    return null;
  };
  const focusableSel = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const focusables = (ov) => Array.from(ov.querySelectorAll(focusableSel)).filter(el => el.offsetParent !== null || el === document.activeElement);
  const focusFirst = (ov) => {
    if (!ov || ov.contains(document.activeElement)) return;
    const target = ov.querySelector('.modal-close, [data-autofocus], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
    if (target) { try { target.focus({ preventScroll: true }); } catch (e) {} }
  };
  const apply = () => {
    const top = pickTop();
    if (top && top !== state.open) {
      if (!state.open && !top.contains(document.activeElement)) state.prev = document.activeElement;
      state.open = top;
      clearTimeout(state.timer);
      state.timer = setTimeout(() => { if (state.open === top) focusFirst(top); }, 25);
    } else if (!top && state.open) {
      state.open = null;
      clearTimeout(state.timer);
      const prev = state.prev;
      state.prev = null;
      if (prev && prev.isConnected && typeof prev.focus === 'function') { try { prev.focus({ preventScroll: true }); } catch (e) {} }
    } else if (top && top === state.open && !top.contains(document.activeElement)) {
      clearTimeout(state.timer);
      state.timer = setTimeout(() => { if (state.open === top && !top.contains(document.activeElement)) focusFirst(top); }, 25);
    }
  };
  const mo = new MutationObserver(apply);
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) mo.observe(el, { attributes: true, attributeFilter: ['class'] });
  });
  /* 焦点逃出最上层弹层时拉回弹层内（不拦 toast 等非焦点元素） */
  document.addEventListener('focusin', (e) => {
    if (!state.open) return;
    if (state.open.contains(e.target)) return;
    const f = focusables(state.open);
    if (f.length) { try { f[0].focus({ preventScroll: true }); } catch (err) {} }
  });
  /* Tab / Shift+Tab 在弹层内循环 */
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !state.open) return;
    const f = focusables(state.open);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !state.open.contains(active))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (active === last || !state.open.contains(active))) { e.preventDefault(); first.focus(); }
  });
})();

/* ---------------- 绑定 ---------------- */
document.addEventListener('click', (e) => {
  const ex = e.target.closest('#exportBtn');
  if (ex) exportText();
  const exAll = e.target.closest('#exportAllBtn');
  if (exAll) exportAllAnswers();
  if (e.target.closest('#searchClear')) {
    state.search = '';
    render();
    const inp = $('#searchInput');
    if (inp) inp.focus();
  }
  if (e.target.closest('#guideClose')) {
    document.getElementById('guide').classList.add('hide');
    localStorage.setItem('manshuo.guide', '1');
  }
  if (e.target.closest('#guideOpen')) openOnboarding();
});
/* 搜索：防抖 150ms，中文输入法合成期间不重绘，避免打断拼音输入 */
let searchTimer = null;
let searchComposing = false;
function applySearchView() {
  const old = document.getElementById('searchInput');
  const pos = old ? old.selectionStart : null;
  render();
  const inp = $('#searchInput');
  if (inp) {
    inp.focus();
    if (pos != null) { try { inp.setSelectionRange(pos, pos); } catch (e) {} }
  }
}
document.addEventListener('compositionstart', (e) => {
  if (e.target && e.target.id === 'searchInput') searchComposing = true;
});
document.addEventListener('compositionend', (e) => {
  if (e.target && e.target.id === 'searchInput') {
    searchComposing = false;
    state.search = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applySearchView, 0);
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'searchInput') {
    state.search = e.target.value;
    if (e.isComposing || searchComposing) return;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applySearchView, 150);
  }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'statusSel') { state.status = e.target.value; render(); }
  if (e.target.id === 'catFilterSel') { state.catFilter = e.target.value; render(); }
  if (e.target.id === 'catSel') {
    state.view = e.target.value;
    state.editing = false;
    render();
    savePos();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (onboardShown()) { closeOnboarding(); return; }
    closePractice();
  }
});

/* ---------------- 搜索与输入框 Esc 增强（v3.35，捕获阶段优先于全局 Esc 关闭弹层） ---------------- */
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.isComposing) return;
  const t = e.target;
  if (!t || !t.id) return;
  if (t.id === 'searchInput') {
    e.preventDefault();
    e.stopPropagation();
    if (t.value || state.search) {
      t.value = '';
      state.search = '';
      render();
      const ne = document.getElementById('searchInput');
      if (ne) { try { ne.focus(); ne.setSelectionRange(0, 0); } catch (err) {} }
      toast('已清空搜索（Esc）');
    } else {
      t.blur();
    }
    return;
  }
  if (t.id === 'phSearch' || t.id === 'phInput') {
    /* 输入框为空时不拦截：交给全局 Esc 关闭表达本面板 */
    if (!t.value) return;
    e.preventDefault();
    e.stopPropagation();
    t.value = '';
    if (t.id === 'phSearch') {
      t.dispatchEvent(new Event('input', { bubbles: true }));
      toast('已清空表达本搜索（Esc）');
    }
  }
}, true);

/* ---------------- 快捷键帮助（v3.26）与全局快捷键 ---------------- */
function openShortcutHelp() {
  stopSpeak(true);
  cleanupIntensive();
  const rows = [
    ['Ctrl / ⌘ + K', '聚焦左侧搜索框（当前不在练习分类页时自动切到热身快问；会先关掉设置 / 题库 / 菜单等浮层）'],
    ['?', '打开快捷键帮助（输入框、下拉框、可编辑区域里不触发；浮层打开时不叠加）'],
    ['F', '收藏 / 取消收藏当前题目（练习分类页，浮层打开时不触发）'],
    ['Alt + ← / →', '上一题 / 下一题（练习分类页切换主题，不改变当前编辑状态）'],
    ['空格 / 回车', '练习浮层：开始计时 → 开始作答 → 结束作答（焦点在按钮、输入框、折叠标题或可点击句子上时不拦截）'],
    ['Esc', '逐层关闭当前弹层 / 面板 / 新手引导；搜索框有内容时先清空并保持焦点（再按失焦）；表达本搜索框 / 手动添加输入框也是先清空、空时再关面板'],
    ['Enter', '在手动添加表达、登录、模型密钥等输入框里提交'],
    ['Tab', '在表达本 / 高分表达里聚焦句子后按回车或空格朗读；聚焦口语要点标签后按 ← / → / Home / End 切换；历史复盘可 Tab 到「再练这道题」/ 复制 / 导出'],
    ['← / → / Home / End', '口语要点 · 答题法则三个标签（热身快问 / 话题卡独白 / 深度讨论）之间循环切换，Home / End 跳到首尾'],
  ];
  const html = `<p class="ai-lead">键盘也能把整套流程走完。下面这些快捷键在页面任意位置可用（输入框、下拉框和可编辑区域里不会误触发）。</p>
    <div class="sc-list">${rows.map(([k, d]) => `<div class="sc-row"><span class="sc-keys">${k.split(' / ').map(x => `<kbd>${esc(x)}</kbd>`).join(' / ')}</span><span class="sc-desc">${esc(d)}</span></div>`).join('')}</div>
    <div class="hint" style="margin-top:12px;text-align:left">💡 也可以点左下角「我的设置 → 快捷键帮助」或菜单最下面的「⌨️ 快捷键帮助」随时打开本页；按 Esc 或点右上角 × 关闭。</div>`;
  const box = sheetShell('⌨️ 快捷键帮助', '键盘更快', html);
  if (!box) return;
}
function shortcutTypingTarget(e) {
  const t = e.target;
  return !!(t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]'));
}
function shortcutOverlayOpen() {
  return !!document.querySelector('.overlay.show') || !!document.getElementById('onboardOverlay')?.classList.contains('show');
}
document.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  const mod = e.ctrlKey || e.metaKey;
  const key = String(e.key || '').toLowerCase();
  /* Ctrl/⌘ + K：聚焦搜索 */
  if (mod && !e.altKey && key === 'k') {
    /* v3.30：登录 / 新手引导 / 练习浮层打开时也不让浏览器抢走 Ctrl+K（避免焦点跳到地址栏），但不穿透浮层 */
    if (document.getElementById('loginOverlay')?.classList.contains('show') ||
        document.getElementById('onboardOverlay')?.classList.contains('show') ||
        document.getElementById('overlay')?.classList.contains('show')) { e.preventDefault(); return; }
    e.preventDefault();
    try { if (document.getElementById('sheetOverlay')?.classList.contains('show')) closeReportSheet(); } catch (err) {}
    try { if (document.getElementById('setOverlay')?.classList.contains('show')) closeSettings(); } catch (err) {}
    try { if (document.getElementById('bankOverlay')?.classList.contains('show')) closeBank(); } catch (err) {}
    try { if (document.getElementById('menuOverlay')?.classList.contains('show')) closeMenu(); } catch (err) {}
    try { if (document.getElementById('aiOverlay')?.classList.contains('show') && typeof closeAI === 'function') closeAI(); } catch (err) {}
    if (!['part1', 'part2', 'part3'].includes(state.view)) { state.view = 'part1'; render(); }
    const inp = document.getElementById('searchInput');
    if (inp) { try { inp.scrollIntoView({ block: 'center' }); inp.focus(); inp.select(); } catch (err) {} }
    return;
  }
  if (e.altKey && !mod) {
    if (key !== 'arrowleft' && key !== 'arrowright') return;
    if (shortcutTypingTarget(e) || shortcutOverlayOpen()) return;
    if (!['part1', 'part2', 'part3'].includes(state.view)) return;
    const d = currentData();
    if (d.list.length < 2) return;
    e.preventDefault();
    const dir = key === 'arrowright' ? 1 : -1;
    d.st.topic = (d.st.topic + dir + d.list.length) % d.list.length;
    if (state.view !== 'part2') d.st.qi = 0;
    state.editing = false;
    render();
    savePos();
    toast((dir > 0 ? '下一题：' : '上一题：') + d.list[d.st.topic].name);
    return;
  }
  if (mod) return;
  if (shortcutTypingTarget(e)) return;
  if (e.key === '?') {
    if (shortcutOverlayOpen()) return;
    e.preventDefault();
    openShortcutHelp();
    return;
  }
  if (key === 'f') {
    if (shortcutOverlayOpen()) return;
    if (!['part1', 'part2', 'part3'].includes(state.view)) return;
    const fb = document.getElementById('favBtn');
    if (!fb) return;
    const d = currentData();
    const t = d.list[d.st.topic];
    const qi = state.view === 'part2' ? 0 : Math.min(d.st.qi, Math.max(0, (t.qs || []).length - 1));
    const fkey = answerKey(t.id, qi);
    e.preventDefault();
    /* v3.30：等收藏请求真正完成后再提示，避免异步切换未完成时 toast 永远显示「已取消收藏」 */
    toggleFavorite(fkey, true).then(added => {
      if (added === true) toast('已收藏当前题（F）');
      else if (added === false) toast('已取消收藏当前题（F）');
    }).catch(() => {});
  }
});

/* ---------------- 新手引导（聚光灯分步导览） ----------------
   每一步用一个动态画框框住页面上对应的区域，卡片跟着框出现在旁边；
   窄屏时卡片变成底部抽屉，画框仍然框住目标。 */
const ONBOARD_STEPS = [
  {
    icon: '🎙️', title: '欢迎来到「慢慢说」',
    desc: '一个装在自己电脑上的雅思口语练习站：按考试节奏开口说、自动转写、复盘打分。',
    tips: [
      '题库已内置 <b>45 个类型 · 538 主题 · 11,469 道</b>口语题',
      '答案、录音和密钥都只存在这台电脑里',
    ],
    target: '.brand', place: 'right', pad: 12,
  },
  {
    icon: '📚', title: '左边：选练习分类和话题',
    desc: '左边按「三大分类 → 大类 → 小类」找题：热身快问 / 话题卡独白 / 深度讨论，对应考试第 1 / 2 / 3 关。',
    tips: [
      '<b>三大分类</b>：热身快问（Part 1）→ 话题卡独白（Part 2）→ 深度讨论（Part 3）',
      '左侧列表按 <b>大类</b> 分组（如生活日常、人与情感），点组标题可收起；下拉框可按小类筛选',
      '不知道练什么，点右上角 <b>随机一题</b>',
    ],
    target: '#topicPanel', place: 'right', pad: 8,
  },
  {
    icon: '📖', title: '右边：题目、范文和答题逻辑',
    desc: '选中的话题会显示在这块：中英文题目、答题逻辑和参考范文。',
    tips: [
      '点 <b>编辑答案</b> 写下自己的回答，会自动保存',
      '点 <b>听示范</b> 听范文；点 <b>☆ 收藏</b> 标重点题',
      '没有范文的题也能练：写下回答，或直接开口说',
    ],
    target: '#answerPanel', place: 'left', pad: 8,
  },
  {
    icon: '🎤', title: '点「开始练习」，像考试一样开口说',
    desc: '点这里进入计时：先准备，再开口说，时间到自动结束；不想录音也能直接复盘。',
    tips: [
      '热身快问 / 深度讨论：准备 15 秒 · 作答 45 秒；话题卡独白：准备 60 秒 · 作答 120 秒',
      '练习窗口里按 <b>空格 / 回车</b> 快捷开始或结束',
      '练完点 <b>生成复盘</b>，看 9 分制总分、四项分数和改进建议',
    ],
    target: '#practiceBtn', place: 'bottom', pad: 12,
  },
  {
    icon: '📈', title: '顶部：三大分类、今日目标和 7 天趋势',
    desc: '上面三张卡片就是你的三个口语练习分类，点一下直接切过去；今日目标和打卡统计也在这块。',
    tips: [
      '点顶部卡片切换 <b>热身快问 / 话题卡独白 / 深度讨论</b>',
      '在「我的设置」里填考试日期、目标分和每日目标；最近 7 天练习量会画成柱状图',
    ],
    target: '#stats', place: 'bottom', pad: 8,
  },
  {
    icon: '⚙️', title: '左下角：设置、密钥与我的题库',
    desc: '先填好考试日期和每日目标，就可以开始第一题了。别怕说错，先开口说满 30 秒！',
    titleNarrow: '右上角「☰ 菜单」：设置、密钥与题库',
    descNarrow: '先点「☰ 菜单」填好考试日期和每日目标，就可以开始第一题了。别怕说错，先开口说满 30 秒！',
    tips: [
      '<b>我的设置</b>：考试日期、目标分、每日目标、提示音、重看引导',
      '<b>模型与密钥</b>：可接 DeepSeek 等 AI 点评（不接也能用本地评分）',
      '<b>我的题库</b>：导入自己的题；窄屏请点右上角「☰ 菜单」',
    ],
    target: ['.side-foot', '#topMenu'], place: 'right', pad: 10,
  },
];
const ONBOARD_LAST = ONBOARD_STEPS.length - 1;
let onboardStep = 0;
let onboardRaf = 0;
let onboardNarrow = null;
function onboardKey() { return scopedKey('manshuo.onboard.v1'); }
function onboardShown() {
  return !!document.getElementById('onboardOverlay')?.classList.contains('show');
}
function onboardEls() {
  return {
    overlay: document.getElementById('onboardOverlay'),
    spot: document.getElementById('onboardSpot'),
    card: document.getElementById('onboardCard'),
  };
}
function onboardRect(target) {
  const list = Array.isArray(target) ? target : [target];
  for (const sel of list) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 2 && r.height > 2) return { el, r };
  }
  return null;
}
/* 目标不在视野里时先把页面滚到合适位置（窄屏把目标留在卡片上方） */
function prepareOnboardView() {
  const { card } = onboardEls();
  const step = ONBOARD_STEPS[onboardStep];
  const sheet = window.innerWidth <= 760;
  card?.classList.toggle('sheet', sheet);
  const found = step.target ? onboardRect(step.target) : null;
  if (!found) return;
  const r = found.r, vh = window.innerHeight;
  const bottomLimit = sheet ? vh - Math.min(card?.offsetHeight || 0, vh * 0.52) - 24 : vh - 16;
  if (r.top >= 12 && r.bottom <= bottomLimit) return;
  const wantTop = sheet ? 64 : Math.max(12, (vh - Math.min(r.height, vh - 24)) / 2);
  window.scrollTo({ top: Math.max(0, window.scrollY + r.top - wantTop), behavior: 'auto' });
}
function scheduleOnboardPos() {
  if (onboardRaf) return;
  onboardRaf = requestAnimationFrame(() => {
    onboardRaf = 0;
    if (!onboardShown()) return;
    /* 跨过窄屏断点时刷新文案（例如「左下角」→「右上角菜单」） */
    if (onboardNarrow !== (window.innerWidth <= 760)) renderOnboarding();
    positionOnboarding();
  });
}
function positionOnboarding() {
  const { overlay, spot, card } = onboardEls();
  if (!overlay || !card || !overlay.classList.contains('show')) return;
  const step = ONBOARD_STEPS[onboardStep];
  const vw = window.innerWidth, vh = window.innerHeight;
  const m = 12, gap = 16;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const sheet = vw <= 760;
  card.classList.toggle('sheet', sheet);
  const cw = card.offsetWidth, ch = card.offsetHeight;
  card.dataset.arrow = 'none';
  const found = step.target ? onboardRect(step.target) : null;

  /* 没有可高亮的目标：全屏遮罩 + 居中卡片 */
  if (!found) {
    overlay.classList.add('full');
    spot.style.opacity = '0';
    if (sheet) {
      card.style.left = '8px'; card.style.right = '8px';
      card.style.top = 'auto'; card.style.bottom = '8px';
    } else {
      card.style.right = 'auto'; card.style.bottom = 'auto';
      card.style.left = Math.round((vw - cw) / 2) + 'px';
      card.style.top = Math.round(clamp((vh - ch) / 2, m, Math.max(m, vh - ch - m))) + 'px';
    }
    return;
  }
  overlay.classList.remove('full');

  /* 动态画框：框住目标（带内边距、不超出视口） */
  const pad = step.pad ?? 10;
  const r = found.r;
  const x = clamp(r.left - pad, 4, vw - 4);
  const y = clamp(r.top - pad, 4, vh - 4);
  const w = Math.max(0, clamp(r.right + pad, 4, vw - 4) - x);
  const h = Math.max(0, clamp(r.bottom + pad, 4, vh - 4) - y);
  spot.style.left = Math.round(x) + 'px';
  spot.style.top = Math.round(y) + 'px';
  spot.style.width = Math.round(w) + 'px';
  spot.style.height = Math.round(h) + 'px';
  spot.style.borderRadius = Math.round(Math.min(18, Math.max(8, Math.min(w, h) / 4))) + 'px';
  spot.style.opacity = '1';

  /* 窄屏：卡片固定在底部 */
  if (sheet) {
    card.style.left = '8px'; card.style.right = '8px';
    card.style.top = 'auto'; card.style.bottom = '8px';
    return;
  }

  /* 桌面：卡片贴着画框放在目标旁边（右 / 左 / 下 / 上），放不下就换边 */
  card.style.right = 'auto'; card.style.bottom = 'auto';
  const space = {
    right: vw - (x + w) - gap - m,
    left: x - gap - m,
    bottom: vh - (y + h) - gap - m,
    top: y - gap - m,
  };
  const need = { right: cw, left: cw, bottom: ch, top: ch };
  const dirs = ['right', 'left', 'bottom', 'top'];
  let want = dirs.includes(step.place) ? step.place : null;
  if (!want || space[want] < need[want]) {
    want = (want && space[want] >= need[want] ? want : null)
      || dirs.find(d => space[d] >= need[d])
      || dirs.slice().sort((a, b) => space[b] - space[a])[0];
  }
  let left, top;
  if (want === 'right') { left = x + w + gap; top = y + h / 2 - ch / 2; }
  else if (want === 'left') { left = x - gap - cw; top = y + h / 2 - ch / 2; }
  else if (want === 'bottom') { left = x + w / 2 - cw / 2; top = y + h + gap; }
  else { left = x + w / 2 - cw / 2; top = y - gap - ch; }
  left = clamp(left, m, Math.max(m, vw - cw - m));
  top = clamp(top, m, Math.max(m, vh - ch - m));
  if (want === 'right' || want === 'left') {
    card.style.setProperty('--arrow-y', Math.round(clamp(y + h / 2 - top, 22, Math.max(22, ch - 22))) + 'px');
  } else {
    card.style.setProperty('--arrow-x', Math.round(clamp(x + w / 2 - left, 22, Math.max(22, cw - 22))) + 'px');
  }
  card.dataset.arrow = want;
  card.style.left = Math.round(left) + 'px';
  card.style.top = Math.round(top) + 'px';
}
function openOnboarding() {
  const { overlay } = onboardEls();
  if (!overlay) return;
  /* 引导里的「左边题库 / 右边答题 / 开始练习」需要在练习页才能高亮 */
  if (state.view !== 'part1' && state.view !== 'part2' && state.view !== 'part3') {
    state.view = 'part1';
    render();
    savePos();
  }
  onboardStep = 0;
  overlay.classList.add('no-anim');
  overlay.classList.add('show');
  renderOnboarding();
  prepareOnboardView();
  positionOnboarding();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => overlay.classList.remove('no-anim'));
  });
}
function closeOnboarding() {
  const { overlay, spot } = onboardEls();
  if (!overlay) return;
  try { localStorage.setItem(onboardKey(), '1'); localStorage.setItem('manshuo.guide', '1'); } catch (e) {}
  overlay.classList.remove('show', 'full');
  if (spot) spot.style.opacity = '0';
  const g = document.getElementById('guide');
  if (g) g.classList.add('hide');
}
function obGo(n) {
  onboardStep = Math.max(0, Math.min(ONBOARD_LAST, n));
  renderOnboarding();
  requestAnimationFrame(() => {
    prepareOnboardView();
    positionOnboarding();
  });
}
function renderOnboarding() {
  const { card } = onboardEls();
  if (!card) return;
  const step = ONBOARD_STEPS[onboardStep];
  const last = onboardStep === ONBOARD_LAST;
  onboardNarrow = window.innerWidth <= 760;
  const title = (onboardNarrow && step.titleNarrow) || step.title;
  const desc = (onboardNarrow && step.descNarrow) || step.desc;
  card.innerHTML = `<div class="onboard-inner">
    <div class="onboard-top">
      <span class="onboard-badge">新手引导 · ${onboardStep + 1}/${ONBOARD_STEPS.length}</span>
      <button class="modal-close" id="obClose" type="button" aria-label="关闭引导">×</button>
    </div>
    <div class="onboard-dots">${ONBOARD_STEPS.map((_, i) => `<i class="${i === onboardStep ? 'on' : i < onboardStep ? 'done' : ''}"></i>`).join('')}</div>
    <div class="onboard-head">
      <div class="onboard-hero">${step.icon}</div>
      <div>
        <div class="onboard-kicker">第 ${onboardStep + 1} 步 / 共 ${ONBOARD_STEPS.length} 步</div>
        <h2 class="onboard-title">${esc(title)}</h2>
      </div>
    </div>
    <p class="onboard-desc">${esc(desc)}</p>
    <div class="onboard-tips">${step.tips.map((t, i) => `<div class="onboard-tip"><b>${i + 1}</b><span>${t}</span></div>`).join('')}</div>
    <div class="onboard-actions">
      <button class="btn ghost onboard-skip" id="obSkip" type="button">跳过引导</button>
      <div class="onboard-next">
        ${onboardStep > 0 ? '<button class="btn ghost" id="obPrev" type="button">← 上一步</button>' : ''}
        <button class="btn primary" id="obNext" type="button">${last ? '开始使用 🚀' : '下一步 →'}</button>
      </div>
    </div>
  </div>`;
  document.getElementById('obClose').onclick = closeOnboarding;
  document.getElementById('obSkip').onclick = closeOnboarding;
  const prev = document.getElementById('obPrev');
  if (prev) prev.onclick = () => obGo(onboardStep - 1);
  document.getElementById('obNext').onclick = () => {
    if (last) closeOnboarding();
    else obGo(onboardStep + 1);
  };
}
/* 导览打开时：窗口变化重新定位，← → 切换步骤，Esc 退出 */
window.addEventListener('resize', scheduleOnboardPos);
window.addEventListener('scroll', scheduleOnboardPos, { passive: true });
document.addEventListener('keydown', (e) => {
  if (!onboardShown()) return;
  if (e.key === 'ArrowRight') {
    e.preventDefault();
    if (onboardStep < ONBOARD_LAST) obGo(onboardStep + 1); else closeOnboarding();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    if (onboardStep > 0) obGo(onboardStep - 1);
  }
});

/* ---------------- 启动 ---------------- */
(async function start() {
  paintQuote();
  loadPhrasesLocal();
  paintPhrasesDot();
  hydrateOfflineHist();
  render();
  await boot();
  render();
  try {
    window.__bootMs = Math.round(performance.now());
    const wk = document.getElementById('work');
    if (wk) wk.removeAttribute('aria-busy');
    document.documentElement.dataset.bootMs = String(window.__bootMs);
  } catch (e) {}
  if (localStorage.getItem('manshuo.guide') === '1') {
    const g = document.getElementById('guide');
    if (g) g.classList.add('hide');
  }
  if (location.hash === '#set') openSettings();
  if (location.hash === '#bank') openBank();
  if (location.hash === '#phrases') openPhrasesSheet();
  if (API.on && !API.llm) console.info('[慢慢说] 后端已连接，但还没填 API Key，复盘使用本地规则引擎');
  /* 第一次进入的新用户自动打开分步新手引导 */
  if (API.on && ME && localStorage.getItem(onboardKey()) !== '1') {
    setTimeout(() => { if (!practiceState) openOnboarding(); }, 500);
  }
})();

