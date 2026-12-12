// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-43200aec.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  expectNotVisible,
  expectVisible,
  launch,
  Then,
  text,
} from '../../../tools/story-contract/src/dsl/index.mts';
import { appString } from '../app-strings.mts';

export default [
  Then('the next cold start opens the app without asking for a PIN', () => [
    launch({ clearState: false }),
    expectVisible(text(appString('HomeScreen.send'))),
    expectVisible(text(appString('HomeScreen.receive'))),
    expectNotVisible(text('Enter your PIN code')),
  ]),
];
