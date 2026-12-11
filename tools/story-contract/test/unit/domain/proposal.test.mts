import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { PROPOSAL_SCHEMA, parseProposalOutput } from '../../../src/domain/proposal.mts';

const invalid = (message: RegExp) => (error: unknown) =>
  error instanceof StoryContractError &&
  error.code === 'invalid-proposal' &&
  message.test(error.message);

const STEP = {
  pattern: 'When I tap it',
  definition: "When('I tap it', () => [])",
  examples: [{ line: 'When I tap it', actions: '[]' }],
};
const OVERRIDE = { scenario: 'send-001--pay', requires: ['physical-device:camera'], actions: '[]' };

describe('proposal', () => {
  it('has a closed schema with every field required, for strict structured output', () => {
    const steps = (PROPOSAL_SCHEMA.properties as Record<string, { items: Record<string, unknown> }>)
      .steps;
    assert.deepEqual(PROPOSAL_SCHEMA.required, ['steps', 'overrides']);
    assert.equal(PROPOSAL_SCHEMA.additionalProperties, false);
    assert.deepEqual(steps?.items.required, ['pattern', 'definition', 'examples']);
  });

  it('reads a well-formed answer', () => {
    assert.deepEqual(parseProposalOutput({ steps: [STEP], overrides: [OVERRIDE] }), {
      steps: [STEP],
      overrides: [OVERRIDE],
    });
  });

  it('names the first thing out of shape', () => {
    assert.throws(() => parseProposalOutput('text'), invalid(/no object at the top/));
    assert.throws(() => parseProposalOutput({ steps: {} }), invalid(/no list at steps/));
    assert.throws(
      () => parseProposalOutput({ steps: [{ ...STEP, definition: 1 }], overrides: [] }),
      invalid(/no text at steps\[0\]\.definition/),
    );
    assert.throws(
      () => parseProposalOutput({ steps: [{ ...STEP, examples: [7] }], overrides: [] }),
      invalid(/no object at steps\[0\]\.examples\[0\]/),
    );
    assert.throws(
      () => parseProposalOutput({ steps: [], overrides: [{ ...OVERRIDE, requires: [1] }] }),
      invalid(/requirement that is not text at overrides\[0\]/),
    );
  });
});
