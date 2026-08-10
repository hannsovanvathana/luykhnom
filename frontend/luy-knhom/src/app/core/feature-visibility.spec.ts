import {
  OPTIONAL_FEATURE_KEYS,
  parseHiddenFeatures,
  serializeHiddenFeatures,
} from './feature-visibility';

describe('feature visibility preferences', () => {
  it('keeps only known feature keys and removes duplicates', () => {
    expect(parseHiddenFeatures('["goals","unknown","goals","scan"]')).toEqual(['goals', 'scan']);
  });

  it('falls back to showing every feature when stored data is malformed', () => {
    expect(parseHiddenFeatures('{bad json')).toEqual([]);
    expect(parseHiddenFeatures('{"goals":true}')).toEqual([]);
  });

  it('serializes in a stable order', () => {
    expect(serializeHiddenFeatures(['tontine', 'products'])).toBe(
      JSON.stringify(['products', 'tontine']),
    );
    expect(OPTIONAL_FEATURE_KEYS).toHaveLength(8);
  });
});
