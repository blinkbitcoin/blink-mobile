import {
  isSanctionedRegionActive,
  SanctionedRegionMode,
  setSanctionedRegionMode,
} from './sanctioned-region-override';

describe('sanctioned-region-override', () => {
  afterEach(() => {
    setSanctionedRegionMode(SanctionedRegionMode.Off);
  });

  it('defaults to off and toggles active state', () => {
    expect(isSanctionedRegionActive()).toBe(false);
    setSanctionedRegionMode(SanctionedRegionMode.On);
    expect(isSanctionedRegionActive()).toBe(true);
  });
});
