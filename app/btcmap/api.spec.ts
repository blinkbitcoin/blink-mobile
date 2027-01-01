import {
  fetchPlaceDetails,
  fetchPlaceNamesNear,
  fetchPlacesDelta,
  fetchPlacesNear,
  fetchPlacesSnapshot,
} from '@app/btcmap/api';
import { BTCMAP_MAX_PAGES, BTCMAP_PAGE_SIZE } from '@app/btcmap/config';
import { BtcMapFixtureMode, setBtcMapFixtureMode } from '@app/config/btcmap-fixture';
import axios from 'axios';

jest.mock('axios');

const mockedGet = axios.get as jest.MockedFunction<typeof axios.get>;

const wirePlace = (id: number, updatedAt: string, overrides = {}) => ({
  id,
  // Keep synthetic coordinates valid even in the page-ceiling test, whose IDs
  // run into the hundreds of thousands.
  lat: -80 + (id % 160_000) / 1000,
  lon: -170 + (id % 340_000) / 1000,
  icon: 'storefront',
  // eslint-disable-next-line camelcase
  updated_at: updatedAt,
  ...overrides,
});

const page = (places: unknown[]) => ({ data: places, headers: {} });

const paramsOf = (call: number) =>
  (mockedGet.mock.calls[call][1] as { params: Record<string, unknown> }).params;

beforeEach(() => {
  jest.clearAllMocks();
});

describe('fetchPlacesSnapshot', () => {
  it('drops rows the map cannot draw', async () => {
    mockedGet.mockResolvedValue({
      data: [
        { id: 1, lat: 10, lon: 20, icon: 'hotel' },
        { id: 2, lon: 20, icon: 'hotel' },
        // eslint-disable-next-line camelcase
        { id: 3, lat: 10, lon: 20, icon: 'hotel', deleted_at: '2026-01-01T00:00:00Z' },
      ],
      headers: { 'last-modified': 'Thu, 13 Aug 2026 22:02:26 GMT' },
    });

    const { places } = await fetchPlacesSnapshot();

    expect(places).toEqual([
      { id: 1, latitude: 10, longitude: 20, icon: 'hotel', boostedUntil: undefined },
    ]);
  });

  it('drops malformed rows before they can reach the cache', async () => {
    mockedGet.mockResolvedValue({
      data: [
        { id: 1, lat: 10, lon: 20, icon: 'hotel' },
        { lat: 10, lon: 20, icon: 'hotel' },
        { id: '2', lat: 10, lon: 20, icon: 'hotel' },
        { id: 3, lat: 10, lon: 20, icon: 42 },
        { id: 4, lat: Number.NaN, lon: 20, icon: 'hotel' },
        { id: 5, lat: 10, lon: Number.POSITIVE_INFINITY, icon: 'hotel' },
        { id: 6, lat: 91, lon: 20, icon: 'hotel' },
        { id: 7, lat: 10, lon: -181, icon: 'hotel' },
      ],
      headers: {},
    });

    expect((await fetchPlacesSnapshot()).places).toEqual([
      { id: 1, latitude: 10, longitude: 20, icon: 'hotel', boostedUntil: undefined },
    ]);
  });

  it('rejects a snapshot whose top-level shape is not an array', async () => {
    mockedGet.mockResolvedValue({ data: { id: 1 }, headers: {} });

    await expect(fetchPlacesSnapshot()).rejects.toThrow('non-array place list');
  });

  it('rewinds the CDN stamp, which runs ahead of the newest row it contains', async () => {
    mockedGet.mockResolvedValue({
      data: [],
      headers: { 'last-modified': 'Thu, 13 Aug 2026 22:02:26 GMT' },
    });

    const { syncedUpTo } = await fetchPlacesSnapshot();

    expect(new Date(syncedUpTo).getTime()).toBeLessThan(new Date('2026-08-13T22:02:26Z').getTime());
  });

  it('falls back to a full walk when the CDN sends no usable stamp', async () => {
    mockedGet.mockResolvedValue({ data: [], headers: {} });

    const { syncedUpTo } = await fetchPlacesSnapshot();

    expect(new Date(syncedUpTo).getTime()).toBe(0);
  });
});

