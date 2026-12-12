// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-d86848ac.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  expectVisible,
  Then,
  tap,
  text,
  When,
} from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Then('the slider reads {string}', (label) => [expectVisible(text(label))]),
  When('the user opens the search', ({ navigateTo }) => {
    const map = navigateTo('Map');
    return map === null ? null : [...map, tap(text('Search'))];
  }),
];
