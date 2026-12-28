import { resolveBlinkInstanceOrDefault } from '@app/config/blink-instances';
import { isBtcMapFixtureActive } from '@app/config/btcmap-fixture';

import { BTCMAP_API_BASE_URL, BTCMAP_PLACES_CDN_URL } from './config';

/**
 * Where BTC Map is asked: the snapshot of every place, and the API for the rest.
 *
 * With the developer switch for the map's test places on (a debug build only), it is a
 * stand-in beside the local backend, at `/btcmap` on its address. A test run plays BTC Map
 * there (user-stories/adapter/network/btcmap.mts), so the map shows places a story knows,
 * read by the same code as the real ones. The app holds none of those places itself.
 */
export const btcMapEndpoints = (): { placesSnapshot: string; api: string } => {
  if (!isBtcMapFixtureActive()) {
    return { placesSnapshot: BTCMAP_PLACES_CDN_URL, api: BTCMAP_API_BASE_URL };
  }
  const { origin } = new URL(resolveBlinkInstanceOrDefault({ id: 'Local' }).graphqlUri);
  return { placesSnapshot: `${origin}/btcmap/places.json`, api: `${origin}/btcmap/v4` };
};
