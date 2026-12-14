// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-1039bfb7.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  backend,
  expectVisible,
  Then,
  tap,
  text,
  When,
} from '../../../tools/story-contract/src/dsl/index.mts';
import { appString } from '../app-strings.mts';

export default [
  Then('{string}', (label) => [expectVisible(text(label))]),
  Then('I land on Home logged in', () => [
    expectVisible(text(appString('HomeScreen.send'))),
    expectVisible(text(appString('HomeScreen.receive'))),
  ]),
  // On regtest without SPARK_REGTEST_TOKEN_IDENTIFIER, Home's onGatedDollarTap returns early
  // on GateReason.Network before prompting Enhanced Mode. Require the Spark dollar token
  // capability in non-custodial runs so those variants block cleanly instead of failing.
  When('I tap the greyed Transfer button', ({ namespace, require }) => {
    if (namespace === 'non-custodial') require(backend('spark-dollar-token'));
    return [tap(text('Transfer'))];
  }),
];
