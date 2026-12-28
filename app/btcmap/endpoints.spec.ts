import { BtcMapFixtureMode, setBtcMapFixtureMode } from '@app/config/btcmap-fixture';
import { btcMapEndpoints } from './endpoints';

describe('btcMapEndpoints', () => {
  afterEach(() => {
    setBtcMapFixtureMode(BtcMapFixtureMode.Off);
  });

  it('asks BTC Map itself', () => {
    expect(btcMapEndpoints()).toEqual({
      placesSnapshot: 'https://cdn.static.btcmap.org/api/v4/places.json',
      api: 'https://api.btcmap.org/v4',
    });
  });

  it('asks the stand-in beside the local backend while the test places are switched on', () => {
    setBtcMapFixtureMode(BtcMapFixtureMode.On);

    expect(btcMapEndpoints()).toEqual({
      placesSnapshot: 'http://localhost:8082/btcmap/places.json',
      api: 'http://localhost:8082/btcmap/v4',
    });
  });
});
