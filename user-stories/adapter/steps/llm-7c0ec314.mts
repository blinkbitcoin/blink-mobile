// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-7c0ec314.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { tap, text, When } from '../../../tools/story-contract/src/dsl/index.mts';

export default [When('I tap {string} on {string}', (label, _screen) => [tap(text(label))])];
