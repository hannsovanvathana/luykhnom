import { readableAccentText } from './theme-color';

describe('readableAccentText', () => {
  it('uses dark text on bright green and pink accents', () => {
    expect(readableAccentText('#34C759')).toBe('#000000');
    expect(readableAccentText('#ff2d55')).toBe('#000000');
  });

  it('uses white text on the darker purple accent', () => {
    expect(readableAccentText('#5856d6')).toBe('#FFFFFF');
  });

  it('keeps white as the safe fallback for malformed stored values', () => {
    expect(readableAccentText('invalid')).toBe('#FFFFFF');
  });
});
