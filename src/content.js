// ============================================================
// 网页划线笔记 v0.3 - content script（依赖已内联）
// 小红书编辑杂志风：红 #FF2442 / 白 / 黑 #1A1A1A
// 改动：胶囊默认隐藏、有关闭按钮
// ============================================================
console.log('[网页划线笔记 v0.3] content script 已加载，默认隐藏胶囊');

// --- 分类（原 lib/categories.js）---
const DEFAULT_CATEGORIES = [
  { id: 'doubt', name: '有疑问', color: '#FFE0E5', accent: '#FF2442' },
  { id: 'new', name: '新知识', color: '#F0F0F0', accent: '#1A1A1A' },
  { id: 'rethink', name: '再理解', color: '#FFD0D6', accent: '#FF2442' }
];

function colorFor(categories, id) {
  const c = categories.find((x) => x.id === id);
  return c ? c.color : '#FFE0E5';
}

function accentFor(categories, id) {
  const c = categories.find((x) => x.id === id);
  return c ? c.accent : '#FF2442';
}

function nameFor(categories, id) {
  const c = categories.find((x) => x.id === id);
  return c ? c.name : '未分类';
}

// --- 存储（原 lib/storage.js）---
const KEY_H = 'highlights';
const KEY_B = 'bookmarks';
const KEY_C = 'categories';

function storeGet(key, fallback) {
  return new Promise((resolve) => {
    chrome.storage.local.get([key], (res) => resolve(res[key] ?? fallback));
  });
}

function storeSet(key, val) {
  return new Promise((resolve) => chrome.storage.local.set({ [key]: val }, resolve));
}

async function ensureCategories() {
  const existing = await storeGet(KEY_C, null);
  const def = DEFAULT_CATEGORIES;
  const sameIds = existing && existing.length === def.length && def.every((c, i) => c.id === existing[i].id);
  const sameNames = existing && def.every((c, i) => c.name === existing[i].name);
  // 迁移：旧分类、或 id/名称不匹配时，重置为默认 3 类
  if (!existing || existing.length === 0 || !sameIds || !sameNames) {
    await storeSet(KEY_C, def);
    return def;
  }
  return existing;
}

async function getCategories() {
  return ensureCategories();
}

async function addCategory(cat) {
  const cats = await getCategories();
  cats.push(cat);
  await storeSet(KEY_C, cats);
  return cats;
}

async function getHighlights() {
  return storeGet(KEY_H, []);
}

async function saveHighlight(h) {
  const list = await getHighlights();
  list.push(h);
  await storeSet(KEY_H, list);
  return h;
}

async function updateHighlight(id, patch) {
  const list = await getHighlights();
  const i = list.findIndex((x) => x.id === id);
  if (i >= 0) {
    list[i] = { ...list[i], ...patch };
    await storeSet(KEY_H, list);
  }
  return list;
}

async function deleteHighlight(id) {
  const list = (await getHighlights()).filter((x) => x.id !== id);
  await storeSet(KEY_H, list);
  return list;
}

async function getBookmarks() {
  return storeGet(KEY_B, []);
}

async function saveBookmark(b) {
  const list = await getBookmarks();
  list.push(b);
  await storeSet(KEY_B, list);
  return b;
}

async function updateBookmark(id, patch) {
  const list = await getBookmarks();
  const i = list.findIndex((x) => x.id === id);
  if (i >= 0) {
    list[i] = { ...list[i], ...patch };
    await storeSet(KEY_B, list);
  }
  return list;
}

async function deleteBookmark(id) {
  const list = (await getBookmarks()).filter((x) => x.id !== id);
  await storeSet(KEY_B, list);
  return list;
}

