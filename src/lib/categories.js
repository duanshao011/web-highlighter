export const DEFAULT_CATEGORIES = [
  { id: 'doubt', name: '有疑问', color: '#FFE0E5', accent: '#FF2442' },
  { id: 'new', name: '新知识', color: '#F0F0F0', accent: '#1A1A1A' },
  { id: 'rethink', name: '再理解', color: '#FFD0D6', accent: '#FF2442' }
];

export function colorFor(categories, id) {
  const c = categories.find((x) => x.id === id);
  return c ? c.color : '#FFE0E5';
}

export function accentFor(categories, id) {
  const c = categories.find((x) => x.id === id);
  return c ? c.accent : '#FF2442';
}

export function nameFor(categories, id) {
  const c = categories.find((x) => x.id === id);
  return c ? c.name : '未分类';
}
