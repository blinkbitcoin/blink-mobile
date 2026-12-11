// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-9e837e51.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { expectVisible, Then, text } from '../../../tools/story-contract/src/dsl/index.mts';

export default [Then('a {string} button', (label) => [expectVisible(text(label))])];
