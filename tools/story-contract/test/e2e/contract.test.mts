import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FIXTURE_STORIES, FIXTURES, fixtureFiles } from '../support/fakes.mts';

/*
 * The real CLI, run as a process: import the fixture stories (with a fake git), then
 * compile, report and dry-run them against the fixture step library and app strings.
 */

const MAIN = fileURLToPath(new URL('../../src/cli/main.mts', import.meta.url));
const FAKE_GIT = fileURLToPath(new URL('./fake-git/', import.meta.url));
const CONTRACT = path.join(FIXTURES, 'contract');
const GOLDEN = path.join(FIXTURES, 'golden-flows');
const SUMMARY =
  '32 scenarios: 1 ready, 1 device-only, 1 blocked, 29 pending, 0 needs-review, 0 invalid';

const configModule = () => `export default {
  source: { repo: 'example/stories', path: 'docs/user_stories', ref: 'main' },
  outputDir: '.',
  contract: {
    steps: ${JSON.stringify(path.join(CONTRACT, 'steps'))},
    strings: ${JSON.stringify(path.join(CONTRACT, 'strings.mts'))},
    appMap: ${JSON.stringify(path.join(CONTRACT, 'app-map.mts'))},
    flows: '../flows',
    noShots: [{ match: 'investment flow', requires: 'backend:investments' }],
  },
};
`;

const treeOf = async (root: string) =>
  new Map((await fixtureFiles(root)).map((file) => [file.name, file.bytes]));

