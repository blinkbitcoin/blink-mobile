// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-6133e1cd.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { expectVisible, step, Then, text } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Then('I see a line starting {string}', (start) => {
    const lines: Readonly<Record<string, string>> = {
      'This contains an invalid amount':
        'This contains an invalid amount. Please regenerate with a valid amount.',
      "We can't parse this Lightning address":
        "We can't parse this Lightning address. Please try again.",
      "We can't parse this Bitcoin address":
        "We can't parse this Bitcoin address. Please try again.",
    };
    const line = lines[start];
    return line === undefined ? null : [expectVisible(text(line))];
  }),
  step('I open {string} again', (screen, { navigateTo }) => navigateTo(screen)),
];
