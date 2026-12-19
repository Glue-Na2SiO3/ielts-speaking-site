/* 慢慢说 · 浏览器随机操作巡检引擎（v3.17）
 *
 * 用法：把本文件内容粘贴进站点页面控制台（或临时放到 web/ 下 fetch 后间接 eval），
 *      然后 `await __monkeyRun(1000)`；`__miStats` 看动作分布与轮次，`__mi` 看收集到的问题。
 *
 * 覆盖 31 类动作：原有（切导航 / 点话题 / 上下题 / 分类与状态筛选 / 搜索 / 收藏 / 编辑 /
 * 朗读 / 练习开合 / 精听 / 底部弹层随机开合 / 快问快答 / 模考入口 / 今日一练 / 随机 / 要点 tab /
 * 高分表达 / 菜单）＋ v3.2–v3.16 新功能（设置严格度/复盘模式/自动朗读保存、复盘全流程 +
 * 考官追问 + 轻练习/完整切换 + PDF 导出（桩 window.open）、话题标记、草稿保存与恢复、录音裁剪、
 * 精听逐句高亮连播）。每轮结束检查：弹层泄漏、横向滚动、undefined/NaN/[object Object] 文本、
 * 核心 DOM 丢失、非法 view、PROF 标记 / 模式 / 严格度不变量。
 */
(() => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  window.__mi = [];
  window.__note = m => { if (window.__mi.length < 500) window.__mi.push(String(m).slice(0, 320)); };
  window.addEventListener('error', e => window.__note('window.error: ' + (e.message || e.error)));
  window.addEventListener('unhandledrejection', e => window.__note('rejection: ' + (e.reason && (e.reason.message || e.reason))));
  if (!window.__miConsoleHooked) {
    window.__miConsoleHooked = true;
    const oe = console.error;
    console.error = function (...a) { window.__note('console.error: ' + a.map(x => String(x)).join(' ')); oe.apply(console, a); };
  }
  const S = window.__miStats = { actions: {}, rounds: 0, started: Date.now() };
  /* 假语音合成：让朗读 / 连播逐句高亮动作快速结束，不依赖系统语音包，也不会真的出声 */
  let curUtter = null;
  const fakeSynth = {
    speaking: false, paused: false, cancel() { curUtter = null; }, resume() {}, getVoices() { return []; }, addEventListener() {},
    speak(u) { curUtter = u; setTimeout(() => { try { if (curUtter === u && u.onend) u.onend(); } catch (e) {} }, 10); },
  };
  try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: fakeSynth }); } catch (e) {}
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = String(t || ''); } };
  const pick = window.__pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const confirmTmp = fn => { const oc = window.confirm; window.confirm = () => true; try { return fn(); } finally { window.confirm = oc; } };

  function makeWav(sec = 2, sr = 8000) {
    const n = Math.floor(sec * sr), buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
    const wr = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    wr(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); wr(8, 'WAVE'); wr(12, 'fmt '); dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true);
    dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); wr(36, 'data'); dv.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.sin(2 * Math.PI * 330 * i / sr) * 0.2 * 0x7FFF, true);
    return new Blob([buf], { type: 'audio/wav' });
  }
  const BAD_TEXTS = [
    'I very like my hometown. I I think it is very big and there have many people. I am agree with you because it is very good. For example, my hometown is beautiful. So overall, I really enjoy it.',
    'I usually get up at seven and make a simple breakfast because I like cooking. After that I go to the library which is quiet and I can focus on my reading.',
    'Um, I mean, I go to the park and do a mistake, sorry I mean I take a photo. Very good weather.',
    '我喜欢在图书馆看书因为很安静，我的室友也经常一起来。',
    '<img src=x onerror=alert(1)> I very like <script>alert(2)</script> it.',
  ];

  window.__cleanupOverlays = () => {
    try { if (q('#sheetOverlay')?.classList.contains('show')) closeReportSheet(); } catch (e) {}
    try { if (q('#setOverlay')?.classList.contains('show')) closeSettings(); } catch (e) {}
    try { if (q('#bankOverlay')?.classList.contains('show')) closeBank(); } catch (e) {}
    try { if (q('#menuOverlay')?.classList.contains('show')) closeMenu(); } catch (e) {}
    try { if (q('#aiOverlay')?.classList.contains('show') && typeof closeAI === 'function') closeAI(); } catch (e) {}
    try { if (q('#overlay')?.classList.contains('show')) confirmTmp(() => closePractice()); } catch (e) {}
    try { if (q('#onboardOverlay')?.classList.contains('show')) q('#obSkip')?.click(); } catch (e) {}
  };

  /* ---------- 新功能复合动作 ---------- */
  const actSettings = async (round) => {
    openSettings(); await sleep(90);
    const rsel = q('#setReviewMode'), ssel = q('#setStrict'), auto = q('#setAutoPlay');
    if (!rsel || !ssel) { window.__note('round ' + round + ': 设置面板缺少复盘模式 / 严格度下拉'); return; }
    rsel.value = pick(['full', 'full', 'quick']);
    ssel.value = pick(['lenient', 'standard', 'standard', 'strict']);
    if (auto) auto.checked = Math.random() < 0.5;
    q('#setSave').click(); await sleep(260);
    if (!['full', 'quick'].includes(PROF.review_mode)) window.__note('round ' + round + ': PROF.review_mode 非法 ' + PROF.review_mode);
    if (!['lenient', 'standard', 'strict'].includes(PROF.scoring_strict)) window.__note('round ' + round + ': PROF.scoring_strict 非法 ' + PROF.scoring_strict);
    if (typeof PROF.auto_play !== 'boolean') window.__note('round ' + round + ': PROF.auto_play 非 bool');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(70);
    if (q('#setOverlay')?.classList.contains('show')) window.__note('round ' + round + ': 保存设置后 Esc 没有关闭设置');
  };

  const actA11y = async (round) => {
    const trigger = q('#setOpen');
    if (!trigger) return;
    trigger.focus(); trigger.click(); await sleep(70);
    if (!q('#setOverlay')?.classList.contains('show')) { window.__note('round ' + round + ': 设置弹层没有打开'); return; }
    if (!document.activeElement?.closest('#setModal')) window.__note('round ' + round + ': 打开设置后焦点没有移入弹层 (' + (document.activeElement?.id || document.activeElement?.tagName) + ')');
    const f = [...q('#setModal').querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(el => el.offsetParent !== null);
    if (f.length > 1) {
      f[f.length - 1].focus();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      if (document.activeElement !== f[0]) window.__note('round ' + round + ': Tab 没有在设置弹层内循环');
    }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(70);
    if (q('#setOverlay')?.classList.contains('show')) window.__note('round ' + round + ': Esc 没有关闭设置');
  };

  const actMarks = async (round) => {
    state.view = pick(['part1', 'part2', 'part3']); state.editing = false; state.status = 'all'; render(); await sleep(80);
    const wb = q('#weakBtn'), ss = q('#seasonSel');
    if (!wb || !ss) { window.__note('round ' + round + ': 题目面板缺少话题标记行 (' + state.view + ')'); return; }
    wb.click(); await sleep(110);
    const tm = PROF.topic_marks || {};
    if (!Array.isArray(tm.weak) || !Array.isArray(tm.new) || !Array.isArray(tm.keep)) { window.__note('round ' + round + ': PROF.topic_marks 结构损坏'); return; }
    const ss2 = q('#seasonSel');
    if (ss2) { ss2.value = pick(['', 'new', 'keep']); ss2.dispatchEvent(new Event('change', { bubbles: true })); await sleep(110); }
    const tm2 = PROF.topic_marks || {};
    if ((tm2.new || []).some(id => (tm2.keep || []).includes(id))) window.__note('round ' + round + ': 同一话题同时是当季新题和保留题');
    if (tm2.weak.length > 800 || tm2.new.length > 800 || tm2.keep.length > 800) window.__note('round ' + round + ': 话题标记超过 800 上限');
  };

  const actDraft = async (round) => {
    window.__cleanupOverlays(); await sleep(40);
    state.view = 'part1'; state.editing = false; state.status = 'all'; state.p1.topic = 0; state.p1.qi = 0; render(); await sleep(80);
    q('#practiceBtn').click(); await sleep(100); q('#skipBtn')?.click(); await sleep(100);
    const p = practiceState;
    if (!p || p.stage !== 'collect') { window.__note('round ' + round + ': 草稿测试进不了输入页'); return; }
    const txt = 'Draft test sentence ' + round + ': I usually go to the library because it is quiet.';
    const ta = q('#saidText'); ta.value = txt; ta.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(760);
    const key = UID + '::' + answerKey(p.topic.id, p.qi);
    const d = await draftGet(key).catch(() => null);
    if (!d || d.transcript !== txt) { window.__note('round ' + round + ': 草稿没有写入 IndexedDB'); }
    confirmTmp(() => closePractice()); await sleep(120);
    q('#practiceBtn').click(); await sleep(260);
    const bn = q('#draftBanner');
    if (!bn || getComputedStyle(bn).display === 'none' || !q('#draftResumeBtn')) {
      window.__note('round ' + round + ': 重新打开练习没有出现草稿恢复横幅');
      window.__cleanupOverlays(); return;
    }
    q('#draftResumeBtn').click(); await sleep(160);
    const p2 = practiceState;
    if (!p2 || p2.stage !== 'collect' || q('#saidText')?.value !== txt) window.__note('round ' + round + ': 恢复草稿后文字不一致或未回到输入页');
    if (p2) { clearDraft(p2); p2.uploaded = true; }
    confirmTmp(() => closePractice()); await sleep(90);
  };

  const actTrim = async (round) => {
    window.__cleanupOverlays(); await sleep(40);
    state.view = 'part1'; state.editing = false; state.status = 'all'; state.p1.topic = 0; state.p1.qi = 0; render(); await sleep(80);
    q('#practiceBtn').click(); await sleep(100); q('#skipBtn')?.click(); await sleep(100);
    const p = practiceState;
    if (!p || p.stage !== 'collect') return;
    Object.assign(p, { audioBlob: makeWav(2), uploaded: true, recordingId: null, audioUrl: '', audioDuration: 0, durProbing: false, trimmed: false, trimSourceBlob: null, trimStart: 0, trimEnd: 0, playRate: 1 });
    renderPracticeModal(); await sleep(480);
    const tb = q('#trimBox');
    if (!tb) { window.__note('round ' + round + ': 有录音时没有出现裁剪面板'); window.__cleanupOverlays(); return; }
    tb.open = true; await sleep(60);
    const ts = q('#trimStart'), te = q('#trimEnd');
    if (ts && te) {
      ts.value = '0.4'; te.value = '1.4';
      ts.dispatchEvent(new Event('input', { bubbles: true })); te.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(40);
      q('#trimApplyBtn')?.click(); await sleep(620);
      if (!p.trimmed || !p.audioBlob || p.audioBlob.type !== 'audio/wav') window.__note('round ' + round + ': 裁剪录音未生效（trimmed=' + p.trimmed + '）');
      q('#trimResetBtn')?.click(); await sleep(480);
      if (p.trimmed) window.__note('round ' + round + ': 还原原录音失败');
    }
    clearDraft(p); p.uploaded = true;
    confirmTmp(() => closePractice()); await sleep(90);
  };

  const actIntensive = async (round) => {
    state.view = 'part1'; state.editing = false; state.status = 'all'; state.p1.topic = pick([0, 1]); state.p1.qi = 0; render(); await sleep(80);
    q('#intensiveBtn')?.click(); await sleep(170);
    const rows = qa('.int-row');
    if (!rows.length) { window.__note('round ' + round + ': 精听面板没有句子行'); window.__cleanupOverlays(); return; }
    const allBtn = q('#intAllBtn');
    if (allBtn) { allBtn.click(); await sleep(160); }
    const rp = qa('.int-row .int-play');
    if (rp.length) { pick(rp).click(); await sleep(90); }
    if (q('#sheetOverlay')?.classList.contains('show')) closeReportSheet();
    await sleep(60);
  };

  const actReport = async (round) => {
    window.__cleanupOverlays(); await sleep(40);
    state.view = pick(['part1', 'part1', 'part3']); state.editing = false; state.status = 'all';
    const d = currentData(); const st = d.st;
    st.topic = Math.floor(Math.random() * Math.min(d.list.length, 5)); if (state.view !== 'part2') st.qi = 0;
    render(); await sleep(90);
    q('#practiceBtn').click(); await sleep(120);
    q('#skipBtn')?.click(); await sleep(100);
    const ta = q('#saidText');
    if (!ta) { window.__note('round ' + round + ': 报告流程进不了输入页'); window.__cleanupOverlays(); return; }
    ta.value = pick(BAD_TEXTS); ta.dispatchEvent(new Event('input', { bubbles: true }));
    q('#reportBtn').click();
    for (let k = 0; k < 28 && practiceState && practiceState.stage !== 'report'; k++) await sleep(80);
    const p = practiceState;
    if (!p || p.stage !== 'report') { window.__note('round ' + round + ': 生成复盘失败（stage=' + (p && p.stage) + '，btn=' + (q('#reportBtn')?.innerText || '') + '）'); window.__cleanupOverlays(); return; }
    // 确保在完整评估视图（若默认 quick 则临时切到完整）
    if (!q('#followupBtn') && q('#modeToggleBtn')) { q('#modeToggleBtn').click(); await sleep(130); }
    if (q('#followupBtn') && Math.random() < 0.75) {
      const before = (p.followups || []).length;
      q('#followupBtn').click(); await sleep(360);
      if ((p.followups || []).length !== before + 1) window.__note('round ' + round + ': 考官追问没有追加（' + before + '→' + (p.followups || []).length + '）');
    }
    if (q('#modeToggleBtn') && Math.random() < 0.55) {
      q('#modeToggleBtn').click(); await sleep(140);
      if (!q('#modeBadge') || !/完整|轻练习/.test(q('#modeBadge').innerText)) window.__note('round ' + round + ': 复盘模式切换后徽章异常');
    }
    if (q('#downloadPdfBtn') && Math.random() < 0.25) {
      const origOpen = window.open; const cap = { html: '', printed: false };
      window.open = () => ({ document: { open() {}, write(h) { cap.html += h; }, close() {} }, focus() {}, print() { cap.printed = true; } });
      q('#downloadPdfBtn').click(); await sleep(120);
      window.open = origOpen;
      if (!cap.html.includes('@media print') || !cap.html.includes('慢慢说 · 雅思口语练习报告')) window.__note('round ' + round + ': 复盘 PDF HTML 缺少打印样式或标题');
    }
    confirmTmp(() => closePractice()); await sleep(90);
  };

  /* ---------- 单轮动作 ---------- */
  window.__monkeyStep = async (round) => {
    const labels = ['nav', 'nav', 'nav', 'nav', 'nav', 'topic', 'topic', 'topic', 'topic', 'topic', 'topic', 'nextq', 'nextq', 'nextq', 'nextq',
      'viewSelect', 'viewSelect', 'statusSel', 'statusSel', 'statusSel', 'statusSel', 'catFilter', 'catFilter', 'catFilter',
      'search', 'search', 'search', 'search', 'fav', 'fav', 'fav', 'editTwice', 'editTwice', 'read', 'read', 'practice', 'practice', 'practice',
      'sheetRandom', 'sheetRandom', 'sheetRandom', 'sheetRandom', 'sheetRandom', 'sheetRandom', 'sheetRandom', 'sheetRandom',
      'speed', 'examOpenClose', 'examOpenClose', 'todayOne', 'todayOne', 'rand', 'rand', 'notesTab', 'expSpeak', 'menu',
      'settingsSave', 'settingsSave', 'a11y', 'a11y', 'marks', 'marks', 'marks', 'reportFlow', 'reportFlow', 'reportFlow', 'draftFlow', 'trimFlow', 'intensiveFlow', 'intensiveFlow'];
    const act = pick(labels);
    S.actions[act] = (S.actions[act] || 0) + 1;
    try {
      if (act === 'nav') { const it = qa('.nav-item'); if (it.length) { pick(it).click(); await sleep(110); } }
      else if (act === 'topic') { const ts = qa('.topic'); if (ts.length) { pick(ts).click(); await sleep(100); } }
      else if (act === 'nextq') { const cand = [q('#nextQ'), q('#prevQ')].filter(b => b && !b.disabled); if (cand.length) { pick(cand).click(); await sleep(80); } }
      else if (act === 'viewSelect') { const s = q('#catSel'); if (s && s.options.length) { s.selectedIndex = Math.floor(Math.random() * s.options.length); s.dispatchEvent(new Event('change', { bubbles: true })); await sleep(110); } }
      else if (act === 'statusSel') { const s = q('#statusSel'); if (s && s.options.length) { s.selectedIndex = Math.floor(Math.random() * s.options.length); s.dispatchEvent(new Event('change', { bubbles: true })); await sleep(110); } }
      else if (act === 'catFilter') { const s = q('#catFilterSel'); if (s && s.options.length) { s.selectedIndex = Math.floor(Math.random() * s.options.length); s.dispatchEvent(new Event('change', { bubbles: true })); await sleep(110); } }
      else if (act === 'search') {
        const inp = q('#searchInput');
        if (inp) {
          inp.value = pick(['a', 'the', '家乡', '?', '<script>', 'zzzz', '的', 'music', '  ', 'travel']);
          inp.dispatchEvent(new Event('input', { bubbles: true })); await sleep(220);
          const c = q('#searchClear');
          if (c) { c.click(); await sleep(90); } else if (q('#searchInput')) { q('#searchInput').value = ''; q('#searchInput').dispatchEvent(new Event('input', { bubbles: true })); await sleep(100); }
        }
      }
      else if (act === 'fav') { q('#favBtn')?.click(); await sleep(100); }
      else if (act === 'editTwice') { let b = q('#editBtn'); if (b) { b.click(); await sleep(90); b = q('#editBtn'); if (b) { b.click(); await sleep(90); } } }
      else if (act === 'read') { const b = q('#playBtn'); if (b) { b.click(); await sleep(50); q('#playBtn')?.click(); await sleep(40); } }
      else if (act === 'practice') { const b = q('#practiceBtn'); if (b) { b.click(); await sleep(180); if (q('#overlay')?.classList.contains('show')) { confirmTmp(() => closePractice()); await sleep(70); } } }
      else if (act === 'intensiveFlow') { await actIntensive(round); }
      else if (act === 'sheetRandom') {
        const kind = pick(['progress', 'progress', 'today', 'phrases', 'song', 'song', 'vocab', 'vocab', 'mocks', 'settings', 'settings', 'bank']);
        S.actions['sheet:' + kind] = (S.actions['sheet:' + kind] || 0) + 1;
        if (kind === 'progress') { openProgressSheet(); await sleep(90); q('#sheetClose')?.click(); await sleep(80); }
        else if (kind === 'today') { openTodaySheet(); await sleep(160); q('#sheetClose')?.click(); await sleep(80); }
        else if (kind === 'phrases') { openPhrasesSheet(); await sleep(240); q('#sheetClose')?.click(); await sleep(80); }
        else if (kind === 'song') { openDailySong(); await sleep(190); if (Math.random() < 0.5) { q('#songNextBtn')?.click(); await sleep(90); } q('#sheetClose')?.click(); await sleep(80); }
        else if (kind === 'vocab') { openVocabSheet(Math.floor(Math.random() * 10)); await sleep(190); const pk = qa('.vocab-pack'); if (pk.length) { pick(pk).click(); await sleep(100); } q('#sheetClose')?.click(); await sleep(80); }
        else if (kind === 'mocks') { openMocksSheet(); await sleep(110); q('#sheetClose')?.click(); await sleep(80); }
        else if (kind === 'settings') {
          openSettings(); await sleep(160);
          const rs = qa('#setModal input[name="themePick"]');
          if (rs.length) { const r = pick(rs); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); await sleep(35); }
          q('#setClose')?.click(); await sleep(110);
          const want = PROF.theme || 'warm';
          if (document.documentElement.dataset.theme !== want) window.__note('round ' + round + ': 关闭设置后主题未还原 ' + document.documentElement.dataset.theme + ' != ' + want);
        }
        else if (kind === 'bank') { openBank(); await sleep(200); q('#bkClose')?.click(); await sleep(80); }
      }
      else if (act === 'speed') {
        openSpeedGame(); await sleep(160); q('#speedStartBtn')?.click(); await sleep(110);
        const n = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) { q('#speedNextBtn')?.click(); await sleep(35); }
        if (Math.random() < 0.5) { q('#speedSkipBtn')?.click(); await sleep(35); }
        q('#speedStopBtn')?.click(); await sleep(110); q('#speedDoneBtn')?.click(); await sleep(90);
        if (q('#sheetOverlay')?.classList.contains('show')) window.__note('round ' + round + ': 快问快答结束后弹层未关闭');
      }
      else if (act === 'examOpenClose') { startMockExam(); await sleep(190); if (q('#overlay')?.classList.contains('show')) { confirmTmp(() => closePractice()); await sleep(70); } }
      else if (act === 'todayOne') { q('#todayOneBtn')?.click(); await sleep(220); if (q('#overlay')?.classList.contains('show')) { confirmTmp(() => closePractice()); await sleep(70); } }
      else if (act === 'rand') { q('#randBtn')?.click(); await sleep(70); }
      else if (act === 'notesTab') { if (state.view === 'notes') { const tb = qa('.notes-tabs .tab').filter(x => !x.classList.contains('vocab-entry')); if (tb.length) { pick(tb).click(); await sleep(95); } } }
      else if (act === 'expSpeak') { if (state.view === 'exp') { const it = qa('.exp-txt'); if (it.length) { const x = pick(it); x.click(); await sleep(50); if (x.isConnected) x.click(); await sleep(35); } } }
      else if (act === 'menu') { openMenu(); await sleep(75); q('#menuClose')?.click(); await sleep(65); }
      else if (act === 'settingsSave') { await actSettings(round); }
      else if (act === 'a11y') { await actA11y(round); }
      else if (act === 'marks') { await actMarks(round); }
      else if (act === 'reportFlow') { await actReport(round); }
      else if (act === 'draftFlow') { await actDraft(round); }
      else if (act === 'trimFlow') { await actTrim(round); }
    } catch (e) {
      window.__note('round ' + round + ' 动作 ' + act + ' 抛异常: ' + (e && (e.message || e)));
    }
    await sleep(25);
    /* 每轮不变量 */
    const open = qa('.overlay.show').map(o => o.id);
    if (open.length) { window.__note('round ' + round + ' 动作 ' + act + ' 结束后仍有弹层未关: ' + open.join(',')); window.__cleanupOverlays(); await sleep(50); }
    const root = document.documentElement;
    if (root.scrollWidth - root.clientWidth > 1) window.__note('round ' + round + ' 动作 ' + act + ' 出现横向滚动 ' + (root.scrollWidth - root.clientWidth) + 'px (view=' + state.view + ')');
    const m = (document.body.innerText || '').match(/undefined|NaN|\[object Object\]/);
    if (m) window.__note('round ' + round + ' 动作 ' + act + ' 界面出现异常文本 ' + m[0] + ' @view=' + state.view);
    if (!['notes', 'exp', 'part1', 'part2', 'part3'].includes(state.view)) window.__note('round ' + round + ': 非法 view=' + state.view);
    if (!q('#stats')?.children.length || !q('.nav-item')) window.__note('round ' + round + ': 核心 DOM 丢失 (act=' + act + ')');
    if (!['full', 'quick'].includes(PROF.review_mode)) window.__note('round ' + round + ': PROF.review_mode 非法 ' + PROF.review_mode);
    if (!['lenient', 'standard', 'strict'].includes(PROF.scoring_strict)) window.__note('round ' + round + ': PROF.scoring_strict 非法 ' + PROF.scoring_strict);
    S.rounds++;
  };
  window.__monkeyRun = async (n) => {
    for (let i = 0; i < n; i++) await window.__monkeyStep(S.rounds + 1);
    return { rounds: S.rounds, issues: window.__mi.length, sample: window.__mi.slice(0, 10) };
  };
})();