describe('fetchPlacesDelta', () => {
  it('splits changes into what to draw and what to forget', async () => {
    mockedGet.mockResolvedValue(
      page([
        wirePlace(1, '2026-08-01T00:00:00.000Z'),
        // eslint-disable-next-line camelcase
        wirePlace(2, '2026-08-02T00:00:00.000Z', { deleted_at: '2026-08-02T00:00:00Z' }),
      ]),
    );

    const delta = await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(delta.upserted.map((place) => place.id)).toEqual([1]);
    expect(delta.removedIds).toEqual([2]);
  });

  it('does not cache malformed delta rows or invent removal IDs for them', async () => {
    mockedGet.mockResolvedValue(
      page([
        wirePlace(1, '2026-08-01T00:00:00.000Z'),
        // eslint-disable-next-line camelcase
        { lat: 10, lon: 20, icon: 'hotel', updated_at: '2026-08-01T00:00:00.001Z' },
        wirePlace(2, '2026-08-01T00:00:00.002Z', { icon: 42 }),
        wirePlace(3, '2026-08-01T00:00:00.003Z', { lat: 91 }),
      ]),
    );

    const delta = await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(delta.upserted.map((place) => place.id)).toEqual([1]);
    expect(delta.removedIds).toEqual([]);
  });

  it('rejects a delta page whose top-level shape is not an array', async () => {
    mockedGet.mockResolvedValue({ data: { id: 1 }, headers: {} });

    await expect(fetchPlacesDelta('2026-07-01T00:00:00.000Z')).rejects.toThrow(
      'non-array place list',
    );
  });

  it('keeps only the latest copy of a place that changed twice', async () => {
    mockedGet
      .mockResolvedValueOnce(
        page(
          Array.from({ length: BTCMAP_PAGE_SIZE }, (_, index) =>
            wirePlace(index + 1, `2026-08-01T00:00:00.${String(index).padStart(3, '0')}Z`),
          ),
        ),
      )
      .mockResolvedValueOnce(
        page([
          wirePlace(1, '2026-08-03T00:00:00.000Z', {
            // eslint-disable-next-line camelcase
            deleted_at: '2026-08-03T00:00:00Z',
          }),
        ]),
      );

    const delta = await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(delta.removedIds).toEqual([1]);
    expect(delta.upserted.some((place) => place.id === 1)).toBe(false);
  });

  it('rewinds the paging cursor so rows sharing a timestamp are not stepped over', async () => {
    mockedGet
      .mockResolvedValueOnce(
        page(
          Array.from({ length: BTCMAP_PAGE_SIZE }, (_, index) =>
            wirePlace(index + 1, '2026-08-01T00:00:00.500Z'),
          ).map((place, index) =>
            index === BTCMAP_PAGE_SIZE - 1
              ? // eslint-disable-next-line camelcase
                { ...place, updated_at: '2026-08-02T00:00:00.500Z' }
              : place,
          ),
        ),
      )
      .mockResolvedValueOnce(page([]));

    await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(paramsOf(1).updated_since).toBe('2026-08-02T00:00:00.499Z');
  });

  it('asks for a reseed rather than stranding a timestamp group bigger than a page', async () => {
    // Every rewound request returns the same first PAGE_SIZE rows, and there is
    // no id cursor to reach the rest — so the only lossless move is to start
    // over from the CDN snapshot.
    mockedGet.mockResolvedValue(
      page(
        Array.from({ length: BTCMAP_PAGE_SIZE }, (_, index) =>
          wirePlace(index + 1, '2026-08-01T00:00:00.000Z'),
        ),
      ),
    );

    const delta = await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(delta.needsReseed).toBe(true);
    // No cursor is advanced past a group we could not finish reading.
    expect(delta.syncedUpTo).toBe('2026-07-01T00:00:00.000Z');
    expect(delta.upserted).toEqual([]);
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });

  it('pages normally when a full page merely ends inside a tie group', async () => {
    const rows = Array.from({ length: BTCMAP_PAGE_SIZE }, (_, index) =>
      wirePlace(index + 1, `2026-08-01T00:00:00.${String(index % 900).padStart(3, '0')}Z`),
    );
    mockedGet.mockResolvedValueOnce(page(rows)).mockResolvedValueOnce(page([]));

    const delta = await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(delta.needsReseed).toBe(false);
    expect(delta.upserted).toHaveLength(BTCMAP_PAGE_SIZE);
  });

  it('never hands back a cursor earlier than the one it was given', async () => {
    mockedGet.mockResolvedValue(page([wirePlace(1, '2026-08-01T00:00:00.000Z')]));

    const delta = await fetchPlacesDelta('2026-08-01T00:00:00.000Z');

    expect(new Date(delta.syncedUpTo).getTime()).toBeGreaterThanOrEqual(
      new Date('2026-08-01T00:00:00.000Z').getTime(),
    );
  });

  it('asks for tombstones, which is also what makes the API return them', async () => {
    mockedGet.mockResolvedValue(page([]));

    await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(String(paramsOf(0).fields)).toContain('deleted_at');
  });

  it('stops at the page ceiling with a cursor the next sync can carry on from', async () => {
    // A backlog that never runs out — a full resync is 6 pages, so reaching 40
    // means either the dataset grew many times over or the cursor is not
    // advancing. Either way the walk stops, and what it stops with has to be
    // resumable: everything collected so far, and a cursor past it. Dropping
    // the cursor here would replay the same 40 pages on every launch forever.
    // Distinct timestamps within each page, so this is an endless backlog
    // rather than the timestamp-tie case that asks for a reseed instead.
    const start = Date.UTC(2026, 6, 1);
    let tick = 0;
    mockedGet.mockImplementation(async () =>
      page(
        Array.from({ length: BTCMAP_PAGE_SIZE }, () => {
          tick += 1;
          return wirePlace(tick, new Date(start + tick * 1000).toISOString());
        }),
      ),
    );

    const delta = await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(mockedGet).toHaveBeenCalledTimes(BTCMAP_MAX_PAGES);
    expect(delta.needsReseed).toBe(false);
    expect(delta.upserted.length).toBeGreaterThan(0);
    expect(new Date(delta.syncedUpTo).getTime()).toBeGreaterThan(
      new Date('2026-07-01T00:00:00.000Z').getTime(),
    );
  });
});

