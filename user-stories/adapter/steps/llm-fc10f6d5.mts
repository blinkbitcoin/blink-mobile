// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-fc10f6d5.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  backend,
  expectVisible,
  Given,
  Then,
  text,
} from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given('the card details are shown', ({ navigateTo }) => navigateTo('Card details'), {
    requires: [backend('card')],
  }),
  Given('the {string} list', (screen, { navigateTo }) => navigateTo(screen)),
  Then('the {string} prompt opens', (label) => [expectVisible(text(label))]),
  Then('the receive screen opens', () => [expectVisible(text('Receive Bitcoin'))]),
  Then('the secondary button reads {string}', (label) => [expectVisible(text(label))]),
];
