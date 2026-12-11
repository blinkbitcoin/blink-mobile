// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-5fc9ac13.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  expectNotVisible,
  expectVisible,
  Then,
  text,
} from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Then('the QR box reads {string}', (message) => [expectVisible(text(message))]),
  Then('the alert {string} reads {string}', (title, message) => [
    expectVisible(text(title)),
    expectVisible(text(message)),
  ]),
  Then('the list reads {string}', (message) => [expectVisible(text(message))]),
  Then('the success screen {string} shows', (title) => [expectVisible(text(title))]),
  Then('the success screen reads {string}', (title) => [expectVisible(text(title))]),
  Then('there is no {string} group', (label) => [expectNotVisible(text(label))]),
];
