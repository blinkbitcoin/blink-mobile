import assert from 'node:assert/strict';
import { it } from 'node:test';
import * as remote from './firebase-remote-config.ts';

it('has the app’s defaults until a fetch, and the console’s values over them after it', async () => {
  const config = remote.getRemoteConfig();
  await remote.ensureInitialized();
  const value = (key: string) => remote.getValue(config, key);
  assert.equal(value('nonCustodialEnabled').getSource(), 'static');
  assert.equal(value('nonCustodialEnabled').asBoolean(), false);
  config.defaultConfig = { nonCustodialEnabled: false, limit: 5 };
  assert.equal(value('nonCustodialEnabled').asString(), 'false');
  assert.equal(value('limit').asNumber(), 5);
  assert.equal(value('nobody set it').asNumber(), 0);

  assert.equal(await remote.fetchAndActivate(), true);
  assert.equal(value('nonCustodialEnabled').asBoolean(), true);
  assert.equal(value('nonCustodialEnabled').getSource(), 'remote');
  assert.equal(value('limit').getSource(), 'default');
  assert.ok(config.fetchTimeMillis > 0);
});
