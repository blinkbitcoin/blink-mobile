// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-b0060477.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { expectVisible, Given, text, When } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  When('the receipt opens', () => [
    expectVisible(text('Amount')),
    expectVisible(text('Recipient')),
  ]),
  Given('neither biometrics nor a PIN is set', () => []),
];
