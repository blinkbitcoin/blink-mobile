// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-e21f9463.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  device,
  expectNotVisible,
  expectVisible,
  launch,
  Then,
  text,
} from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Then(
    'the next cold start opens the app without a biometric prompt',
    () => [
      launch({ clearState: false }),
      expectVisible(text('Send')),
      expectVisible(text('Receive')),
      expectNotVisible(text('Authenticate to continue')),
    ],
    { requires: [device('biometrics')] },
  ),
];
