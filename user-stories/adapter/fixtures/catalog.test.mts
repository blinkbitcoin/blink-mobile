import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseFixtureCatalog } from '../../../tools/story-contract/src/domain/fixture-catalog.mts';
import catalog from './catalog.mts';
import { blinkFixtures } from './fixtures.mts';

const noBackend = {
  graphql: async () => ({}),
  admin: async () => ({}),
  payInvoice: async () => {},
  releaseUsername: async () => {},
  createDeviceAccount: async () => '',
  enableQuizRewards: async () => {},
  completeAllQuizzes: async () => {},
};

describe('fixture catalog', () => {
  it('reads as a catalog, and names only fixtures the service serves', () => {
    const parsed = parseFixtureCatalog(catalog, 'catalog.mts');
    const served = Object.keys(blinkFixtures(noBackend, async () => {}));
    assert.deepEqual(
      [...parsed.keys()].filter((name) => !served.includes(name)),
      [],
    );
  });
});