// --- 文本锚点（原 lib/anchor.js）---
function getXPath(el) {
  if (!el) return null;
  if (el.id) return `//*[@id="${el.id}"]`;
  const parts = [];
  let node = el;
  while (node && node.nodeType === Node.ELEMENT_NODE && node !== document.body) {
    let idx = 1;
    let sib = node.previousElementSibling;
    while (sib) {
      if (sib.nodeName === node.nodeName) idx++;
      sib = sib.previousElementSibling;
    }
    let next = node.nextElementSibling;
    let hasMore = false;
    while (next) {
      if (next.nodeName === node.nodeName) {
        hasMore = true;
        break;
      }
      next = next.nextElementSibling;
    }
    const name = node.nodeName.toLowerCase();
    parts.unshift(hasMore || idx > 1 ? `${name}[${idx}]` : name);
    node = node.parentElement;
  }
  return '/' + parts.join('/');
}

function pointOffset(container, node, offset) {
  const r = document.createRange();
  r.setStart(container, 0);
  r.setEnd(node, offset);
  return r.toString().length;
}

function serializeRange(range) {
  const ca = range.commonAncestorContainer;
  const container = ca.nodeType === Node.ELEMENT_NODE ? ca : ca.parentElement;
  const start = pointOffset(container, range.startContainer, range.startOffset);
  const end = pointOffset(container, range.endContainer, range.endOffset);
  const full = container.textContent || '';
  const text = range.toString();
  const prefix = full.slice(Math.max(0, start - 24), start);
  const suffix = full.slice(end, end + 24);
  return { xpath: getXPath(container), start, end, text, prefix, suffix };
}

function resolveXPath(xpath) {
  if (!xpath) return null;
  try {
    const res = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
    return res.singleNodeValue;
  } catch (e) {
    return null;
  }
}

function restoreRange(anchor) {
  if (!anchor) return null;
  const container = resolveXPath(anchor.xpath);
  if (!container) return null;
  const full = container.textContent || '';
  if (anchor.start < 0 || anchor.end > full.length || anchor.start >= anchor.end) return null;

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let n;
  let pos = 0;
  let startNode = null;
  let startOff = 0;
  let endNode = null;
  let endOff = 0;
  const targetStart = anchor.start;
  const targetEnd = anchor.end;
  while ((n = walker.nextNode())) {
    const len = n.textContent.length;
    if (startNode === null && pos + len >= targetStart) {
      startNode = n;
      startOff = targetStart - pos;
    }
    if (pos + len >= targetEnd) {
      endNode = n;
      endOff = targetEnd - pos;
      break;
    }
    pos += len;
  }
  if (!startNode || !endNode) return null;
  const range = document.createRange();
  range.setStart(startNode, startOff);
  range.setEnd(endNode, endOff);
  return range;
}

function wrapRange(range, id, color) {
  const marks = [];
  const ca = range.commonAncestorContainer;
  const root = ca.nodeType === Node.ELEMENT_NODE ? ca : ca.parentElement;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    if (!range.intersectsNode(n)) continue;
    let s = 0;
    let e = n.textContent.length;
    if (n === range.startContainer) s = range.startOffset;
    if (n === range.endContainer) e = range.endOffset;
    if (s >= e) continue;
    const r2 = document.createRange();
    r2.setStart(n, s);
    r2.setEnd(n, e);
    const mark = document.createElement('mark');
    mark.className = 'wh-highlight';
    mark.dataset.id = id;
    mark.style.backgroundColor = color;
    try {
      r2.surroundContents(mark);
      marks.push(mark);
    } catch (err) {
      /* surroundContents can fail on odd boundaries; skip that fragment. */
    }
  }
  return marks;
}

