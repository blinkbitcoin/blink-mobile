import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { budgetedProposer, newSpend, worstCost } from '../../../src/app/budget.mts';
import { cachedProposer, cacheKey } from '../../../src/app/cached-proposer.mts';
import { detectionLines, selectProvider } from '../../../src/app/select-provider.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { memoryFileSystem } from '../../support/fakes.mts';
import { answer, fakeProposer, request } from '../../support/llm.mts';

const code = (expected: string, message?: RegExp) => (error: unknown) =>
  error instanceof StoryContractError &&
  error.code === expected &&
  (message === undefined || message.test(error.message));

const OFF = { ok: false, reason: 'not signed in' } as const;

describe('provider selection', () => {
  const claude = fakeProposer({ name: 'claude', availability: OFF });
  const codex = fakeProposer({ name: 'codex' });
  const api = fakeProposer({ name: 'anthropic-api', billing: 'pay-per-token' });

  it('takes the first available subscription CLI, and lists what it found', async () => {
    const choice = await selectProvider([claude, codex, api], 'auto');
    assert.equal(choice.proposer, codex);
    assert.deepEqual(
      choice.detected.map((item) => [item.name, item.ok, item.reason]),
      [
        ['claude', false, 'not signed in'],
        ['codex', true, 'available'],
        ['anthropic-api', true, 'available'],
      ],
    );
    assert.deepEqual(detectionLines(choice), [
      'LLM providers detected:\n  claude (subscription): not signed in\n  codex (subscription): available\n  anthropic-api (pay-per-token): available',
      'using codex (subscription, model claude-opus-5-5)',
    ]);
  });

  it('falls back to pay-per-token only when no CLI is available', async () => {
    assert.equal((await selectProvider([claude, api], 'auto')).proposer, api);
  });

  it('forces a named provider, and fails when it is unknown or unavailable', async () => {
    assert.equal((await selectProvider([claude, codex, api], 'anthropic-api')).proposer, api);
    await assert.rejects(selectProvider([claude], 'gpt'), code('usage', /one of: auto, claude/));
    await assert.rejects(
      selectProvider([claude, codex], 'claude'),
      code('llm', /no LLM provider is available for "claude":\n {2}claude/),
    );
  });
});

describe('budget', () => {
  it('stops a subscription run at --max-requests', async () => {
    const spend = newSpend();
    const proposer = budgetedProposer(
      fakeProposer({ answers: [answer({}, null), answer({}, null)] }),
      { ceiling: { maxCostUsd: 0, maxRequests: 1 }, spend },
    );
    await proposer.propose(request());
    await assert.rejects(proposer.propose(request()), code('budget', /1 requests made/));
    assert.equal(spend.costUsd, 0);
  });

  it('refuses a pay-per-token request whose worst case would pass --max-cost, and adds up what is spent', async () => {
    const usage = {
      inputTokens: 1_000,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      outputTokens: 100,
    };
    const paid = fakeProposer({
      billing: 'pay-per-token',
      tokens: 1_000,
      answers: [answer({}, usage), answer({}, null)],
    });
    assert.equal(await worstCost(paid, request()), (1_000 * 4 + 1_000 * 20) / 1_000_000);
    const spend = newSpend();
    const proposer = budgetedProposer(paid, {
      ceiling: { maxCostUsd: 0.05, maxRequests: 9 },
      spend,
    });
    assert.equal(proposer.name, 'fake');
    assert.equal(await proposer.countTokens(request()), 1_000);
    assert.deepEqual(await proposer.available(), { ok: true });
    await proposer.propose(request());
    assert.equal(spend.costUsd, (1_000 * 4 + 100 * 20) / 1_000_000);
    await proposer.propose(request());
    assert.equal(spend.requests, 2);
    assert.equal(spend.inputTokens, 1_000);
    await assert.rejects(
      proposer.propose(request()),
      code('budget', /past the --max-cost of \$0\.05/),
    );
  });
});

describe('answer cache', () => {
  it('answers a request it has seen from disk, keyed by provider, model and request', async () => {
    const fs = memoryFileSystem();
    const inner = fakeProposer({ answers: [answer({ a: 1 })] });
    const proposer = cachedProposer(inner, { fs, directory: '/c' });
    assert.equal(proposer.billing, 'subscription');
    assert.equal(await proposer.countTokens(request()), 1_000);
    assert.deepEqual(await proposer.available(), { ok: true });
    assert.deepEqual((await proposer.propose(request())).output, { a: 1 });
    assert.deepEqual((await proposer.propose(request())).output, { a: 1 });
    assert.equal(inner.requests.length, 1);
    assert.ok(fs.files.has(`/c/${cacheKey(inner, request())}.json`));
    assert.notEqual(
      cacheKey(inner, request()),
      cacheKey(fakeProposer({ model: 'other' }), request()),
    );
    assert.notEqual(cacheKey(inner, request()), cacheKey(inner, request({ prompt: 'other' })));
  });
});
