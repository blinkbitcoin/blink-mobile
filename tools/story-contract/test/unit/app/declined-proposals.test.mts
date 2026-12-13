import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { declinedPending, planProposals } from '../../../src/app/propose-steps.mts';
import { loadDeclined } from '../../../src/cli/step-library.mts';
import { NO_DECLINED, parseDeclined } from '../../../src/domain/declined.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { toBytes } from '../../../src/domain/text.mts';
import { outcome } from '../../support/builders.mts';
import { memoryFileSystem } from '../../support/fakes.mts';
import { fakeRuntime } from '../../support/runtime.mts';

const pending = (storyId: string, steps: string[]) =>
  outcome({
    storyId,
    area: 'send',
    slug: 's',
    scenario: 'S',
    status: { kind: 'pending', reason: '' },
    pending: steps.map((step) => ({ step, kind: 'unmatched' as const, detail: '' })),
  });

const OUTCOMES = [
  pending('send-001', ['When I tap "A"', 'Then nothing is sent']),
  pending('send-002', ['Then nothing is sent']),
];

/** The patterns the batches hold, declining those given. */
const patterns = (declined?: ReadonlySet<string>) =>
  planProposals(OUTCOMES, { area: null, top: 10, order: 'frequency', declined }).flatMap((batch) =>
    batch.patterns.map((item) => item.pattern),
  );

const isConfig = (fragment: string) => (error: unknown) =>
  error instanceof StoryContractError &&
  error.code === 'config' &&
  error.message.includes(fragment);

describe('declined patterns', () => {
  it('leaves the declined patterns out of every batch', () => {
    const declined = new Set(['Then nothing is sent']);
    assert.deepEqual(patterns(declined), ['When I tap "X"']);
    assert.deepEqual(patterns(), ['Then nothing is sent', 'When I tap "X"']);
  });

  it('counts the declined patterns still pending, and names those gone', () => {
    assert.deepEqual(
      declinedPending(OUTCOMES, new Set(['Then nothing is sent', 'Then it is greyed'])),
      { skipped: 1, gone: ['Then it is greyed'] },
    );
  });

  it('reads a file of patterns and reasons, none when it is missing', () => {
    assert.deepEqual(
      [...parseDeclined({ 'Then nothing is sent': 'checks less than it says' }, 'd.json')],
      [['Then nothing is sent', 'checks less than it says']],
    );
    assert.equal(parseDeclined(null, 'd.json'), NO_DECLINED);
    assert.throws(() => parseDeclined([], 'd.json'), isConfig('d.json must map'));
    assert.throws(
      () => parseDeclined({ 'Then x': '' }, 'd.json'),
      isConfig('"Then x" needs the reason'),
    );
  });

  it('loads the configured file, and declines none without one or when it is missing', async () => {
    const fs = memoryFileSystem();
    await fs.write('/d.json', toBytes('{ "Then nothing is sent": "checks less than it says" }'));
    const runtime = fakeRuntime({ fs });
    assert.deepEqual(
      [...(await loadDeclined(runtime, '/d.json')).keys()],
      ['Then nothing is sent'],
    );
    assert.equal(await loadDeclined(runtime, null), NO_DECLINED);
    assert.equal(await loadDeclined(runtime, '/missing.json'), NO_DECLINED);
  });
});