// --- 导出（原 lib/export.js）---
function buildMarkdown(highlights, bookmarks, categories) {
  let md = '# 网页划线笔记导出\n\n';
  md += `> 导出时间：${new Date().toLocaleString()}\n\n`;

  const byCat = {};
  for (const h of highlights) {
    (byCat[h.categoryId] = byCat[h.categoryId] || []).push(h);
  }

  for (const cat of categories) {
    const items = byCat[cat.id] || [];
    if (items.length === 0) continue;
    md += `## ${cat.name}\n\n`;
    for (const h of items) {
      md += `- **摘录**：${h.text}\n`;
      if (h.note) md += `  - **记录/提问**：${h.note}\n`;
      md += `  - 来源：[${h.title || h.url}](${h.url})\n`;
      md += `  - 时间：${new Date(h.createdAt).toLocaleString()}\n\n`;
    }
  }

  if (bookmarks && bookmarks.length) {
    md += `## 书签\n\n`;
    for (const b of bookmarks) {
      md += `- **标注**：${b.snippet || '(无摘录)'}\n`;
      if (b.note) md += `  - **备注**：${b.note}\n`;
      md += `  - 来源：[${b.title || b.url}](${b.url})\n`;
      md += `  - 时间：${new Date(b.createdAt).toLocaleString()}\n\n`;
    }
  }

  return md;
}

function downloadMarkdown(filename, content) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ============================================================
// 主体逻辑
// ============================================================
let categories = [];

function uid() {
  if (crypto && crypto.randomUUID) return crypto.randomUUID();
  return Date.now() + '-' + Math.random().toString(16).slice(2);
}

async function ensureCats() {
  categories = await getCategories();
}

function defaultColor() {
  return categories[0] ? categories[0].color : '#FFE0E5';
}

function getSelectionRange() {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && !sel.isCollapsed) return sel.getRangeAt(0);
  return null;
}

function removeHighlight(id) {
  document.querySelectorAll(`mark.wh-highlight[data-id="${CSS.escape(id)}"]`).forEach((m) => {
    const parent = m.parentNode;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
    parent.normalize();
  });
}

function setMarkColor(id, color) {
  document.querySelectorAll(`mark.wh-highlight[data-id="${CSS.escape(id)}"]`).forEach((m) => {
    m.style.backgroundColor = color;
  });
}

function closePopover() {
  const p = document.getElementById('wh-popover');
  if (p) p.remove();
}

// 划线记录框：分类三按钮平铺 + 小红书风
function showPopover(anchor, id, color) {
  closePopover();
  const pop = document.createElement('div');
  pop.className = 'wh-popover';
  pop.id = 'wh-popover';

  const quote = document.createElement('div');
  quote.className = 'wh-pop-quote';
  quote.textContent = anchor.text || '';

  const catsWrap = document.createElement('div');
  catsWrap.className = 'wh-pop-cats';
  let selectedCat = categories[0] ? categories[0].id : 'doubt';
  const catBtns = [];
  for (const c of categories) {
    const b = document.createElement('button');
    b.className = 'wh-cat-btn' + (c.id === selectedCat ? ' on' : '');
    b.textContent = c.name;
    b.dataset.cat = c.id;
    b.addEventListener('click', () => {
      selectedCat = c.id;
      catBtns.forEach((x) => x.classList.toggle('on', x.dataset.cat === selectedCat));
    });
    catsWrap.appendChild(b);
    catBtns.push(b);
  }

  const ta = document.createElement('textarea');
  ta.className = 'wh-pop-note';
  ta.placeholder = '记下你的思考…';

  const foot = document.createElement('div');
  foot.className = 'wh-pop-foot';
  const cancel = document.createElement('button');
  cancel.className = 'wh-cancel';
  cancel.textContent = '取消';
  const save = document.createElement('button');
  save.className = 'wh-save';
  save.textContent = '记入问题本';
  foot.append(cancel, save);

  pop.append(quote, catsWrap, ta, foot);
  document.body.appendChild(pop);
  pop.style.left = Math.min(window.innerWidth - 340, 20) + 'px';
  pop.style.top = '20px';
  setTimeout(() => ta.focus(), 60);

  save.onclick = async () => {
    const col = colorFor(categories, selectedCat);
    setMarkColor(id, col);
    await saveHighlight({
      id,
      url: location.href,
      title: document.title,
      text: anchor.text,
      anchor,
      categoryId: selectedCat,
      note: ta.value.trim(),
      createdAt: Date.now()
    });
    pop.remove();
    toast('已记入问题本');
    if (panelOpen) renderPanel();
    updateCapsuleCount();
  };
  cancel.onclick = () => {
    removeHighlight(id);
    pop.remove();
  };
}

