import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { btcMap } from './btcmap.mts';

const ask = (path: string) => btcMap(path);
const rows = (path: string) => ask(path)?.body as Record<string, unknown>[];

describe('btcMap', () => {
  it('lists every place for the map: six with names around El Zonte and a knot of twelve', () => {
    const places = rows('/btcmap/places.json');
    assert.equal(ask('/btcmap/places.json')?.status, 200);
    assert.equal(places.length, 18);
    assert.deepEqual(places[0], {
      id: 1001,
      lat: 13.496743,
      lon: -89.439462,
      icon: 'local_cafe',
      boosted_until: '2099-01-01T00:00:00Z',
    });
    assert.deepEqual(places[1], { id: 1002, lat: 13.4975, lon: -89.4385, icon: 'restaurant' });
    const knot = places.slice(6);
    assert.deepEqual(
      knot.map((place) => place.id),
      [1101, 1102, 1103, 1104, 1105, 1106, 1107, 1108, 1109, 1110, 1111, 1112],
    );
    for (const place of knot) {
      assert.ok(Math.abs((place.lat as number) - 13.5032) < 0.0002, `lat of ${place.id}`);
      assert.ok(Math.abs((place.lon as number) + 89.4342) < 0.0002, `lon of ${place.id}`);
      assert.equal(place.icon, 'storefront');
    }
  });

  it('has no changes since any time', () => {
    assert.deepEqual(ask('/btcmap/v4/places'), {
      status: 200,
      body: [],
    });
  });

  it('finds the six named places near anywhere, the knot having no names', () => {
    const found = rows('/btcmap/v4/places/search');
    assert.deepEqual(
      found.map((place) => place.name),
      ['Café Lolita', 'Pupusería El Sol', 'Hotel Playa', 'Old Roast', 'New Brew', 'Night Owl'],
    );
    assert.deepEqual(found[3], {
      id: 1004,
      lat: 13.4962,
      lon: -89.4391,
      icon: 'local_cafe',
      name: 'Old Roast',
      address: 'North Road, El Zonte',
    });
  });

  it('gives a place in full, as BTC Map words it', () => {
    assert.deepEqual(ask('/btcmap/v4/places/1001')?.body, {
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
      verified_at: '2026-03-03T12:00:00Z',
      description: 'Specialty coffee and Bitcoin in El Zonte.',
      'osm:payment:uri': 'https://pay.blink.sv/lolita',
      osm_id: 'node:1001',
    });
    assert.deepEqual(ask('/btcmap/v4/places/1005')?.body, {
      id: 1005,
      lat: 13.4971,
      lon: -89.4398,
      icon: 'local_cafe',
      name: 'New Brew',
      address: 'South Road, El Zonte',
      osm_id: 'node:1005',
    });
  });

  it('knows no other place, and plays nothing outside BTC Map', () => {
    assert.deepEqual(ask('/btcmap/v4/places/7'), { status: 404, body: { error: 'no place 7' } });
    assert.equal(ask('/btcmap/v4/places/1101')?.status, 404);
    assert.equal(ask('/graphql'), null);
    assert.equal(ask('/btcmap/v4/elements'), null);
  });
});
