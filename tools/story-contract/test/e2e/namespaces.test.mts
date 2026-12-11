import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FIXTURE_STORIES, FIXTURES, fixtureFiles } from '../support/fakes.mts';

/*
 * Namespaces through the real CLI: the fixture stories classified by a rule and a reviewed
 * overlay, compiled into namespace folders with their tag, reported by namespace, and an app
 * map whose path to Settings holds for custodial accounts only.
 */

const MAIN = fileURLToPath(new URL('../../src/cli/main.mts', import.meta.url));
const FAKE_GIT = fileURLToPath(new URL('./fake-git/', import.meta.url));
const CONTRACT = path.join(FIXTURES, 'contract');
const SECURITY = 'security-001--turning-biometrics-on';

const configModule = () => `export default {
  source: { repo: 'example/stories', path: 'docs/user_stories', ref: 'main' },
  outputDir: '.',
  contract: {
    steps: ${JSON.stringify(path.join(CONTRACT, 'steps'))},
    strings: ${JSON.stringify(path.join(CONTRACT, 'strings.mts'))},
    appMap: 'app-map.mts',
    flows: '../flows',
    noShots: [{ match: 'investment flow', requires: 'backend:investments' }],
    namespaces: {
      tag: 'account',
      values: {
        custodial: 'A hosted account.',
        'non-custodial': 'A self-hosted wallet.',
        'logged-out': 'No account yet.',
        any: 'Every kind alike.',
      },
      overrides: 'namespaces.overrides.json',
      rules: [{ name: 'custodial Given', namespace: 'custodial', given: /(?<!non-)custodial account/i }],
    },
  },
};
`;

/** The fixture map, with the path to Settings holding for custodial accounts only. */
const appMapModule = () => `import map from ${JSON.stringify(path.join(CONTRACT, 'app-map.mts'))};
export default {
  ...map,
  screens: map.screens.map((screen) =>
    screen.route === 'settings' ? { ...screen, reach: { ...screen.reach, namespaces: ['custodial'] } } : screen,
  ),
};
`;

describe('story-contract namespaces, end to end', () => {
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

  const overlay = async (hash: string) => {
    const scenarios = {
      [SECURITY]: { namespace: 'custodial', hash, why: 'Settings exist only for an account.' },
    };
    await writeFile(path.join(out, 'namespaces.overrides.json'), JSON.stringify({ scenarios }));
  };

  before(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'story-contract-namespaces-'));
    out = path.join(root, 'user-stories');
    flows = path.join(root, 'flows');
    config = path.join(out, 'story-contract.config.mts');
    await cp(FIXTURE_STORIES, path.join(root, 'stories'), { recursive: true });
    await mkdir(out, { recursive: true });
    await writeFile(config, configModule());
    await writeFile(path.join(out, 'app-map.mts'), appMapModule());
    const imported = cli('import');
    assert.equal(imported.code, 0, imported.stderr);
  });

  after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('compiles each flow into its namespace folder, tagged, and declines a path not for it', async () => {
    const result = cli('compile');
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /^32 scenarios: 1 ready, 0 device-only, 1 blocked, 30 pending\n/);
    const tree = new Map((await fixtureFiles(flows)).map((file) => [file.name, file.bytes]));
    assert.deepEqual(
      [...tree.keys()],
      [
        'config.yaml',
        'custodial/settings/settings-044--a-trial-account-has-no-login-methods-group.yaml',
        'unclassified/receive/receive-028--an-invoice.yaml',
      ],
    );
    const flow = await readFile(
      path.join(
        flows,
        'custodial/settings/settings-044--a-trial-account-has-no-login-methods-group.yaml',
      ),
      'utf8',
    );
    assert.match(flow, /\n {2}- account:custodial\n---\n/);
    assert.match(await readFile(path.join(flows, 'config.yaml'), 'utf8'), /- "\*\/\*\/\*\.yaml"/);
    assert.equal(cli('report').code, 0);
    const json = JSON.parse(await readFile(path.join(out, 'reports/status.json'), 'utf8'));
    const security = json.scenarios.find((row: { flow: string }) => row.flow === SECURITY);
    assert.deepEqual([security.namespace, security.classifiedBy], ['unclassified', null]);
    assert.deepEqual(security.pending, [
      'no path to the screen for the unclassified namespace in the app map: "Security and Privacy" (Given I am on "Security and Privacy" with "Biometric" off)',
    ]);
    const status = await readFile(path.join(out, 'reports/status.md'), 'utf8');
    assert.match(status, /## By namespace\n\n[\s\S]*\| custodial \| 6 \| 1 \| 0 \| 0 \| 5 \|\n/);
    assert.match(status, /\| rule: custodial Given \| 6 \|\n/);
    assert.match(
      status,
      /Unclassified \(26\):[\s\S]*… and 6 more scenarios \(see status\.json\)\./,
    );
  });

  it('takes a reviewed overlay entry over the rules, and fails once the scenario has moved on', async () => {
    const index = JSON.parse(await readFile(path.join(out, 'index.json'), 'utf8'));
    const entry = index.stories.find((story: { id: string }) => story.id === 'security-001');
    await overlay(entry.scenarios[0].hash);
    const compiled = cli('compile');
    assert.equal(compiled.code, 0, compiled.stderr);
    assert.match(compiled.stdout, /^32 scenarios: 1 ready, 1 device-only, 1 blocked, 29 pending\n/);
    const flow = await readFile(path.join(flows, `custodial/security/${SECURITY}.yaml`), 'utf8');
    assert.match(flow, /\n {2}- account:custodial\n {2}- device\n---\n/);
    await overlay('sha256:old');
    const stale = cli('compile');
    assert.equal(stale.code, 1);
    assert.match(
      stale.stderr,
      /^error: the namespace overlay's security-001--turning-biometrics-on was reviewed against sha256:old/,
    );
  });
});
