/*
 * The subscription CLIs the proposer can run headless, one row each: how to call it, where its
 * JSON answer is, how to tell it is signed in without prompting, and what keeps it from acting
 * (no tools that write, an empty temp directory as its working directory). Flags are each
 * CLI's own, from its `--help`; docs/llm.md has the table.
 */

/** What one call of a CLI gets: files in its working directory, and the prompt itself. */
export type CliCall = {
  /** The working directory: a new, empty temp directory. */
  readonly cwd: string;
  readonly prompt: string;
  readonly promptFile: string;
  readonly schema: string;
  readonly schemaFile: string;
  readonly outputFile: string;
  /** The screenshots, copied into the working directory. */
  readonly images: readonly string[];
};

/** Signed in: a command whose output says so, or a credentials file the CLI keeps. */
export type Probe =
  | { readonly kind: 'command'; readonly args: readonly string[]; readonly signedIn: RegExp }
  | { readonly kind: 'file'; readonly path: string };

export type CliProviderSpec = {
  readonly name: string;
  readonly command: string;
  /** The model asked for, or null for the CLI's own default. */
  readonly model: string | null;
  readonly probe: Probe;
  /** How screenshots reach the model: a flag per file, the CLI's read-only Read tool, or not. */
  readonly images: 'flag' | 'read-tool' | 'none';
  readonly args: (call: CliCall) => readonly string[];
  /** Whether the prompt goes on stdin. */
  readonly stdin: boolean;
  /** Where the JSON is: stdout or the output file, then the keys to try, in order. */
  readonly output: { readonly from: 'stdout' | 'file'; readonly keys: readonly string[] };
  /** Variables set for the CLI, so it bills the subscription and not an API key. */
  readonly env: Readonly<Record<string, string>>;
};

const ANSWER_ONLY = 'Answer with the JSON object only.';

const claudeTools = (call: CliCall): string[] =>
  call.images.length === 0 ? ['--tools', ''] : ['--tools', 'Read', '--allowedTools', 'Read'];

export const CLI_PROVIDERS: readonly CliProviderSpec[] = [
  {
    name: 'claude',
    command: 'claude',
    model: 'claude-opus-5-5',
    probe: { kind: 'command', args: ['auth', 'status', '--json'], signedIn: /"loggedIn":\s*true/ },
    images: 'read-tool',
    // --tools "" (or Read alone, for the screenshots) leaves it no tool that writes or runs.
    args: (call) => [
      '-p',
      '--output-format',
      'json',
      '--json-schema',
      call.schema,
      '--model',
      'claude-opus-5-5',
      '--effort',
      'high',
      ...claudeTools(call),
      '--no-session-persistence',
      '--setting-sources',
      '',
      '--strict-mcp-config',
    ],
    stdin: true,
    output: { from: 'stdout', keys: ['structured_output', 'result'] },
    env: { ANTHROPIC_API_KEY: '' },
  },
  {
    name: 'codex',
    command: 'codex',
    model: null,
    probe: { kind: 'command', args: ['login', 'status'], signedIn: /Logged in using ChatGPT/ },
    images: 'flag',
    // --sandbox read-only: whatever it runs, it can write nothing.
    args: (call) => [
      'exec',
      '--sandbox',
      'read-only',
      '--skip-git-repo-check',
      '--ephemeral',
      '--ignore-user-config',
      '--cd',
      call.cwd,
      '--output-schema',
      call.schemaFile,
      '--output-last-message',
      call.outputFile,
      ...call.images.flatMap((image) => ['--image', image]),
      '-',
    ],
    stdin: true,
    output: { from: 'file', keys: [] },
    env: {},
  },
  {
    name: 'agy',
    command: 'agy',
    model: null,
    probe: { kind: 'command', args: ['usage', '--json'], signedIn: /"status":\s*"SUCCESS"/ },
    images: 'none',
    // --mode plan: it plans and edits nothing.
    args: (call) => [
      '--output-format',
      'json',
      '--json-schema',
      call.schemaFile,
      '--mode',
      'plan',
      `-p=${call.prompt}`,
    ],
    stdin: false,
    output: { from: 'stdout', keys: ['response'] },
    env: {},
  },
  {
    name: 'gemini',
    command: 'gemini',
    model: null,
    probe: { kind: 'file', path: '.gemini/oauth_creds.json' },
    images: 'none',
    // --approval-mode plan: read-only.
    args: () => ['--output-format', 'json', '--approval-mode', 'plan', '--prompt', ANSWER_ONLY],
    stdin: true,
    output: { from: 'stdout', keys: ['response'] },
    env: {},
  },
  {
    name: 'kimi',
    command: 'kimi',
    model: null,
    probe: { kind: 'command', args: ['provider', 'list'], signedIn: /models=[1-9]/ },
    images: 'none',
    // --plan cannot be combined with --prompt; without --yolo or --auto nothing it would do is
    // approved, and its working directory is empty.
    args: (call) => ['--prompt', `${call.prompt}\n\n${ANSWER_ONLY}`],
    stdin: false,
    output: { from: 'stdout', keys: [] },
    env: {},
  },
  {
    name: 'grok',
    command: 'grok',
    model: null,
    probe: { kind: 'file', path: '.grok/auth.json' },
    images: 'none',
    // --permission-mode plan: read-only; no memory, subagents or web.
    args: (call) => [
      '--prompt-file',
      call.promptFile,
      '--output-format',
      'json',
      '--json-schema',
      call.schema,
      '--permission-mode',
      'plan',
      '--no-memory',
      '--no-subagents',
      '--disable-web-search',
      '--cwd',
      call.cwd,
    ],
    stdin: false,
    output: { from: 'stdout', keys: ['structuredOutput', 'text'] },
    env: {},
  },
];
