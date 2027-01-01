/*
 * BTC Map, played: the places a map story knows, answered as BTC Map's own servers word
 * them (api.btcmap.org v4), so the app reads them with the code it reads the real ones with.
 * A debug build asks here in place of BTC Map when its developer switch says so
 * (app/btcmap/endpoints.ts): the path /btcmap on the local backend's address, which the
 * story proxy answers for an app on an emulator and the virtual phone for a Jest story.
 *
 * Six places with names around El Zonte, El Salvador, and a knot of twelve pins without,
 * about 900 m north-east of them: close enough together to stay one cluster of twelve until
 * the map stops clustering, and far enough from the six never to merge with them at the
 * zoom the map opens on.
 */
type Place = Readonly<Record<string, string | number>>;

/**
 * When the places the app calls verified were surveyed: 30 days ago. The app calls a place
 * verified for one year, so a date written here would turn a story red on its anniversary.
 */
const SURVEYED_LATELY = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

const NAMED: readonly Place[] = [
  {
    id: 1001,
    lat: 13.496743,
    lon: -89.439462,
    icon: 'local_cafe',
    boosted_until: '2099-01-01T00:00:00Z',
    name: 'Café Lolita',
    address: 'Main Street, El Zonte',
    phone: '+503 2222-3333',
    website: 'https://cafelolita.sv',
    email: 'hola@cafelolita.sv',
    twitter: 'cafelolita',
    facebook: 'cafelolita',
    instagram: 'cafelolita',
    opening_hours: '24/7',
    verified_at: SURVEYED_LATELY,
    description: 'Specialty coffee and Bitcoin in El Zonte.',
    'osm:payment:uri': 'https://pay.blink.sv/lolita',
    osm_id: 'node:1001',
  },
  {
    id: 1002,
    lat: 13.4975,
    lon: -89.4385,
    icon: 'restaurant',
    name: 'Pupusería El Sol',
    address: 'Playa El Zonte',
    opening_hours: 'Mo-Su 10:00-21:00',
    verified_at: SURVEYED_LATELY,
    osm_id: 'node:1002',
  },
  {
    id: 1003,
    lat: 13.4959,
    lon: -89.4402,
    icon: 'hotel',
    name: 'Hotel Playa',
    address: 'El Zonte Beachfront',
    verified_at: SURVEYED_LATELY,
    osm_id: 'node:1003',
  },
  {
    id: 1004,
    lat: 13.4962,
    lon: -89.4391,
    icon: 'local_cafe',
    name: 'Old Roast',
    address: 'North Road, El Zonte',
    verified_at: '2024-01-01T00:00:00Z',
    osm_id: 'node:1004',
  },
  {
    id: 1005,
    lat: 13.4971,
    lon: -89.4398,
    icon: 'local_cafe',
    name: 'New Brew',
    address: 'South Road, El Zonte',
    osm_id: 'node:1005',
  },
  {
    id: 1006,
    lat: 13.4965,
    lon: -89.4388,
    icon: 'local_cafe',
    name: 'Night Owl',
    address: 'West Road, El Zonte',
    opening_hours: 'Mo-Su off',
    verified_at: SURVEYED_LATELY,
    osm_id: 'node:1006',
  },
];

const KNOT: readonly Place[] = Array.from({ length: 12 }, (_, index) => ({
  id: 1101 + index,
  lat: 13.5032 + (index % 4) * 0.00004,
  lon: -89.4342 + Math.floor(index / 4) * 0.00004,
  icon: 'storefront',
}));

/** The fields of a place a list carries; the rest come with the place asked for alone. */
const only = (place: Place, fields: readonly string[]): Place =>
  Object.fromEntries(Object.entries(place).filter(([field]) => fields.includes(field)));

const PIN = ['id', 'lat', 'lon', 'icon', 'boosted_until'];
const FOUND = ['id', 'lat', 'lon', 'icon', 'name', 'address'];
const ROOT = '/btcmap';

/** What BTC Map answers a request with, or null for a path that is not BTC Map's. */
export const btcMap = (path: string): { status: number; body: unknown } | null => {
  if (path === `${ROOT}/places.json`)
    return { status: 200, body: [...NAMED, ...KNOT].map((place) => only(place, PIN)) };
  // Nothing here ever changes, so there is never news since the list above.
  if (path === `${ROOT}/v4/places`) return { status: 200, body: [] };
  // The real search answers with what lies in the circle asked for; a story's map is where
  // these six are, so they are what it finds.
  if (path === `${ROOT}/v4/places/search`)
    return { status: 200, body: NAMED.map((place) => only(place, FOUND)) };
  const id = /^\/btcmap\/v4\/places\/(\d+)$/.exec(path)?.[1];
  if (id === undefined) return null;
  const place = NAMED.find((named) => String(named.id) === id);
  return place ? { status: 200, body: place } : { status: 404, body: { error: `no place ${id}` } };
};
