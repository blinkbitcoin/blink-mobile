import { isNonScrolling, offsets, presets } from '@app/components/screen/screen.presets';

describe('screen presets', () => {
  it('offers no keyboard offset and one sized for a navigation header', () => {
    expect(offsets).toEqual({ none: 0, navigationHeader: 100 });
  });

  it('fills the screen in the fixed preset, inner content included', () => {
    expect(presets.fixed.outer).toEqual({ flex: 1, height: '100%' });
    expect(presets.fixed.inner).toEqual({
      justifyContent: 'flex-start',
      alignItems: 'stretch',
      height: '100%',
      width: '100%',
    });
  });

  it("leaves the scroll preset's inner content unsized so it can grow", () => {
    expect(presets.scroll.outer).toEqual({ flex: 1, height: '100%' });
    expect(presets.scroll.inner).toEqual({
      justifyContent: 'flex-start',
      alignItems: 'stretch',
    });
  });

  describe('isNonScrolling', () => {
    it('treats a missing preset as non-scrolling', () => {
      expect(isNonScrolling(undefined)).toBe(true);
    });

    it('treats an empty preset name as non-scrolling', () => {
      expect(isNonScrolling('' as unknown as 'fixed')).toBe(true);
    });

    it('treats an unknown preset name as non-scrolling', () => {
      expect(isNonScrolling('bogus' as unknown as 'fixed')).toBe(true);
    });

    it('treats the fixed preset as non-scrolling', () => {
      expect(isNonScrolling('fixed')).toBe(true);
    });

    it('treats the scroll preset as scrolling', () => {
      expect(isNonScrolling('scroll')).toBe(false);
    });
  });
});
