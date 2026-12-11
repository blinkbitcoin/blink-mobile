/*
 * Claude Code as the proposer runs it, offline: `auth status --json` says it is signed in,
 * and `-p` reads the prompt on stdin and proposes a step for the first pending line of the
 * batch, a wrong one for the second, and an override for the first scenario, answering in
 * Claude Code's `--output-format json` shape. FAKE_CLAUDE_LOG, when set, gets each call's
 * arguments and working directory, one JSON line each.
 */
import { appendFileSync, readFileSync } from 'node:fs';

const args = process.argv.slice(2);

if (process.env.FAKE_CLAUDE_LOG)
  appendFileSync(
    process.env.FAKE_CLAUDE_LOG,
    `${JSON.stringify({ args, cwd: process.cwd(), key: process.env.ANTHROPIC_API_KEY ?? null })}\n`,
  );

const lines = (prompt: string): string[] =>
  [...prompt.matchAll(/- line: `(Given|When|Then) ([^`]+)`/g)].map(
    (match) => `${match[1]} ${match[2]}`,
  );

/** A step line without its keyword. */
const words = (line: string) => line.slice(line.indexOf(' ') + 1);

const propose = (prompt: string) => {
  const [first = '', second = ''] = lines(prompt);
  const [scenario = ''] = /- scenarios: ([^,\n]+)/.exec(prompt)?.slice(1) ?? [];
  return {
    steps: [
      {
        pattern: first,
        definition: `step(${JSON.stringify(words(first))}, () => [back()])`,
        examples: [{ line: first, actions: '[{"kind":"back"}]' }],
      },
      {
        pattern: second,
        definition: `step(${JSON.stringify(words(second))}, () => [nothing()])`,
        examples: [{ line: second, actions: '[]' }],
      },
    ],
    overrides: [{ scenario: scenario.trim(), requires: [], actions: '[{"kind":"back"}]' }],
  };
};

if (args[0] === 'auth') process.stdout.write('{"loggedIn": true}');
else {
  const output = propose(readFileSync(0, 'utf8'));
  process.stdout.write(
    JSON.stringify({
      type: 'result',
      is_error: false,
      structured_output: output,
      usage: { input_tokens: 100, output_tokens: 20 },
    }),
  );
}
