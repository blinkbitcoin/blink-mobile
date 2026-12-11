// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-8fc3e36d.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { expectVisible, Then, text, When } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  When('review opens', () => [expectVisible(text('Slide to send'))]),
  Then('the Terms and Conditions screen opens', () => [
    expectVisible(text('Terms and Conditions')),
    expectVisible(text('Accept')),
  ]),
];
