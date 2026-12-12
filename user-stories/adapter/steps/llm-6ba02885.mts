// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-6ba02885.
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
  Then('the info box reads {string}', (message) => [expectVisible(text(message))]),
  Then('the Home screen opens', () => [
    expectVisible(text(appString('HomeScreen.send'))),
    expectVisible(text(appString('HomeScreen.receive'))),
  ]),
  When('I tick {string} and press {string}', (box, label) => [tap(text(box)), tap(text(label))]),
];
