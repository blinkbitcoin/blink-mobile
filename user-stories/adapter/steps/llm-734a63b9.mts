// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-734a63b9.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { credentials, Given, runFixture } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given(
    'my active account is non-custodial in Enhanced Mode',
    () => [runFixture('account', { kind: 'non-custodial', mode: 'enhanced' })],
    { requires: [credentials('breez')] },
  ),
];
