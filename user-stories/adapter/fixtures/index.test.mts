import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('the fixtures module', () => {
  it('exports Blink’s fixtures against the backend the environment names', async () => {
    process.env.MOCK_API_PORT ??= '9';
    process.env.COMPOSE_PROJECT_NAME ??= 'p';
    const { default: fixtures } = await import('./index.mts');
    assert.equal(typeof fixtures.account, 'function');
  });
});