describe('fetchPlaceDetails', () => {
  it('reads contact fallbacks out of the raw OSM tags', async () => {
    mockedGet.mockResolvedValue({
      data: {
        id: 7,
        name: 'Cafe',
        'osm:contact:phone': '+1 555 0100',
      },
      headers: {},
    });

    const details = await fetchPlaceDetails(7);

    expect(details.phone).toBe('+1 555 0100');
  });

  it('no longer asks for the accepted-payment-method tags', async () => {
    // Nothing renders them, so they are not worth the response size.
    mockedGet.mockResolvedValue({ data: { id: 7 }, headers: {} });

    await fetchPlaceDetails(7);

    const fields = String(paramsOf(0).fields);
    expect(fields).not.toContain('osm:payment:lightning');
    expect(fields).not.toContain('osm:payment:onchain');
    // The payment URI is a different thing and is still needed.
    expect(fields).toContain('osm:payment:uri');
  });

  it('prefers the promoted field over its raw OSM twin', async () => {
    mockedGet.mockResolvedValue({
      data: { id: 7, phone: '+1 555 0199', 'osm:contact:phone': '+1 555 0100' },
      headers: {},
    });

    expect((await fetchPlaceDetails(7)).phone).toBe('+1 555 0199');
  });

  it('refuses a payment URI whose scheme is not one we are willing to hand off to', async () => {
    mockedGet.mockResolvedValue({
      // eslint-disable-next-line no-script-url -- the hostile input under test
      data: { id: 7, 'osm:payment:uri': 'javascript:alert(1)' },
      headers: {},
    });

    expect((await fetchPlaceDetails(7)).paymentUrl).toBeUndefined();
  });

  it('accepts the payment schemes a wallet can act on', async () => {
    mockedGet.mockResolvedValue({
      data: { id: 7, 'osm:payment:uri': ' lightning:lnurl1abc ' },
      headers: {},
    });

    expect((await fetchPlaceDetails(7)).paymentUrl).toBe('lightning:lnurl1abc');
  });

  it('builds the hosted wallet links BTC Map stores as bare usernames', async () => {
    mockedGet.mockResolvedValue({
      data: { id: 7, 'osm:payment:pouch': 'alice' },
      headers: {},
    });

    expect((await fetchPlaceDetails(7)).paymentUrl).toBe('https://app.pouch.ph/alice');
  });
});