describe('story-contract compile, report and run, end to end', () => {
  let root = '';
  let out = '';
  let flows = '';
  let config = '';

  const cli = (...argv: string[]) => {
    const env = {
      ...process.env,
      PATH: `${FAKE_GIT}${path.delimiter}${process.env.PATH}`,
      FAKE_GIT_STORIES: path.join(root, 'stories'),
      FAKE_GIT_SHA: 'e'.repeat(40),
    };
    const result = spawnSync(process.execPath, [MAIN, ...argv, '--config', config], {
      env,
      encoding: 'utf8',
    });
    return { code: result.status, stdout: result.stdout, stderr: result.stderr };
  };

  before(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'story-contract-e2e-'));
    out = path.join(root, 'user-stories');
    flows = path.join(root, 'flows');
    config = path.join(out, 'story-contract.config.mts');
    await cp(FIXTURE_STORIES, path.join(root, 'stories'), { recursive: true });
    await mkdir(out, { recursive: true });
    await writeFile(config, configModule());
    const imported = cli('import');
    assert.equal(imported.code, 0, imported.stderr);
  });

  after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('compiles the golden flows', async () => {
    const result = cli('compile');
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.stdout, `${SUMMARY}\n${flows}: 4 files written, 0 removed\n`);
    if (process.env.UPDATE_GOLDEN) {
      await rm(GOLDEN, { recursive: true, force: true });
      await cp(flows, GOLDEN, { recursive: true });
    }
    assert.deepEqual(await treeOf(flows), await treeOf(GOLDEN));
  });

  it('passes --check, then fails it on an edited or a stale flow, and compile repairs both', async () => {
    assert.equal(cli('compile', '--check').code, 0);
    const flow = path.join(
      flows,
      'settings/settings-044--a-trial-account-has-no-login-methods-group.yaml',
    );
    await writeFile(flow, `${await readFile(flow, 'utf8')}- back\n`);
    await writeFile(path.join(flows, 'settings/settings-999--gone.yaml'), 'x');
    await writeFile(path.join(flows, 'README.md'), "not the compiler's");
    const drift = cli('compile', '--check');
    assert.equal(drift.code, 1);
    assert.equal(
      drift.stderr,
      `error: ${flows} is out of date; run story-contract compile:\n  differs or missing: settings/settings-044--a-trial-account-has-no-login-methods-group.yaml\n  stale: settings/settings-999--gone.yaml\n`,
    );
    const repaired = cli('compile');
    assert.match(repaired.stdout, /: 1 files written, 1 removed\n$/);
    assert.equal(cli('compile', '--check').code, 0);
    assert.ok((await treeOf(flows)).has('README.md'));
  });

  it('fails --strict, listing the pending scenarios', () => {
    const result = cli('compile', '--strict');
    assert.equal(result.code, 1);
    assert.match(
      result.stderr,
      /^error: 29 scenario variants are pending \(--strict\):\n {2}account-001--a-level-1-account "/,
    );
  });

  it('compiles one area or one story without touching the rest', () => {
    const area = cli('compile', '--area', 'security');
    assert.equal(area.code, 0, area.stderr);
    assert.equal(
      area.stdout,
      `2 scenarios: 0 ready, 1 device-only, 0 blocked, 1 pending, 0 needs-review, 0 invalid\n${flows}: 0 files written, 0 removed\n`,
    );
    assert.equal(cli('compile', '--id', 'settings-044', '--check').code, 0);
    assert.equal(cli('compile', '--area', 'nowhere').code, 2);
  });

  it('dry-runs runtime mode into a scratch directory holding exactly the compiled flows', async () => {
    const result = cli('run', '--runtime', '--dry-run');
    assert.equal(result.code, 0, result.stderr);
    const directory = /in (\S+); nothing was executed/.exec(result.stdout)?.[1] ?? '';
    assert.match(
      result.stdout,
      new RegExp(`^${SUMMARY}\\ndry run: 3 plans emitted as 4 files in `),
    );
    try {
      const compiled = await treeOf(flows);
      compiled.delete('README.md');
      assert.deepEqual(await treeOf(directory), compiled);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
    // Running on a device is the unit tests' (scripted adb and maestro): this one stays offline.
    assert.equal(cli('run', '--dry-run').code, 2);
  });

  it('writes the reports, then checks them', async () => {
    const result = cli('report');
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.stdout, `${SUMMARY}\n${out}/reports: 3 files written, 0 removed\n`);
    const status = await readFile(path.join(out, 'reports/status.md'), 'utf8');
    assert.match(status, /\| all \| 32 \| 1 \| 1 \| 1 \| 29 \|/);
    assert.match(
      status,
      /\| `security-001--turning-biometrics-on` \| Turning biometrics on \| needs physical-device:biometrics \| library \|/,
    );
    const pending = await readFile(path.join(out, 'reports/pending-steps.md'), 'utf8');
    assert.match(
      pending,
      /\| # \| Steps \| Pattern \| Example stories \|\n\| --- \| --- \| --- \| --- \|\n\| 1 \| 5 \| When they open the "X" tab \| earn-001, earn-013, map-001 \|/,
    );
    assert.match(pending, /## Text not in the app[\s\S]*\| maria \|/);
    assert.match(
      pending,
      /## Screens the app map cannot reach[\s\S]*\| no path to the screen in the app map: "account" \| account-041 \|/,
    );
    assert.equal(cli('report', '--check').code, 0);
  });

  it('resolves a scenario by its reviewed override, and holds a stale one for review', async () => {
    const index = JSON.parse(await readFile(path.join(out, 'index.json'), 'utf8'));
    const entry = index.stories.find((story: { id: string }) => story.id === 'home-001');
    const file = path.join(out, 'overrides/home-001--custodial-with-a-username.yaml');
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `hash: ${entry.scenarios[0].hash}\nactions:\n  - { kind: back }\n`);
    const compiled = cli('compile');
    assert.equal(compiled.code, 0, compiled.stderr);
    assert.match(compiled.stdout, /^32 scenarios: 2 ready,/);
    const flow = await readFile(
      path.join(flows, 'home/home-001--custodial-with-a-username.yaml'),
      'utf8',
    );
    assert.match(flow, /---\n- launchApp:\n {4}clearState: true\n- back\n$/);
    await writeFile(file, 'hash: sha256:old\nactions:\n  - { kind: back }\n');
    const stale = cli('compile');
    assert.equal(stale.code, 0, stale.stderr);
    assert.match(
      stale.stdout,
      /^32 scenarios: 1 ready, 1 device-only, 1 blocked, 28 pending, 1 needs-review, 0 invalid\n/,
    );
    assert.match(stale.stdout, /: 0 files written, 1 removed\n$/);
    assert.equal(cli('compile', '--check').code, 0);
    assert.equal(cli('report').code, 0);
    const status = await readFile(path.join(out, 'reports/status.md'), 'utf8');
    assert.match(
      status,
      /## Needs review \(1\)\n[\s\S]*\| `home-001--custodial-with-a-username` \| {2}\| override home-001--custodial-with-a-username\.yaml was reviewed against sha256:old, but the scenario is now sha256:[0-9a-f]+: review it again and update its hash \|/,
    );
  });
});
