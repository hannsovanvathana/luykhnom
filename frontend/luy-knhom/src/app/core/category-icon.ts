// Shared category icon mapping — SVG line icons (never emoji), keyed by the
// Khmer category name with English/keyword fallbacks. Used by Home + Add.

const STROKE = `stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"`;

export const CATEGORY_ICONS = {
  income:   `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><path d="M12 3v14M5 10l7 7 7-7"/></svg>`,
  expense:  `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><path d="M12 21V7M5 14l7-7 7 7"/></svg>`,
  coffee:   `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><path d="M17 8h1a4 4 0 010 8h-1"/><path d="M3 8h14v9a4 4 0 01-4 4H7a4 4 0 01-4-4V8z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/><line x1="14" y1="2" x2="14" y2="4"/></svg>`,
  food:     `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><path d="M18 8h1a4 4 0 010 8h-1v-8z"/><path d="M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/><line x1="14" y1="2" x2="14" y2="4"/></svg>`,
  transport:`<svg viewBox="0 0 24 24" fill="none" ${STROKE}><rect x="1" y="3" width="15" height="13" rx="2"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`,
  shopping: `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 002 1.61h9.72a2 2 0 002-1.61L23 6H6"/></svg>`,
  person:   `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  home:     `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><path d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V10.5z"/></svg>`,
  health:   `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`,
  fun:      `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><rect x="2" y="6" width="20" height="12" rx="2"/><line x1="6" y1="12" x2="10" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/><circle cx="16" cy="11" r="1"/><circle cx="18.5" cy="13.5" r="1"/></svg>`,
  salary:   `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16"/></svg>`,
  gift:     `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 010-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 000-5C13 2 12 7 12 7z"/></svg>`,
  box:      `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`,
};

/** Pick an SVG icon for a category by its Khmer name (with keyword fallbacks). */
export function categoryIconSvg(nameKh: string | null | undefined, type: string): string {
  const n = (nameKh || '').toLowerCase();
  if (n.includes('កាហ្វេ') || n.includes('coffee') || n.includes('ភេសជ្ជៈ')) return CATEGORY_ICONS.coffee;
  if (n.includes('ម្ហូប') || n.includes('food') || n.includes('ញ៉ាំ')) return CATEGORY_ICONS.food;
  if (n.includes('ដឹកជញ្ជូន') || n.includes('ឡាន') || n.includes('transport')) return CATEGORY_ICONS.transport;
  if (n.includes('ទិញ') || n.includes('ហាង') || n.includes('shop') || n.includes('store')) return CATEGORY_ICONS.shopping;
  if (n.includes('ផ្ទះ') || n.includes('ឧបករណ៍') || n.includes('house') || n.includes('home') || n.includes('bill')) return CATEGORY_ICONS.home;
  if (n.includes('សុខភាព') || n.includes('health') || n.includes('ពេទ្យ')) return CATEGORY_ICONS.health;
  if (n.includes('កម្សាន្ត') || n.includes('entertain') || n.includes('game')) return CATEGORY_ICONS.fun;
  if (n.includes('ប្រាក់ខែ') || n.includes('salary')) return CATEGORY_ICONS.salary;
  if (n.includes('អំណោយ') || n.includes('gift')) return CATEGORY_ICONS.gift;
  if (n.includes('លក់') || n.includes('sale')) return CATEGORY_ICONS.shopping;
  if (n.includes('ផ្សេង') || n.includes('other')) return CATEGORY_ICONS.box;
  if (n.includes('ប្រាក់') || n.includes('income') || n.includes('ចំណូល')) return CATEGORY_ICONS.income;
  return type === 'Income' ? CATEGORY_ICONS.income : CATEGORY_ICONS.expense;
}
