import { BtcMapFixtureMode, isBtcMapFixtureActive, setBtcMapFixtureMode } from './btcmap-fixture';

describe('btcmap-fixture', () => {
  afterEach(() => {
    setBtcMapFixtureMode(BtcMapFixtureMode.Off);
  });

  it('defaults to off and toggles active state', () => {
    expect(isBtcMapFixtureActive()).toBe(false);
    setBtcMapFixtureMode(BtcMapFixtureMode.On);
    expect(isBtcMapFixtureActive()).toBe(true);
  });
});
