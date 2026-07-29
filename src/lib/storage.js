import { DEFAULT_CATEGORIES } from './categories.js';

const KEY_H = 'highlights';
const KEY_B = 'bookmarks';
const KEY_C = 'categories';

function get(key, fallback) {
  return new Promise((resolve) => {
    chrome.storage.local.get([key], (res) => resolve(res[key] ?? fallback));
  });
}

function set(key, val) {
  return new Promise((resolve) => chrome.storage.local.set({ [key]: val }, resolve));
}

export async function ensureCategories() {
  const existing = await get(KEY_C, null);
  const def = DEFAULT_CATEGORIES;
  const sameIds = existing && existing.length === def.length && def.every((c, i) => c.id === existing[i].id);
  const sameNames = existing && def.every((c, i) => c.name === existing[i].name);
  // 迁移：旧分类、或 id/名称不匹配时，重置为默认 3 类
  if (!existing || existing.length === 0 || !sameIds || !sameNames) {
    await set(KEY_C, def);
    return def;
  }
  return existing;
}

export async function getCategories() {
  return ensureCategories();
}

export async function addCategory(cat) {
  const cats = await getCategories();
  cats.push(cat);
  await set(KEY_C, cats);
  return cats;
}

export async function getHighlights() {
  return get(KEY_H, []);
}

export async function saveHighlight(h) {
  const list = await getHighlights();
  list.push(h);
  await set(KEY_H, list);
  return h;
}

export async function updateHighlight(id, patch) {
  const list = await getHighlights();
  const i = list.findIndex((x) => x.id === id);
  if (i >= 0) {
    list[i] = { ...list[i], ...patch };
    await set(KEY_H, list);
  }
  return list;
}

export async function deleteHighlight(id) {
  const list = (await getHighlights()).filter((x) => x.id !== id);
  await set(KEY_H, list);
  return list;
}

export async function getBookmarks() {
  return get(KEY_B, []);
}

export async function saveBookmark(b) {
  const list = await getBookmarks();
  list.push(b);
  await set(KEY_B, list);
  return b;
}

export async function updateBookmark(id, patch) {
  const list = (await getBookmarks());
  const i = list.findIndex((x) => x.id === id);
  if (i >= 0) {
    list[i] = { ...list[i], ...patch };
    await set(KEY_B, list);
  }
  return list;
}

export async function deleteBookmark(id) {
  const list = (await getBookmarks()).filter((x) => x.id !== id);
  await set(KEY_B, list);
  return list;
}
