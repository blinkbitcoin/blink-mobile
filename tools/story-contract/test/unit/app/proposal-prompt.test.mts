import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderContext } from '../../../src/app/proposal-prompt.mts';

describe('the proposal context', () => {
  it('lists the fixtures and their parameters last, as the only state a step can set up', () => {
    const context = renderContext({
      reference: [],
      helpers: [],
      library: [],
      strings: [],
      appMap: '',
      fixtures: '- account: An account.\n  - kind: custodial',
    });
    assert.match(
      context,
      /## The fixtures and the parameters they take \(the only state a step can set up\)\n\n- account: An account\.\n {2}- kind: custodial$/,
    );
    assert.match(context, /Use only the fixtures and parameters listed below/);
  });
});
