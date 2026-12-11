// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-326f5188.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  credentials,
  device,
  Given,
  runFixture,
} from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given(
    'my non-custodial account is in Incognito mode',
    () => [runFixture('account', { kind: 'non-custodial', mode: 'incognito' })],
    { requires: [credentials('breez')] },
  ),
  Given('my device has an enrolled fingerprint', () => [], {
    requires: [device('biometrics')],
  }),
];
