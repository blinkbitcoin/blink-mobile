import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { device } from '@blinkbitcoin/story-contract/dsl';
import { i18nStringCatalog, jsonAppMap, stepTester } from '@blinkbitcoin/story-contract/testing';
import appMap from '../../app-map.mts';
import en from '../../app-strings.mts';
import slice from './device.mts';

describe('the steps only a physical phone can do', () => {
  it('reaches the scanner, and says it needs a camera', async () => {
    const resolution = await stepTester(slice, i18nStringCatalog(en), jsonAppMap(appMap)).resolve(
      'Given the scanner is open',
    );
    assert.ok(resolution.kind === 'resolved' && resolution.actions.length > 0);
    assert.deepEqual(
      resolution.requirements.map(({ kind }) => kind),
      [device('camera')],
    );
  });
});
