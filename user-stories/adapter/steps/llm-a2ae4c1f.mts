// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-a2ae4c1f.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { credentials, Given, runFixture } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given(
    'a device with only a non-custodial account',
    () => [runFixture('account', { kind: 'non-custodial' })],
    { requires: [credentials('breez')] },
  ),
  Given(
    'a non-custodial account active',
    () => [runFixture('account', { kind: 'non-custodial' })],
    { requires: [credentials('breez')] },
  ),
  Given(
    'a non-custodial user with no unclaimed deposits',
    () => [runFixture('account', { kind: 'non-custodial' })],
    { requires: [credentials('breez')] },
  ),
  Given('a signed-in custodial user at level one', () => [
    runFixture('account', { kind: 'custodial', level: '1' }),
  ]),
];
