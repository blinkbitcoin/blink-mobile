// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-1039bfb7.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  expectVisible,
  Then,
  tap,
  text,
  When,
} from '../../../tools/story-contract/src/dsl/index.mts';
import { appString } from '../app-strings.mts';

export default [
  Then('{string}', (label) => [expectVisible(text(label))]),
  Then('I land on Home logged in', () => [
    expectVisible(text(appString('HomeScreen.send'))),
    expectVisible(text(appString('HomeScreen.receive'))),
  ]),
  When('I tap the greyed Transfer button', () => [tap(text('Transfer'))]),
];
