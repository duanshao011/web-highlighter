export function getXPath(el) {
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

// Character offset of a (node, offset) point within `container`, measured by
// the visible text (Range.toString()), which aligns with container.textContent.
function pointOffset(container, node, offset) {
  const r = document.createRange();
  r.setStart(container, 0);
  r.setEnd(node, offset);
  return r.toString().length;
}

export function serializeRange(range) {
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

export function restoreRange(anchor) {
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

// Wrap the given range with <mark> elements, one per intersecting text node.
export function wrapRange(range, id, color) {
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
      // surroundContents can fail on odd boundaries; skip that fragment.
    }
  }
  return marks;
}
