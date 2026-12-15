// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-36a77e4f.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { launch, step, tap, text, type } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  step('I open the app from a cold start', () => [launch({ clearState: false, stopApp: true })]),
  step('I tap {string}, type {string} and tap {string}', (first, value, second) => [
    tap(text(first)),
    type(value),
    tap(text(second)),
  ]),
  step('the user taps {string} again', (label) => [tap(text(label))]),
];
