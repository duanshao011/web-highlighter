import { nameFor } from './categories.js';

export function buildMarkdown(highlights, bookmarks, categories) {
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

export function downloadMarkdown(filename, content) {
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

// keep nameFor referenced for potential per-item category naming usage
export { nameFor };
