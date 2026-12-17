import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { runFixture } from '../../../tools/story-contract/src/dsl/index.mts';
import { i18nStringCatalog, stepTester } from '../../../tools/story-contract/src/testing/index.mts';
import strings from '../app-strings.mts';
import preconditions, { PRECONDITION_SCENARIOS } from './preconditions.mts';

describe('plain-English precondition steps', () => {
  const steps = stepTester(preconditions, i18nStringCatalog(strings));

  it('maps every registered plain-English precondition to its dev-scenario fixture', async () => {
    for (const [phrase, key] of Object.entries(PRECONDITION_SCENARIOS)) {
      assert.deepEqual(await steps.actions(`Given ${phrase}`), [
        runFixture('dev-switch', { name: 'dev-scenario', on: key }),
      ]);
    }
  });

  it('maps parameterized preconditions to their dev-scenario keys', async () => {
    assert.deepEqual(await steps.actions('Given the on-chain network fee is 500 sats'), [
      runFixture('dev-switch', { name: 'dev-scenario', on: 'send:onchain-fee:500' }),
    ]);
    assert.deepEqual(
      await steps.actions(
        'Given the clipboard contains "bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080"',
      ),
      [
        runFixture('dev-switch', {
          name: 'dev-scenario',
          on: 'send:clipboard:bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080',
        }),
      ],
    );
    assert.deepEqual(await steps.actions('Given my non-custodial Dollar balance holds 500 cents'), [
      runFixture('dev-switch', { name: 'dev-scenario', on: 'sc:dollar:500' }),
    ]);
    assert.deepEqual(
      await steps.actions('Given my non-custodial wallet is funded with 50000 sats'),
      [runFixture('dev-switch', { name: 'dev-scenario', on: 'sc:fund:50000' })],
    );
    assert.deepEqual(
      await steps.actions('Given my non-custodial wallet holds 100000 sats and 5000 cents'),
      [runFixture('dev-switch', { name: 'dev-scenario', on: 'sc:both:100000:5000' })],
    );
  });
});
