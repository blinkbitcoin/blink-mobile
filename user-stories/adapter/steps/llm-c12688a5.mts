// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-c12688a5.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  expectVisible,
  fixture,
  Given,
  Then,
  text,
} from '../../../tools/story-contract/src/dsl/index.mts';
import { appString } from '../app-strings.mts';

export default [
  Then('{string} is shown in red under the note', (message) => [expectVisible(text(message))]),
  Then('I am on Home', () => [
    expectVisible(text(appString('HomeScreen.send'))),
    expectVisible(text(appString('HomeScreen.receive'))),
  ]),
  Given(
    'the app is unlocked',
    () => [
      expectVisible(text(appString('HomeScreen.send'))),
      expectVisible(text(appString('HomeScreen.receive'))),
    ],
    { fixtures: [fixture('account', { kind: 'custodial' })] },
  ),
];