describe('fetchPlacesNear', () => {
  it('asks the search endpoint about the circle it was given', async () => {
    mockedGet.mockResolvedValue({ data: [], headers: {} });

    await fetchPlacesNear({ latitude: 51.5, longitude: -0.12 }, 25);

    expect(mockedGet.mock.calls[0][0]).toContain('/places/search');
    // eslint-disable-next-line camelcase
    expect(paramsOf(0)).toEqual({ lat: 51.5, lon: -0.12, radius_km: 25 });
  });

  it('returns places the map can draw and the list can name', async () => {
    mockedGet.mockResolvedValue({
      data: [
        {
          id: 1,
          lat: 10,
          lon: 20,
          icon: 'local_cafe',
          name: 'Satoshi Coffee',
          address: '1 Bishopsgate, London',
        },
      ],
      headers: {},
    });

    expect(await fetchPlacesNear({ latitude: 10, longitude: 20 }, 5)).toEqual([
      {
        id: 1,
        latitude: 10,
        longitude: 20,
        icon: 'local_cafe',
        boostedUntil: undefined,
        name: 'Satoshi Coffee',
        address: '1 Bishopsgate, London',
      },
    ]);
  });

  it('leaves the address off rather than carrying a blank one', async () => {
    // It is what a result row falls back to when there is no distance to show,
    // and an empty string would render as a blank second line.
    mockedGet.mockResolvedValue({
      data: [
        { id: 1, lat: 10, lon: 20, icon: 'hotel', name: 'Hotel', address: '   ' },
        { id: 2, lat: 10, lon: 20, icon: 'hotel', name: 'Hostel' },
      ],
      headers: {},
    });

    const places = await fetchPlacesNear({ latitude: 10, longitude: 20 }, 5);

    expect(places.map((place) => place.address)).toEqual([undefined, undefined]);
  });

  it('drops rows a result could not be built from', async () => {
    // A row with no name matches nothing typed and has nothing to show; one with
    // no coordinates cannot be flown to.
    mockedGet.mockResolvedValue({
      data: [
        { id: 1, lat: 10, lon: 20, icon: 'hotel', name: 'Hotel' },
        { id: 2, lat: 10, lon: 20, icon: 'hotel' },
        { id: 3, lat: 10, lon: 20, icon: 'hotel', name: '   ' },
        { id: 4, lon: 20, icon: 'hotel', name: 'Nowhere' },
      ],
      headers: {},
    });

    const places = await fetchPlacesNear({ latitude: 10, longitude: 20 }, 5);

    expect(places.map((place) => place.id)).toEqual([1]);
  });
});

describe('fetchPlaceNamesNear', () => {
  it('reduces the same response to the labels drawn under the pins', async () => {
    mockedGet.mockResolvedValue({
      data: [
        { id: 1, lat: 10, lon: 20, icon: 'hotel', name: 'Hotel' },
        { id: 2, lat: 10, lon: 20, icon: 'hotel' },
      ],
      headers: {},
    });

    const names = await fetchPlaceNamesNear({ latitude: 10, longitude: 20 }, 1);

    expect(names.get(1)).toBe('Hotel');
    expect(names.has(2)).toBe(false);
  });
});

