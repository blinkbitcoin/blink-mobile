// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-013a0b08.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { device, expectVisible, Then, text } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Then('the device prompt {string} appears', (message) => [expectVisible(text(message))], {
    requires: [device('biometrics')],
  }),
];
