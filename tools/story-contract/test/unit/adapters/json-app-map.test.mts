import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { emptyAppMap, jsonAppMap } from '../../../src/adapters/json-app-map.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { APP_MAP, CONDITIONAL_MAP } from '../../support/app-map.mts';

describe('jsonAppMap', () => {
  it('navigates and describes the map it reads', () => {
    const map = jsonAppMap(APP_MAP);
    assert.equal(map.navigate('Settings', null).kind, 'route');
    assert.match(map.describe(), /^- navigator Root \(stack\)\n/);
    assert.deepEqual(map.namespaces(), []);
  });

  it('lists the namespaces its paths hold for, each once', () => {
    assert.deepEqual(jsonAppMap(CONDITIONAL_MAP).namespaces(), [
      'logged-out',
      'custodial',
      'non-custodial',
    ]);
    assert.equal(jsonAppMap(CONDITIONAL_MAP).navigate('Terms', 'custodial').kind, 'route');
  });

  it('fails on a map it cannot read', () => {
    assert.throws(
      () => jsonAppMap({ screens: [] }),
      (error: unknown) => error instanceof StoryContractError && error.code === 'config',
    );
  });

  it('has no screens when empty: it declines every navigation and describes nothing', () => {
    const map = emptyAppMap();
    assert.deepEqual(map.navigate('Home', null), {
      kind: 'none',
      reason: 'screen not in the app map: "Home"',
    });
    assert.equal(map.describe(), '');
  });
});