describe('place row validation', () => {
  it('drops rows that are not plain objects', async () => {
    mockedGet.mockResolvedValue({
      data: [null, 7, 'place', [1, 10, 20], { id: 1, lat: 10, lon: 20, icon: 'hotel' }],
      headers: {},
    });

    expect((await fetchPlacesSnapshot()).places.map((place) => place.id)).toEqual([1]);
  });

  it('drops ids that are not positive safe integers', async () => {
    mockedGet.mockResolvedValue({
      data: [
        { id: 0, lat: 10, lon: 20, icon: 'hotel' },
        { id: -3, lat: 10, lon: 20, icon: 'hotel' },
        { id: 1.5, lat: 10, lon: 20, icon: 'hotel' },
        { id: Number.MAX_SAFE_INTEGER + 2, lat: 10, lon: 20, icon: 'hotel' },
        { id: 9, lat: 10, lon: 20, icon: 'hotel' },
      ],
      headers: {},
    });

    expect((await fetchPlacesSnapshot()).places.map((place) => place.id)).toEqual([9]);
  });

  it('drops rows whose timestamps are the wrong type', async () => {
    mockedGet.mockResolvedValue({
      data: [
        // eslint-disable-next-line camelcase
        { id: 1, lat: 10, lon: 20, icon: 'hotel', boosted_until: 5 },
        // eslint-disable-next-line camelcase
        { id: 2, lat: 10, lon: 20, icon: 'hotel', updated_at: 5 },
        // eslint-disable-next-line camelcase
        { id: 3, lat: 10, lon: 20, icon: 'hotel', deleted_at: 5 },
        // eslint-disable-next-line camelcase
        { id: 4, lat: 10, lon: 20, icon: 'hotel', deleted_at: null },
        {
          id: 5,
          lat: 10,
          lon: 20,
          icon: 'hotel',
          // eslint-disable-next-line camelcase
          boosted_until: '2026-12-31T00:00:00Z',
        },
      ],
      headers: {},
    });

    expect((await fetchPlacesSnapshot()).places).toEqual([
      { id: 4, latitude: 10, longitude: 20, icon: 'hotel', boostedUntil: undefined },
      {
        id: 5,
        latitude: 10,
        longitude: 20,
        icon: 'hotel',
        boostedUntil: '2026-12-31T00:00:00Z',
      },
    ]);
  });

  it('treats an unparseable Last-Modified as no stamp at all', async () => {
    mockedGet.mockResolvedValue({
      data: [],
      headers: { 'last-modified': 'yesterday-ish' },
    });

    expect((await fetchPlacesSnapshot()).syncedUpTo).toBe('1970-01-01T00:00:00Z');
  });

  it('backdates the CDN stamp by exactly two days', async () => {
    mockedGet.mockResolvedValue({
      data: [],
      headers: { 'last-modified': 'Thu, 13 Aug 2026 22:02:26 GMT' },
    });

    expect((await fetchPlacesSnapshot()).syncedUpTo).toBe('2026-08-11T22:02:26.000Z');
  });

  it('reads the snapshot from the CDN with the long timeout', async () => {
    mockedGet.mockResolvedValue({ data: [], headers: {} });

    await fetchPlacesSnapshot();

    expect(mockedGet).toHaveBeenCalledWith('https://cdn.static.btcmap.org/api/v4/places.json', {
      timeout: 60_000,
    });
  });
});

