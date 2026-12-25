/* ============================================================================
 * TRỢ LÝ AI LỌC TRUYỆN, LỌC TAG & GỢI Ý THÔNG MINH CHO "TỦ TRUYỆN"
 * Tệp: ai-filter.js (Hoạt động độc lập 100% không cần server, hỗ trợ thêm API LLM tùy chọn)
 * Cách nhúng nhanh vào index.html cũ: đặt <script src="./ai-filter.js"></script> trước </body>
 * Bản tối ưu: chỉ mục thẻ/regex dựng 1 lần & tự làm mới khi dữ liệu đổi, tiền lọc bằng includes,
 *   bigram dựng sẵn, kiểm tra tủ nhanh hơn nhiều, chống XSS từ câu trả lời AI, có timeout khi gọi API.
 * ============================================================================ */
(() => {
  'use strict';
  if (window.__TT_AI_LOADED__) return;
  window.__TT_AI_LOADED__ = true;

  const AI_CFG_KEY = 'TuTruyen_AI_Config_v1';
  const AI_CACHE_KEY = 'TuTruyen_AI_QueryCache_v1';
  const AI_HIST_KEY = 'TuTruyen_AI_History_v1';

  const DEFAULT_AI_CFG = {
    provider: 'local', // 'local' | 'gemini' | 'openai'
    apiKey: '',
    model: 'gemini-2.5-flash',
    openaiBaseUrl: 'https://api.openai.com/v1',
    openaiModel: 'gpt-4o-mini',
    maskLockedForCloud: true,
    autoFuzzyFallback: true,
    useAiInBulk: true
  };

  function loadCfg() {
    try {
      return { ...DEFAULT_AI_CFG, ...JSON.parse(localStorage.getItem(AI_CFG_KEY) || '{}') };
    } catch { return { ...DEFAULT_AI_CFG }; }
  }
  function saveCfg(cfg) {
    try { localStorage.setItem(AI_CFG_KEY, JSON.stringify(cfg)); } catch {}
  }

  // ---- Bridge an toàn kết nối với index.html (cả bản nâng cấp TT_APP lẫn bản gốc) ----
  const safeGet = (fn, fb) => { try { const v = fn(); return v !== undefined ? v : fb; } catch { return fb; } };
  const bridge = {
    getStories: () => (window.TT_APP ? window.TT_APP.getStories() : safeGet(() => stories, [])),
    getSections: () => (window.TT_APP ? window.TT_APP.getSections() : safeGet(() => SECTIONS, {})),
    getGroups: () => (window.TT_APP ? window.TT_APP.getGroups() : safeGet(() => GROUPS, {})),
    getStatuses: () => (window.TT_APP ? window.TT_APP.getStatuses() : safeGet(() => STATUS, ['Đang làm', 'Đã làm xong', 'Đã xuất bản'])),
    getTypes: () => (window.TT_APP ? window.TT_APP.getTypes() : safeGet(() => TYPES, ['Đam mỹ', 'Tình trai', 'BL'])),
    getInc: () => (window.TT_APP ? window.TT_APP.getInc() : safeGet(() => inc, new Set())),
    getExc: () => (window.TT_APP ? window.TT_APP.getExc() : safeGet(() => exc, new Set())),
    getType: () => (window.TT_APP ? window.TT_APP.getType() : safeGet(() => ty, '')),
    getStatus: () => (window.TT_APP ? window.TT_APP.getStatus() : safeGet(() => st, '')),
    setType: (v) => { if (window.TT_APP) window.TT_APP.setType(v); else try { ty = v; } catch {} },
    setStatus: (v) => { if (window.TT_APP) window.TT_APP.setStatus(v); else try { st = v; } catch {} },
    setPick: (v) => { if (window.TT_APP) window.TT_APP.setPick(v); else try { pick = v; } catch {} },
    setSort: (v) => {
      const s = document.getElementById('sort');
      if (s && [...s.options].some(o => o.value === v)) s.value = v;
    },
    setQuery: (v) => {
      const q = document.getElementById('q');
      if (q) q.value = v;
    },
    setMatchMode: (m) => { if (window.TT_APP && window.TT_APP.setMatchMode) window.TT_APP.setMatchMode(m); },
    setAdvanced: (opts) => { if (window.TT_APP && window.TT_APP.setAdvanced) window.TT_APP.setAdvanced(opts); },
    setAiRank: (map, onlyMode, label, orGroups) => {
      if (window.TT_APP && window.TT_APP.setAiRank) {
        window.TT_APP.setAiRank(map, onlyMode, label, orGroups);
      }
    },
    clearAiRank: () => {
      if (window.TT_APP && window.TT_APP.clearAiRank) window.TT_APP.clearAiRank();
    },
    getBookmarks: () => (window.TT_APP && window.TT_APP.getBookmarks ? window.TT_APP.getBookmarks() : new Set()),
    getReadStates: () => (window.TT_APP && window.TT_APP.getReadStates ? window.TT_APP.getReadStates() : {}),
    isOwner: () => (window.TT_APP ? window.TT_APP.isOwner() : !!(window.ghStorageHelper && window.ghStorageHelper.isOwner())),
    isLocked: (s) => !!(window.secLockHelper && window.secLockHelper.isLockedForStory && window.secLockHelper.isLockedForStory(s)),
    render: () => { if (window.TT_APP) window.TT_APP.render(); else try { render(); } catch {} },
    renderTags: () => { if (window.TT_APP) window.TT_APP.renderTags(); else try { renderTags(); } catch {} },
    saveFilterState: () => { if (window.TT_APP) window.TT_APP.saveFilterState(); else try { saveFilterState(); } catch {} },
    openStoryDetail: (s) => { if (window.TT_APP) window.TT_APP.openStoryDetail(s); else try { openStoryDetail(s); } catch {} },
    openForm: (s) => { if (window.TT_APP && window.TT_APP.openForm) window.TT_APP.openForm(s); else try { openForm(s); } catch {} },
    getCoverUrl: (s) => (window.TT_APP ? window.TT_APP.getCoverUrl(s) : safeGet(() => coverUrl(s), '')),
    getTagsOf: (s) => Array.isArray(s?.tags) ? s.tags.map(String) : [],
    getPickers: () => (window.TT_APP && window.TT_APP.getPickers ? window.TT_APP.getPickers() : safeGet(() => ({ main: pickMain, rel: pickRel, warn: pickWarn }), null))
  };

  // ---- CSS cô lập tiền tố .ai-* (tương thích sáng/tối & biến màu gốc) ----
  function injectStyles() {
    if (document.getElementById('tt-ai-styles')) return;
    const css = `
.ai-box{
  background:linear-gradient(135deg,color-mix(in srgb,var(--soft) 88%,var(--card)),color-mix(in srgb,var(--pink) 52%,var(--card)));
  border:1px solid color-mix(in srgb,var(--accent) 34%,var(--line));
  border-radius:16px;
  padding:14px 16px;
  margin-bottom:14px;
  display:grid;
  gap:10px;
  box-shadow:0 6px 20px color-mix(in srgb,var(--accent) 9%,transparent);
}
.ai-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.ai-title-wrap{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ai-title{font:700 15.5px/1.2 var(--disp);color:var(--accent);margin:0;display:inline-flex;align-items:center;gap:6px}
.ai-badge-engine{
  font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;
  background:var(--card);border:1px solid color-mix(in srgb,var(--accent) 35%,var(--line));
  color:var(--accent);letter-spacing:.02em
}
.ai-head-actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.ai-head-actions button{padding:4px 10px;font-size:12.5px;border-radius:999px;background:var(--card)}
.ai-input-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:8px;align-items:center}
.ai-input-row input{
  background:var(--card);border:1.5px solid color-mix(in srgb,var(--accent) 35%,var(--line));
  border-radius:11px;padding:9px 13px;font-size:14.5px;transition:border-color .15s,box-shadow .15s
}
.ai-input-row input:focus{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 18%,transparent);outline:0}
.ai-submit-btn{border-radius:11px;padding:9px 16px;font-weight:700;white-space:nowrap}
.ai-clear-btn{border-radius:11px;padding:9px 12px;background:var(--card);white-space:nowrap}
.ai-presets{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;scrollbar-width:thin}
.ai-preset-btn{
  flex:none;border-radius:999px;padding:4px 11px;font-size:12.5px;
  background:var(--card);border:1px solid var(--line);color:var(--ink);white-space:nowrap;
  transition:all .15s ease
}
.ai-preset-btn:hover{border-color:var(--accent);background:var(--pink);color:var(--accent)}
.ai-result{
  background:var(--card);border:1px solid var(--line);border-radius:12px;
  padding:12px 14px;display:grid;gap:10px;animation:aiFade .2s ease
}
@keyframes aiFade{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}
.ai-reply{margin:0;font-size:14px;line-height:1.55;color:var(--ink)}
.ai-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.ai-chip{
  display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:600;
  padding:2px 9px;border-radius:999px;border:1px solid transparent
}
.ai-chip.inc{background:var(--pink);color:var(--accent)}
.ai-chip.or{background:var(--soft);color:var(--accent);border-color:color-mix(in srgb,var(--accent) 35%,transparent)}
.ai-chip.exc{background:transparent;color:var(--no);border-color:var(--no);text-decoration:line-through}
.ai-chip.meta{background:var(--soft);color:var(--ink);border-color:var(--line)}
.ai-picks{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
.ai-pick-card{
  display:grid;grid-template-columns:46px minmax(0,1fr);gap:10px;align-items:start;
  background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:9px;
  cursor:pointer;transition:transform .12s ease,border-color .15s ease
}
.ai-pick-card:hover{border-color:var(--accent);transform:translateY(-1px)}
.ai-pick-cov{width:46px;height:68px;object-fit:cover;border-radius:5px;border:1px solid var(--line);background:var(--card)}
.ai-pick-nocov{width:46px;height:68px;border-radius:5px;border:1px dashed var(--line);display:flex;align-items:center;justify-content:center;font-size:18px;background:var(--card);opacity:.7}
.ai-pick-body{min-width:0;display:grid;gap:3px}
.ai-pick-title{font-weight:700;font-size:13.5px;line-height:1.3;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.ai-pick-score{font-size:11px;font-weight:700;color:var(--on);background:var(--accent);border-radius:999px;padding:1px 7px;width:fit-content}
.ai-pick-reason{font-size:12px;color:var(--mute);line-height:1.35;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.ai-actions-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.ai-actions-row button{font-size:12.5px;padding:5px 12px;border-radius:8px}
.ai-loading{display:inline-flex;align-items:center;gap:8px;font-size:13.5px;color:var(--accent);font-weight:600}
.ai-spinner{width:14px;height:14px;border:2px solid var(--line);border-top-color:var(--accent);border-radius:50%;animation:aiSpin .7s linear infinite}
@keyframes aiSpin{to{transform:rotate(360deg)}}

/* Gợi ý thẻ đi kèm trong sidebar */
.ai-companion{
  background:color-mix(in srgb,var(--soft) 80%,var(--card));
  border:1px dashed color-mix(in srgb,var(--accent) 35%,var(--line));
  border-radius:10px;padding:8px 10px;display:grid;gap:6px
}
.ai-companion-title{font-size:12px;font-weight:700;color:var(--accent);margin:0}
.ai-companion .chip{font-size:12px;padding:2px 9px}

/* Badge điểm AI trên danh sách truyện */
.ai-score-pill{
  font-size:11.5px;font-weight:700;padding:1px 8px;border-radius:999px;
  background:var(--accent);color:var(--on);display:inline-flex;align-items:center;gap:4px
}
.ai-match-note{font-size:12.5px;color:var(--accent);background:var(--soft);border-radius:7px;padding:4px 9px;margin:0}

/* Gợi ý tag trong form thêm/sửa */
.ai-form-bar{
  background:color-mix(in srgb,var(--soft) 88%,var(--card));
  border:1px dashed color-mix(in srgb,var(--accent) 40%,var(--line));
  border-radius:10px;padding:10px 12px;display:grid;gap:8px
}
.ai-form-preview{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.ai-form-preview button{font-size:12px;padding:3px 10px;border-radius:999px}

/* Truyện tương tự trong modal chi tiết */
.ai-sim-wrap{border-top:1px solid var(--line);padding-top:12px;display:grid;gap:8px}
.ai-sim-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}

/* Modals AI */
.ai-modal-backdrop{
  position:fixed;inset:0;z-index:99996;background:rgba(0,0,0,.62);backdrop-filter:blur(4px);
  display:flex;align-items:center;justify-content:center;padding:16px
}
.ai-modal-backdrop[hidden]{display:none!important}
.ai-modal-card{
  background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:16px;
  width:min(640px,100%);max-height:88vh;overflow-y:auto;padding:20px 22px;display:grid;gap:14px;
  box-shadow:0 20px 52px rgba(0,0,0,.3)
}
.ai-modal-card h2{margin:0;font:700 19px/1.3 var(--disp);color:var(--accent)}
.ai-modal-card label{display:grid;gap:4px;font-size:13px;font-weight:600}
.ai-modal-card label>*{font-weight:400;font-size:14.5px}
.ai-modal-card label.check{display:flex;gap:8px;align-items:center;font-weight:400;font-size:13.5px}
.ai-modal-card label.check input{width:auto}
.ai-stat-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}
.ai-stat-box{background:var(--soft);border:1px solid var(--line);border-radius:12px;padding:10px 12px;display:grid;gap:2px}
.ai-stat-box b{font:700 22px/1.15 var(--disp);color:var(--accent);font-variant-numeric:tabular-nums}
.ai-stat-box span{font-size:12px;color:var(--mute)}
.ai-bar-list{display:grid;gap:7px}
.ai-bar-item{display:grid;grid-template-columns:130px minmax(0,1fr) 42px;gap:8px;align-items:center;font-size:13px}
.ai-bar-item button{all:unset;cursor:pointer;color:var(--ink);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ai-bar-item button:hover{color:var(--accent);text-decoration:underline}
.ai-bar-track{height:10px;border-radius:999px;background:var(--soft);overflow:hidden;border:1px solid var(--line)}
.ai-bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,var(--accent),color-mix(in srgb,var(--accent) 65%,var(--pink)))}
.ai-audit-group{background:var(--soft);border:1px solid var(--line);border-radius:12px;padding:12px;display:grid;gap:8px}
.ai-audit-group h3{margin:0;font-size:14px;color:var(--ink);display:flex;align-items:center;gap:6px}
.ai-audit-list{display:grid;gap:6px;max-height:190px;overflow-y:auto}
.ai-audit-item{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:7px 10px;font-size:13px}
.ai-hist-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.ai-toast{
  position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(16px);
  background:var(--ink);color:var(--bg);padding:9px 16px;border-radius:999px;font-size:13px;font-weight:600;
  opacity:0;pointer-events:none;transition:all .2s ease;z-index:99999;box-shadow:0 8px 24px rgba(0,0,0,.25)
}
.ai-toast.show{opacity:1;transform:translateX(-50%) translateY(0)}
@media (max-width:600px){
  .ai-input-row{grid-template-columns:minmax(0,1fr)}
  .ai-bar-item{grid-template-columns:105px minmax(0,1fr) 36px}
}
`;
    const style = document.createElement('style');
    style.id = 'tt-ai-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  // ---- Tiện ích ngôn ngữ & so khớp mờ tiếng Việt ----
  const fold = (s) => String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
  const nfcLow = (s) => String(s || '').trim().normalize('NFC').toLowerCase();
  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const normSpace = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const mkEl = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    Object.assign(node, props);
    node.append(...children);
    return node;
  };

  function toWordSet(str) {
    const clean = fold(str).replace(/[^a-z0-9]+/g, ' ').trim();
    if (!clean) return [];
    return clean.split(' ').filter(w => w.length > 0);
  }
  const STOPWORDS = new Set([
    'truyen', 'bo', 'cuon', 'tac', 'pham', 'tim', 'kiem', 'muon', 'doc', 'cho', 'minh', 'toi',
    'goi', 'y', 'loc', 'xem', 'co', 'khong', 'ko', 'k', 'la', 'va', 'hoac', 'hay', 'voi', 'cua',
    'trong', 'nhung', 'cac', 'mot', 'vai', 'it', 'nhieu', 'qua', 'nhat', 'rat', 'sieu', 'cuc',
    'kieu', 'dang', 'the', 'loai', 'tag', 'cai', 'nao', 'ma', 'thi', 'duoc', 'nen', 'giup', 'nhe',
    'nha', 'oi', 'a', 'ad', 'shop', 'chu', 'web', 'tu', 'nay', 'kia', 'de', 'den', 'tu'
  ]);

  function tokenizeTF(str) {
    const words = toWordSet(str).filter(w => !STOPWORDS.has(w) && w.length >= 2);
    const tokens = [];
    for (let i = 0; i < words.length; i++) {
      tokens.push(words[i]);
      if (i + 1 < words.length) tokens.push(words[i] + '_' + words[i + 1]);
    }
    return tokens;
  }

  const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Hash FNV-1a: nhận biết dữ liệu có đổi hay không (rẻ hơn nhiều so với dựng lại chỉ mục)
  function fnv(str, h) {
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  // Ranh giới từ có dấu: tìm chuỗi bằng indexOf rồi kiểm ký tự liền trước/sau (nhanh hơn regex rất nhiều trên văn bản dài)
  const _wordCh = /[\p{L}\p{N}+]/u;
  function wordBefore(h, i) {
    if (i <= 0) return false;
    const c = h.charCodeAt(i - 1);
    if (c >= 0xDC00 && c <= 0xDFFF && i >= 2) {
      const hi = h.charCodeAt(i - 2);
      if (hi >= 0xD800 && hi <= 0xDBFF) return _wordCh.test(h.slice(i - 2, i));
    }
    return _wordCh.test(h[i - 1]);
  }
  function wordAt(h, j) {
    if (j >= h.length) return false;
    return _wordCh.test(String.fromCodePoint(h.codePointAt(j)));
  }

  // Bigram dựng sẵn: tính 1 lần cho mỗi chuỗi rồi so sánh nhiều lần
  function prepBigram(str) {
    const f = fold(str).replace(/[^a-z0-9]/g, '');
    let map = null;
    if (f.length >= 2) {
      map = new Map();
      for (let i = 0; i < f.length - 1; i++) {
        const g = f.slice(i, i + 2);
        map.set(g, (map.get(g) || 0) + 1);
      }
    }
    return { f, map, n: f.length - 1 };
  }
  function diceBg(a, b) {
    if (!a.f || !b.f) return 0;
    if (a.f === b.f) return 1;
    if (!a.map || !b.map) return 0;
    let small = a.map, big = b.map;
    if (small.size > big.size) { small = b.map; big = a.map; }
    let hit = 0;
    for (const [g, c] of small) {
      const d = big.get(g);
      if (d) hit += c < d ? c : d;
    }
    return (2 * hit) / (a.n + b.n);
  }
  function diceBigram(a, b) { return diceBg(prepBigram(a), prepBigram(b)); }

  function hasWordPhrase(haystackFolded, phraseFolded) {
    const h = ' ' + haystackFolded + ' ';
    const p = ' ' + phraseFolded + ' ';
    return h.includes(p);
  }
  // haystackLow và phraseLow phải đã hạ chữ thường (nfcLow)
  function hasWordPhraseAccented(haystackLow, phraseLow) {
    if (!phraseLow) return false;
    let i = haystackLow.indexOf(phraseLow);
    while (i >= 0) {
      if (!wordBefore(haystackLow, i) && !wordAt(haystackLow, i + phraseLow.length)) return true;
      i = haystackLow.indexOf(phraseLow, i + 1);
    }
    return false;
  }

  // ---- Từ điển đồng nghĩa & ý định chuyên biệt cho Tủ truyện ----
  const SENSITIVE_EXPLICIT_TAGS = [
    'có cảnh sếch', 'truyện sếch', 'bdsm', 'domsub', 'sextoy',
    'dirty talk', 'mind break', 'khẩu vị nặng', 'bạn giường', 'trôn có lài'
  ];
  const SENSITIVE_FORCE_TAGS = [
    'công rape thụ', 'xâm hại tình dục', 'giam cầm', 'bắt cóc', 'tra tấn',
    'bạo lực', 'máu me', 'buôn người', 'kiểm soát tâm trí', 'thao túng tâm lý', 'ntr'
  ];

  // Các cụm từ tích cực có chứa từ phủ định ("không", "ghét", "chưa") -> phải bắt trước khi tách phủ định
  const PROTECTED_COMPOUNDS = [
    { phrase: 'nhân vật không hoàn hảo', tags: ['nhân vật không hoàn hảo'] },
    { phrase: 'không hoàn hảo', tags: ['nhân vật không hoàn hảo'] },
    { phrase: 'anh em không cùng huyết thống', tags: ['anh em không cùng huyết thống'] },
    { phrase: 'không cùng huyết thống', tags: ['anh em không cùng huyết thống'] },
    { phrase: 'kẻ thù không đội trời chung', tags: ['kẻ thù không đội trời chung'] },
    { phrase: 'không đội trời chung', tags: ['kẻ thù không đội trời chung'] },
    { phrase: 'ghét trước iu sau', tags: ['ghét trước iu sau'] },
    { phrase: 'ghét trước yêu sau', tags: ['ghét trước iu sau'] },
    { phrase: 'không phải người', tags: ['nhân thú', 'người cá', 'ma cà rồng', 'quỷ', 'yêu quái', 'thần tiên', 'người máy', 'tang thi', 'hồ ly', 'rồng', 'linh hồn'], isOr: true },
    { phrase: 'phi nhân loại', tags: ['nhân thú', 'người cá', 'ma cà rồng', 'quỷ', 'yêu quái', 'thần tiên', 'người máy', 'tang thi', 'hồ ly', 'rồng', 'linh hồn'], isOr: true },
    { phrase: 'nước ấm nấu ếch', tags: ['nước ấm nấu ếch'] },
    { phrase: 'từ kẻ thù thành tình nhân', tags: ['từ kẻ thù thành tình nhân'] },
    { phrase: 'đường trộn thủy tinh', tags: ['đường trộn thủy tinh'] },
    { phrase: 'vạn người ghét', tags: ['vạn người ghét'] },
    { phrase: 'nhân vật phụ đáng ghét', tags: ['nhân vật phụ đáng ghét'] }
  ];

  // Mapping khái niệm đời thường -> mảng tag thật trong SECTIONS/GROUPS
  const SYNONYM_MAP = [
    // Sủng & ngọt
    { terms: ['ngọt', 'ngọt ngào', 'ngọt lịm', 'sủng', 'sủng ái', 'fluff', 'đáng yêu', 'dễ thương', 'ấm áp', 'cute', 'bánh ngọt'], tags: ['truyện ngọt', 'ngọt sủng', 'sủng thụ'], isOr: true },
    { terms: ['chữa lành', 'chua lanh', 'healing', 'xoa dịu', 'bình yên', 'ít drama', 'khong drama', 'nhẹ đầu', 'thư giãn', 'dịu dàng'], tags: ['chữa lành', 'nhẹ nhàng'], isOr: true },
    { terms: ['hỗ sủng', 'song sủng', 'yêu chiều', 'chiều chuộng'], tags: ['yêu chiều lẫn nhau'] },
    { terms: ['mưa dầm thấm lâu', 'chậm nhiệt', 'slow burn'], tags: ['nước ấm nấu ếch'] },
    { terms: ['lãng mạn', 'tình cảm', 'mơ mộng', 'ngôn tình'], tags: ['lãng mạn'] },

    // Hài & cảm xúc
    { terms: ['hài', 'hài hước', 'cười', 'bựa', 'mặn', 'vui vẻ', 'giải trí', 'dở khóc dở cười', 'cười đau bụng', 'tấu hài'], tags: ['hài hước'] },
    { terms: ['ngược', 'ngược luyến', 'ngược tâm', 'ngược thân', 'đau tim', 'khóc', 'rơi nước mắt', 'bi thương', 'bi kịch', 'nặng nề', 'thống khổ', 'tổn thương', 'angst', 'hurt'], tags: ['ngược'] },
    { terms: ['vừa ngọt vừa ngược', 'ngọt ngược đan xen', 'ngược nhẹ', 'có ngược có ngọt', 'dao trộn đường'], tags: ['đường trộn thủy tinh'] },
    { terms: ['vả mặt', 'trả thù', 'báo thù', 'sảng', 'đã cái nư', 'thắng lớn', 'nghịch tập', 'mãn nhãn'], tags: ['sảng văn'] },
    { terms: ['đứng đắn', 'nghiêm túc', 'drama', 'cốt truyện sâu', 'quyền mưu', 'tâm lý sâu'], tags: ['chính kịch'] },

    // Hôn nhân
    { terms: ['cưới trước yêu sau', 'tiên hôn hậu ái', 'kết hôn trước', 'cưới trước', 'liên hôn'], tags: ['cưới trước yêu sau', 'ngụy cưới trước yêu sau'], isOr: true },
    { terms: ['kết hôn giả', 'hôn nhân giả', 'hợp đồng cưới', 'cưới hợp đồng', 'hợp đồng tình yêu'], tags: ['hợp đồng hôn nhân'] },
    { terms: ['mang thai', 'có bầu', 'bầu bí', 'sinh tử', 'chạy bầu', 'bỏ trốn mang con'], tags: ['cưới chạy bầu'] },
    { terms: ['thế thân', 'gả thay', 'cưới thay', 'thay chị', 'thay em'], tags: ['gả thay'] },
    { terms: ['ly hôn', 'chia tay rồi cưới', 'hủy hôn'], tags: ['ly hôn trước yêu sau'] },
    { terms: ['tình một đêm', 'lên giường trước', 'ngủ trước'], tags: ['ngủ trước yêu sau'] },
    { terms: ['định mệnh', 'duyên phận', 'trời se duyên', 'tiền duyên'], tags: ['cuộc gặp gỡ định mệnh', 'duyên trời tác hợp'], isOr: true },
    { terms: ['coi mắt', 'mai mối', 'xem mặt'], tags: ['xem mắt'] },

    // Oan gia & quá khứ
    { terms: ['oan gia', 'cặp đôi oan gia', 'cãi nhau', 'đấu khẩu', 'choé nhau'], tags: ['oan gia ngõ hẹp', 'hoan hỉ oan gia'], isOr: true },
    { terms: ['kẻ thù', 'địch thủ', 'đối đầu', 'đối lập', 'enemies to lovers', 'địch thành bạn'], tags: ['kẻ thù không đội trời chung', 'từ kẻ thù thành tình nhân', 'đối thủ', 'đối thủ sống còn', 'tương ái tương sát'], isOr: true },
    { terms: ['ngược nhau', 'vừa yêu vừa hận', 'yêu hận', 'giết nhau', 'tương ái tương sát'], tags: ['tương ái tương sát', 'yêu hận đan xen'], isOr: true },
    { terms: ['tình địch', 'tranh giành người yêu'], tags: ['tình địch thành tình nhân'] },
    { terms: ['tái hợp', 'phá kính trùng viên', 'yêu lại từ đầu', 'quay lại với nhau', 'ny cũ', 'bồ cũ', 'người yêu cũ', 'truy thê', 'hỏa táng tràng'], tags: ['gương vỡ lại lành', 'người yêu cũ'], isOr: true },
    { terms: ['thanh mai', 'trúc mã', 'bạn từ nhỏ', 'lớn lên cùng nhau', 'tuổi thơ', 'từ bé'], tags: ['thanh mai trúc mã', 'nuôi từ bé'], isOr: true },
    { terms: ['yêu thầm', 'thích thầm', 'đơn phương', 'yêu không dám nói', 'thầm thích'], tags: ['thầm mến', 'yêu đơn phương'], isOr: true },
    { terms: ['tình đầu', 'bạch nguyệt quang', 'bóng hình cũ', 'người cũ khó quên'], tags: ['bạch nguyệt quang'] },
    { terms: ['gà nói vịt', 'hiểu lầm', 'nghi ngờ', 'trật nhịp'], tags: ['hiểu lầm', 'ông nói gà bà nói vịt'], isOr: true },

    // Chênh lệch & nghề nghiệp & gia thế
    { terms: ['tổng tài', 'ceo', 'giám đốc', 'chủ tịch', 'sếp', 'tài phiệt', 'ông chủ', 'tỷ phú', 'đại gia'], tags: ['tổng giám đốc', 'hào môn thế gia'], isOr: true },
    { terms: ['hào môn', 'nhà giàu', 'thế gia', 'quý tộc', 'danh gia', 'cậu ấm', 'thiếu gia', 'phú nhị đại'], tags: ['hào môn thế gia', 'chênh lệch giàu nghèo'], isOr: true },
    { terms: ['nghèo', 'bình dân', 'lệch địa vị', 'lệch giai cấp', 'chủ tớ', 'tổng tài nghèo'], tags: ['chênh lệch giai cấp', 'chênh lệch địa vị', 'chênh lệch giàu nghèo', 'chênh lệch thân phận'], isOr: true },
    { terms: ['cao to', 'đô con', 'lệch chiều cao', 'nhỏ con', 'to lớn', 'thể hình'], tags: ['chênh lệch thể hình'] },
    { terms: ['giáo sư', 'giảng viên', 'nhà khoa học', 'tiến sĩ'], tags: ['giáo sư', 'giảng viên'], isOr: true },
    { terms: ['bác sĩ', 'y khoa', 'bệnh viện', 'phẫu thuật', 'thần y', 'thầy thuốc'], tags: ['bác sĩ', 'y thuật'], isOr: true },
    { terms: ['tinh anh', 'luật sư', 'chuyên gia', 'công sở', 'chức trường', 'văn phòng'], tags: ['tinh anh trong ngành', 'đô thị'], isOr: true },
    { terms: ['diễn viên', 'ảnh đế', 'ngôi sao', 'idol', 'ca sĩ', 'minh tinh', 'giới giải trí', 'giải trí', 'làng giải trí', 'showbiz', 'ent'], tags: ['showbiz', 'diễn viên'], isOr: true },

    // Niên thượng / niên hạ / cấm kỵ
    { terms: ['niên thượng', 'công lớn', 'công già', 'chú công', 'anh công', 'lớn tuổi hơn'], tags: ['công lớn tuổi hơn', 'lệch tuổi'], isOr: true },
    { terms: ['niên hạ', 'công nhỏ', 'em công', 'phi công', 'lái máy bay', 'trẻ hơn'], tags: ['công nhỏ tuổi hơn', 'xưng hô niên hạ'], isOr: true },
    { terms: ['bằng tuổi', 'đồng niên', 'cùng tuổi'], tags: ['công thụ bằng tuổi'] },
    { terms: ['sư đồ', 'tiên tôn', 'sư tôn', 'sư phụ', 'đồ đệ'], tags: ['sư đồ'] },
    { terms: ['thầy trò', 'giáo viên', 'học sinh'], tags: ['thầy trò'] },
    { terms: ['học đường', 'trường học', 'cấp 3', 'cấp ba', 'đại học', 'thanh xuân', 'lớp học', 'sinh viên', 'học bá', 'đồng phục'], tags: ['vườn trường', 'tình yêu đồng phục', 'học bá'], isOr: true },
    { terms: ['nuôi lớn', 'dưỡng thành', 'nhặt về nuôi', 'cha nuôi', 'chú cháu'], tags: ['nuôi em lớn', 'nuôi từ bé', 'ngụy dưỡng thành', 'cha con giả'], isOr: true },
    { terms: ['cấm kỵ', 'loạn luân', 'cận huyết', 'côn trùng', 'ruột thịt', 'ngụy cốt khoa', 'cốt khoa'], tags: ['côn trùng', 'côn trùng anh em', 'côn trùng cha con', 'côn trùng chú cháu', 'côn trùng giả', 'anh em cùng cha khác mẹ', 'anh em họ', 'anh em song sinh', 'anh em không cùng huyết thống'], isOr: true },
    { terms: ['song sinh', 'sinh đôi'], tags: ['anh em song sinh'] },
    { terms: ['anh em giả', 'em trai nuôi', 'anh trai nuôi', 'kế huynh'], tags: ['anh em không cùng huyết thống'] },

    // Cốt truyện / bối cảnh / thể loại
    { terms: ['xuyên không', 'xuyên qua', 'vượt thời gian', 'isekai', 'xuyên thế giới'], tags: ['xuyên không'] },
    { terms: ['xuyên sách', 'xuyên thư', 'vào tiểu thuyết', 'vào truyện'], tags: ['xuyên sách'] },
    { terms: ['trọng sinh', 'trùng sinh', 'sống lại', 'kiếp trước', 'tái sinh', 'đời trước', 'quay về quá khứ'], tags: ['trọng sinh'] },
    { terms: ['hệ thống', 'nhiệm vụ', 'ký chủ', 'công lược', 'system'], tags: ['hệ thống'] },
    { terms: ['vô hạn lưu', 'vô hạn', 'phó bản', 'sinh tồn', 'trò chơi tử thần', 'quy tắc quái đàm', 'giải đố', 'escape room'], tags: ['vô hạn lưu'] },
    { terms: ['ngụy trang', 'giả danh', 'giấu thân phận', 'mặc áo choàng', 'diễn kịch', 'nằm vùng', 'lừa dối thân phận'], tags: ['ngụy trang'] },
    { terms: ['trồng trọt', 'làm nông', 'làm ruộng', 'thôn quê', 'làng quê', 'đồng quê', 'điền văn', 'làm giàu', 'buôn bán', 'mở tiệm'], tags: ['làm ruộng', 'điền văn'], isOr: true },
    { terms: ['ẩm thực', 'nấu ăn', 'đầu bếp', 'món ngon', 'bếp núc', 'mỹ thực'], tags: ['nấu ăn giỏi'] },
    { terms: ['tu tiên', 'tu chân', 'độ kiếp', 'phi thăng', 'linh căn', 'môn phái', 'tông môn', 'kiếm tu', 'tiên hiệp'], tags: ['tu chân', 'tiên hiệp'], isOr: true },
    { terms: ['bao nuôi', 'kim chủ', 'tiểu tình nhân', 'nuôi nhốt bằng tiền', 'sugar daddy'], tags: ['bao nuôi'] },
    { terms: ['cổ trang', 'cổ đại', 'cổ phong', 'phong kiến', 'hoàng đế', 'vương gia', 'thái tử', 'triều đình', 'nhà vua'], tags: ['cổ đại'] },
    { terms: ['cung đấu', 'hoàng cung', 'hậu cung', 'quyền đấu', 'tranh quyền', 'triều chính'], tags: ['cung đấu'] },
    { terms: ['gia đấu', 'trạch đấu', 'tranh gia sản', 'nội chiến gia tộc'], tags: ['gia đấu'] },
    { terms: ['hiện đại', 'đời thường', 'bây giờ', 'thành phố'], tags: ['hiện đại', 'đô thị'], isOr: true },
    { terms: ['dân quốc', 'thập niên', 'chiến tranh cũ', 'sườn xám', 'cách mạng', 'cận đại'], tags: ['dân quốc'] },
    { terms: ['tương lai', 'sci-fi', 'scifi', 'khoa viễn tưởng', 'viễn tưởng', 'tinh tế', 'vũ trụ', 'cơ giáp', 'phi thuyền', 'cyborg', 'ai', 'người máy'], tags: ['tương lai', 'khoa huyễn', 'người máy'], isOr: true },
    { terms: ['mạt thế', 'tận thế', 'zombie', 'xác sống', 'tang thi', 'ngày tận thế', 'dị năng'], tags: ['mạt thế', 'tang thi'], isOr: true },
    { terms: ['võng du', 'game', 'esport', 'esports', 'e-sports', 'game thủ', 'chơi game', 'trò chơi online', 'thực tế ảo'], tags: ['võng du'] },
    { terms: ['huyền huyễn', 'ma pháp', 'phép thuật', 'kỳ ảo', 'fantasy', 'dị giới'], tags: ['huyền huyễn'] },
    { terms: ['kiếm hiệp', 'giang hồ', 'võ lâm', 'võ hiệp', 'hiệp khách', 'ma giáo', 'cao thủ'], tags: ['kiếm hiệp', 'võ công cao'], isOr: true },
    { terms: ['trinh thám', 'phá án', 'điều tra', 'hình sự', 'cảnh sát', 'sát nhân', 'vụ án', 'bí ẩn', 'suy luận', 'mưu sát'], tags: ['trinh thám'] },
    { terms: ['kinh dị', 'kinh hãi', 'rùng rợn', 'ma quái', 'linh dị', 'ám ảnh', 'ác quỷ', 'ma ám', 'horror'], tags: ['kinh dị', 'quỷ', 'linh hồn'], isOr: true },
    { terms: ['lịch sử', 'dã sử', 'chiến quốc', 'triều đại'], tags: ['lịch sử'] },

    // Phi nhân loại
    { terms: ['thú nhân', 'nhân thú', 'tai thú', 'mèo', 'chó', 'sói', 'báo', 'sư tử', 'furry', 'hóa thú'], tags: ['nhân thú'] },
    { terms: ['người cá', 'mỹ nhân ngư', 'nhân ngư'], tags: ['người cá'] },
    { terms: ['ma cà rồng', 'vampire', 'huyết tộc'], tags: ['ma cà rồng'] },
    { terms: ['hồ ly', 'cáo', 'cửu vĩ'], tags: ['hồ ly'] },
    { terms: ['rồng', 'long tộc', 'thần long'], tags: ['rồng'] },
    { terms: ['yêu quái', 'yêu ma', 'tinh quái', 'yêu tinh', 'hồ yêu'], tags: ['yêu quái'] },
    { terms: ['thần tiên', 'thiên giới', 'thần linh', 'thiên thần'], tags: ['thần tiên'] },
    { terms: ['ngoài hành tinh', 'alien', 'dị tinh', 'trùng tộc'], tags: ['người ngoài hành tinh'] },
    { terms: ['ma', 'hồn ma', 'linh hồn', 'quỷ hồn'], tags: ['linh hồn', 'quỷ'], isOr: true },

    // Thiết lập nhân vật & tâm lý
    { terms: ['lạnh lùng', 'cao lãnh', 'băng sơn', 'mỹ nhân lạnh', 'khó gần', 'hoa trên núi cao'], tags: ['cao lãnh chi hoa'] },
    { terms: ['cố chấp', 'ám ảnh', 'si tình điên cuồng', 'không buông tay'], tags: ['cố chấp'] },
    { terms: ['bệnh kiều', 'yandere', 'điên tình', 'độc chiếm', 'cuồng yêu'], tags: ['yandere', 'chiếm hữu'], isOr: true },
    { terms: ['tsundere', 'ngoài lạnh trong nóng', 'biệt nữu', 'miệng cứng lòng mềm', 'ngạo kiều'], tags: ['tsundere'] },
    { terms: ['phúc hắc', 'mưu mô', 'giảo hoạt', 'lắm mưu', 'tính kế', 'sói đội lốt cừu', 'thâm sâu'], tags: ['phúc hắc'] },
    { terms: ['được yêu thích', 'ai cũng mê', 'vạn nhân mê', 'sắc đẹp nghiêng thành', 'hào quang nhân vật chính'], tags: ['vạn nhân mê'] },
    { terms: ['pháo hôi', 'vai phụ', 'nhân vật phụ', 'bia đỡ đạn'], tags: ['pháo hôi', 'bia đỡ đạn', 'nam phụ'], isOr: true },
    { terms: ['phản diện', 'điên', 'ác', 'hắc hóa', 'tam quan lệch', 'độc ác'], tags: ['ác cả đôi', 'thụ ác công điên', 'tam quan lệch lạc'], isOr: true },
    { terms: ['tra công', 'công tồi', 'khốn nạn', 'bội bạc'], tags: ['công tồi'] },
    { terms: ['thụ tồi', 'thụ khốn nạn', 'thụ đào mỏ', 'trà xanh'], tags: ['thụ tồi'] },
    { terms: ['bình thường', 'mộc mạc', 'giản dị', 'người thường', 'nhạt nhòa'], tags: ['thụ bình thường'] },
    { terms: ['lập dị', 'quái gở', 'khác người', 'dị biệt'], tags: ['lập dị'] },
    { terms: ['số khổ', 'bất hạnh', 'thương tâm', 'chịu khổ', 'thê thảm'], tags: ['nhân vật số khổ'] },
    { terms: ['tù tội', 'ra tù', 'nhà tù', 'ngục tù', 'tội phạm', 'cựu tù'], tags: ['nhân vật từng vào tù', 'ngục tù'], isOr: true },
    { terms: ['thiên tài', 'iq cao', 'xuất chúng', 'toàn năng', 'kỳ tài'], tags: ['thiên tài', 'học bá'], isOr: true },
    { terms: ['trầm cảm', 'tự kỷ', 'u uất', 'lo âu', 'tự ti', 'mặc cảm', 'ptsd', 'sang chấn'], tags: ['trầm cảm', 'rối loạn lo âu', 'tự ti', 'ptsd'], isOr: true },
    { terms: ['mất trí nhớ', 'quên sạch', 'quên hết'], tags: ['mất trí nhớ'] },
    { terms: ['đa nhân cách', 'nhân cách phụ', 'tách nhân cách'], tags: ['đa nhân cách'] },
    { terms: ['mù', 'khiếm thị', 'không nhìn thấy'], tags: ['khiếm thị'] },
    { terms: ['điếc', 'khiếm thính', 'không nghe thấy', 'câm'], tags: ['khiếm thính'] },
    { terms: ['tàn tật', 'xe lăn', 'khuyết tật', 'chân yếu', 'cụt'], tags: ['tàn tật'] },

    // Kết & cặp đôi
    { terms: ['happy ending', 'happy end', 'kết đẹp', 'viên mãn', 'kết vui', 'kết hạnh phúc'], tags: ['he'] },
    { terms: ['bad ending', 'bad end', 'kết buồn', 'kết bi', 'kết thảm', 'kết chết'], tags: ['be'] },
    { terms: ['sad ending', 'sad end'], tags: ['se'] },
    { terms: ['open ending', 'open end', 'kết mở'], tags: ['oe'] },
    { terms: ['chung thủy', '1 đối 1', 'một một', 'chỉ có nhau', 'độc sủng', 'song khiết', 'một vợ một chồng'], tags: ['1v1'] },
    { terms: ['đa công', 'đa thụ', 'hậu cung', '3p', '4p', 'nhiều người', 'tam giác', 'tứ giác', 'nhiều công'], tags: ['np'] },

    // Cảnh báo & 18+ (cho cả nhu cầu tìm lẫn nhu cầu loại trừ "không 18+")
    { terms: ['18+', 'r18', 'nsfw', 'smut', 'cao h', 'h+', 'có thịt', 'xôi thịt', 'cảnh nóng', 'cảnh h', 'nóng bỏng', 'người lớn', 'đam h', 'sếch', 'sex', 'đụ', 'thịt nhiều', 'nhiều thịt', 'trôn có lài', 'song tính'], tags: SENSITIVE_EXPLICIT_TAGS, isOr: true, isSensitiveBundle: true },
    { terms: ['bạo lực', 'đánh đập', 'giết chóc', 'máu me', 'kinh tởm', 'đẫm máu', 'chặt chém', 'gore'], tags: ['bạo lực', 'máu me'], isOr: true },
    { terms: ['cưỡng chế', 'ép buộc', 'cưỡng bức', 'cưỡng ép', 'cưỡng thủ hào đoạt', 'rape', 'hiếp', 'bức hiếp', 'non-con', 'xâm hại', 'dubcon'], tags: ['ép buộc', 'ép yêu', 'công rape thụ', 'xâm hại tình dục'], isOr: true },
    { terms: ['giam cầm', 'bắt cóc', 'nhốt', 'giam lỏng', 'cầm tù', 'xích'], tags: ['giam cầm', 'bắt cóc', 'ngục tù'], isOr: true },
    { terms: ['thao túng', 'gaslight', 'kiểm soát', 'tẩy não', 'thôi miên', 'tâm cơ'], tags: ['thao túng tâm lý', 'kiểm soát tâm trí'], isOr: true },
    { terms: ['cắm sừng', 'ngoại tình', 'phản bội', 'người thứ ba', 'ntr', 'cướp vợ'], tags: ['ntr'] },
    { terms: ['stockholm', 'yêu kẻ bắt cóc'], tags: ['chứng stockholm'] },
    { terms: ['stalker', 'bám đuôi', 'theo dõi', 'rình rập'], tags: ['tình tiết theo dõi'] },
    { terms: ['tra tấn', 'hành hạ', 'nhục hình'], tags: ['tra tấn'] },
    { terms: ['bdsm', 'đồ chơi', 'sextoy', 'chủ nô', 'dom sub', 'domsub', 'sm', 'nô lệ'], tags: ['bdsm', 'domsub', 'sextoy'], isOr: true },
    { terms: ['dark', 'u ám', 'nặng đô', 'khẩu vị nặng', 'đen tối', 'dead dove', 'mất lý trí'], tags: ['khẩu vị nặng', 'mind break', 'yandere', 'giam cầm', 'bạo lực'], isOr: true },
    { terms: ['thô tục', 'chửi thề', 'bẩn miệng', 'dirty talk', 'nói bậy'], tags: ['thô tục', 'dirty talk'], isOr: true },
    { terms: ['tình bạn lợi ích', 'fwb', 'bạn giường', 'bạn tình', 'bạn chịch'], tags: ['bạn giường'] }
  ];

  // Cụm từ viết tắt đơn ngắn cần kiểm tra ranh giới từ nghiêm ngặt (không dính chữ tiếng Việt có dấu)
  const SHORT_EXACT_TAGS = new Map([
    ['he', 'he'], ['be', 'be'], ['se', 'se'], ['oe', 'oe'], ['np', 'np'], ['1v1', '1v1']
  ]);
  const ACCENTED_HOMOGRAPHS = new Set(['hè', 'hẹ', 'hé', 'hẻ', 'hẽ', 'bè', 'bẻ', 'bẹ', 'bé', 'bẽ', 'sẽ', 'sé', 'sè', 'sẻ', 'sẹ', 'ờ', 'ớ', 'ở', 'ỡ', 'ợ', 'ò', 'ó', 'ỏ', 'õ', 'ọ', 'ô', 'ố', 'ồ', 'ổ', 'ỗ', 'ộ', 'ơ']);

  const MAIN_GROUP_NAMES = ['cốt truyện', 'thể loại', 'kết & cặp đôi'];
  const WARN_GROUP_NAMES = ['cưỡng chế', 'nhạy cảm'];
  const SPECIAL_SHORT = new Set(['r18', '18+', 'h+', '3p', '4p', 'ntr', 'sm']);

  // Chữ ký dữ liệu: đổi tag / tóm tắt / tên truyện là chỉ mục tự làm mới.
  // Được nhớ trong cùng 1 tác vụ để vòng lặp lớn (kiểm tra tủ…) không băm lại.
  let _sigMemo = null;
  function libSig() {
    if (_sigMemo) return _sigMemo;
    const list = bridge.getStories();
    let hAll = 2166136261, hTags = 2166136261;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const tg = bridge.getTagsOf(s).join('\u0002');
      hTags = fnv(tg + '\u0003', hTags);
      hAll = fnv((s.id || i) + '\u0001' + (s.title || '') + '\u0001' + (s.author || '') + '\u0001' + (s.summary || '') + '\u0001' + tg + '\u0003', hAll);
    }
    const groups = bridge.getGroups() || {};
    const g = Object.keys(groups).map(k => k + ':' + (Array.isArray(groups[k]) ? groups[k].join(',') : '')).join('|');
    _sigMemo = { all: list.length + ':' + hAll, tags: list.length + ':' + hTags, g };
    Promise.resolve().then(() => { _sigMemo = null; });
    return _sigMemo;
  }

  // Chỉ mục thẻ: danh sách thẻ + dạng đã bỏ dấu + tập thẻ chính/cảnh báo, dựng 1 lần
  let _tagIdx = null;
  function getTagIndex() {
    const sg = libSig();
    const key = sg.tags + '#' + sg.g;
    if (_tagIdx && _tagIdx.key === key) return _tagIdx;
    const groups = bridge.getGroups() || {};
    const map = new Map();
    Object.values(groups).flat().forEach(t => {
      const k = nfcLow(t);
      if (!map.has(k)) map.set(k, t);
    });
    bridge.getStories().forEach(s => {
      bridge.getTagsOf(s).forEach(t => {
        const k = nfcLow(t);
        if (!map.has(k)) map.set(k, t);
      });
    });
    const entries = [];
    const foldFirst = new Map();
    for (const [k, display] of map) {
      const ff = fold(display);
      const f = ff.replace(/[^a-z0-9]+/g, ' ').trim();
      const fp = ff.replace(/[^a-z0-9+]+/g, ' ').trim();
      entries.push({
        key: k, display, low: k, ff, f, fp, fpad: ' ' + f + ' ',
        words: f ? f.split(' ').filter(Boolean) : [],
        isShort: SHORT_EXACT_TAGS.has(k) || f.length <= 3,
        isShortKey: SHORT_EXACT_TAGS.has(k) || k.length <= 3,
        len: display.length, bg: null
      });
      if (!foldFirst.has(ff)) foldFirst.set(ff, display);
    }
    const byLen = entries.slice().sort((a, b) => b.len - a.len);
    const mainSet = new Set(MAIN_GROUP_NAMES.flatMap(n => (groups[n] || []).map(nfcLow)));
    const warnSet = new Set(WARN_GROUP_NAMES.flatMap(n => (groups[n] || []).map(nfcLow)));
    _tagIdx = { key, map, entries, byLen, foldFirst, mainSet, warnSet };
    return _tagIdx;
  }
  function getAllKnownTags() { return getTagIndex().map; }
  const tagBg = (e) => e.bg || (e.bg = prepBigram(e.display));

  // Dạng văn bản đã chuẩn hóa để so khớp nhanh: low (chữ thường) + pad (đã bỏ dấu, bao khoảng trắng)
  function makeHayLow(low, keepPlus) {
    return { low, pad: ' ' + fold(low).replace(keepPlus ? /[^a-z0-9+]+/g : /[^a-z0-9]+/g, ' ').trim() + ' ' };
  }
  function matchEntry(hay, e) {
    if (!e.f) return false;
    if (!hay.low.includes(e.low) && (e.isShort || !hay.pad.includes(e.fpad))) return false;
    if (e.isShort) return hasWordPhraseAccented(hay.low, e.low);
    if (hasWordPhraseAccented(hay.low, e.low)) return true;
    return hay.pad.includes(e.fpad);
  }

  function canonicalTag(rawTag) {
    const T = getTagIndex();
    const k = nfcLow(rawTag);
    if (T.map.has(k)) return T.map.get(k);
    return T.foldFirst.get(fold(rawTag)) || '';
  }

  // Từ đồng nghĩa dựng sẵn (bỏ dấu, độ dài, danh sách thẻ) — dựng 1 lần
  let _prepSyn = null;
  function getPrepSyn() {
    if (_prepSyn) return _prepSyn;
    _prepSyn = SYNONYM_MAP.map(rule => {
      const terms = rule.terms.map(term => {
        const ff = fold(term);
        const fp = ff.replace(/[^a-z0-9+]+/g, ' ').trim();
        const fNP = ff.replace(/[^a-z0-9]+/g, ' ').trim();
        return {
          term, low: nfcLow(term), ff, fp, fpPad: ' ' + fp + ' ', fNP, fNPPad: ' ' + fNP + ' ',
          isShort: fp.length <= 3, special: SPECIAL_SHORT.has(nfcLow(term)), bg: null
        };
      });
      return { rule, terms, sorted: terms.slice().sort((a, b) => b.term.length - a.term.length), tagsLow: rule.tags.map(nfcLow) };
    });
    return _prepSyn;
  }
  const termBg = (t) => t.bg || (t.bg = prepBigram(t.term));

  // ---- Xây dựng chỉ mục TF-IDF + cache nhanh ----
  let idxCache = { sig: '', docs: new Map(), idf: new Map() };
  function getSearchIndex() {
    const list = bridge.getStories();
    const sig = libSig().all;
    if (idxCache.sig === sig) return idxCache;
    const docs = new Map();
    const df = new Map();
    for (const s of list) {
      const tagList = bridge.getTagsOf(s);
      const tagStr = tagList.join(' ');
      const tf = new Map();
      const add = (text, w) => {
        for (const tok of tokenizeTF(text)) {
          tf.set(tok, (tf.get(tok) || 0) + w);
        }
      };
      add(s.title || '', 3.2);
      add(s.author || '', 2.6);
      add(tagStr, 3.0);
      add(s.summary || '', 1.0);
      for (const tok of tf.keys()) df.set(tok, (df.get(tok) || 0) + 1);
      docs.set(s.id, {
        tf,
        titleFold: fold(s.title || ''),
        authorFold: fold(s.author || ''),
        titleBg: prepBigram(s.title || ''),
        authorBg: prepBigram(s.author || ''),
        wbg: null,
        norm: 0,
        tagsLowSet: new Set(tagList.map(nfcLow)),
        tagsFoldSet: new Set(tagList.map(t => fold(t).trim())),
        allFold: fold([s.title, s.author, s.summary, tagStr].join(' '))
      });
    }
    const N = Math.max(1, list.length);
    const idf = new Map();
    for (const [tok, c] of df) idf.set(tok, Math.log((N + 1) / (c + 0.5)) + 1);
    for (const d of docs.values()) {
      let n = 0;
      for (const [tok, dw] of d.tf) { const wd = dw * (idf.get(tok) || 1); n += wd * wd; }
      d.norm = n;
    }
    idxCache = { sig, docs, idf };
    return idxCache;
  }
  const wordBgs = (d) => d.wbg || (d.wbg = d.titleFold.split(/\s+/).map(prepBigram));

  // ---- Phân tích câu truy vấn ngôn ngữ tự nhiên (Local NLP Parser) ----
  function parseQuery(rawQuery) {
    const original = normSpace(rawQuery);
    const result = {
      raw: original,
      includeTags: new Set(),
      orGroups: [], // mảng các mảng tag: mỗi nhóm cần khớp ít nhất 1 tag
      excludeTags: new Set(),
      type: '',
      status: '',
      minCh: null,
      maxCh: null,
      onlyEpub: false,
      onlyLink: false,
      onlyFav: false,
      readFilter: '',
      sort: '',
      authorQuery: '',
      similarTo: null, // story object nếu hỏi "giống [tên truyện]"
      keywords: [],
      notes: []
    };
    if (!original) return result;

    let work = original;
    const allKnown = getAllKnownTags();
    const list = bridge.getStories();

    // 1. Nhận diện yêu cầu "truyện giống [Tên truyện]"
    const simM = work.match(/(?:truyện\s+)?(?:giống|tương tự|na ná|như bộ|giống bộ|similar to)\s+["“']?([^,.;]+?)["”']?(?:\s+(?:nhưng|mà|không|tránh|có)\b|$)/i);
    if (simM && simM[1].trim().length >= 2) {
      const targetName = fold(simM[1].trim());
      const targetBg = prepBigram(targetName);
      const { docs: simDocs } = getSearchIndex();
      let best = null, bestSc = 0;
      for (const s of list) {
        const d0 = simDocs.get(s.id);
        const tf = d0 ? d0.titleFold : fold(s.title || '');
        if (!tf) continue;
        let sc = 0;
        if (tf === targetName) sc = 1;
        else if (tf.includes(targetName) || targetName.includes(tf)) sc = 0.88;
        else sc = d0 ? diceBg(d0.titleBg, targetBg) : diceBigram(tf, targetName);
        if (sc > bestSc && sc >= 0.58) { bestSc = sc; best = s; }
      }
      if (best) {
        result.similarTo = best;
        result.notes.push(`Tìm truyện tương tự “${best.title}”`);
        work = work.replace(simM[0], ' ');
      }
    }

    // 2. Nhận diện "của tác giả X" / "tác giả X"
    const authM = work.match(/(?:của\s+)?tác giả\s+["“']?([^,.;]+?)["”']?(?:\s+(?:có|thể loại|ngọt|ngược|đã|không|tránh)\b|$)/i);
    if (authM && authM[1].trim().length >= 2) {
      result.authorQuery = authM[1].trim();
      work = work.replace(authM[0], ' ');
    } else {
      const byM = work.match(/(?:của|by)\s+["“']?([^,.;]+?)["”']?$/i);
      if (byM) {
        const cand = fold(byM[1].trim());
        const hit = list.find(s => s.author && (fold(s.author) === cand || (cand.length >= 3 && fold(s.author).includes(cand))));
        if (hit) {
          result.authorQuery = hit.author;
          work = work.replace(byM[0], ' ');
        }
      }
    }

    // 3. Phân loại (Đam mỹ / Tình trai / BL)
    if (/(?:^|\s)(đam mỹ|dam my|dammy|danmei)(?:\s|$|[,.;])/i.test(work)) result.type = 'Đam mỹ';
    else if (/(?:^|\s)(tình trai|tinh trai)(?:\s|$|[,.;])/i.test(work)) result.type = 'Tình trai';
    else if (/(?:^|\s)(bl|boys\s*love|boy\s*love)(?:\s|$|[,.;])/i.test(work)) result.type = 'BL';

    // 4. Tình trạng (kiểm tra "chưa hoàn" trước "hoàn")
    if (/(?:chưa|chua|không|khong|ko)\s*(?:hoàn|hoan|xong|end|full)|đang\s*(?:làm|lam|dịch|dich|edit|ra|viết|viet|cập nhật)/i.test(work)) {
      result.status = 'Đang làm';
      work = work.replace(/(?:chưa|chua|không|khong|ko)\s*(?:hoàn(?:\s*thành)?|hoan(?:\s*thanh)?|xong|end|full)|đang\s*(?:làm|lam|dịch|dich|edit|ra|viết|viet|cập nhật)/gi, ' , ');
    } else if (/(?:đã\s*)?(?:xuất bản|xuat ban|sách in|sach in|bản in|ban in)/i.test(work)) {
      result.status = 'Đã xuất bản';
      work = work.replace(/(?:đã\s*)?(?:xuất bản|xuat ban|sách in|sach in|bản in|ban in)/gi, ' , ');
    } else if (/(?:^|[\s,])(?:đã\s*)?(?:hoàn(?:\s*thành)?|hoan(?:\s*thanh)?|làm xong|lam xong|xong rồi|xong roi|full|end\b)(?:$|[\s,.;])/i.test(work)) {
      result.status = 'Đã làm xong';
      work = work.replace(/(?:đã\s*)?(?:hoàn(?:\s*thành)?|hoan(?:\s*thanh)?|làm xong|lam xong|xong rồi|xong roi|full|\bend\b)/gi, ' , ');
    }

    // 5. Khoảng số chương
    const rngM = work.match(/(?:từ\s*)?(\d+)\s*(?:đến|den|tới|toi|-|–|~)\s*(\d+)\s*(?:chương|chuong|chap|c\b)?/i);
    if (rngM) {
      result.minCh = Number(rngM[1]);
      result.maxCh = Number(rngM[2]);
      if (result.minCh > result.maxCh) { const tmp = result.minCh; result.minCh = result.maxCh; result.maxCh = tmp; }
      work = work.replace(rngM[0], ' , ');
    } else {
      const underM = work.match(/(?:dưới|duoi|ít hơn|it hon|tối đa|toi da|<=?|<)\s*(\d+)\s*(?:chương|chuong|chap|c\b)?/i);
      if (underM) { result.maxCh = Number(underM[1]); work = work.replace(underM[0], ' , '); }
      const overM = work.match(/(?:trên|tren|nhiều hơn|nhieu hon|hơn|hon|tối thiểu|toi thieu|>=?|>)\s*(\d+)\s*(?:chương|chuong|chap|c\b)?/i);
      if (overM) { result.minCh = Number(overM[1]); work = work.replace(overM[0], ' , '); }
    }
    if (result.maxCh === null && /(?:đoản văn|doan van|truyện ngắn|truyen ngan|đọc nhanh|doc nhanh|ngắn thôi|ngan thoi|short)/i.test(work)) {
      result.maxCh = 35;
      work = work.replace(/(?:đoản văn|doan van|truyện ngắn|truyen ngan|đọc nhanh|doc nhanh|ngắn thôi|ngan thoi|short)/gi, ' , ');
    }
    if (result.minCh === null && /(?:trường thiên|truong thien|truyện dài|truyen dai|rất dài|rat dai|dài hơi|dai hoi)/i.test(work)) {
      result.minCh = 90;
      work = work.replace(/(?:trường thiên|truong thien|truyện dài|truyen dai|rất dài|rat dai|dài hơi|dai hoi)/gi, ' , ');
    }

    // 6. Cờ EPUB / Link / Yêu thích / Trạng thái đọc / Sắp xếp
    if (/(?:có|co|tải|tai|kèm|kem|file)?\s*epub|download|offline/i.test(work)) {
      result.onlyEpub = true;
      work = work.replace(/(?:có|co|tải|tai|kèm|kem|file)?\s*epub|download|offline/gi, ' , ');
    }
    if (/(?:có|co)\s*link|đọc online|doc online/i.test(work)) {
      result.onlyLink = true;
      work = work.replace(/(?:có|co)\s*link|đọc online|doc online/gi, ' , ');
    }
    if (/yêu thích|yeu thich|đã lưu|da luu|bookmark|thả tim|tha tim/i.test(work)) {
      result.onlyFav = true;
      work = work.replace(/yêu thích|yeu thich|đã lưu|da luu|bookmark|thả tim|tha tim/gi, ' , ');
    }
    if (/chưa đọc|chua doc/i.test(work)) { result.readFilter = 'unread'; work = work.replace(/chưa đọc|chua doc/gi, ' , '); }
    else if (/đang đọc|dang doc/i.test(work)) { result.readFilter = 'reading'; work = work.replace(/đang đọc|dang doc/gi, ' , '); }
    else if (/đã đọc|da doc/i.test(work)) { result.readFilter = 'done'; work = work.replace(/đã đọc|da doc/gi, ' , '); }

    if (/mới nhất|moi nhat|mới thêm|moi them|gần đây|gan day/i.test(work)) result.sort = 'new';
    else if (/cũ nhất|cu nhat|lâu nhất|lau nhat/i.test(work)) result.sort = 'old';
    else if (/nhiều chương nhất|nhieu chuong nhat|dài nhất|dai nhat/i.test(work)) result.sort = 'ch';
    else if (/tên\s*a[\s-]*z|theo bảng chữ cái/i.test(work)) result.sort = 'az';

    // 7. Các cụm "thanh thủy / ăn chay / trong sáng / lành mạnh / sạch" -> tự loại trừ 18+
    if (/(?:ăn chay|an chay|thanh thủy|thanh thuy|trong sáng|trong sang|lành mạnh|lanh manh|no\s*nsfw|clean|sạch sẽ|sach se|chỉ muốn ngọt sạch)/i.test(work)) {
      SENSITIVE_EXPLICIT_TAGS.forEach(t => result.excludeTags.add(nfcLow(t)));
      result.notes.push('Tự động loại trừ thẻ nhạy cảm 18+');
      work = work.replace(/(?:ăn chay|an chay|thanh thủy|thanh thuy|trong sáng|trong sang|lành mạnh|lanh manh|no\s*nsfw|clean|sạch sẽ|sach se)/gi, ' , ');
    }
    if (/(?:^|[\s,])sạch(?:$|[\s,.;])/i.test(work)) {
      ['ntr', 'công tồi', 'thụ tồi', 'bạn giường'].forEach(t => result.excludeTags.add(t));
    }

    // 8. Bảo vệ các cụm từ ghép tích cực có chứa "không"/"ghét"
    const protectedHits = [];
    for (const pc of PROTECTED_COMPOUNDS) {
      const fPhrase = fold(pc.phrase);
      if (hasWordPhraseAccented(nfcLow(work), nfcLow(pc.phrase)) || hasWordPhrase(fold(work), fPhrase)) {
        const idx = fold(work).indexOf(fPhrase);
        const re = new RegExp(pc.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        protectedHits.push({ tags: pc.tags, isOr: !!pc.isOr });
        work = work.replace(re, ' , ');
        // Thử xóa cả bản không dấu nếu còn
        const fRe = new RegExp(fPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        if (idx >= 0) work = work.replace(fRe, ' , ');
      }
    }
    for (const ph of protectedHits) {
      if (ph.isOr) result.orGroups.push(ph.tags.map(nfcLow));
      else ph.tags.forEach(t => result.includeTags.add(nfcLow(t)));
    }

    // 9. Tách mệnh đề theo dấu câu & từ nối để xác định khẳng định vs phủ định & "hoặc"
    const rawClauses = work
      .replace(/[,.;!?/]+/g, '|')
      .replace(/\s+(?:nhưng mà|nhưng|nhung ma|nhung|mà vẫn|ưu tiên|uu tien|có thêm|co them|kèm theo|kem theo|cộng thêm)\s+/gi, '|')
      .split('|')
      .map(s => normSpace(s))
      .filter(Boolean);

    // Chuyển từng mệnh đề thành các đoạn (segment) có cờ neg = true/false
    const segments = [];
    for (const cl of rawClauses) {
      // Đánh dấu mọi vị trí từ phủ định
      const parts = [];
      let lastIdx = 0;
      let isNeg = false;
      const reNeg = /(?:^|\s+)(không có|không muốn|không thích|khong co|khong muon|khong thich|ko co|ko muon|ko thích|không|khong|ko|k\b|kh\b|tránh|tranh|loại trừ|loai tru|ngoại trừ|ngoai tru|trừ|tru|đừng|dung|ghét|ghet|sợ|so|cấm|cam|bỏ qua|bo qua|without|exclude|minus|not\b|no\b)\s+/gi;
      let m;
      while ((m = reNeg.exec(cl)) !== null) {
        const before = cl.slice(lastIdx, m.index).trim();
        if (before) parts.push({ text: before, neg: isNeg });
        isNeg = true;
        lastIdx = m.index + m[0].length;
      }
      const tail = cl.slice(lastIdx).trim();
      if (tail) parts.push({ text: tail, neg: isNeg });
      for (const p of parts) {
        // Nếu người dùng viết "-tag" (dấu trừ đầu từ)
        if (/^-[\p{L}\p{N}]/u.test(p.text)) {
          segments.push({ text: p.text.slice(1).trim(), neg: true });
        } else {
          segments.push(p);
        }
      }
    }

    // Hàm tách tag từ 1 đoạn văn bản (dùng chỉ mục thẻ & từ đồng nghĩa dựng sẵn, có tiền lọc includes)
    const extractFromText = (txt) => {
      const T = getTagIndex();
      const matchedTags = [];
      const matchedOrGroups = [];
      let remain = txt;
      const rLow = nfcLow(txt);
      const rPad = ' ' + fold(txt).replace(/[^a-z0-9+]+/g, ' ').trim() + ' ';
      let hay = makeHayLow(rLow, true);
      const refresh = () => { hay = makeHayLow(nfcLow(remain), true); };

      // Thẻ dài nhất trước
      for (const e of T.byLen) {
        if (!matchEntry(hay, e)) continue;
        if (!matchedTags.includes(e.key)) matchedTags.push(e.key);
        const re = new RegExp(`(^|[^\\p{L}\\p{N}+])(${escRe(e.display)})($|[^\\p{L}\\p{N}+])`, 'giu');
        remain = remain.replace(re, '$1 $3');
        if (e.fp && e.fp.length >= 4 && !SHORT_EXACT_TAGS.has(e.key)) {
          const fRe = new RegExp(`(^|[^a-z0-9+])(${escRe(e.fp)})($|[^a-z0-9+])`, 'gi');
          remain = remain.replace(fRe, '$1 $3');
        }
        refresh();
      }

      // Từ điển đồng nghĩa trên phần còn lại (và cả chuỗi gốc)
      const synMatched = new Set();
      for (const pr of getPrepSyn()) {
        let hit = false;
        for (const t of pr.sorted) {
          const ok = t.isShort
            ? (hasWordPhraseAccented(hay.low, t.low) || (t.special && rLow.includes(t.low)))
            : (hasWordPhraseAccented(hay.low, t.low) || hay.pad.includes(t.fpPad) || hasWordPhraseAccented(rLow, t.low) || rPad.includes(t.fpPad));
          if (ok) {
            hit = true;
            const re = new RegExp(`(^|[^\\p{L}\\p{N}+])(${escRe(t.term)})($|[^\\p{L}\\p{N}+])`, 'giu');
            remain = remain.replace(re, '$1 $3');
            refresh();
            break;
          }
        }
        if (hit) {
          const valid = pr.tagsLow.filter(t => allKnown.has(t));
          if (!valid.length) continue;
          const sig = valid.join('|');
          if (synMatched.has(sig)) continue;
          synMatched.add(sig);
          // Không ghi đè nếu tag cụ thể thuộc nhóm này đã được bắt ở bước trước (trừ nhóm nhạy cảm 18+)
          const alreadyHasSpecific = !pr.rule.isSensitiveBundle && valid.some(t => matchedTags.includes(t));
          if (!alreadyHasSpecific) {
            if (pr.rule.isOr && valid.length > 1) matchedOrGroups.push(valid);
            else valid.forEach(t => { if (!matchedTags.includes(t)) matchedTags.push(t); });
          }
        }
      }

      // Fuzzy match nếu người dùng gõ lỗi chính tả nhẹ (cho cụm từ còn sót >= 5 ký tự)
      const leftoverClean = normSpace(remain);
      if (leftoverClean.length >= 5) {
        const leftWords = toWordSet(leftoverClean).filter(w => !STOPWORDS.has(w));
        if (leftWords.length) {
          for (const e of T.byLen) {
            const tWords = e.words;
            if (tWords.length === 0 || tWords.length > 4 || e.f.length < 5) continue;
            if (matchedTags.includes(e.key)) continue;
            for (let i = 0; i <= leftWords.length - tWords.length; i++) {
              const slice = leftWords.slice(i, i + tWords.length).join(' ');
              if (Math.abs(slice.length - e.f.length) <= 2 && diceBg(prepBigram(slice), tagBg(e)) >= 0.80) {
                matchedTags.push(e.key);
                break;
              }
            }
          }
        }
      }

      return { matchedTags, matchedOrGroups, remainWords: toWordSet(remain).filter(w => !STOPWORDS.has(w) && w.length >= 2) };
    };

    for (const seg of segments) {
      // Nếu là mệnh đề khẳng định có "hoặc" / "hay" -> tách thành OR group!
      if (!seg.neg && /\s+(?:hoặc|hoac|hay là|hay la|hay)\s+/i.test(seg.text)) {
        const orParts = seg.text.split(/\s+(?:hoặc|hoac|hay là|hay la|hay)\s+/i).map(x => x.trim()).filter(Boolean);
        const orBucket = [];
        for (const op of orParts) {
          const ex = extractFromText(op);
          ex.matchedTags.forEach(t => { if (!orBucket.includes(t)) orBucket.push(t); });
          ex.matchedOrGroups.forEach(g => g.forEach(t => { if (!orBucket.includes(t)) orBucket.push(t); }));
          result.keywords.push(...ex.remainWords);
        }
        if (orBucket.length >= 2) result.orGroups.push(orBucket);
        else orBucket.forEach(t => result.includeTags.add(t));
      } else {
        const ex = extractFromText(seg.text);
        if (seg.neg) {
          ex.matchedTags.forEach(t => result.excludeTags.add(t));
          ex.matchedOrGroups.forEach(g => g.forEach(t => result.excludeTags.add(t)));
          // Nếu trong đoạn phủ định nhắc tới "18+" / "cảnh báo"
          if (/18\+|r18|nsfw|canh nong|sếch|sech|thịt/i.test(seg.text)) {
            SENSITIVE_EXPLICIT_TAGS.forEach(t => result.excludeTags.add(nfcLow(t)));
          }
          if (/cảnh báo|canh bao|dark|bạo lực/i.test(seg.text)) {
            SENSITIVE_FORCE_TAGS.forEach(t => result.excludeTags.add(nfcLow(t)));
          }
        } else {
          ex.matchedTags.forEach(t => result.includeTags.add(t));
          ex.matchedOrGroups.forEach(g => result.orGroups.push(g));
          result.keywords.push(...ex.remainWords);
        }
      }
    }

    // Dọn xung đột: loại trừ ưu tiên hơn bao gồm nếu cùng 1 tag
    for (const ex of result.excludeTags) {
      result.includeTags.delete(ex);
    }
    result.orGroups = result.orGroups
      .map(g => g.filter(t => !result.excludeTags.has(t)))
      .filter(g => g.length > 0);
    // Loại bỏ keywords trùng và từ vô nghĩa
    result.keywords = [...new Set(result.keywords)].filter(w => !['hoan', 'epub', 'link', 'full', 'chuong', 'duoi', 'tren', 'tu', 'den', 'ngan', 'dai', 'bl', 'dam', 'tinh', 'trai', 'giong', 'nhu', 'tuong'].includes(w));

    return result;
  }

  // ---- Chấm điểm truyện theo Local AI (Hard Filter + Soft Relaxation Fallback) ----
  function scoreStories(parsed, options = {}) {
    const list = bridge.getStories();
    const { docs, idf } = getSearchIndex();
    const bookmarks = bridge.getBookmarks();
    const readStates = bridge.getReadStates();

    // Tính vector TF-IDF cho câu truy vấn / truyện mẫu
    const qTf = new Map();
    if (parsed.similarTo) {
      const sim = findSimilar(parsed.similarTo, list.length);
      return {
        matches: sim.map(x => ({ story: x.story, score: x.score, reasons: x.reasons, strict: true })),
        relaxed: false
      };
    }
    for (const kw of parsed.keywords) qTf.set(kw, (qTf.get(kw) || 0) + 1.5);
    for (const t of parsed.includeTags) for (const tok of tokenizeTF(t)) qTf.set(tok, (qTf.get(tok) || 0) + 1.2);
    for (const g of parsed.orGroups) for (const t of g) for (const tok of tokenizeTF(t)) qTf.set(tok, (qTf.get(tok) || 0) + 0.6);

    // Phần phụ thuộc câu truy vấn: tính 1 lần (không tính lại cho từng truyện)
    const qW = [];
    let qNorm = 0;
    for (const [tok, qw] of qTf) {
      const iv = idf.get(tok) || 1;
      const wq = qw * iv;
      qNorm += wq * wq;
      qW.push([tok, wq, iv]);
    }
    const qNormSqrt = Math.sqrt(qNorm);
    const kwFold = parsed.keywords.map(fold);
    const kwBgs = kwFold.map(prepBigram);
    const authorFold = fold(parsed.authorQuery);
    const authorBg = prepBigram(authorFold);

    const evalOne = (s, strict) => {
      const d = docs.get(s.id);
      if (!d) return null;
      const tSet = d.tagsLowSet;
      const ch = Number(s.chapters) || 0;
      const locked = bridge.isLocked(s);
      const reasons = [];

      // Ràng buộc cứng
      if (parsed.type && s.type !== parsed.type) { if (strict) return null; }
      if (parsed.status && s.status !== parsed.status) { if (strict) return null; }
      if (parsed.minCh !== null && ch < parsed.minCh) { if (strict) return null; }
      if (parsed.maxCh !== null && (ch === 0 || ch > parsed.maxCh)) { if (strict) return null; }
      if (parsed.onlyEpub && !s.epub) { if (strict) return null; }
      if (parsed.onlyLink && !/^https?:\/\//.test(s.link || '')) { if (strict) return null; }
      if (parsed.onlyFav && !bookmarks.has(s.id)) { if (strict) return null; }
      if (parsed.readFilter) {
        const rs = readStates[s.id] || 'unread';
        if (rs !== parsed.readFilter && strict) return null;
      }
      if (authorFold && !d.authorFold.includes(authorFold) && diceBg(d.authorBg, authorBg) < 0.72) {
        if (strict) return null;
      }

      // Loại trừ LUÔN cứng (an toàn cho người đọc tránh trigger!)
      for (const ex of parsed.excludeTags) {
        if (tSet.has(ex)) return null;
      }

      // Tag bao gồm
      let incHit = 0;
      const matchedInc = [];
      for (const it of parsed.includeTags) {
        if (tSet.has(it)) { incHit++; matchedInc.push(it); }
      }
      if (strict && parsed.includeTags.size > 0 && incHit < parsed.includeTags.size) return null;

      // Nhóm OR
      let orHit = 0;
      const matchedOr = [];
      for (const grp of parsed.orGroups) {
        const found = grp.find(t => tSet.has(t));
        if (found) { orHit++; matchedOr.push(found); }
      }
      if (strict && parsed.orGroups.length > 0 && orHit < parsed.orGroups.length) return null;

      // Tính điểm tương đồng TF-IDF + exact/fuzzy keyword (norm của truyện đã tính sẵn trong chỉ mục)
      let dot = 0;
      for (let qi = 0; qi < qW.length; qi++) {
        const dw = d.tf.get(qW[qi][0]) || 0;
        if (dw > 0) dot += qW[qi][1] * (dw * qW[qi][2]);
      }
      const cos = (qNorm > 0 && d.norm > 0) ? (dot / (qNormSqrt * Math.sqrt(d.norm))) : 0;

      let kwHit = 0;
      const matchedKw = [];
      for (let ki = 0; ki < kwFold.length; ki++) {
        const kw = kwFold[ki];
        if (d.titleFold.includes(kw)) { kwHit += 1.6; if (!locked) matchedKw.push(kw); }
        else if (d.authorFold.includes(kw)) { kwHit += 1.2; matchedKw.push(kw); }
        else if (d.allFold.includes(kw)) { kwHit += 0.85; if (!locked) matchedKw.push(kw); }
        else if (kw.length >= 4 && (diceBg(d.titleBg, kwBgs[ki]) >= 0.65 || wordBgs(d).some(wb => diceBg(wb, kwBgs[ki]) >= 0.78))) {
          kwHit += 0.6;
        }
      }

      if (strict && parsed.includeTags.size === 0 && parsed.orGroups.length === 0 && kwFold.length > 0 && kwHit === 0 && cos < 0.08) {
        return null;
      }

      // Chấm điểm tổng hợp (0..99)
      let score = 50;
      const totalReq = parsed.includeTags.size + parsed.orGroups.length;
      if (totalReq > 0) score = 52 + ((incHit + orHit) / totalReq) * 32;
      if (parsed.type && s.type === parsed.type) { score += 5; reasons.push(s.type); }
      if (parsed.status && s.status === parsed.status) { score += 5; reasons.push(s.status); }
      if (parsed.minCh !== null && ch >= parsed.minCh && (parsed.maxCh === null || ch <= parsed.maxCh)) reasons.push(`${ch} chương`);
      else if (parsed.maxCh !== null && ch > 0 && ch <= parsed.maxCh) reasons.push(`${ch} chương`);
      if (parsed.onlyEpub && s.epub) { score += 4; reasons.push('Có EPUB'); }
      if (parsed.authorQuery && d.authorFold.includes(authorFold)) { score += 12; reasons.push(`Tác giả ${s.author}`); }
      if (matchedInc.length) reasons.push('Thẻ: ' + matchedInc.slice(0, 4).join(', '));
      if (matchedOr.length) reasons.push('Khớp: ' + matchedOr.slice(0, 3).join(', '));
      if (kwFold.length > 0) score += Math.min(20, (kwHit / kwFold.length) * 16) + cos * 18;
      else score += cos * 15;
      if (matchedKw.length && !locked) reasons.push('Từ khóa: ' + [...new Set(matchedKw)].slice(0, 3).join(', '));
      if (locked) reasons.push('🔒 Nội dung đang khóa 18+');

      if (!strict && totalReq > 0 && incHit + orHit === 0 && kwHit === 0 && cos < 0.08) return null;

      score = Math.max(12, Math.min(99, Math.round(score)));
      return { story: s, score, reasons: [...new Set(reasons)], strict };
    };

    let strictMatches = list.map(s => evalOne(s, true)).filter(Boolean);
    let relaxed = false;
    if (!strictMatches.length && !options.noRelax && list.length > 0 && (parsed.includeTags.size + parsed.orGroups.length + parsed.keywords.length > 0)) {
      strictMatches = list.map(s => evalOne(s, false)).filter(Boolean);
      relaxed = strictMatches.length > 0;
    }

    // Sắp xếp
    const sortBy = parsed.sort;
    strictMatches.sort((a, b) => {
      if (sortBy === 'old') return (a.story.added || 0) - (b.story.added || 0);
      if (sortBy === 'ch') return (b.story.chapters || 0) - (a.story.chapters || 0);
      if (sortBy === 'az') return String(a.story.title || '').localeCompare(String(b.story.title || ''), 'vi');
      if (sortBy === 'new' && b.score === a.score) return (b.story.added || 0) - (a.story.added || 0);
      return (b.score - a.score) || ((b.story.added || 0) - (a.story.added || 0));
    });

    return { matches: strictMatches, relaxed };
  }

  function buildLocalSummaryReply(parsed, resObj) {
    const n = resObj.matches.length;
    if (parsed.similarTo) {
      return n
        ? `Dựa trên thể loại, mô-típ và nội dung, mình tìm được <b>${n}</b> truyện tương tự nhất với <b>“${esc(parsed.similarTo.title)}”</b>.`
        : `Chưa có truyện nào đủ giống “${esc(parsed.similarTo.title)}” trong tủ hiện tại.`;
    }
    if (!n) {
      return 'Chưa tìm thấy truyện nào khớp với yêu cầu. Bạn thử bớt điều kiện hoặc chuyển sang nút <b>Đặt lại</b> nhé!';
    }
    if (resObj.relaxed) {
      return `Không có bộ nào thỏa <b>100%</b> tất cả điều kiện cùng lúc, nên AI gợi ý <b>${n} bộ gần nhất</b> (đã giữ nguyên các mục loại trừ bạn yêu cầu).`;
    }
    return `AI đã hiểu yêu cầu của bạn và tìm thấy <b>${n} bộ truyện</b> phù hợp nhất (xếp theo độ khớp giảm dần).`;
  }

  // ---- Content-Based Similarity: tìm truyện giống nhau ----
  function findSimilar(targetStory, limit = 4) {
    if (!targetStory) return [];
    const list = bridge.getStories();
    const { mainSet, warnSet } = getTagIndex();
    const { docs, idf } = getSearchIndex();
    const dA = docs.get(targetStory.id);
    if (!dA) return [];
    const wOf = (t) => mainSet.has(t) ? 3.0 : (warnSet.has(t) ? 1.2 : 2.0);
    const nA = dA.norm;
    const sqrtA = Math.sqrt(nA);

    const out = [];
    for (const b of list) {
      if (b.id === targetStory.id) continue;
      const dB = docs.get(b.id);
      if (!dB) continue;

      // Weighted Jaccard on tags (không dựng Set hợp cho từng cặp)
      let inter = 0, union = 0;
      const shared = [];
      for (const t of dA.tagsLowSet) {
        const w = wOf(t);
        union += w;
        if (dB.tagsLowSet.has(t)) { inter += w; shared.push(t); }
      }
      for (const t of dB.tagsLowSet) if (!dA.tagsLowSet.has(t)) union += wOf(t);
      const tagSim = union > 0 ? inter / union : 0;

      // TF-IDF cosine on title + summary + tags
      let dot = 0;
      for (const [tok, w] of dA.tf) {
        const wb = dB.tf.get(tok) || 0;
        if (wb > 0) { const iv = idf.get(tok) || 1; dot += (w * iv) * (wb * iv); }
      }
      const cos = (nA > 0 && dB.norm > 0) ? dot / (sqrtA * Math.sqrt(dB.norm)) : 0;

      let raw = tagSim * 0.62 + cos * 0.38;
      const reasons = [];
      if (shared.length) reasons.push('Chung: ' + shared.slice(0, 4).join(', '));
      if (targetStory.author && b.author && fold(targetStory.author) === fold(b.author)) {
        raw += 0.22;
        reasons.push(`Cùng tác giả ${b.author}`);
      }
      if (targetStory.type && b.type === targetStory.type) raw += 0.08;
      if (targetStory.chapters && b.chapters && Math.abs(targetStory.chapters - b.chapters) <= 25) raw += 0.04;

      if (raw >= 0.08) {
        out.push({
          story: b,
          score: Math.min(99, Math.max(15, Math.round(raw * 100))),
          reasons: reasons.length ? reasons : ['Nội dung & văn phong gần nhau']
        });
      }
    }
    return out.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  // ---- Auto-Tagger thông minh (Form + Bulk Upload + Check 18+) ----
  function extractTags(text, title = '', summary = '', existingTags = []) {
    const T = getTagIndex();
    const { mainSet, warnSet, map: knownAll } = T;

    const titleRaw = nfcLow(title);
    const sumRaw = nfcLow(summary);
    const fullText = String(text || '');
    const headRaw = nfcLow(fullText.slice(0, 4000));
    const bodyRaw = fullText.length > 4000 ? nfcLow(fullText.slice(0, 180000)) : headRaw;
    const titleH = titleRaw ? makeHayLow(titleRaw, false) : null;
    const sumH = sumRaw ? makeHayLow(sumRaw, false) : null;
    const headH = headRaw ? makeHayLow(headRaw, false) : null;
    const bodyH = bodyRaw ? (bodyRaw === headRaw ? headH : makeHayLow(bodyRaw, false)) : null;

    const scoreMap = new Map();
    const addScore = (tagKey, pts) => {
      if (!knownAll.has(tagKey)) return;
      scoreMap.set(tagKey, (scoreMap.get(tagKey) || 0) + pts);
    };

    // 1. Existing EPUB subject tags
    (existingTags || []).forEach(t => {
      const c = canonicalTag(t);
      if (c) addScore(nfcLow(c), 5);
    });

    // 2. Match exact tags across title / summary / body (tiền lọc bằng includes nên rất nhanh)
    for (const e of T.entries) {
      if (titleH && matchEntry(titleH, e)) addScore(e.key, 4.5);
      if (sumH && matchEntry(sumH, e)) addScore(e.key, 3.0);
      if (e.isShortKey) {
        if (headH && matchEntry(headH, e)) addScore(e.key, 2.5);
      } else if (bodyH && matchEntry(bodyH, e)) {
        addScore(e.key, 2.0);
      }
    }

    // 3. Match Synonym Lexicon (only high-confidence phrases >= 4 chars or clear markers)
    for (const pr of getPrepSyn()) {
      for (const t of pr.terms) {
        if (t.term.length < 3) continue;
        if (ACCENTED_HOMOGRAPHS.has(t.low)) continue;
        const useFold = t.term.length >= 5 && t.fNP;
        let pts = 0;
        if (titleH && (hasWordPhraseAccented(titleH.low, t.low) || (useFold && titleH.pad.includes(t.fNPPad)))) pts += 3.5;
        if (sumH && (hasWordPhraseAccented(sumH.low, t.low) || (useFold && sumH.pad.includes(t.fNPPad)))) pts += 2.2;
        if (headH && hasWordPhraseAccented(headH.low, t.low)) pts += 1.5;
        if (pts > 0) {
          // Chọn tag đầu tiên trong rule là đại diện chính xác nhất khi auto-tag
          const rep = pr.tagsLow.find(x => knownAll.has(x));
          if (rep) addScore(rep, pts);
          break;
        }
      }
    }

    const sorted = [...scoreMap.entries()].sort((a, b) => b[1] - a[1]);
    const main = [], rel = [], warn = [], all = [];
    for (const [tk, sc] of sorted) {
      if (sc < 1.5) continue;
      const label = knownAll.get(tk);
      if (warnSet.has(tk)) warn.push(label);
      else if (mainSet.has(tk)) main.push(label);
      else rel.push(label);
      all.push(label);
    }

    // Gợi ý Phân loại & Tình trạng
    const combinedRaw = `${titleRaw} ${sumRaw} ${headRaw}`;
    let suggestedType = '';
    if (/(?:đam mỹ|danmei)/i.test(combinedRaw)) suggestedType = 'Đam mỹ';
    else if (/(?:tình trai)/i.test(combinedRaw)) suggestedType = 'Tình trai';
    else if (/(?:\bbl\b|boys\s*love)/i.test(combinedRaw)) suggestedType = 'BL';

    let suggestedStatus = '';
    if (/(?:đã hoàn|hoàn thành|hoàn chính văn|full\b)/i.test(combinedRaw)) suggestedStatus = 'Đã làm xong';
    else if (/(?:xuất bản|bản in)/i.test(combinedRaw)) suggestedStatus = 'Đã xuất bản';
    else if (/(?:đang làm|đang edit|đang dịch|chưa hoàn)/i.test(combinedRaw)) suggestedStatus = 'Đang làm';

    // Keep sensible cap when auto-tagging from huge body text
    return {
      main: main.slice(0, 6),
      rel: rel.slice(0, 8),
      warn: warn.slice(0, 8),
      all: [...main.slice(0, 6), ...rel.slice(0, 8), ...warn.slice(0, 8)],
      suggestedType,
      suggestedStatus,
      sensitiveHits: warn
    };
  }

  // ---- Semantic Tag Search cho thanh #tagQ ----
  function searchTagsSemantic(queryStr) {
    const qFold = fold(queryStr).replace(/[^a-z0-9+]+/g, ' ').trim();
    if (!qFold) return null;
    const T = getTagIndex();
    const scoreMap = new Map();
    const qBg = prepBigram(qFold);

    // 1. Direct & prefix & fuzzy tag match
    for (const e of T.entries) {
      const fTag = e.ff;
      let sc = 0;
      if (fTag === qFold) sc = 100;
      else if (fTag.startsWith(qFold)) sc = 88;
      else if (fTag.includes(qFold)) sc = 76;
      else {
        const d = diceBg(tagBg(e), qBg);
        if (d >= 0.48) sc = Math.round(d * 68);
      }
      if (sc > 0) scoreMap.set(e.key, Math.max(scoreMap.get(e.key) || 0, sc));
    }

    // 2. Synonym expansion
    for (const pr of getPrepSyn()) {
      const hit = pr.terms.some(t => t.ff.includes(qFold) || qFold.includes(t.ff) || (qFold.length >= 4 && diceBg(termBg(t), qBg) >= 0.72));
      if (hit) {
        pr.tagsLow.forEach(tk => {
          if (T.map.has(tk)) scoreMap.set(tk, Math.max(scoreMap.get(tk) || 0, 70));
        });
      }
    }
    return scoreMap; // Map(nfcLowKey -> score)
  }

  // ---- Gợi ý Tag kết hợp (Co-occurrence) ----
  function suggestCompanionTags(matchedList, incSet, excSet, limit = 7) {
    if (!matchedList || matchedList.length < 2) return [];
    const counts = new Map();
    const total = matchedList.length;
    for (const s of matchedList) {
      const seen = new Set();
      for (const t of bridge.getTagsOf(s)) {
        const k = nfcLow(t);
        if (seen.has(k) || incSet.has(k) || excSet.has(k)) continue;
        seen.add(k);
        const cur = counts.get(k) || { label: t, count: 0 };
        cur.count++;
        counts.set(k, cur);
      }
    }
    return [...counts.entries()]
      .filter(([, v]) => v.count >= 1 && v.count < total) // bỏ tag 100% vì lọc thêm không thay đổi kết quả
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, limit)
      .map(([k, v]) => ({ key: k, label: v.label, count: v.count, pct: Math.round((v.count / total) * 100) }));
  }

  // ---- Thống kê & Kiểm tra sức khỏe Tủ truyện ----
  function computeInsights() {
    const list = bridge.getStories();
    const total = list.length;
    const completed = list.filter(s => s.status === 'Đã làm xong' || s.status === 'Đã xuất bản').length;
    const withEpub = list.filter(s => !!s.epub).length;
    const withCover = list.filter(s => !!bridge.getCoverUrl(s)).length;
    const totalCh = list.reduce((acc, s) => acc + (Number(s.chapters) || 0), 0);
    const byType = {}, byStatus = {}, tagFreq = new Map();
    for (const s of list) {
      const t = s.type || 'Khác';
      byType[t] = (byType[t] || 0) + 1;
      const st = s.status || 'Chưa rõ';
      byStatus[st] = (byStatus[st] || 0) + 1;
      for (const tag of bridge.getTagsOf(s)) {
        const k = nfcLow(tag);
        const cur = tagFreq.get(k) || { label: tag, count: 0 };
        cur.count++;
        tagFreq.set(k, cur);
      }
    }
    const topTags = [...tagFreq.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 12)
      .map(([k, v]) => ({ key: k, label: v.label, count: v.count }));
    const bookmarks = bridge.getBookmarks().size;
    const rs = bridge.getReadStates();
    const readDone = Object.values(rs).filter(v => v === 'done').length;
    const reading = Object.values(rs).filter(v => v === 'reading').length;
    return { total, completed, withEpub, withCover, totalCh, byType, byStatus, topTags, bookmarks, readDone, reading };
  }

  function auditLibrary() {
    const list = bridge.getStories();
    const { mainSet } = getTagIndex();

    const noSummary = [], noMainTag = [], noCover = [], missedWarn = [], dupTitles = [];
    const tagVariants = new Map();
    const bgs = list.map(s => prepBigram(s.title || ''));

    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const tags = bridge.getTagsOf(s);
      const tKeys = new Set(tags.map(nfcLow));
      if (!s.summary || String(s.summary).trim().length < 20) noSummary.push(s);
      if (!tags.some(t => mainSet.has(nfcLow(t)))) noMainTag.push(s);
      if (!bridge.getCoverUrl(s)) noCover.push(s);

      // Phát hiện tag cảnh báo có thể bị bỏ sót trong tóm tắt
      const ext = extractTags('', s.title || '', s.summary || '', []);
      const missed = ext.sensitiveHits.filter(w => !tKeys.has(nfcLow(w)));
      if (missed.length) missedWarn.push({ story: s, tags: missed });

      // Gom nhóm biến thể tag trùng khi bỏ dấu
      for (const t of tags) {
        const fk = fold(t).replace(/[^a-z0-9]+/g, ' ').trim();
        if (!fk) continue;
        const set = tagVariants.get(fk) || new Set();
        set.add(t);
        tagVariants.set(fk, set);
      }

      // Kiểm tra tên truyện gần giống nhau (bigram dựng sẵn + chặn nhanh theo độ dài)
      const a = bgs[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = bgs[j];
        if (a.map && b.map && (2 * Math.min(a.n, b.n)) / (a.n + b.n) < 0.80) continue;
        const sim = diceBg(a, b);
        if (sim >= 0.80) dupTitles.push({ a: s, b: list[j], sim: Math.round(sim * 100) });
      }
    }

    const dupTags = [...tagVariants.values()].filter(set => set.size > 1).map(set => [...set]);
    return { noSummary, noMainTag, noCover, missedWarn, dupTitles, dupTags };
  }

  // ---- Tích hợp Cloud LLM tùy chọn (Gemini API / OpenAI-compatible) ----
  function extractJsonBlock(text) {
    const str = String(text || '').trim();
    const fence = str.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const body = fence ? fence[1].trim() : str;
    const start = body.indexOf('{');
    const end = body.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(body.slice(start, end + 1));
    return JSON.parse(body);
  }

  // Khi tủ > max truyện: gửi các truyện khớp nhất theo AI nội bộ (thay vì chỉ 180 truyện đầu danh sách)
  function pickCatalogCandidates(query, max) {
    const list = bridge.getStories();
    if (list.length <= max) return list;
    let ranked = [];
    try { ranked = scoreStories(parseQuery(query || '')).matches.map(m => m.story); } catch { ranked = []; }
    const seen = new Set(), out = [];
    const cap = Math.floor(max * 0.7);
    for (const st of ranked) {
      if (out.length >= cap) break;
      if (!seen.has(st.id)) { seen.add(st.id); out.push(st); }
    }
    for (const st of list) {
      if (out.length >= max) break;
      if (!seen.has(st.id)) { seen.add(st.id); out.push(st); }
    }
    return out;
  }

  function serializeCatalogCompact(cfg, query) {
    const list = pickCatalogCandidates(query, 180);
    return list.map(s => {
      const locked = bridge.isLocked(s) && cfg.maskLockedForCloud;
      return {
        id: s.id,
        title: s.title || '',
        author: s.author || '',
        type: s.type || '',
        status: s.status || '',
        ch: Number(s.chapters) || 0,
        epub: !!s.epub,
        tags: bridge.getTagsOf(s).slice(0, 18),
        sum: locked ? '[Nội dung 18+ đang khóa]' : String(s.summary || '').slice(0, 180)
      };
    });
  }

  function getCloudCache(cacheKey) {
    try {
      const store = JSON.parse(sessionStorage.getItem(AI_CACHE_KEY) || '{}');
      return store[cacheKey] || null;
    } catch { return null; }
  }
  function setCloudCache(cacheKey, val) {
    try {
      const store = JSON.parse(sessionStorage.getItem(AI_CACHE_KEY) || '{}');
      store[cacheKey] = val;
      const keys = Object.keys(store);
      if (keys.length > 25) delete store[keys[0]];
      sessionStorage.setItem(AI_CACHE_KEY, JSON.stringify(store));
    } catch {}
  }

  // fetch có giới hạn thời gian để giao diện không bị treo khi mạng/API chậm
  async function fetchWithTimeout(url, opts, ms = 30000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      return await fetch(url, { ...opts, signal: ctrl.signal });
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('Hết thời gian chờ phản hồi từ AI (30 giây).');
      throw e;
    } finally { clearTimeout(timer); }
  }

  async function callLLM(systemPrompt, userPrompt, cfg) {
    if (cfg.provider === 'gemini') {
      const model = (cfg.model || 'gemini-2.5-flash').trim();
      // Key đặt trong header (không để lộ trên URL / log)
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
        })
      });
      if (!res.ok) {
        const errTxt = await res.text().catch(() => '');
        throw new Error(`Gemini API lỗi (${res.status}): ${errTxt.slice(0, 120)}`);
      }
      const data = await res.json();
      const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      return extractJsonBlock(txt);
    }

    if (cfg.provider === 'openai') {
      const base = (cfg.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
      const model = (cfg.openaiModel || 'gpt-4o-mini').trim();
      const res = await fetchWithTimeout(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${cfg.apiKey}`
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ]
        })
      });
      if (!res.ok) {
        const errTxt = await res.text().catch(() => '');
        throw new Error(`API lỗi (${res.status}): ${errTxt.slice(0, 120)}`);
      }
      const data = await res.json();
      const txt = data?.choices?.[0]?.message?.content || '';
      return extractJsonBlock(txt);
    }
    throw new Error('NO_CLOUD_PROVIDER');
  }

  async function runCloudFilter(query, cfg) {
    const list = bridge.getStories();
    const cacheKey = `${cfg.provider}|${cfg.provider === 'gemini' ? cfg.model : cfg.openaiModel}|${list.length}|${libSig().all}|${cfg.maskLockedForCloud}|${nfcLow(query)}`;
    const cached = getCloudCache(cacheKey);
    if (cached) return { ...cached, fromCache: true };

    const catalog = serializeCatalogCompact(cfg, query);
    const knownTags = [...getAllKnownTags().values()];
    const sys = `Bạn là trợ lý AI lọc truyện thông minh cho trang Tủ truyện tiếng Việt (đam mỹ/BL/tình trai).
Nhiệm vụ: dựa vào câu yêu cầu của người đọc, hãy trích xuất bộ lọc chuẩn từ danh sách tag có sẵn VÀ chọn tối đa 8 truyện phù hợp nhất từ danh sách truyện được cung cấp.
Chỉ trả về JSON hợp lệ theo schema sau (không thêm markdown thừa):
{
  "reply": "1-2 câu tư vấn ngắn gọn, thân thiện bằng tiếng Việt",
  "filters": {
    "includeTags": [],
    "orGroups": [],
    "excludeTags": [],
    "type": "",
    "status": "",
    "minCh": null,
    "maxCh": null,
    "onlyEpub": false
  },
  "picks": [
    { "id": "id_truyen_that", "score": 95, "reason": "lý do ngắn gọn <= 12 từ" }
  ]
}
Quy tắc nghiêm ngặt:
- CHỈ chọn id tồn tại thật trong danh sách truyện.
- CHỈ dùng tag có trong danh sách TAGS được cung cấp.
- Tôn trọng điều kiện loại trừ của người đọc (ví dụ "không ngược", "không 18+", "tránh BE").
- Nếu truyện bị "[Nội dung 18+ đang khóa]", không được bịa nội dung tóm tắt.`;

    const usr = `TAGS CÓ SẴN (${knownTags.length}): ${knownTags.join(', ')}\n\nTRUYỆN HIỆN CÓ (${catalog.length}/${list.length}):\n${JSON.stringify(catalog)}\n\nYÊU CẦU NGƯỜI ĐỌC: ${query}`;
    const raw = await callLLM(sys, usr, cfg);

    // Sanitize chặt chẽ đầu ra từ LLM (chống hallucination & XSS)
    const idMap = new Map(list.map(s => [s.id, s]));
    const f = raw?.filters || {};
    const validTag = (t) => { const c = canonicalTag(t); return c ? nfcLow(c) : ''; };

    const parsed = {
      raw: query,
      includeTags: new Set((Array.isArray(f.includeTags) ? f.includeTags : []).map(validTag).filter(Boolean)),
      orGroups: (Array.isArray(f.orGroups) ? f.orGroups : [])
        .map(g => Array.isArray(g) ? g.map(validTag).filter(Boolean) : [])
        .filter(g => g.length > 0),
      excludeTags: new Set((Array.isArray(f.excludeTags) ? f.excludeTags : []).map(validTag).filter(Boolean)),
      type: bridge.getTypes().includes(f.type) ? f.type : '',
      status: bridge.getStatuses().includes(f.status) ? f.status : '',
      minCh: Number.isFinite(Number(f.minCh)) && f.minCh !== null && f.minCh !== '' ? Number(f.minCh) : null,
      maxCh: Number.isFinite(Number(f.maxCh)) && f.maxCh !== null && f.maxCh !== '' ? Number(f.maxCh) : null,
      onlyEpub: Boolean(f.onlyEpub),
      onlyLink: false,
      onlyFav: false,
      readFilter: '',
      sort: '',
      authorQuery: '',
      similarTo: null,
      keywords: [],
      notes: []
    };

    const matches = [];
    const seen = new Set();
    for (const p of (Array.isArray(raw?.picks) ? raw.picks : [])) {
      const s = idMap.get(p?.id);
      if (!s || seen.has(s.id)) continue;
      seen.add(s.id);
      const locked = bridge.isLocked(s);
      matches.push({
        story: s,
        score: Math.max(10, Math.min(99, Math.round(Number(p.score) || 80))),
        reasons: [locked ? '🔒 Nội dung đang khóa 18+' : String(p.reason || 'AI gợi ý phù hợp').slice(0, 90)],
        strict: true
      });
    }

    // Serialize safe version to cache (without story refs)
    const cacheable = {
      reply: String(raw?.reply || `AI đã chọn ${matches.length} truyện phù hợp nhất.`),
      filters: {
        includeTags: [...parsed.includeTags],
        orGroups: parsed.orGroups,
        excludeTags: [...parsed.excludeTags],
        type: parsed.type,
        status: parsed.status,
        minCh: parsed.minCh,
        maxCh: parsed.maxCh,
        onlyEpub: parsed.onlyEpub
      },
      picks: matches.map(m => ({ id: m.story.id, score: m.score, reasons: m.reasons }))
    };
    setCloudCache(cacheKey, cacheable);
    return { engine: cfg.provider, reply: esc(cacheable.reply), parsed, matches, relaxed: false };
  }

  async function runCloudAutoTag(title, summary, cfg) {
    const knownTags = [...getAllKnownTags().values()];
    const sys = `Bạn là chuyên gia gắn thẻ (tag) cho truyện Đam mỹ/BL tiếng Việt. Trả về JSON hợp lệ:
{"tags": [], "type": "", "status": ""}
CHỈ chọn tối đa 10 thẻ phù hợp nhất từ danh sách TAGS được cung cấp. Để trống "" nếu không chắc type/status.`;
    const usr = `TAGS: ${knownTags.join(', ')}\nTên truyện: ${title}\nTóm tắt: ${String(summary).slice(0, 1500)}`;
    const raw = await callLLM(sys, usr, cfg);
    const groups = bridge.getGroups();
    const mainSet = new Set(['cốt truyện', 'thể loại', 'kết & cặp đôi'].flatMap(n => (groups[n] || []).map(nfcLow)));
    const warnSet = new Set(['cưỡng chế', 'nhạy cảm'].flatMap(n => (groups[n] || []).map(nfcLow)));
    const main = [], rel = [], warn = [];
    for (const t of (Array.isArray(raw?.tags) ? raw.tags : [])) {
      const c = canonicalTag(t);
      if (!c) continue;
      const k = nfcLow(c);
      if (warnSet.has(k)) warn.push(c);
      else if (mainSet.has(k)) main.push(c);
      else rel.push(c);
    }
    return {
      main, rel, warn,
      all: [...main, ...rel, ...warn],
      suggestedType: bridge.getTypes().includes(raw?.type) ? raw.type : '',
      suggestedStatus: bridge.getStatuses().includes(raw?.status) ? raw.status : '',
      sensitiveHits: warn
    };
  }

  async function analyzeQuery(query) {
    const cfg = loadCfg();
    const cleanQ = normSpace(query);
    if (!cleanQ) return null;

    if ((cfg.provider === 'gemini' || cfg.provider === 'openai') && (cfg.apiKey || '').trim()) {
      try {
        const res = await runCloudFilter(cleanQ, cfg);
        // Nếu lấy từ cache, phục hồi lại parsed & story refs
        if (res.fromCache) {
          const idMap = new Map(bridge.getStories().map(s => [s.id, s]));
          const parsed = {
            raw: cleanQ,
            includeTags: new Set(res.filters.includeTags || []),
            orGroups: res.filters.orGroups || [],
            excludeTags: new Set(res.filters.excludeTags || []),
            type: res.filters.type || '',
            status: res.filters.status || '',
            minCh: res.filters.minCh ?? null,
            maxCh: res.filters.maxCh ?? null,
            onlyEpub: !!res.filters.onlyEpub,
            onlyLink: false, onlyFav: false, readFilter: '', sort: '', authorQuery: '', similarTo: null, keywords: [], notes: []
          };
          const matches = (res.picks || []).map(p => ({ story: idMap.get(p.id), score: p.score, reasons: p.reasons, strict: true })).filter(x => x.story);
          return { engine: cfg.provider, reply: esc(res.reply) + ' (cache)', parsed, matches, relaxed: false };
        }
        return res;
      } catch (err) {
        toast(`Không gọi được AI đám mây (${err.message}). Đã tự chuyển sang AI nội bộ!`);
      }
    }

    const parsed = parseQuery(cleanQ);
    const localRes = scoreStories(parsed);
    return {
      engine: 'local',
      reply: buildLocalSummaryReply(parsed, localRes),
      parsed,
      matches: localRes.matches,
      relaxed: localRes.relaxed
    };
  }

  // ---- Toast nhẹ ----
  let toastNode = null, toastTimer = null;
  function toast(msg) {
    if (!toastNode) {
      toastNode = mkEl('div', { className: 'ai-toast', role: 'status' });
      document.body.appendChild(toastNode);
    }
    toastNode.textContent = msg;
    toastNode.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastNode.classList.remove('show'), 2900);
  }

  // ---- Lịch sử truy vấn AI ----
  function getHistory() {
    try { return JSON.parse(localStorage.getItem(AI_HIST_KEY) || '[]'); } catch { return []; }
  }
  function pushHistory(q) {
    const clean = normSpace(q);
    if (!clean || clean.length < 3) return;
    const h = [clean, ...getHistory().filter(x => x !== clean)].slice(0, 6);
    try { localStorage.setItem(AI_HIST_KEY, JSON.stringify(h)); } catch {}
  }

  // ---- Render UI Thanh AI Lọc Truyện ----
  const PRESETS = [
    { label: 'Ngọt chữa lành', q: 'ngọt sủng chữa lành HE đã hoàn không ngược' },
    { label: 'Hài giải trí', q: 'hài hước sảng văn HE không ngược' },
    { label: 'Cưới trước yêu sau', q: 'cưới trước yêu sau hoặc hợp đồng hôn nhân' },
    { label: ' Cổ đại tu tiên', q: 'cổ đại hoặc tiên hiệp hoặc tu chân' },
    { label: 'Ngược sảng HE', q: 'ngược hoặc đường trộn thủy tinh HE' },
    { label: 'Vườn trường', q: 'vườn trường thanh xuân hoặc thanh mai trúc mã' },
    { label: 'Trinh thám / Vô hạn', q: 'trinh thám hoặc vô hạn lưu hoặc kinh dị' },
    { label: 'Đoản văn (<35c)', q: 'đoản văn dưới 35 chương đã hoàn' },
    { label: 'Thanh thủy (không 18+)', q: 'thanh thủy nhẹ nhàng không 18+ không ngược' }
  ];

  let lastResult = null;
  let aiBoxRefs = null;

  function engineBadgeText() {
    const cfg = loadCfg();
    if (cfg.provider === 'gemini' && (cfg.apiKey || '').trim()) return 'Gemini API';
    if (cfg.provider === 'openai' && (cfg.apiKey || '').trim()) return 'OpenAI API';
    return 'AI Nội bộ • 0đ';
  }

  function applyFiltersFromParsed(parsed, keepOnlyAi = false, matchesList = []) {
    const incSet = bridge.getInc();
    const excSet = bridge.getExc();
    incSet.clear();
    excSet.clear();
    if (!keepOnlyAi) {
      parsed.includeTags.forEach(t => incSet.add(t));
      parsed.excludeTags.forEach(t => excSet.add(t));
      bridge.setType(parsed.type || '');
      bridge.setStatus(parsed.status || '');
      bridge.setAdvanced({
        minCh: parsed.minCh,
        maxCh: parsed.maxCh,
        onlyEpub: !!parsed.onlyEpub,
        onlyLink: !!parsed.onlyLink,
        onlyFav: !!parsed.onlyFav,
        readFilter: parsed.readFilter || '',
        matchMode: 'all'
      });
      if (parsed.sort) bridge.setSort(parsed.sort);
      bridge.setQuery(parsed.keywords.join(' '));
      const scoreMap = new Map(matchesList.map(m => [m.story.id, { score: m.score, reasons: m.reasons }]));
      bridge.setAiRank(scoreMap, false, parsed.raw, parsed.orGroups || []);
    } else {
      bridge.setType('');
      bridge.setStatus('');
      bridge.setQuery('');
      bridge.setAdvanced({ minCh: null, maxCh: null, onlyEpub: false, onlyLink: false, onlyFav: false, readFilter: '', matchMode: 'all' });
      const scoreMap = new Map(matchesList.map(m => [m.story.id, { score: m.score, reasons: m.reasons }]));
      bridge.setAiRank(scoreMap, true, parsed.raw, []);
      bridge.setSort('ai');
    }
    bridge.setPick(null);
    bridge.render();
    bridge.saveFilterState();
    toast(keepOnlyAi ? `Đang hiển thị ${matchesList.length} truyện xếp theo điểm AI.` : 'Đã đồng bộ bộ lọc AI vào thanh bên trái!');
  }

  function renderResultBox(res) {
    if (!aiBoxRefs) return;
    const box = aiBoxRefs.result;
    box.hidden = false;
    box.replaceChildren();

    const p = res.parsed;
    const replyP = mkEl('p', { className: 'ai-reply' });
    replyP.innerHTML = res.reply;
    box.appendChild(replyP);

    // Chips tóm tắt ý định AI hiểu được
    const chips = mkEl('div', { className: 'ai-chips' });
    if (p.similarTo) chips.appendChild(mkEl('span', { className: 'ai-chip inc', textContent: `≈ Giống: ${p.similarTo.title}` }));
    if (p.authorQuery) chips.appendChild(mkEl('span', { className: 'ai-chip meta', textContent: `Tác giả: ${p.authorQuery}` }));
    if (p.type) chips.appendChild(mkEl('span', { className: 'ai-chip meta', textContent: p.type }));
    if (p.status) chips.appendChild(mkEl('span', { className: 'ai-chip meta', textContent: p.status }));
    if (p.minCh !== null || p.maxCh !== null) {
      const chTxt = (p.minCh !== null && p.maxCh !== null) ? `${p.minCh}–${p.maxCh} chương` : (p.minCh !== null ? `≥ ${p.minCh} chương` : `≤ ${p.maxCh} chương`);
      chips.appendChild(mkEl('span', { className: 'ai-chip meta', textContent: chTxt }));
    }
    if (p.onlyEpub) chips.appendChild(mkEl('span', { className: 'ai-chip meta', textContent: 'Có EPUB' }));
    if (p.onlyLink) chips.appendChild(mkEl('span', { className: 'ai-chip meta', textContent: 'Có link đọc' }));
    if (p.onlyFav) chips.appendChild(mkEl('span', { className: 'ai-chip meta', textContent: '❤️ Đã yêu thích' }));
    p.includeTags.forEach(t => chips.appendChild(mkEl('span', { className: 'ai-chip inc', textContent: `+ ${t}` })));
    (p.orGroups || []).forEach(g => chips.appendChild(mkEl('span', { className: 'ai-chip or', textContent: `(${g.slice(0, 4).join(' / ')}${g.length > 4 ? '…' : ''})` })));
    p.excludeTags.forEach(t => chips.appendChild(mkEl('span', { className: 'ai-chip exc', textContent: `− ${t}` })));
    if (p.keywords && p.keywords.length) chips.appendChild(mkEl('span', { className: 'ai-chip meta', textContent: `Từ khóa: ${p.keywords.slice(0, 4).join(', ')}` }));
    if (chips.children.length) box.appendChild(chips);

    // Mini cards Top 6
    if (res.matches.length) {
      const grid = mkEl('div', { className: 'ai-picks' });
      res.matches.slice(0, 6).forEach(m => {
        const s = m.story;
        const cov = bridge.getCoverUrl(s);
        const media = cov
          ? mkEl('img', { className: 'ai-pick-cov', src: cov, alt: s.title || '', loading: 'lazy' })
          : mkEl('div', { className: 'ai-pick-nocov', textContent: '📖' });
        const reasonTxt = (m.reasons || []).join(' • ') || (s.author || 'Chưa rõ tác giả');
        const card = mkEl('div', {
          className: 'ai-pick-card',
          role: 'button',
          tabIndex: 0,
          onclick: () => bridge.openStoryDetail(s),
          onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bridge.openStoryDetail(s); } }
        },
        media,
        mkEl('div', { className: 'ai-pick-body' },
          mkEl('span', { className: 'ai-pick-score', textContent: `✨ ${m.score}% khớp` }),
          mkEl('div', { className: 'ai-pick-title', textContent: s.title || '(chưa có tên)' }),
          mkEl('div', { className: 'ai-pick-reason', textContent: reasonTxt })
        ));
        grid.appendChild(card);
      });
      box.appendChild(grid);
    }

    // Các nút hành động
    const actions = mkEl('div', { className: 'ai-actions-row' });
    if (res.matches.length) {
      actions.appendChild(mkEl('button', {
        type: 'button', className: 'primary', textContent: `Lọc danh sách theo ${res.matches.length} kết quả AI`,
        onclick: () => applyFiltersFromParsed(p, true, res.matches)
      }));
      actions.appendChild(mkEl('button', {
        type: 'button', textContent: 'Đồng bộ thẻ vào Bộ lọc',
        onclick: () => applyFiltersFromParsed(p, false, res.matches)
      }));
      actions.appendChild(mkEl('button', {
        type: 'button', textContent: '🎲 Rút ngẫu nhiên trong nhóm này',
        onclick: () => {
          const pickStory = res.matches[Math.floor(Math.random() * res.matches.length)].story;
          bridge.openStoryDetail(pickStory);
        }
      }));
    }
    actions.appendChild(mkEl('button', {
      type: 'button', className: 'link', textContent: 'Đóng gợi ý',
      onclick: () => { box.hidden = true; }
    }));
    box.appendChild(actions);
  }

  let runSeq = 0;
  async function executeAI(queryText, autoApply = false) {
    const q = normSpace(queryText);
    if (!q) { toast('Hãy nhập mô tả truyện bạn muốn tìm nhé!'); return; }
    if (!bridge.getStories().length) { toast('Tủ truyện chưa tải xong hoặc đang trống.'); return; }
    const mySeq = ++runSeq;
    aiBoxRefs.input.value = q;
    aiBoxRefs.submitBtn.disabled = true;
    aiBoxRefs.result.hidden = false;
    aiBoxRefs.result.replaceChildren(
      mkEl('div', { className: 'ai-loading' }, mkEl('span', { className: 'ai-spinner' }), 'AI đang phân tích yêu cầu và đối chiếu thẻ…')
    );
    try {
      const res = await analyzeQuery(q);
      if (mySeq !== runSeq) return; // đã có câu hỏi mới hơn -> bỏ kết quả cũ
      lastResult = res;
      pushHistory(q);
      renderHistoryChips();
      renderResultBox(res);
      if (autoApply && res.matches.length) applyFiltersFromParsed(res.parsed, true, res.matches);
    } catch (e) {
      if (mySeq === runSeq) aiBoxRefs.result.replaceChildren(mkEl('p', { className: 'ai-reply', textContent: 'Có lỗi khi lọc AI: ' + (e.message || e) }));
    } finally {
      if (mySeq === runSeq) aiBoxRefs.submitBtn.disabled = false;
    }
  }

  function renderHistoryChips() {
    if (!aiBoxRefs || !aiBoxRefs.hist) return;
    const h = getHistory();
    aiBoxRefs.hist.replaceChildren();
    if (!h.length) { aiBoxRefs.hist.hidden = true; return; }
    aiBoxRefs.hist.hidden = false;
    aiBoxRefs.hist.appendChild(mkEl('span', { className: 'meta', textContent: 'Gần đây:' }));
    h.forEach(item => {
      aiBoxRefs.hist.appendChild(mkEl('button', {
        type: 'button', className: 'link', textContent: item.length > 32 ? item.slice(0, 32) + '…' : item,
        title: item, onclick: () => executeAI(item)
      }));
    });
  }

  function mountAiCommandBar() {
    const searchBar = document.querySelector('#tabTuTruyen .bar');
    if (!searchBar || document.getElementById('ttAiBox')) return;

    const auditBtn = mkEl('button', {
      type: 'button', id: 'aiAuditBtn', textContent: '🩺 Kiểm tra tủ',
      hidden: !bridge.isOwner(), onclick: () => openAuditModal()
    });
    const engineBadge = mkEl('span', { className: 'ai-badge-engine', id: 'aiEngineBadge', textContent: engineBadgeText() });
    const input = mkEl('input', {
      type: 'search', id: 'aiQueryInput',
      placeholder: 'Hỏi AI: vd "cổ đại ngọt sủng HE đã hoàn dưới 80 chương, không ngược, không 18+, có epub"…',
      autocomplete: 'off'
    });
    input.setAttribute('aria-label', 'Mô tả truyện để AI lọc');
    const submitBtn = mkEl('button', { type: 'button', className: 'primary ai-submit-btn', textContent: '✨ Lọc AI' });
    const clearBtn = mkEl('button', {
      type: 'button', className: 'ai-clear-btn', textContent: 'Xóa',
      onclick: () => {
        input.value = '';
        result.hidden = true;
        lastResult = null;
        bridge.clearAiRank();
        bridge.render();
      }
    });

    const presetsRow = mkEl('div', { className: 'ai-presets' });
    PRESETS.forEach(pr => {
      presetsRow.appendChild(mkEl('button', {
        type: 'button', className: 'ai-preset-btn', textContent: pr.label,
        onclick: () => executeAI(pr.q)
      }));
    });

    const histRow = mkEl('div', { className: 'ai-hist-row', hidden: true });
    const result = mkEl('div', { className: 'ai-result', hidden: true });

    const box = mkEl('div', { id: 'ttAiBox', className: 'ai-box' },
      mkEl('div', { className: 'ai-head' },
        mkEl('div', { className: 'ai-title-wrap' },
          mkEl('h2', { className: 'ai-title', textContent: '✨ Trợ lý AI lọc truyện & thẻ' }),
          engineBadge
        ),
        mkEl('div', { className: 'ai-head-actions' },
          mkEl('button', { type: 'button', textContent: '📊 Thống kê', onclick: () => openInsightsModal() }),
          auditBtn,
          mkEl('button', { type: 'button', textContent: '⚙️ Cài đặt AI', onclick: () => openSettingsModal() })
        )
      ),
      mkEl('div', { className: 'ai-input-row' }, input, submitBtn, clearBtn),
      presetsRow,
      histRow,
      result
    );

    submitBtn.onclick = () => executeAI(input.value);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); executeAI(input.value); }
    });

    searchBar.parentNode.insertBefore(box, searchBar);
    aiBoxRefs = { box, input, submitBtn, result, hist: histRow, engineBadge, auditBtn };
    renderHistoryChips();

    // Cập nhật nút Kiểm tra tủ khi đăng nhập/ngắt GitHub Token
    if (window.ghStorageHelper && window.ghStorageHelper.onAuthChange) {
      window.ghStorageHelper.onAuthChange(() => {
        if (aiBoxRefs && aiBoxRefs.auditBtn) aiBoxRefs.auditBtn.hidden = !bridge.isOwner();
      });
    }
    // Cập nhật lại kết quả AI nếu người dùng mở/khóa 18+
    window.addEventListener('tt:sec-changed', () => {
      if (lastResult && !aiBoxRefs.result.hidden) renderResultBox(lastResult);
    });
  }

  // ---- Nâng cấp Form Thêm/Sửa truyện với nút "AI gợi ý tag" ----
  function mountFormAutoTagger() {
    const tagSets = document.getElementById('tagSets');
    if (!tagSets || document.getElementById('aiFormBar')) return;

    const preview = mkEl('div', { className: 'ai-form-preview', hidden: true });
    const statusMsg = mkEl('span', { className: 'hint', textContent: '' });

    const runSuggest = async (useCloudIfAvailable) => {
      const title = document.getElementById('fTitle')?.value.trim() || '';
      const sum = document.getElementById('fSum')?.value.trim() || '';
      if (!title && !sum) { toast('Nhập tên truyện hoặc tóm tắt trước để AI gợi ý thẻ!'); return; }
      statusMsg.textContent = 'Đang phân tích nội dung…';
      let res;
      const cfg = loadCfg();
      if (useCloudIfAvailable && (cfg.provider === 'gemini' || cfg.provider === 'openai') && (cfg.apiKey || '').trim()) {
        try { res = await runCloudAutoTag(title, sum, cfg); }
        catch (err) {
          toast(`AI đám mây lỗi (${err.message}), dùng AI nội bộ.`);
          res = extractTags('', title, sum, []);
        }
      } else {
        res = extractTags('', title, sum, []);
      }

      preview.replaceChildren();
      preview.hidden = false;
      const pickers = bridge.getPickers();
      if (!res.all.length && !res.suggestedType && !res.suggestedStatus) {
        statusMsg.textContent = 'Chưa thấy từ khóa thẻ rõ ràng. Viết thêm mô tả tóm tắt để AI đoán chuẩn hơn.';
        return;
      }
      statusMsg.textContent = `Gợi ý ${res.all.length} thẻ (bấm từng thẻ để thêm, hoặc "Áp dụng hết").`;

      const addOne = (bucket, tag) => {
        if (!pickers || !pickers[bucket]) return;
        const cur = pickers[bucket].get();
        if (!cur.some(x => nfcLow(x) === nfcLow(tag))) pickers[bucket].set([...cur, tag]);
      };
      res.main.forEach(t => preview.appendChild(mkEl('button', { type: 'button', className: 'chip in', textContent: `+ ${t}`, title: 'Thêm vào Thẻ cốt truyện chính', onclick: (e) => { addOne('main', t); e.target.disabled = true; } })));
      res.rel.forEach(t => preview.appendChild(mkEl('button', { type: 'button', className: 'chip', textContent: `+ ${t}`, title: 'Thêm vào Thẻ liên quan', onclick: (e) => { addOne('rel', t); e.target.disabled = true; } })));
      res.warn.forEach(t => preview.appendChild(mkEl('button', { type: 'button', className: 'chip no', textContent: `⚠ ${t}`, title: 'Thêm vào Cảnh báo', onclick: (e) => { addOne('warn', t); e.target.disabled = true; } })));
      if (res.suggestedType) {
        preview.appendChild(mkEl('button', { type: 'button', className: 'chip', textContent: `Phân loại: ${res.suggestedType}`, onclick: () => { const elT = document.getElementById('fType'); if (elT) elT.value = res.suggestedType; toast(`Đã đặt phân loại: ${res.suggestedType}`); } }));
      }
      if (res.suggestedStatus) {
        preview.appendChild(mkEl('button', { type: 'button', className: 'chip', textContent: `Tình trạng: ${res.suggestedStatus}`, onclick: () => { const elS = document.getElementById('fStatus'); if (elS) elS.value = res.suggestedStatus; toast(`Đã đặt tình trạng: ${res.suggestedStatus}`); } }));
      }
      preview.appendChild(mkEl('button', {
        type: 'button', className: 'primary', textContent: 'Áp dụng hết',
        onclick: () => {
          res.main.forEach(t => addOne('main', t));
          res.rel.forEach(t => addOne('rel', t));
          res.warn.forEach(t => addOne('warn', t));
          if (res.suggestedType && document.getElementById('fType')) document.getElementById('fType').value = res.suggestedType;
          if (res.suggestedStatus && document.getElementById('fStatus')) document.getElementById('fStatus').value = res.suggestedStatus;
          toast('Đã điền toàn bộ thẻ AI gợi ý!');
        }
      }));
    };

    const bar = mkEl('div', { id: 'aiFormBar', className: 'ai-form-bar' },
      mkEl('div', { className: 'row' },
        mkEl('button', { type: 'button', className: 'primary', textContent: '✨ AI gợi ý tag từ tên & tóm tắt', onclick: () => runSuggest(true) }),
        mkEl('button', {
          type: 'button', textContent: '⚠️ Quét cảnh báo 18+',
          onclick: () => {
            const title = document.getElementById('fTitle')?.value.trim() || '';
            const sum = document.getElementById('fSum')?.value.trim() || '';
            const res = extractTags('', title, sum, []);
            if (!res.sensitiveHits.length) {
              statusMsg.textContent = 'Không phát hiện từ khóa nhạy cảm / cưỡng chế nào trong tóm tắt.';
            } else {
              const pickers = bridge.getPickers();
              const curW = new Set((pickers?.warn?.get() || []).map(nfcLow));
              const missing = res.sensitiveHits.filter(t => !curW.has(nfcLow(t)));
              statusMsg.textContent = missing.length
                ? `Phát hiện cảnh báo chưa gắn: ${missing.join(', ')}. Bấm “AI gợi ý tag” để thêm.`
                : 'Tất cả từ khóa cảnh báo phát hiện được đã gắn đủ.';
            }
          }
        })
      ),
      statusMsg,
      preview
    );
    tagSets.parentNode.insertBefore(bar, tagSets);
  }

  // ---- Gợi ý "Truyện tương tự" bên trong #storyDetailModal ----
  function decorateDetailModal() {
    const modal = document.getElementById('storyDetailModal');
    if (!modal || modal.hidden) return;
    const card = modal.querySelector('.sd-card');
    if (!card || card.querySelector('.ai-sim-wrap')) return;
    const titleEl = card.querySelector('.sd-head h2');
    if (!titleEl) return;
    const tName = titleEl.textContent.trim();
    const curStory = bridge.getStories().find(s => (s.title || '(chưa có tên)') === tName);
    if (!curStory) return;

    const sims = findSimilar(curStory, 4);
    const wrap = mkEl('div', { className: 'ai-sim-wrap' },
      mkEl('div', { className: 'row between' },
        mkEl('h3', { style: 'margin:0;color:var(--accent)', textContent: '✨ Truyện tương tự gợi ý bởi AI' }),
        mkEl('button', {
          type: 'button', className: 'link', textContent: 'Lọc toàn bộ truyện giống bộ này',
          onclick: () => {
            modal.hidden = true;
            executeAI(`truyện giống ${curStory.title}`, true);
          }
        })
      )
    );
    if (!sims.length) {
      wrap.appendChild(mkEl('p', { className: 'hint', textContent: 'Chưa có đủ dữ liệu truyện tương tự trong tủ.' }));
    } else {
      const grid = mkEl('div', { className: 'ai-sim-grid' });
      sims.forEach(m => {
        const s = m.story;
        const cov = bridge.getCoverUrl(s);
        const media = cov
          ? mkEl('img', { className: 'ai-pick-cov', src: cov, alt: s.title || '', loading: 'lazy' })
          : mkEl('div', { className: 'ai-pick-nocov', textContent: '📖' });
        grid.appendChild(mkEl('div', {
          className: 'ai-pick-card',
          onclick: () => bridge.openStoryDetail(s)
        },
        media,
        mkEl('div', { className: 'ai-pick-body' },
          mkEl('span', { className: 'ai-pick-score', textContent: `${m.score}% giống` }),
          mkEl('div', { className: 'ai-pick-title', textContent: s.title || '(chưa có tên)' }),
          mkEl('div', { className: 'ai-pick-reason', textContent: m.reasons.join(' • ') })
        )));
      });
      wrap.appendChild(grid);
    }
    card.appendChild(wrap);
  }

  // ---- Modal Cài đặt AI ----
  let settingsModal = null;
  function openSettingsModal() {
    if (!settingsModal) {
      settingsModal = mkEl('div', { id: 'aiSettingsModal', className: 'ai-modal-backdrop', hidden: true });
      settingsModal.onclick = e => { if (e.target === settingsModal) settingsModal.hidden = true; };
      document.body.appendChild(settingsModal);
    }
    const cfg = loadCfg();
    const card = mkEl('div', { className: 'ai-modal-card' });
    card.innerHTML = `
      <div class="row between">
        <h2>⚙️ Cài đặt Trợ lý AI</h2>
        <button type="button" id="aiSetClose">✕ Đóng</button>
      </div>
      <p class="hint">Mặc định trang dùng <b>AI Nội bộ</b> (0đ, không cần API Key, hoạt động ngay cho tất cả độc giả). Bạn có thể gắn thêm key <b>Gemini</b> hoặc <b>OpenAI-compatible</b> nếu muốn AI hiểu câu hỏi cực kỳ tự do — key chỉ lưu trên trình duyệt này, tuyệt đối không đẩy lên GitHub.</p>
      <label>Bộ máy AI
        <select id="aiSetProvider">
          <option value="local">AI Nội bộ thông minh (Miễn phí, 0 API key)</option>
          <option value="gemini">Google Gemini API (Dùng key AI Studio)</option>
          <option value="openai">OpenAI-compatible API (OpenAI / Groq / OpenRouter / DeepSeek)</option>
        </select>
      </label>
      <div id="aiCloudBox" style="display:grid;gap:10px">
        <label>API Key (chỉ lưu localStorage trên máy bạn)
          <input id="aiSetKey" type="password" placeholder="Dán API Key vào đây…" autocomplete="off">
        </label>
        <div id="aiGeminiFields">
          <label>Tên Model Gemini (có thể tự sửa)
            <input id="aiSetGemModel" type="text" placeholder="gemini-2.5-flash">
          </label>
        </div>
        <div id="aiOpenaiFields" style="display:grid;gap:10px">
          <label>Base URL
            <input id="aiSetBaseUrl" type="url" placeholder="https://api.openai.com/v1">
          </label>
          <label>Model Name
            <input id="aiSetOaModel" type="text" placeholder="gpt-4o-mini">
          </label>
        </div>
        <label class="check"><input id="aiSetMask" type="checkbox"> Ẩn tóm tắt các truyện đang khóa 18+ khi gửi ra AI đám mây</label>
      </div>
      <label class="check"><input id="aiSetFuzzy" type="checkbox"> Tự bật tìm gần đúng AI khi ô tìm kiếm thường không ra kết quả</label>
      <label class="check"><input id="aiSetBulk" type="checkbox"> Dùng AI thông minh để tự gắn thẻ khi tải nhiều file lên</label>
      <p id="aiSetMsg" class="hint" style="color:var(--accent);font-weight:600"></p>
      <div class="row" style="justify-content:flex-end">
        <button type="button" id="aiSetTest">Kiểm tra kết nối</button>
        <button type="button" id="aiSetReset">Xóa Key</button>
        <button type="button" id="aiSetSave" class="primary">Lưu cài đặt</button>
      </div>
    `;
    settingsModal.replaceChildren(card);
    const pSel = card.querySelector('#aiSetProvider');
    const cBox = card.querySelector('#aiCloudBox');
    const gFields = card.querySelector('#aiGeminiFields');
    const oFields = card.querySelector('#aiOpenaiFields');
    const syncVis = () => {
      cBox.style.display = pSel.value === 'local' ? 'none' : 'grid';
      gFields.style.display = pSel.value === 'gemini' ? 'block' : 'none';
      oFields.style.display = pSel.value === 'openai' ? 'grid' : 'none';
    };
    pSel.value = cfg.provider;
    card.querySelector('#aiSetKey').value = cfg.apiKey || '';
    card.querySelector('#aiSetGemModel').value = cfg.model || 'gemini-2.5-flash';
    card.querySelector('#aiSetBaseUrl').value = cfg.openaiBaseUrl || 'https://api.openai.com/v1';
    card.querySelector('#aiSetOaModel').value = cfg.openaiModel || 'gpt-4o-mini';
    card.querySelector('#aiSetMask').checked = cfg.maskLockedForCloud !== false;
    card.querySelector('#aiSetFuzzy').checked = cfg.autoFuzzyFallback !== false;
    card.querySelector('#aiSetBulk').checked = cfg.useAiInBulk !== false;
    syncVis();
    pSel.onchange = syncVis;

    card.querySelector('#aiSetClose').onclick = () => { settingsModal.hidden = true; };
    card.querySelector('#aiSetReset').onclick = () => {
      card.querySelector('#aiSetKey').value = '';
      pSel.value = 'local';
      syncVis();
      saveCfg({ ...DEFAULT_AI_CFG });
      if (aiBoxRefs) aiBoxRefs.engineBadge.textContent = engineBadgeText();
      card.querySelector('#aiSetMsg').textContent = 'Đã xóa API key và quay về AI Nội bộ.';
    };
    const collect = () => ({
      provider: pSel.value,
      apiKey: card.querySelector('#aiSetKey').value.trim(),
      model: card.querySelector('#aiSetGemModel').value.trim() || 'gemini-2.5-flash',
      openaiBaseUrl: card.querySelector('#aiSetBaseUrl').value.trim() || 'https://api.openai.com/v1',
      openaiModel: card.querySelector('#aiSetOaModel').value.trim() || 'gpt-4o-mini',
      maskLockedForCloud: card.querySelector('#aiSetMask').checked,
      autoFuzzyFallback: card.querySelector('#aiSetFuzzy').checked,
      useAiInBulk: card.querySelector('#aiSetBulk').checked
    });
    card.querySelector('#aiSetTest').onclick = async () => {
      const tmp = collect();
      const msgEl = card.querySelector('#aiSetMsg');
      if (tmp.provider === 'local') { msgEl.textContent = 'AI Nội bộ luôn sẵn sàng (không cần mạng hay key)!'; return; }
      if (!tmp.apiKey) { msgEl.textContent = 'Vui lòng dán API Key trước khi kiểm tra.'; return; }
      msgEl.textContent = 'Đang gửi yêu cầu kiểm tra…';
      try {
        const res = await callLLM('Trả về JSON đúng dạng {"ok":true}', 'ping', tmp);
        msgEl.textContent = res ? '✅ Kết nối API thành công!' : 'API phản hồi nhưng không đúng JSON.';
      } catch (e) {
        msgEl.textContent = '❌ Thất bại: ' + (e.message || e);
      }
    };
    card.querySelector('#aiSetSave').onclick = () => {
      const next = collect();
      if (next.provider !== 'local' && !next.apiKey) {
        card.querySelector('#aiSetMsg').textContent = 'Chưa có API Key — vui lòng nhập key hoặc chọn AI Nội bộ.';
        return;
      }
      saveCfg(next);
      if (aiBoxRefs) aiBoxRefs.engineBadge.textContent = engineBadgeText();
      settingsModal.hidden = true;
      toast(`Đã lưu cài đặt (${engineBadgeText()})!`);
    };
    settingsModal.hidden = false;
  }

  // ---- Modal Thống kê Tủ truyện ----
  let insightsModal = null;
  function openInsightsModal() {
    if (!insightsModal) {
      insightsModal = mkEl('div', { id: 'aiInsightsModal', className: 'ai-modal-backdrop', hidden: true });
      insightsModal.onclick = e => { if (e.target === insightsModal) insightsModal.hidden = true; };
      document.body.appendChild(insightsModal);
    }
    const info = computeInsights();
    const maxTag = info.topTags.length ? info.topTags[0].count : 1;
    const card = mkEl('div', { className: 'ai-modal-card' },
      mkEl('div', { className: 'row between' },
        mkEl('h2', { textContent: '📊 Phân tích Tủ truyện' }),
        mkEl('button', { type: 'button', textContent: '✕ Đóng', onclick: () => { insightsModal.hidden = true; } })
      ),
      mkEl('div', { className: 'ai-stat-grid' },
        mkEl('div', { className: 'ai-stat-box' }, mkEl('b', { textContent: String(info.total) }), mkEl('span', { textContent: 'Tổng số truyện' })),
        mkEl('div', { className: 'ai-stat-box' }, mkEl('b', { textContent: info.total ? `${Math.round(info.completed * 100 / info.total)}%` : '0%' }), mkEl('span', { textContent: `Đã hoàn (${info.completed} bộ)` })),
        mkEl('div', { className: 'ai-stat-box' }, mkEl('b', { textContent: String(info.withEpub) }), mkEl('span', { textContent: 'Có file EPUB' })),
        mkEl('div', { className: 'ai-stat-box' }, mkEl('b', { textContent: info.totalCh.toLocaleString('vi-VN') }), mkEl('span', { textContent: 'Tổng số chương' })),
        mkEl('div', { className: 'ai-stat-box' }, mkEl('b', { textContent: String(info.bookmarks) }), mkEl('span', { textContent: '❤️ Đang yêu thích' })),
        mkEl('div', { className: 'ai-stat-box' }, mkEl('b', { textContent: `${info.reading}/${info.readDone}` }), mkEl('span', { textContent: 'Đang đọc / Đã đọc' }))
      )
    );

    const barWrap = mkEl('div', { style: 'display:grid;gap:8px' }, mkEl('h3', { style: 'margin:0;color:var(--ink)', textContent: 'Top thẻ phổ biến (bấm để lọc nhanh)' }));
    const barList = mkEl('div', { className: 'ai-bar-list' });
    info.topTags.forEach(t => {
      const pct = Math.max(4, Math.round((t.count / maxTag) * 100));
      barList.appendChild(mkEl('div', { className: 'ai-bar-item' },
        mkEl('button', {
          type: 'button', textContent: t.label, title: `Lọc thẻ "${t.label}"`,
          onclick: () => {
            bridge.getInc().add(t.key);
            bridge.setPick(null);
            insightsModal.hidden = true;
            bridge.render();
            bridge.saveFilterState();
          }
        }),
        mkEl('div', { className: 'ai-bar-track' }, mkEl('div', { className: 'ai-bar-fill', style: `width:${pct}%` })),
        mkEl('span', { className: 'meta', style: 'text-align:right', textContent: String(t.count) })
      ));
    });
    if (!info.topTags.length) barList.appendChild(mkEl('p', { className: 'hint', textContent: 'Chưa có dữ liệu thẻ.' }));
    barWrap.appendChild(barList);
    card.appendChild(barWrap);

    const typeRow = mkEl('div', { className: 'row' });
    Object.entries(info.byType).forEach(([k, v]) => typeRow.appendChild(mkEl('span', { className: 'ai-chip meta', textContent: `${k}: ${v}` })));
    Object.entries(info.byStatus).forEach(([k, v]) => typeRow.appendChild(mkEl('span', { className: 'ai-chip inc', textContent: `${k}: ${v}` })));
    card.appendChild(typeRow);

    if (bridge.isOwner()) {
      card.appendChild(mkEl('div', { className: 'row', style: 'justify-content:flex-end' },
        mkEl('button', {
          type: 'button', textContent: '⬇ Xuất sao lưu truyen.json',
          onclick: () => {
            const payload = JSON.stringify({ updatedAt: new Date().toISOString(), totalStories: info.total, stories: bridge.getStories() }, null, 2);
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([payload], { type: 'application/json;charset=utf-8' }));
            a.download = 'truyen.json';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 4000);
            toast('Đã tải xuống bản sao lưu truyen.json!');
          }
        })
      ));
    }

    insightsModal.replaceChildren(card);
    insightsModal.hidden = false;
  }

  // ---- Modal Kiểm tra & Dọn dẹp tủ (Chủ web) ----
  let auditModal = null;
  function openAuditModal() {
    if (!auditModal) {
      auditModal = mkEl('div', { id: 'aiAuditModal', className: 'ai-modal-backdrop', hidden: true });
      auditModal.onclick = e => { if (e.target === auditModal) auditModal.hidden = true; };
      document.body.appendChild(auditModal);
    }
    const r = auditLibrary();
    const card = mkEl('div', { className: 'ai-modal-card' },
      mkEl('div', { className: 'row between' },
        mkEl('h2', { textContent: '🩺 AI Kiểm tra & Dọn dẹp tủ' }),
        mkEl('button', { type: 'button', textContent: '✕ Đóng', onclick: () => { auditModal.hidden = true; } })
      )
    );

    const addGroup = (title, items, renderItem) => {
      const grp = mkEl('div', { className: 'ai-audit-group' }, mkEl('h3', { textContent: `${title} (${items.length})` }));
      if (!items.length) grp.appendChild(mkEl('p', { className: 'hint', textContent: '✅ Rất sạch sẽ, không phát hiện vấn đề.' }));
      else {
        const listEl = mkEl('div', { className: 'ai-audit-list' });
        items.slice(0, 30).forEach(it => listEl.appendChild(renderItem(it)));
        grp.appendChild(listEl);
      }
      card.appendChild(grp);
    };

    const editBtn = (s) => mkEl('button', {
      type: 'button', textContent: 'Sửa ngay',
      onclick: () => { auditModal.hidden = true; bridge.openForm(s); }
    });

    addGroup('⚠️ Nghi thiếu tag cảnh báo / 18+', r.missedWarn, (x) =>
      mkEl('div', { className: 'ai-audit-item' },
        mkEl('span', {}, mkEl('strong', { textContent: x.story.title }), ` — gợi ý: ${x.tags.join(', ')}`),
        editBtn(x.story)
      )
    );
    addGroup('🧩 Nghi trùng tên truyện', r.dupTitles, (x) =>
      mkEl('div', { className: 'ai-audit-item' },
        mkEl('span', { textContent: `“${x.a.title}” ↔ “${x.b.title}” (${x.sim}%)` }),
        editBtn(x.a)
      )
    );
    addGroup('🏷 Tag trùng khi bỏ dấu', r.dupTags, (arr) =>
      mkEl('div', { className: 'ai-audit-item' }, mkEl('span', { textContent: arr.join('  /  ') }))
    );
    addGroup('📝 Thiếu thẻ cốt truyện chính', r.noMainTag, (s) =>
      mkEl('div', { className: 'ai-audit-item' }, mkEl('span', { textContent: s.title || '(chưa có tên)' }), editBtn(s))
    );
    addGroup('📄 Thiếu tóm tắt', r.noSummary, (s) =>
      mkEl('div', { className: 'ai-audit-item' }, mkEl('span', { textContent: s.title || '(chưa có tên)' }), editBtn(s))
    );
    addGroup('🖼 Thiếu ảnh bìa', r.noCover, (s) =>
      mkEl('div', { className: 'ai-audit-item' }, mkEl('span', { textContent: s.title || '(chưa có tên)' }), editBtn(s))
    );

    auditModal.replaceChildren(card);
    auditModal.hidden = false;
  }

  // ---- Phím tắt Escape cho modals & Ctrl+K / / cho ô AI ----
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      ['aiSettingsModal', 'aiInsightsModal', 'aiAuditModal'].forEach(id => {
        const m = document.getElementById(id);
        if (m) m.hidden = true;
      });
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      if (aiBoxRefs && !document.getElementById('tabTuTruyen')?.hidden) {
        e.preventDefault();
        aiBoxRefs.input.focus();
      }
    }
  });

  // ---- Quan sát mở #storyDetailModal để chèn Truyện tương tự ----
  function watchDetailModal() {
    // Gom các thay đổi DOM trong cùng 1 khung hình, tránh chạy lại cho mỗi lần vẽ danh sách
    let queued = false;
    const raf = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : (fn) => setTimeout(fn, 16);
    const obs = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      raf(() => {
        queued = false;
        const m = document.getElementById('storyDetailModal');
        if (m && !m.hidden) decorateDetailModal();
      });
    });
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }

  // ---- Public API ----
  window.TuTruyenAI = {
    analyzeQuery,
    parseQuery,
    scoreStories,
    extractTags,
    findSimilar,
    searchTagsSemantic,
    suggestCompanionTags,
    computeInsights,
    auditLibrary,
    getConfig: loadCfg,
    saveConfig: saveCfg,
    runQuery: executeAI,
    openSettings: openSettingsModal,
    openInsights: openInsightsModal,
    openAudit: openAuditModal,
    clearAI: () => {
      if (aiBoxRefs) { aiBoxRefs.input.value = ''; aiBoxRefs.result.hidden = true; }
      lastResult = null;
      bridge.clearAiRank();
      bridge.render();
    }
  };

  function boot() {
    injectStyles();
    // Thử gắn lại vài lần nếu giao diện chính chưa vẽ xong khi script chạy
    let tries = 0;
    const mount = () => {
      mountAiCommandBar();
      mountFormAutoTagger();
      const ready = document.getElementById('ttAiBox') && document.getElementById('aiFormBar');
      if (!ready && ++tries < 24) setTimeout(mount, 250);
    };
    mount();
    watchDetailModal();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
