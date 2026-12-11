// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-806c1d1b.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { expectVisible, Then, text } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Then('I see {string} with a {string} button', (message, label) => [
    expectVisible(text(message)),
    expectVisible(text(label)),
  ]),
  Then('I see {string} with the button {string}', (message, label) => [
    expectVisible(text(message)),
    expectVisible(text(label)),
  ]),
  Then('a {string} button appears', (label) => [expectVisible(text(label))]),
  Then('a sheet {string} reads {string}', (title, message) => [
    expectVisible(text(title)),
    expectVisible(text(message)),
  ]),
  Then('an alert titled {string} reads {string}', (title, message) => [
    expectVisible(text(title)),
    expectVisible(text(message)),
  ]),
  Then('its card reads {string}', (message) => [expectVisible(text(message))]),
];
