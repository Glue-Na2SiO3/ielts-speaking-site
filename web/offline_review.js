/* 慢慢说 · 纯离线复盘增强评估（v3.28）
   与 server/scoring.py 的 diagnose / estimate_pronunciation 规则保持一致：
   纯前端、无网络、无 DOM 依赖，直接在 API.on === false 或断网时给「生成复盘」补齐
   逐句诊断、高分替换、逻辑优化、发音预估。Node 单测见 tools/test_offline_review.py。 */
(function (root) {
  'use strict';

  const ISSUE_LABELS = {
    filler: '卡顿填充',
    repetition: '重复',
    self_fix: '自我修正',
    chinglish: '中式表达',
    grammar: '语法错误',
    collocation: '搭配错误'
  };

  const CHINGLISH_RULES = [
    ['\\blearn(?:ing)?\\s+(?:a lot of\\s+)?knowledge\\b', 'gain knowledge / pick up useful skills', 'learn 不直接接 knowledge'],
    ['\\bopen\\s+the\\s+(light|lights|tv|television|air conditioner|computer)\\b', 'turn on the $1', '开灯 / 开电视用 turn on'],
    ['\\bclose\\s+the\\s+(light|lights|tv|television|air conditioner|computer)\\b', 'turn off the $1', '关灯 / 关电视用 turn off'],
    ['\\bvery\\s+like\\b', 'really enjoy / be really into', 'very 不修饰动词'],
    ['\\bi\\s+very\\s+(agree|like|want|hope)\\b', 'I really $1 / I strongly agree', 'very 不直接修饰动词'],
    ['\\baccording\\s+to\\s+my\\s+opinion\\b', 'in my view / from my perspective', 'according to 后面接别人 / 资料'],
    ['\\bwith\\s+the\\s+development\\s+of\\s+(society|science and technology|the economy)\\b', 'as society changes / nowadays', '万能开头太模板，换成具体场景'],
    ['\\b(?:my|the)\\s+english\\s+level\\b', 'my English (skills) / how well I speak English', 'level 太笼统'],
    ['\\bplay\\s+(?:the\\s+)?(?:phone|mobile phone)\\b', 'use my phone / scroll on my phone', '手机用 use / check'],
    ['\\bwatch\\s+the\\s+phone\\b', 'check my phone / look at my phone', '看手机用 check / look at'],
    ['\\bi\\s+have\\s+a\\s+good\\s+mood\\b', "I'm in a good mood", '情绪用 be in a mood'],
    ['\\bstudy\\s+knowledge\\b', 'study a subject / gain knowledge', 'study 后面接学科或具体内容'],
    ['\\bi\\s+very\\s+interesting\\b', "I'm really interested in it", '人感兴趣用 interested']
  ];

  const GRAMMAR_RULES = [
    ['\\bi\\s+am\\s+agree\\b', 'I agree', 'agree 本身是动词，不加 am'],
    ["\\b(he|she|it)\\s+don't\\b", "$1 doesn't", "第三人称单数用 doesn't"],
    ['\\b(he|she|it)\\s+(go|want|like|think|have|do|say|make|take|live|work)\\b', '$1 $2s (have→has, go→goes)', '第三人称单数动词要变形'],
    ['\\bthere\\s+(?:have|has)\\s+(?:many|much|a lot of|some|a|an)\\b', 'there is / there are ...', '「有」用 there be，不用 there have'],
    ['\\bthere\\s+is\\s+(?:many|several|a lot of|two|three|some)\\b', 'there are ...', '复数主语用 there are'],
    ["\\bdidn't\\s+(went|saw|ate|took|made|came|got|had|did)\\b", "didn't $1 (用原形: go/see/eat/take/make/come/get/have/do)", "didn't 后面用动词原形"],
    ['\\bmore\\s+(better|bigger|easier|faster|happier|cheaper|taller|smaller|older|worse)\\b', '$1', '比较级不要叠 more'],
    ['\\b(informations|advices|furnitures|equipments|homeworks|knowledges)\\b', '$1 (去掉 s: information/advice/furniture/equipment/homework/knowledge)', '不可数名词不加 s'],
    ['\\bpeoples\\b', 'people', 'people 本身就是复数'],
    ['\\bpeople\\s+is\\b', 'people are', 'people 是复数'],
    ['\\b(?:have|has)\\s+went\\b', 'have/has gone', 'have 后用过去分词 gone'],
    ['\\b(?:have|has)\\s+ate\\b', 'have/has eaten', 'have 后用过去分词 eaten'],
    ['\\b(?:have|has)\\s+did\\b', 'have/has done', 'have 后用过去分词 done'],
    ['\\b(?:i)\\s+(?:am|was)\\s+boring\\b', 'I am/was bored', '说自己觉得无聊用 bored'],
    ['\\ba\\s+(apple|orange|egg|umbrella|island|interesting|old|english|idea|open|email|easy|amazing|important|hour)\\b', 'an $1', '元音音素前用 an'],
    ['\\ban\\s+(university|uniform|useful|european|one)\\b', 'a $1', '辅音音素前用 a'],
    ["\\bdoesn't\\s+(likes|wants|knows|works|goes|has|thinks|makes)\\b", "doesn't $1 (去掉 s: like/want/know/work/go/have/think/make)", "doesn't 后面用动词原形"],
    ['\\bmany\\s+(student|friend|book|place|thing|people is)\\b', 'many $1s', 'many 后面用复数'],
    ['\\beveryone\\s+(are|have)\\b', 'everyone is / has', 'everyone 作主语用单数']
  ];

  const COLLOCATION_RULES = [
    ['\\bdo\\s+(?:a\\s+)?mistake(s)?\\b', 'make a mistake / make mistakes', 'mistake 搭配 make'],
    ['\\bmake\\s+(?:my\\s+|the\\s+)?homework\\b', 'do my homework', '作业用 do'],
    ['\\blook\\s+(?:at\\s+)?tv\\b', 'watch TV', '看电视用 watch'],
    ['\\bsay\\s+a\\s+question\\b', 'ask a question', '提问用 ask'],
    ['\\bmake\\s+a\\s+photo\\b', 'take a photo', '拍照用 take'],
    ['\\btake\\s+a\\s+decision\\b', 'make a decision', '做决定用 make'],
    ['\\bdo\\s+a\\s+choice\\b', 'make a choice', '做选择用 make'],
    ['\\bmake\\s+an\\s+exam\\b', 'take an exam', '参加考试用 take'],
    ['\\bgo\\s+to\\s+home\\b', 'go home', 'home 前不加 to'],
    ['\\bdiscuss\\s+about\\b', 'discuss (不加 about)', 'discuss 是及物动词'],
    ['\\bmarry\\s+with\\b', 'marry sb / get married to', 'marry 不接 with'],
    ['\\bcontact\\s+with\\b', 'contact sb / get in touch with', 'contact 不接 with'],
    ['\\bvery\\s+enjoy\\b', 'really enjoy', 'very 不修饰动词']
  ];

  const UPGRADE_MAP = [
    ['\\bvery\\s+good\\b|\\bvery\\s+great\\b', 'excellent / fantastic / impressive', '具体形容好在哪'],
    ['\\bvery\\s+bad\\b|\\bvery\\s+terrible\\b', 'awful / dreadful / disappointing', '换成有画面感的贬义词'],
    ['\\bvery\\s+big\\b|\\bvery\\s+large\\b', 'enormous / massive / spacious', '大而不空'],
    ['\\bvery\\s+small\\b|\\bvery\\s+little\\b', 'tiny / compact / cosy', '小得可爱 / 紧凑'],
    ['\\bvery\\s+important\\b|\\bvery\\s+necessary\\b', 'crucial / essential / vital', '重要程度更明确'],
    ['\\bvery\\s+happy\\b|\\bvery\\s+glad\\b', 'delighted / thrilled / over the moon', '情绪更饱满'],
    ['\\bvery\\s+interesting\\b|\\bvery\\s+fun\\b', 'fascinating / captivating / enjoyable', '有趣也更具体'],
    ['\\bvery\\s+tired\\b|\\bvery\\s+busy\\b', 'exhausted / swamped / snowed under', '疲惫 / 忙的地道说法'],
    ['\\bvery\\s+often\\b', 'quite frequently / on a regular basis', '频率副词升级'],
    ['\\ba\\s+lot\\s+of\\b', 'plenty of / a great deal of / numerous', '量词更丰富'],
    ['\\bi\\s+think\\b', "In my view / Personally, I'd say", '观点句换开头'],
    ['\\bi\\s+like\\b', "I'm really into / I'm fond of", '喜欢不只是 like'],
    ['\\bmore\\s+and\\s+more\\b', 'an increasing number of / a growing number of', '越来越多更书面'],
    ['\\bnowadays\\b', 'These days / At the moment', '开头别总用 Nowadays'],
    ['\\bmany\\s+people\\s+think\\b', "A lot of people believe / It's widely felt that", '引出观点更自然'],
    ['\\bin\\s+a\\s+word\\b', 'All in all / On balance', '总结别用中式 In a word'],
    ['\\bvery\\s+beautiful\\b', 'stunning / picturesque', '景色 / 人好看更具体'],
    ['\\bvery\\s+hard\\b', 'demanding / challenging', '难 / 努力换词'],
    ['\\bget\\s+better\\b', 'improve / pick up / make progress', '进步不止 get better'],
    ['\\ba\\s+good\\s+way\\b', 'an effective way / a great approach', '好方法更具体']
  ];

  const SELF_FIX_RE = /\b(sorry,?\s+i\s+mean|i\s+mean|i\s+meant|or\s+rather|no\s+wait|wait,?\s+no|let\s+me\s+rephrase|what\s+i\s+mean\s+is)\b/gi;
  const REPEAT_RE = /\b([A-Za-z][A-Za-z'’-]{0,20})\s+\1(?:\s+\1)?\b/gi;
  const CORE_FILLERS = /\b(um+|uh+|er+|ah+|you know|i mean|sort of|kind of|basically|actually)\b/gi;
  const LIKE_WORD = /\blike\b/gi;
  const STRICT_OFFSETS = { lenient: 0.4, standard: 0.0, strict: -0.4 };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function round1(v) { return Math.round(v * 10) / 10; }
  function round2(v) { return Math.round(v * 100) / 100; }

  /* 与后端 scoring.find_fillers 一致：实义动词 like 不算填充词 */
  function findFillers(text) {
    const hits = (text.match(CORE_FILLERS) || []).map(x => x.toLowerCase());
    let m;
    LIKE_WORD.lastIndex = 0;
    while ((m = LIKE_WORD.exec(text))) {
      const before = text.slice(0, m.index).replace(/\s+$/, '');
      const after = text.slice(m.index + m[0].length).replace(/^\s+/, '');
      const discourse = (before.endsWith(',') && after.startsWith(',')) || after.startsWith(',') ||
        (before.endsWith(',') && /^[.!?]/.test(after));
      if (discourse) hits.push('like');
    }
    return hits;
  }

  function matchRules(rules, sentence) {
    const hits = [];
    for (const [pat, better, hint] of rules) {
      const re = new RegExp(pat, 'gi');
      let m;
      while ((m = re.exec(sentence)) !== null) {
        const fixed = better.replace(/\$(\d+)/g, (_, i) => (m[Number(i)] != null ? m[Number(i)] : ''));
        hits.push({ text: m[0], better: fixed, hint, start: m.index, end: m.index + m[0].length });
        if (m.index === re.lastIndex) re.lastIndex++;
      }
    }
    return hits;
  }

  function diagnose(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return { issues: [], issue_count: 0, upgrades: [], logic_tips: [] };
    let rawSents = t.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => s.length > 1);
    if (!rawSents.length) rawSents = [t];
    const issues = [];
    rawSents.slice(0, 24).forEach((sent, idx) => {
      const probs = [];
      const seen = new Set();
      const spans = [];
      const add = (kind, txt, better, hint, span) => {
        const key = kind + '|' + String(txt).toLowerCase();
        if (seen.has(key) || probs.length >= 5) return;
        if (span && spans.some(([s, e]) => !(span[1] <= s || span[0] >= e))) return;
        seen.add(key);
        if (span) spans.push(span);
        probs.push({ type: kind, label: ISSUE_LABELS[kind], text: txt, better: better || '', hint: hint || '' });
      };
      let m;
      SELF_FIX_RE.lastIndex = 0;
      while ((m = SELF_FIX_RE.exec(sent))) {
        add('self_fix', m[0], '想好整句再开口，非改不可时用半拍停顿 + 重说关键词', '自我修正会打断连贯，流利度扣分', [m.index, m.index + m[0].length]);
        if (m.index === SELF_FIX_RE.lastIndex) SELF_FIX_RE.lastIndex++;
      }
      for (const f of findFillers(sent)) {
        if (f === 'i mean' && probs.some(p => p.type === 'self_fix')) continue;
        add('filler', f, '用 0.5 秒安静停顿代替 um / like / you know', '口头禅少一个，流利度立刻好看');
      }
      REPEAT_RE.lastIndex = 0;
      while ((m = REPEAT_RE.exec(sent))) {
        add('repetition', m[0], m[1], '同一个词连续重复，删掉多余的', [m.index, m.index + m[0].length]);
        if (m.index === REPEAT_RE.lastIndex) REPEAT_RE.lastIndex++;
      }
      for (const h of matchRules(CHINGLISH_RULES, sent)) add('chinglish', h.text, h.better, h.hint, [h.start, h.end]);
      for (const h of matchRules(GRAMMAR_RULES, sent)) add('grammar', h.text, h.better, h.hint, [h.start, h.end]);
      for (const h of matchRules(COLLOCATION_RULES, sent)) add('collocation', h.text, h.better, h.hint, [h.start, h.end]);
      if (probs.length) issues.push({ index: idx, sentence: sent.slice(0, 280), problems: probs });
    });

    const upgrades = [];
    const seenUp = new Set();
    for (const [pat, to, note] of UPGRADE_MAP) {
      if (upgrades.length >= 5) break;
      const re = new RegExp(pat, 'gi');
      let m;
      while ((m = re.exec(t))) {
        const low = m[0].toLowerCase();
        if (seenUp.has(low)) { if (m.index === re.lastIndex) re.lastIndex++; continue; }
        seenUp.add(low);
        upgrades.push({ from: m[0], to, note });
        if (upgrades.length >= 5) break;
        if (m.index === re.lastIndex) re.lastIndex++;
      }
    }

    const low = t.toLowerCase();
    const logicTips = [];
    const words = t.match(/[A-Za-z][A-Za-z'’-]*/g) || [];
    const first = (rawSents[0] || '').toLowerCase();
    const direct = /\b(i'?d say|i think|i believe|in my view|well|actually|yes|no|definitely|personally|as far as)\b/.test(first) ||
      (first.match(/[A-Za-z][A-Za-z'’-]*/g) || []).length <= 14;
    if (words.length && !direct) logicTips.push("开头先直接回应题目（Well, I'd say… / Personally, …），别绕圈。");
    if (!/\b(because|since|as\s+\w+\s+is|the main reason|that's why)\b/.test(low)) logicTips.push('补一个原因：the main reason is that… / because…，让观点站得住。');
    if (!/\b(for example|for instance|such as|like when|once i|last (week|year|summer|winter)|when i was)\b/.test(low)) logicTips.push('加一个具体例子：for example, last week I…，细节比形容词更有说服力。');
    if (!/\b(however|although|though|that said|on the other hand|but\s|whereas|even though)\b/.test(low)) logicTips.push("加一句让步或转折：That said, … / Although it's …, I still…，Part 3 尤其加分。");
    const last = (rawSents[rawSents.length - 1] || '').toLowerCase();
    if (words.length && !/\b(so overall|all in all|overall|which is why|that's why|i really|i'd love|in short|on balance)\b/.test(last)) logicTips.push('最后用一句感受 / 总结收束：So overall, … / which is why I really enjoy it.');
    if (words.length > 0 && words.length < 30) logicTips.unshift('答案偏短：按「回答 → 原因 → 例子 → 感受」四步扩到 3–4 句。');

    return { issues, issue_count: issues.reduce((n, x) => n + x.problems.length, 0), upgrades, logic_tips: logicTips.slice(0, 5) };
  }

  function toNum(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string' && v.trim() !== '') { const f = Number(v); return Number.isFinite(f) ? f : null; }
    return null;
  }

  function cleanSpeech(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out = {};
    for (const [key, hi] of [['seconds', 3600], ['words', 5000], ['wpm', 400], ['pauses', 1000], ['longest_pause', 600]]) {
      if (!(key in raw)) continue;
      const v = toNum(raw[key]);
      if (v === null || v < 0 || v > hi) continue;
      out[key] = round2(v);
    }
    if (!Object.keys(out).length) return null;
    if (!('wpm' in out) && (out.seconds || 0) > 0.5 && 'words' in out) out.wpm = round1(out.words / out.seconds * 60);
    return Object.keys(out).length ? out : null;
  }

  function estimatePronunciation(text, speech, strict) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    const sp = cleanSpeech(speech);
    const off = STRICT_OFFSETS[strict || 'standard'] != null ? STRICT_OFFSETS[strict || 'standard'] : 0;
    const weak = [];
    const tips = ['对照示范答案跟读：先切「🐢 慢速 0.75×」逐句模仿，再录一段和原句对比。',
      '录音回放切 0.75×，听自己的重音、句尾语调和词尾有没有吞掉。'];
    const generic = ['词尾 -ed / -s / -es 读出来（worked / wants / places）',
      'th /θ/ /ð/ 别读成 s / z（think / this / three）',
      '双元音 /eɪ/ /aɪ/ /əʊ/ 滑动到位，别读成单元音'];
    let source, score, metrics;
    if (sp) {
      source = 'audio';
      const wpm = sp.wpm || 0, seconds = sp.seconds || 0, pauses = sp.pauses || 0, longest = sp.longest_pause || 0;
      score = 6.6;
      if (wpm && wpm >= 118 && wpm <= 170) score += 0.45;
      else if (wpm) {
        if (wpm < 90) { score -= Math.min(1.3, (90 - wpm) / 45); weak.push('语速偏慢（约 ' + Math.round(wpm) + ' 词/分）：先把常用句型练熟，目标 120–160 词/分。'); }
        else if (wpm < 118) { score -= 0.15; weak.push('语速略慢（约 ' + Math.round(wpm) + ' 词/分）：减少思考停顿，可以跟读范文找节奏。'); }
        else if (wpm > 190) { score -= Math.min(1.1, (wpm - 190) / 70); weak.push('语速偏快（约 ' + Math.round(wpm) + ' 词/分）：容易吞音，刻意在连接词后停半拍。'); }
        else if (wpm > 170) { score -= 0.1; weak.push('语速稍快（约 ' + Math.round(wpm) + ' 词/分）：关键实词放慢、读清楚。'); }
      }
      if (seconds > 0) {
        const ppm = pauses / Math.max(seconds / 60, 0.25);
        if (ppm > 6) { score -= Math.min(1.0, (ppm - 6) * 0.1); weak.push('停顿偏多（每分钟约 ' + Math.round(ppm) + ' 次）：用 well / I mean 前先停半拍再组织下一句。'); }
        else if (ppm <= 2.5) score += 0.25;
      }
      if (longest >= 4) { score -= 0.45; weak.push('最长停顿约 ' + round1(longest).toFixed(1) + ' 秒：卡住时用一句救场句（That\'s a good question…）接住。'); }
      if (seconds > 0 && seconds < 12) { score -= 0.5; weak.push('录音较短，发音样本不够，练到 30 秒以上估分会更稳。'); }
      metrics = { wpm: wpm ? Math.round(wpm) : null, seconds: seconds ? round1(seconds) : null, pauses: Math.floor(pauses), longest_pause: round1(longest) };
      if (!weak.length) weak.push('语速和停顿接近自然交流，继续保持；重点抠个别音的口型。');
    } else {
      source = 'text';
      const words = t.match(/[A-Za-z][A-Za-z'’-]*/g) || [];
      const n = words.length;
      const sents = t.split(/(?<=[.!?])\s+/).filter(s => s.trim());
      const avg = n / Math.max(1, sents.length);
      const fillers = findFillers(t);
      score = 6.0 + (avg >= 8 && avg <= 20 ? 0.3 : 0) - Math.min(0.8, fillers.length * 0.2);
      score += (words.filter(w => w.length >= 8).length / Math.max(1, n) >= 0.12) ? 0.25 : 0;
      if (fillers.length) weak.push('卡壳时容易带出 um / uh：' + Array.from(new Set(fillers)).sort().slice(0, 3).join('、') + '，试着用半秒停顿代替。');
      weak.push(generic[0], generic[1]);
      metrics = { words: n, avg_sentence: round1(avg) };
    }
    score = round1(clamp(score + off, 0, 9));
    return {
      score, source,
      label: source === 'audio' ? '基于语速与停顿估算' : '基于文本粗略估算',
      disclaimer: '发音预估用于练习方向参考，不是真实声学测评；接入语音评测服务后可升级为准确发音分。',
      metrics, weak_points: weak.slice(0, 4), tips
    };
  }

  function reviewExtras(text, speech, strict) {
    return Object.assign(diagnose(text), { pronunciation: estimatePronunciation(text, speech, strict) });
  }

  root.offlineDiagnose = diagnose;
  root.offlineEstimatePronunciation = estimatePronunciation;
  root.offlineReviewExtras = reviewExtras;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { diagnose, estimatePronunciation, reviewExtras, findFillers, CHINGLISH_RULES, GRAMMAR_RULES, COLLOCATION_RULES, UPGRADE_MAP };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