function doHighlight(range) {
  if (!range) {
    toast('请先选中一段文字');
    return;
  }
  const anchor = serializeRange(range);
  const id = uid();
  const color = defaultColor();
  wrapRange(range, id, color);
  const sel = window.getSelection();
  if (sel) sel.removeAllRanges();
  showPopover(anchor, id, color);
}

function createBookmark(snippet) {
  const scrollY = window.scrollY;
  const note = window.prompt('书签备注（可选）：', '');
  if (note === null) return;
  const b = {
    id: uid(),
    url: location.href,
    title: document.title,
    snippet: (snippet || '').slice(0, 200),
    scrollY,
    note: note.trim(),
    createdAt: Date.now()
  };
  saveBookmark(b);
  toast('已添加书签');
  if (panelOpen) renderPanel();
  updateCapsuleCount();
}

async function locate(highlightId, bookmarkId) {
  if (highlightId) {
    const m = document.querySelector(`mark.wh-highlight[data-id="${CSS.escape(highlightId)}"]`);
    if (m) {
      m.scrollIntoView({ behavior: 'smooth', block: 'center' });
      flash(m);
      return;
    }
  }
  if (bookmarkId) {
    const bs = await getBookmarks();
    const b = bs.find((x) => x.id === bookmarkId);
    if (b && typeof b.scrollY === 'number') {
      window.scrollTo({ top: b.scrollY, behavior: 'smooth' });
    }
  }
}

function flash(el) {
  const prev = el.style.outline;
  el.style.outline = '2px solid #FF2442';
  setTimeout(() => {
    el.style.outline = prev;
  }, 1200);
}

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'wh-toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 1600);
}

// --- 选中浮动按钮 ---
let pendingRange = null;

document.addEventListener('mouseup', (e) => {
  setTimeout(() => {
    const sel = window.getSelection();
    const valid = sel && !sel.isCollapsed && sel.toString().trim().length > 0;
    if (valid) {
      pendingRange = sel.getRangeAt(0).cloneRange();
      if (panelOpen) {
        // 问题本打开时，选中文字直接弹出记录框
        const r = pendingRange;
        pendingRange = null;
        doHighlight(r);
      } else {
        showFloatButton(e);
      }
    } else {
      const b = document.getElementById('wh-float');
      if (b) b.remove();
    }
  }, 10);
});

function showFloatButton(evt) {
  let b = document.getElementById('wh-float');
  if (!b) {
    b = document.createElement('button');
    b.id = 'wh-float';
    b.className = 'wh-float-btn';
    b.textContent = '划线';
    document.body.appendChild(b);
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      b.remove();
      const r = pendingRange;
      pendingRange = null;
      doHighlight(r);
    });
  }
  const x = Math.min(evt.clientX, window.innerWidth - 80);
  const y = Math.min(evt.clientY + 14, window.innerHeight - 44);
  b.style.left = x + 'px';
  b.style.top = y + 'px';
}

// ============================================================
// 问题本面板
// ============================================================
let panel = null;
let panelOpen = false;
const panelState = { filter: 'all', q: '' };

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

function truncate(s, n) {
  s = String(s == null ? '' : s);
  return s.length > n ? s.slice(0, n) + '…' : s;
}

async function ensurePanel() {
  if (panel) return;
  panel = document.createElement('div');
  panel.id = 'wh-panel';
  panel.className = 'wh-panel hidden';
  panel.innerHTML = `
    <div class="wh-panel-header">
      <span class="wh-panel-title">问题本</span>
      <div class="wh-panel-tools">
        <button class="wh-export" title="导出到 Obsidian">导出</button>
        <button class="wh-close" title="关闭">✕</button>
      </div>
    </div>
    <div class="wh-panel-cats"></div>
    <div class="wh-panel-search"><input class="wh-search" type="text" placeholder="搜索划线 / 笔记…" /></div>
    <div class="wh-panel-list"></div>
    <div class="wh-panel-foot"></div>
  `;
  document.body.appendChild(panel);

  panel.querySelector('.wh-search').addEventListener('input', (e) => {
    panelState.q = e.target.value;
    renderPanel();
  });
  panel.querySelector('.wh-export').addEventListener('click', exportAll);
  panel.querySelector('.wh-close').addEventListener('click', togglePanel);
  bindDrag();
}

