import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { fakeStorage } from '../test-page.mts';
import * as keychain from './keychain.ts';

beforeEach(() => Object.assign(globalThis, { localStorage: fakeStorage() }));

describe('the keychain', () => {
  it('keeps a login by its service, named either way, and forgets it', async () => {
    assert.equal(await keychain.getGenericPassword(), false);
    await keychain.setGenericPassword('u', 'p');
    await keychain.setGenericPassword('v', 'q', { service: 'wallet' });
    assert.deepEqual(await keychain.getGenericPassword('wallet'), {
      service: 'wallet',
      storage: 'keychain',
      username: 'v',
      password: 'q',
    });
    assert.equal(await keychain.hasGenericPassword({ service: 'wallet' }), true);
    await keychain.resetGenericPassword('wallet');
    assert.equal(await keychain.hasGenericPassword('wallet'), false);
    assert.equal(await keychain.hasGenericPassword({}), true);
  });

  it('keeps the logins of web servers apart from the app’s own', async () => {
    await keychain.setInternetCredentials('a.example', 'u', 'p');
    assert.equal(await keychain.hasInternetCredentials('a.example'), true);
    const login = await keychain.getInternetCredentials('a.example');
    assert.deepEqual([login.service, login.username, login.password], ['a.example', 'u', 'p']);
    await keychain.setGenericPassword('u', 'p');
    assert.deepEqual(await keychain.getAllGenericPasswordServices(), ['default']);
    await keychain.resetInternetCredentials({ server: 'a.example' });
    assert.equal(await keychain.hasInternetCredentials('a.example'), false);
    await keychain.setInternetCredentials('b.example', 'u', 'p');
    await keychain.resetInternetCredentials('b.example');
    assert.equal(await keychain.getInternetCredentials('b.example'), false);
  });
});
