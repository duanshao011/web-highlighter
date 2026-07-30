import { ensureCategories } from './lib/storage.js';

console.log('[网页划线笔记 v0.3] service worker 已启动');

async function setup() {
  await ensureCategories();
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'wh-highlight', title: '划线并记录', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'wh-bookmark', title: '添加书签', contexts: ['all'] });
  });
}

chrome.runtime.onInstalled.addListener(setup);

// 点击工具栏图标：显示/收起页面右下角的胶囊入口
// 注：仅发送一次，不重试。重试 + lastError 检查会导致 toggle 反复触发造成闪烁。
chrome.action.onClicked.addListener((tab) => {
  if (!tab || !tab.id) return;
  chrome.tabs.sendMessage(tab.id, { type: 'WH_TOGGLE_CAPSULE' }).catch(() => {});
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || !tab.id) return;
  if (info.menuItemId === 'wh-highlight') {
    chrome.tabs.sendMessage(tab.id, { type: 'WH_CREATE_HIGHLIGHT' });
  } else if (info.menuItemId === 'wh-bookmark') {
    chrome.tabs.sendMessage(tab.id, { type: 'WH_CREATE_BOOKMARK', snippet: info.selectionText || '' });
  }
});

chrome.commands.onCommand.addListener((cmd, tab) => {
  if (cmd === 'wh-highlight' && tab && tab.id) {
    chrome.tabs.sendMessage(tab.id, { type: 'WH_CREATE_HIGHLIGHT' });
  }
});
