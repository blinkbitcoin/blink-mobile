// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-a6ec0cf6.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  expectDisabled,
  expectVisible,
  Then,
  text,
} from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Then('the line under the amount reads {string} and {string} is disabled', (line, label) => [
    expectVisible(text(line)),
    expectDisabled(text(label)),
  ]),
];
