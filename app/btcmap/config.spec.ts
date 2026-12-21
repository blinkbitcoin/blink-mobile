import {
  BTCMAP_API_BASE_URL,
  BTCMAP_CDN_CURSOR_BACKDATE_MS,
  BTCMAP_EPOCH,
  BTCMAP_MAX_PAGES,
  BTCMAP_PAGE_SIZE,
  BTCMAP_PLACES_CDN_URL,
  BTCMAP_REQUEST_TIMEOUT_MS,
  BTCMAP_SITE_URL,
  BTCMAP_SNAPSHOT_TIMEOUT_MS,
  BTCMAP_SYNC_INTERVAL_MS,
  BTCMAP_VERIFICATION_VALID_FOR_DAYS,
  OSM_COPYRIGHT_URL,
} from '@app/btcmap/config';

const HOUR_MS = 60 * 60 * 1000;

describe('btcmap config', () => {
  it("points at BTC Map's v4 CDN snapshot and API over https", () => {
    expect(BTCMAP_PLACES_CDN_URL).toBe('https://cdn.static.btcmap.org/api/v4/places.json');
    expect(BTCMAP_API_BASE_URL).toBe('https://api.btcmap.org/v4');
    expect(BTCMAP_SITE_URL).toBe('https://btcmap.org');
  });

  it('credits OpenStreetMap through the copyright page OSM nominates', () => {
    expect(OSM_COPYRIGHT_URL).toBe('https://www.openstreetmap.org/copyright');
  });

  it("pages at the API's cap and gives up long after a full resync would finish", () => {
    expect(BTCMAP_PAGE_SIZE).toBe(5000);
    expect(BTCMAP_MAX_PAGES).toBe(40);
    expect(BTCMAP_PAGE_SIZE * BTCMAP_MAX_PAGES).toBeGreaterThan(30_000);
  });

  it('uses the Unix epoch as the everything cursor', () => {
    expect(BTCMAP_EPOCH).toBe('1970-01-01T00:00:00Z');
    expect(new Date(BTCMAP_EPOCH).getTime()).toBe(0);
  });

  it("rewinds the CDN cursor by more than the CDN's day of caching", () => {
    expect(BTCMAP_CDN_CURSOR_BACKDATE_MS).toBe(48 * HOUR_MS);
    expect(BTCMAP_CDN_CURSOR_BACKDATE_MS).toBeGreaterThan(24 * HOUR_MS);
  });

  it('syncs hourly', () => {
    expect(BTCMAP_SYNC_INTERVAL_MS).toBe(HOUR_MS);
  });

  it('gives the large snapshot a longer timeout than a detail request', () => {
    expect(BTCMAP_SNAPSHOT_TIMEOUT_MS).toBe(60_000);
    expect(BTCMAP_REQUEST_TIMEOUT_MS).toBe(15_000);
    expect(BTCMAP_SNAPSHOT_TIMEOUT_MS).toBeGreaterThan(BTCMAP_REQUEST_TIMEOUT_MS);
  });

  it('treats a survey as current for a year', () => {
    expect(BTCMAP_VERIFICATION_VALID_FOR_DAYS).toBe(365);
  });
});