function bindDrag() {
  const header = panel.querySelector('.wh-panel-header');
  header.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const rect = panel.getBoundingClientRect();
    const offX = e.clientX - rect.left;
    const offY = e.clientY - rect.top;
    panel.style.right = 'auto';
    const move = (ev) => {
      const x = Math.max(0, Math.min(window.innerWidth - panel.offsetWidth, ev.clientX - offX));
      const y = Math.max(0, Math.min(window.innerHeight - 48, ev.clientY - offY));
      panel.style.left = x + 'px';
      panel.style.top = y + 'px';
    };
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  });
}

async function togglePanel() {
  await ensurePanel();
  panelOpen = !panelOpen;
  panel.classList.toggle('hidden', !panelOpen);
  if (panelOpen) {
    if (!panel.style.left && !panel.style.top) {
      panel.style.right = '20px';
      panel.style.top = '20px';
    }
    await renderPanel();
  }
}

async function renderPanel() {
  if (!panel) return;
  const listEl = panel.querySelector('.wh-panel-list');
  const footEl = panel.querySelector('.wh-panel-foot');
  const catsWrap = panel.querySelector('.wh-panel-cats');

  const [hs, bs, cats] = await Promise.all([getHighlights(), getBookmarks(), getCategories()]);
  categories = cats;

  // 分类筛选 chip
  catsWrap.innerHTML = '';
  const chips = [{ id: 'all', name: '全部' }, ...cats];
  for (const c of chips) {
    const chip = document.createElement('button');
    chip.className = 'wh-chip' + (panelState.filter === c.id ? ' on' : '');
    chip.textContent = c.name;
    chip.addEventListener('click', () => {
      panelState.filter = c.id;
      renderPanel();
    });
    catsWrap.appendChild(chip);
  }

  const items = [
    ...hs.map((h) => ({ kind: 'h', ...h })),
    ...bs.map((b) => ({ kind: 'b', ...b }))
  ].sort((a, b) => b.createdAt - a.createdAt);

  const q = panelState.q.trim().toLowerCase();
  const filtered = items.filter((it) => {
    if (panelState.filter !== 'all' && it.categoryId !== panelState.filter) return false;
    if (q) {
      const hay = (
        (it.text || '') + (it.note || '') + (it.snippet || '') + (it.title || '') + (it.url || '')
      ).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  listEl.innerHTML = '';
  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'wh-empty';
    empty.innerHTML = '还没有记录<br>选中网页文字划线试试';
    listEl.appendChild(empty);
  } else {
    for (const it of filtered) listEl.appendChild(renderCard(it, cats));
  }
  footEl.textContent = `共 ${filtered.length} 条`;
}

function renderCard(it, cats) {
  const card = document.createElement('div');
  card.className = 'wh-card';
  const isH = it.kind === 'h';
  const accent = isH ? accentFor(cats, it.categoryId) : '#1A1A1A';
  const catName = isH ? nameFor(cats, it.categoryId) : '书签';
  const excerpt = isH ? it.text || '' : it.snippet || '(书签，无摘录)';
  const note = it.note || '';
  card.innerHTML = `
    <div class="wh-card-bar" style="background:${accent}"></div>
    <div class="wh-card-body">
      <div class="wh-card-top">
        <span class="wh-tag" style="color:${accent};border-color:${accent}">${escapeHtml(catName)}</span>
        <button class="wh-card-del" title="删除">✕</button>
      </div>
      <div class="wh-card-text">${escapeHtml(truncate(excerpt, 180))}</div>
      ${note ? `<div class="wh-card-note">${escapeHtml(truncate(note, 220))}</div>` : ''}
      <div class="wh-card-src" title="${escapeHtml(it.url || '')}">${escapeHtml(truncate(it.title || it.url || '', 56))}</div>
    </div>
  `;
  card.querySelector('.wh-card-del').addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!confirm('删除这条记录？')) return;
    if (isH) {
      deleteHighlight(it.id);
      removeHighlight(it.id);
    } else {
      deleteBookmark(it.id);
    }
    if (panelOpen) renderPanel();
    updateCapsuleCount();
  });
  card.addEventListener('click', () => panelLocate(it));
  return card;
}

