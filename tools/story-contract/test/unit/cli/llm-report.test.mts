import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { newSpend } from '../../../src/app/budget.mts';
import { parseCliArgs } from '../../../src/cli/args.mts';
import {
  reportDeclined,
  reportEstimates,
  reportProposals,
  reportSpend,
} from '../../../src/cli/llm-report.mts';
import { nodeRuntime } from '../../../src/cli/runtime.mts';
import { recordingLogger } from '../../support/fakes.mts';
import { fakeProposer } from '../../support/llm.mts';

const ESTIMATE = {
  batch: 'llm-1',
  patterns: 2,
  steps: 5,
  images: 0,
  inputTokens: 1_000,
  outputTokens: 3_000,
  cached: false,
  costUsd: 0.064,
  worstCostUsd: 0.5,
};

describe('LLM reports', () => {
  it('reports a pay-per-token plan in dollars, cached batches as free, and a text-only provider', () => {
    const logger = recordingLogger();
    const provider = fakeProposer({
      name: 'anthropic-api',
      billing: 'pay-per-token',
      images: false,
    });
    reportEstimates(
      [ESTIMATE, { ...ESTIMATE, batch: 'llm-2', cached: true }],
      { provider, args: parseCliArgs(['propose', '--max-cost', '5']) },
      logger,
    );
    assert.deepEqual(
      logger.lines.map(([, line]) => line),
      [
        'dry run: 2 batches, nothing sent',
        '  llm-1: 2 patterns (5 steps), 0 screenshots, ~1,000 input and ~3,000 output tokens, about $0.06 (at most $0.50)',
        '  llm-2: 2 patterns (5 steps), 0 screenshots, ~1,000 input and ~3,000 output tokens, about $0.06 (at most $0.50) (cached: free)',
        'anthropic-api takes no screenshots: every batch goes as text alone',
        '1 requests (1 cached), ~1,000 input and ~3,000 output tokens (output estimated)',
        'estimated cost $0.06, at most $0.50; --max-cost is $5.00',
      ],
    );
    const unpriced = recordingLogger();
    reportEstimates(
      [{ ...ESTIMATE, costUsd: 0, worstCostUsd: null }],
      { provider, args: parseCliArgs(['propose']) },
      unpriced,
    );
    assert.match(unpriced.lines.at(-1)?.[1] ?? '', /at most \$0\.00; --max-cost is \$2\.00$/);
  });

  it('reports the subscription ceiling, a run that stopped, and what was spent', () => {
    const logger = recordingLogger();
    reportEstimates(
      [ESTIMATE],
      { provider: fakeProposer(), args: parseCliArgs(['propose', '--max-requests', '3']) },
      logger,
    );
    assert.equal(
      logger.lines.at(-1)?.[1],
      'fake is a subscription: no per-token cost; --max-requests is 3',
    );
    reportProposals({ batches: [], stopped: 'enough' }, logger);
    assert.deepEqual(logger.lines.at(-2), ['warn', 'stopped: enough']);
    const spend = {
      ...newSpend(),
      requests: 2,
      inputTokens: 1_500,
      outputTokens: 20,
      costUsd: 0.1,
    };
    reportSpend(spend, fakeProposer({ name: 'api', billing: 'pay-per-token' }), logger);
    assert.equal(
      logger.lines.at(-1)?.[1],
      'api: 2 requests, 1,500 input and 20 output tokens, $0.10',
    );
  });

  it('says how many declined patterns it left out, and which entries can go', () => {
    const logger = recordingLogger();
    reportDeclined({ skipped: 0, gone: [] }, logger);
    assert.deepEqual(logger.lines, []);
    reportDeclined({ skipped: 2, gone: ['Then it is greyed'] }, logger);
    assert.deepEqual(logger.lines, [
      ['info', 'left out 2 declined patterns (contract.declinedPatterns)'],
      ['warn', 'declined pattern no longer pending, its entry can go: Then it is greyed'],
    ]);
  });

  it('loads a module afresh each time in the node runtime', async () => {
    const runtime = nodeRuntime();
    const file = new URL('../../fixtures/contract/strings.mts', import.meta.url).pathname;
    const first = await runtime.loadFresh(file);
    const second = await runtime.loadFresh(file);
    assert.notEqual(first, second);
    assert.equal(typeof runtime.home, 'string');
  });
});
