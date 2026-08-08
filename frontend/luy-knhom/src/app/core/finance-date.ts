const CAMBODIA_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Calendar keys used by the API, based on Cambodia time while timestamps remain UTC. */
export function financeMonthKey(date = new Date()): string {
  const local = new Date(date.getTime() + CAMBODIA_OFFSET_MS);
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function financeDateKey(date: Date): string {
  const local = new Date(date.getTime() + CAMBODIA_OFFSET_MS);
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, '0')}-${String(local.getUTCDate()).padStart(2, '0')}`;
}
