import {
  MAP_CONTROL_INSET,
  SEARCH_BAR_HEIGHT,
  searchBarBottom,
} from '@app/components/map-component/map-layout';

describe('map layout', () => {
  it('keeps every map control 20 from the edge it sits against', () => {
    expect(MAP_CONTROL_INSET).toBe(20);
  });

  it('makes the search field and the filter button 44 tall', () => {
    expect(SEARCH_BAR_HEIGHT).toBe(44);
  });

  describe('searchBarBottom', () => {
    it('is the inset plus the gap above the bar plus the bar itself', () => {
      expect(searchBarBottom(0)).toBe(64);
      expect(searchBarBottom(47)).toBe(111);
    });
  });
});
