// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-aa632e72.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { a11y, Given, launch, tap, When } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given('{string} is open', (screen, { navigateTo }) => navigateTo(screen)),
  When('the next session starts', () => [launch({ clearState: false })]),
  When('they tap the location button', () => [tap(a11y('Show my location'))]),
];
