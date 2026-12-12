// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-320c81e7.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  credentials,
  Given,
  runFixture,
  setNetwork,
} from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given(
    'my non-custodial wallet cannot reach the network',
    () => [runFixture('account', { kind: 'non-custodial' }), setNetwork(false)],
    { requires: [credentials('breez')] },
  ),
];