function ensureMark(it) {
  let m = document.querySelector(`mark.wh-highlight[data-id="${CSS.escape(it.id)}"]`);
  if (!m) {
    const range = restoreRange(it.anchor);
    if (range) {
      const marks = wrapRange(range, it.id, colorFor(categories, it.categoryId));
      m = marks[0];
    }
  }
  return m;
}

async function panelLocate(it) {
  if (it.kind === 'h') {
    if (it.url === location.href) {
      const m = ensureMark(it);
      if (m) {
        m.scrollIntoView({ block: 'center', behavior: 'smooth' });
        flash(m);
      }
    } else {
      await chrome.storage.local.set({ wh_pending_focus: { id: it.id, url: it.url } });
      window.open(it.url, '_blank');
    }
  } else {
    if (it.url === location.href) {
      window.scrollTo({ top: it.scrollY || 0, behavior: 'smooth' });
    } else {
      window.open(it.url, '_blank');
    }
  }
}

// 编辑弹窗：分类三按钮平铺
function openEditModal(it) {
  const old = document.getElementById('wh-modal');
  if (old) old.remove();
  const modal = document.createElement('div');
  modal.className = 'wh-modal';
  modal.id = 'wh-modal';
  const box = document.createElement('div');
  box.className = 'wh-modal-box';

  const title = document.createElement('div');
  title.className = 'wh-modal-title';
  title.textContent = it.kind === 'h' ? '编辑划线记录' : '编辑书签';

  let catPicker = null;
  let editCat = it.categoryId;
  if (it.kind === 'h') {
    catPicker = document.createElement('div');
    catPicker.className = 'wh-pop-cats';
    const btns = [];
    for (const c of categories) {
      const b = document.createElement('button');
      b.className = 'wh-cat-btn' + (c.id === editCat ? ' on' : '');
      b.textContent = c.name;
      b.dataset.cat = c.id;
      b.addEventListener('click', () => {
        editCat = c.id;
        btns.forEach((x) => x.classList.toggle('on', x.dataset.cat === editCat));
      });
      catPicker.appendChild(b);
      btns.push(b);
    }
  }

  const ta = document.createElement('textarea');
  ta.className = 'wh-modal-note';
  ta.value = it.note || '';
  ta.placeholder = '记录 / 提问…';

  const actions = document.createElement('div');
  actions.className = 'wh-modal-actions';
  const cancel = document.createElement('button');
  cancel.className = 'wh-cancel';
  cancel.textContent = '取消';
  const save = document.createElement('button');
  save.className = 'wh-save';
  save.textContent = '保存';
  actions.append(cancel, save);

  box.append(title);
  if (catPicker) box.append(catPicker);
  box.append(ta, actions);
  modal.append(box);
  document.body.appendChild(modal);

  const close = () => modal.remove();
  cancel.addEventListener('click', close);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });
  save.addEventListener('click', async () => {
    if (it.kind === 'h') {
      await updateHighlight(it.id, { categoryId: editCat, note: ta.value.trim() });
      setMarkColor(it.id, colorFor(categories, editCat));
    } else {
      await updateBookmark(it.id, { note: ta.value.trim() });
    }
    close();
    if (panelOpen) renderPanel();
    updateCapsuleCount();
  });
}