describe('fetchPlacesDelta edge cases', () => {
  it('forgets a place whose row comes back without an icon', async () => {
    mockedGet.mockResolvedValue(
      // eslint-disable-next-line camelcase
      page([{ id: 4, lat: 10, lon: 20, updated_at: '2026-08-01T00:00:00.000Z' }]),
    );

    const delta = await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(delta.upserted).toEqual([]);
    expect(delta.removedIds).toEqual([4]);
  });

  it('forgets a place whose row comes back without coordinates', async () => {
    mockedGet.mockResolvedValue(
      // eslint-disable-next-line camelcase
      page([{ id: 5, icon: 'hotel', updated_at: '2026-08-01T00:00:00.000Z' }]),
    );

    expect((await fetchPlacesDelta('2026-07-01T00:00:00.000Z')).removedIds).toEqual([5]);
  });

  it('keeps the given cursor when no row carries a timestamp', async () => {
    mockedGet.mockResolvedValue(page([{ id: 1, lat: 10, lon: 20, icon: 'hotel' }]));

    const delta = await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(delta.syncedUpTo).toBe('2026-07-01T00:00:00.000Z');
    expect(delta.upserted.map((place) => place.id)).toEqual([1]);
  });

  it('stops after one full page whose last row has no timestamp to advance on', async () => {
    const rows: unknown[] = Array.from({ length: BTCMAP_PAGE_SIZE }, (_, index) =>
      wirePlace(index + 1, `2026-08-01T00:00:00.${String(index % 900).padStart(3, '0')}Z`),
    );
    rows[rows.length - 1] = { id: BTCMAP_PAGE_SIZE, lat: 10, lon: 20, icon: 'hotel' };
    mockedGet.mockResolvedValue(page(rows));

    const delta = await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(delta.upserted).toHaveLength(BTCMAP_PAGE_SIZE);
    expect(delta.syncedUpTo).toBe('2026-07-01T00:00:00.000Z');
  });

  it('does not ask for a reseed when the first row of a full page is malformed', async () => {
    const rows: unknown[] = Array.from({ length: BTCMAP_PAGE_SIZE }, (_, index) =>
      wirePlace(index + 1, '2026-08-01T00:00:00.000Z'),
    );
    rows[0] = 'garbage';
    mockedGet.mockResolvedValueOnce(page(rows)).mockResolvedValueOnce(page([]));

    const delta = await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(delta.needsReseed).toBe(false);
    expect(delta.upserted).toHaveLength(BTCMAP_PAGE_SIZE - 1);
    expect(paramsOf(1).updated_since).toBe('2026-07-31T23:59:59.999Z');
  });

  it("does not ask for a reseed when a full page's first row has no timestamp", async () => {
    const rows: unknown[] = Array.from({ length: BTCMAP_PAGE_SIZE }, (_, index) =>
      wirePlace(index + 1, '2026-08-01T00:00:00.000Z'),
    );
    rows[0] = { id: 1, lat: 10, lon: 20, icon: 'hotel' };
    rows[rows.length - 1] = 'garbage';
    mockedGet.mockResolvedValue(page(rows));

    const delta = await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(delta.needsReseed).toBe(false);
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });

  it('asks the places endpoint for one capped page at a time', async () => {
    mockedGet.mockResolvedValue(page([]));

    await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(mockedGet).toHaveBeenCalledWith('https://api.btcmap.org/v4/places', {
      params: {
        // eslint-disable-next-line camelcase
        updated_since: '2026-07-01T00:00:00.000Z',
        limit: BTCMAP_PAGE_SIZE,
        fields: 'id,lat,lon,icon,boosted_until,updated_at,deleted_at',
      },
      timeout: 15_000,
    });
  });

  it('hands back the newest timestamp seen, less a millisecond', async () => {
    mockedGet.mockResolvedValue(page([wirePlace(1, '2026-08-01T00:00:00.000Z')]));

    const delta = await fetchPlacesDelta('2026-07-01T00:00:00.000Z');

    expect(delta).toEqual({
      upserted: [expect.objectContaining({ id: 1, icon: 'storefront' })],
      removedIds: [],
      syncedUpTo: '2026-07-31T23:59:59.999Z',
      needsReseed: false,
    });
  });
});

