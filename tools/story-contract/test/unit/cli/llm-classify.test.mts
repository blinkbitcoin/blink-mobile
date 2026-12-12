import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { reportClassification, reportEstimates } from '../../../src/cli/llm-classify.mts';
import { runCli } from '../../../src/cli/run.mts';
import { toText } from '../../../src/domain/text.mts';
import appMap from '../../fixtures/contract/app-map.mts';
import assertions from '../../fixtures/contract/steps/assertions.mts';
import navigation from '../../fixtures/contract/steps/navigation.mts';
import strings from '../../fixtures/contract/strings.mts';
import { writeImportedStories } from '../../support/contract.mts';
import {
  type Call,
  memoryFileSystem,
  ok,
  recordingLogger,
  scriptedRunner,
} from '../../support/fakes.mts';
import { type FakeRuntime, fakeRuntime } from '../../support/runtime.mts';

const DIR = '/repo/user-stories';
const STEPS = `${DIR}/adapter/steps`;
const OVERLAY = `${DIR}/adapter/namespaces.json`;

/** Claude Code, signed in, classifying every scenario it is sent as custodial but the first. */
const claude = (sent: string[]) =>
  scriptedRunner(({ command, args, options }: Call) => {
    if (command !== 'claude') return ok('');
    if (args.includes('auth')) return ok('{"loggedIn": true}');
    const keys = [...(options?.input ?? '').matchAll(/^- (\S+--\S+) \(story/gm)].map((m) => m[1]);
    sent.push(...(keys as string[]));
    const classifications = keys.map((scenario, index) => ({
      scenario,
      namespaces: index === 0 ? [] : ['custodial'],
      why: 'The story says so.',
    }));
    return ok(JSON.stringify({ structured_output: { classifications }, usage: null }));
  });

const runtimeWith = async (namespaces: unknown) => {
  const fs = memoryFileSystem({ [`${STEPS}/navigation.mts`]: '', [`${STEPS}/assertions.mts`]: '' });
  await writeImportedStories(fs, DIR);
  const sent: string[] = [];
  const runtime = fakeRuntime({
    fs,
    runner: claude(sent),
    modules: {
      [`${DIR}/c.mts`]: {
        source: { repo: 'o/r', path: 'docs' },
        contract: {
          flows: '../flows',
          strings: 'strings.mts',
          appMap: 'app-map.mts',
          llmProviders: ['claude'],
          ...(namespaces === undefined ? {} : { namespaces }),
        },
      },
      [`${STEPS}/navigation.mts`]: navigation,
      [`${STEPS}/assertions.mts`]: assertions,
      [`${DIR}/strings.mts`]: strings,
      [`${DIR}/app-map.mts`]: appMap,
    },
  });
  return { runtime, sent };
};

const NAMESPACES = {
  tag: 'account',
  values: { custodial: 'A hosted account.', 'logged-out': 'No account yet.' },
  overrides: 'adapter/namespaces.json',
  rules: [{ namespaces: 'custodial', given: /custodial account/i }],
};

const EVERY_AREA = {
  ...NAMESPACES,
  rules: [
    { namespaces: 'custodial', area: 'send' },
    ...[
      'account',
      'card',
      'convert',
      'earn',
      'home',
      'map',
      'onboarding',
      'people',
      'receive',
      'security',
      'settings',
      'transactions',
    ].map((area) => ({ namespaces: 'custodial', area })),
  ],
};

const cli = (runtime: FakeRuntime, ...argv: string[]) =>
  runCli([...argv, '--llm', '--config', 'user-stories/c.mts'], runtime);

const log = (runtime: FakeRuntime) =>
  runtime.logger.lines.map(([level, line]) => `${level}: ${line}`);

describe('propose --mode classify', () => {
  it('proposes again for a scenario whose reviewed entry went stale, unless a rule agrees', async () => {
    const key = 'account-001--a-level-1-account';
    const overlayOf = (namespaces: string[]) =>
      new TextEncoder().encode(
        JSON.stringify({ scenarios: { [key]: { namespaces, hash: 'sha256:old', why: 'w' } } }),
      );
    const { runtime } = await runtimeWith(EVERY_AREA);
    runtime.fs.files.set(OVERLAY, overlayOf(['logged-out']));
    assert.equal(await cli(runtime, 'propose', '--mode', 'classify', '--dry-run'), 0);
    assert.match(log(runtime).at(-1) ?? '', /: 1 scenarios, /);
    // The account area's rule puts it in custodial too: the review still holds.
    const { runtime: agreed } = await runtimeWith(EVERY_AREA);
    agreed.fs.files.set(OVERLAY, overlayOf(['custodial']));
    assert.equal(await cli(agreed, 'propose', '--mode', 'classify', '--dry-run'), 0);
    assert.equal(log(agreed).at(-1), 'info: every scenario is classified: nothing to propose');
  });

  it('dry-runs the batches of unclassified scenarios, sending nothing', async () => {
    const { runtime, sent } = await runtimeWith(NAMESPACES);
    assert.equal(await cli(runtime, 'propose', '--mode', 'classify', '--dry-run', '--top', '3'), 0);
    assert.ok(log(runtime).includes('info: dry run: 1 batches, nothing sent'));
    assert.match(
      log(runtime).at(-1) ?? '',
      /^info: {3}namespaces-[0-9a-f]{8}: 3 scenarios, ~[\d,]+ input tokens$/,
    );
    assert.deepEqual(sent, []);
  });

  it('proposes namespaces for review, and accept merges the reviewed file and compiles', async () => {
    const { runtime, sent } = await runtimeWith(NAMESPACES);
    assert.equal(await cli(runtime, 'propose', '--mode', 'classify', '--top', '3'), 0);
    assert.equal(sent.length, 3);
    const file =
      [...runtime.fs.files.keys()].find((name) => /\/adapter\/proposed\/namespaces-/.test(name)) ??
      '';
    assert.match(
      log(runtime).join('\n'),
      /: 2 classified, 1 left out\n {2}\/repo\/user-stories\/adapter\/proposed\/namespaces-/,
    );
    assert.match(log(runtime).at(-2) ?? '', /^info: 2 namespaces to review; nothing was applied/);
    assert.match(log(runtime).at(-1) ?? '', /^info: claude: 1 requests/);
    assert.equal(await runCli(['accept', file, '--config', 'user-stories/c.mts'], runtime), 0);
    const overlay = JSON.parse(toText(runtime.fs.files.get(OVERLAY) ?? new Uint8Array()));
    assert.deepEqual(Object.keys(overlay.scenarios), sent.slice(1).toSorted());
    assert.match(log(runtime).at(-2) ?? '', /^info: 32 scenarios: /);
    assert.equal(await cli(runtime, 'propose', '--mode', 'classify', '--top', '3', '--dry-run'), 0);
    assert.doesNotMatch(log(runtime).join('\n'), new RegExp(`${sent[1]} `));
  });

  it('says so when every scenario is classified, and needs namespaces to classify into', async () => {
    const all = await runtimeWith(EVERY_AREA);
    assert.equal(await cli(all.runtime, 'propose', '--mode', 'classify'), 0);
    assert.equal(log(all.runtime).at(-1), 'info: every scenario is classified: nothing to propose');
    const none = await runtimeWith(undefined);
    assert.equal(await cli(none.runtime, 'propose', '--mode', 'classify'), 1);
    assert.match(log(none.runtime).at(-1) ?? '', /has no contract\.namespaces to classify into/);
  });
});

describe('what classify says', () => {
  it('marks a cached batch, and warns when a ceiling stopped the run', () => {
    const logger = recordingLogger();
    reportEstimates(
      [{ batch: 'namespaces-1', scenarios: 2, inputTokens: 1_200, cached: true }],
      logger,
    );
    reportClassification(
      {
        batches: [{ batch: 'namespaces-1', valid: 0, rejected: 0, files: [] }],
        stopped: 'ceiling',
      },
      logger,
    );
    assert.deepEqual(
      logger.lines.map(([level, line]) => `${level}: ${line}`),
      [
        'info: dry run: 1 batches, nothing sent',
        'info:   namespaces-1: 2 scenarios, ~1,200 input tokens (cached: free)',
        'info: namespaces-1: 0 classified, 0 left out',
        'warn: stopped: ceiling',
        'info: 0 namespaces to review; nothing was applied. Accept a reviewed file with: story-contract accept <file>',
      ],
    );
  });
});