async function exportAll() {
  const [hs, bs, cats] = await Promise.all([getHighlights(), getBookmarks(), getCategories()]);
  const md = buildMarkdown(hs, bs, cats);
  downloadMarkdown('网页划线笔记导出.md', md);
  toast('已导出 .md');
}

// ============================================================
// 右下角胶囊入口
// ============================================================
let capsule = null;
let capsuleVisible = false;

async function updateCapsuleCount() {
  if (!capsule) return;
  const [hs, bs] = await Promise.all([getHighlights(), getBookmarks()]);
  const n = (hs ? hs.length : 0) + (bs ? bs.length : 0);
  const t = capsule.querySelector('.wh-cap-text');
  if (t) t.innerHTML = `问题本 <b>${n}</b>`;
}

async function ensureCapsule() {
  if (capsule) return;
  capsule = document.createElement('div');
  capsule.id = 'wh-capsule';
  capsule.className = 'wh-capsule hidden';
  capsule.innerHTML = `
    <span class="wh-cap-dot"></span>
    <span class="wh-cap-text">问题本 <b>0</b></span>
    <button class="wh-cap-close" title="关闭划线笔记">✕</button>
  `;
  document.body.appendChild(capsule);
  capsule.addEventListener('click', (e) => {
    if (e.target.closest('.wh-cap-close')) return;
    togglePanel();
  });
  capsule.querySelector('.wh-cap-close').addEventListener('click', (e) => {
    e.stopPropagation();
    hideCapsule();
  });
  await updateCapsuleCount();
}

function showCapsule() {
  if (!capsule) return;
  capsule.classList.remove('hidden');
  capsuleVisible = true;
}

function hideCapsule() {
  if (!capsule) return;
  capsule.classList.add('hidden');
  capsuleVisible = false;
  if (panelOpen) togglePanel();
}

async function toggleCapsule() {
  await ensureCapsule();
  if (capsuleVisible) hideCapsule();
  else showCapsule();
}

// --- message bridge from background ---
chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || !msg.type) return;
  if (msg.type === 'WH_CREATE_HIGHLIGHT') {
    doHighlight(getSelectionRange());
  } else if (msg.type === 'WH_CREATE_BOOKMARK') {
    createBookmark(msg.snippet || '');
  } else if (msg.type === 'WH_LOCATE') {
    locate(msg.highlightId, msg.bookmarkId);
  } else if (msg.type === 'WH_TOGGLE_PANEL' || msg.type === 'WH_TOGGLE_CAPSULE') {
    toggleCapsule();
  }
});

// --- restore highlights on page (re)load ---
let pendingTarget = null;

async function restore() {
  await ensureCats();
  const hs = await getHighlights();
  let pending = null;
  try {
    pending = (await chrome.storage.local.get('wh_pending_focus')).wh_pending_focus;
  } catch (e) {
    /* ignore */
  }
  for (const h of hs) {
    if (h.url !== location.href) continue;
    try {
      const range = restoreRange(h.anchor);
      if (range) {
        const marks = wrapRange(range, h.id, colorFor(categories, h.categoryId));
        if (pending && pending.id === h.id && marks[0]) pendingTarget = marks[0];
      }
    } catch (e) {
      /* anchor no longer resolvable; skip */
    }
  }
  if (pending && pending.url === location.href) {
    chrome.storage.local.remove('wh_pending_focus');
    if (pendingTarget) {
      setTimeout(() => {
        pendingTarget.scrollIntoView({ block: 'center', behavior: 'smooth' });
        flash(pendingTarget);
      }, 400);
    }
  }
}

// 延迟初始化，避免干扰页面加载
function safeInit() {
  try {
    if (!document.body) { setTimeout(safeInit, 100); return; }
    restore().catch(err => console.warn('[划线笔记] restore 失败:', err));
    ensureCapsule().catch(err => console.warn('[划线笔记] ensureCapsule 失败:', err));
  } catch (e) { console.warn('[划线笔记] 初始化失败:', e); }
}
requestAnimationFrame(() => requestAnimationFrame(safeInit));
