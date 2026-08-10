export const OPTIONAL_FEATURE_KEYS = [
  'products',
  'goals',
  'budgets',
  'cashflow',
  'khqr',
  'scan',
  'gifts',
  'tontine',
] as const;

export type OptionalFeatureKey = (typeof OPTIONAL_FEATURE_KEYS)[number];

const OPTIONAL_FEATURE_SET = new Set<string>(OPTIONAL_FEATURE_KEYS);

/** Safely restores the device-only feature preference from local storage. */
export function parseHiddenFeatures(raw: string | null): OptionalFeatureKey[] {
  if (!raw) return [];

  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];

    const requested = new Set(
      value.filter(
        (item): item is OptionalFeatureKey =>
          typeof item === 'string' && OPTIONAL_FEATURE_SET.has(item),
      ),
    );
    return OPTIONAL_FEATURE_KEYS.filter((key) => requested.has(key));
  } catch {
    return [];
  }
}

export function serializeHiddenFeatures(features: readonly OptionalFeatureKey[]): string {
  const hidden = new Set(features);
  return JSON.stringify(OPTIONAL_FEATURE_KEYS.filter((key) => hidden.has(key)));
}
