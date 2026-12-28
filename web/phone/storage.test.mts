import assert from 'node:assert/strict';
import { beforeEach, it } from 'node:test';
import { fakeStorage } from '../test-page.mts';
import storage, { createAsyncStorage } from './async-storage.ts';
import secure from './secure-key-store.ts';

beforeEach(() => Object.assign(globalThis, { localStorage: fakeStorage() }));

it('AsyncStorage keeps what the app stores, one by one or many at once', async () => {
  assert.equal(createAsyncStorage(), storage);
  await storage.setItem('a', '1');
  await storage.setMany({ b: '2', c: '3' });
  assert.equal(await storage.getItem('a'), '1');
  assert.deepEqual(await storage.getMany(['b', 'none']), { b: '2', none: null });
  await storage.removeItem('a');
  await storage.removeMany(['b']);
  assert.deepEqual(await storage.getAllKeys(), ['c']);
  await storage.clear();
  assert.deepEqual(await storage.getAllKeys(), []);
});

it('the old key store keeps a key until it is removed, apart from AsyncStorage', async () => {
  await secure.set('pin', '1234');
  assert.equal(await secure.get('pin'), '1234');
  assert.equal(await storage.getItem('pin'), null);
  await secure.remove('pin');
  await assert.rejects(secure.get('pin'), { code: '404' });
  assert.equal(secure.setResetOnAppUninstallTo(), true);
});