describe('toPlaceDetails via fetchPlaceDetails', () => {
  it('maps every promoted field across', async () => {
    mockedGet.mockResolvedValue({
      /* eslint-disable camelcase */
      data: {
        id: 7,
        name: 'Cafe',
        address: '1 Main St',
        phone: '+1',
        website: 'https://cafe.example',
        email: 'hi@cafe.example',
        twitter: '@cafe',
        facebook: 'cafe.fb',
        instagram: 'cafe.ig',
        opening_hours: 'Mo-Fr 09:00-17:00',
        verified_at: '2026-01-01',
        description: 'Coffee',
        boosted_until: '2026-12-31T00:00:00Z',
        required_app_url: 'https://app.example',
        osm_id: 'node:1',
      },
      /* eslint-enable camelcase */
      headers: {},
    });

    expect(await fetchPlaceDetails(7)).toEqual({
      id: 7,
      name: 'Cafe',
      address: '1 Main St',
      phone: '+1',
      website: 'https://cafe.example',
      email: 'hi@cafe.example',
      twitter: '@cafe',
      facebook: 'cafe.fb',
      instagram: 'cafe.ig',
      openingHours: 'Mo-Fr 09:00-17:00',
      verifiedAt: '2026-01-01',
      description: 'Coffee',
      boostedUntil: '2026-12-31T00:00:00Z',
      requiredAppUrl: 'https://app.example',
      osmId: 'node:1',
      paymentUrl: undefined,
    });
    expect(mockedGet.mock.calls[0][0]).toBe('https://api.btcmap.org/v4/places/7');
  });

  it('reads every contact fallback out of the raw OSM tags', async () => {
    mockedGet.mockResolvedValue({
      data: {
        id: 7,
        'osm:contact:website': 'https://w.example',
        'osm:contact:email': 'e@example',
        'osm:contact:twitter': 'tw',
        'osm:contact:facebook': 'fb',
        'osm:contact:instagram': 'ig',
      },
      headers: {},
    });

    expect(await fetchPlaceDetails(7)).toEqual(
      expect.objectContaining({
        website: 'https://w.example',
        email: 'e@example',
        twitter: 'tw',
        facebook: 'fb',
        instagram: 'ig',
      }),
    );
  });

  it('ignores an OSM tag that is not a string', async () => {
    mockedGet.mockResolvedValue({
      data: { id: 7, 'osm:contact:phone': 5551234 },
      headers: {},
    });

    expect((await fetchPlaceDetails(7)).phone).toBeUndefined();
  });

  it('builds a coinos link from a bare username, escaping it', async () => {
    mockedGet.mockResolvedValue({
      data: { id: 7, 'osm:payment:coinos': 'bob smith' },
      headers: {},
    });

    expect((await fetchPlaceDetails(7)).paymentUrl).toBe('https://coinos.io/bob%20smith');
  });

  it('prefers the explicit payment URI over hosted wallet usernames', async () => {
    mockedGet.mockResolvedValue({
      data: {
        id: 7,
        'osm:payment:uri': 'lightning:lnurl1abc',
        'osm:payment:pouch': 'alice',
        'osm:payment:coinos': 'bob',
      },
      headers: {},
    });

    expect((await fetchPlaceDetails(7)).paymentUrl).toBe('lightning:lnurl1abc');
  });

  it('falls through a blank payment URI to the pouch username', async () => {
    mockedGet.mockResolvedValue({
      data: { id: 7, 'osm:payment:uri': '   ', 'osm:payment:pouch': 'a/b' },
      headers: {},
    });

    expect((await fetchPlaceDetails(7)).paymentUrl).toBe('https://app.pouch.ph/a%2Fb');
  });
});

describe('with the test places switched on', () => {
  afterEach(() => {
    setBtcMapFixtureMode(BtcMapFixtureMode.Off);
  });

  it('asks the stand-in beside the local backend for everything, and reads it as BTC Map', async () => {
    setBtcMapFixtureMode(BtcMapFixtureMode.On);
    mockedGet.mockResolvedValue({
      data: [{ id: 1001, lat: 13.5, lon: -89.4, icon: 'local_cafe', name: 'Café Lolita' }],
      headers: {},
    });

    const { places } = await fetchPlacesSnapshot();
    await fetchPlacesDelta('2026-01-01T00:00:00Z');
    const near = await fetchPlacesNear({ latitude: 13.5, longitude: -89.4 }, 5);
    mockedGet.mockResolvedValue({ data: { id: 1001, name: 'Café Lolita' }, headers: {} });
    const details = await fetchPlaceDetails(1001);

    expect(mockedGet.mock.calls.map(([url]) => url)).toEqual([
      'http://localhost:8082/btcmap/places.json',
      'http://localhost:8082/btcmap/v4/places',
      'http://localhost:8082/btcmap/v4/places/search',
      'http://localhost:8082/btcmap/v4/places/1001',
    ]);
    expect(places).toEqual([
      { id: 1001, latitude: 13.5, longitude: -89.4, icon: 'local_cafe', boostedUntil: undefined },
    ]);
    expect(near).toEqual([
      {
        id: 1001,
        latitude: 13.5,
        longitude: -89.4,
        icon: 'local_cafe',
        boostedUntil: undefined,
        name: 'Café Lolita',
      },
    ]);
    expect(details.name).toBe('Café Lolita');
  });
});
