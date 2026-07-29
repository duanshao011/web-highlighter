import { ensureCategories } from './lib/storage.js';

async function setup() {
  await ensureCategories();
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'wh-highlight', title: '划线并记录', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'wh-bookmark', title: '添加书签', contexts: ['all'] });
  });
}

chrome.runtime.onInstalled.addListener(setup);

// 点击工具栏图标：显示/收起页面右下角的胶囊入口
// 失败时延迟重试一次（content script 可能还在 document_idle 加载中），仍失败才弹红条
function sendToggle(tabId, attempt) {
  chrome.tabs.sendMessage(tabId, { type: 'WH_TOGGLE_CAPSULE' }, () => {
    if (!chrome.runtime.lastError) return;
    if (attempt < 2) {
      setTimeout(() => sendToggle(tabId, attempt + 1), 350);
      return;
    }
    chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const t = document.createElement('div');
        t.id = 'wh-inject-tip';
        t.textContent = '网页划线笔记：本页未连接。若是 chrome:// 内部页则不支持；若是普通网页，请按 Cmd/Ctrl+R 刷新后再点图标。';
        t.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#FF2442;color:#fff;padding:10px 14px;font:13px/1.5 -apple-system,BlinkMacSystemFont,sans-serif;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.2)';
        document.body.appendChild(t);
        setTimeout(() => t.remove(), 6000);
      }
    }).catch(() => {});
  });
}

chrome.action.onClicked.addListener((tab) => {
  if (!tab || !tab.id) return;
  sendToggle(tab.id, 1);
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
