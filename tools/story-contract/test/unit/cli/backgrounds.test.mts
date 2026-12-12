import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runCli } from '../../../src/cli/run.mts';
import { toText } from '../../../src/domain/text.mts';
import { CLI_CONFIG, CLI_DIR, contractRuntime } from '../../support/contract.mts';
import { FIXTURE_PATH, FIXTURE_SHA, fixtureFiles, fixtureGit } from '../../support/fakes.mts';

/** The fixture stories in one namespace, by an area rule, each needing a Background. */
const CONTRACT = {
  namespaces: {
    tag: 'account',
    values: { custodial: 'Hosted.' },
    overrides: 'namespaces.json',
    rules: [
      { name: 'given', namespaces: ['custodial'], given: /custodial account/ },
      { name: 'home', namespaces: ['custodial'], area: 'home' },
    ],
  },
  background: {
    required: true,
    setsNamespace: true,
    givens: { custodial: 'I am logged in to a custodial account' },
  },
};

describe('backgrounds command', () => {
  it('drafts the Backgrounds into the area files of the imported commit, and writes the report', async () => {
    const { runtime } = await contractRuntime(CONTRACT);
    // git serves the fixture stories, where the config says they are.
    const loadModule = async (file: string) => {
      const loaded = (await runtime.loadModule(file)) as { default: Record<string, unknown> };
      return file === CLI_CONFIG
        ? {
            default: { ...loaded.default, source: { repo: 'example/stories', path: FIXTURE_PATH } },
          }
        : loaded;
    };
    const withGit = {
      ...runtime,
      loadModule,
      runner: fixtureGit(runtime.fs, await fixtureFiles()),
    };
    const exit = await runCli(['backgrounds', '--config', CLI_CONFIG], withGit);
    assert.equal(exit, 0, JSON.stringify(runtime.logger.lines.slice(-2)));
    const report = toText(
      runtime.fs.files.get(`${CLI_DIR}/reports/backgrounds.md`) ?? new Uint8Array(),
    );
    assert.match(report, new RegExp(`at ${FIXTURE_SHA.slice(0, 12)}`));
    assert.match(
      report,
      /### Given I am logged in to a custodial account \(7\)\n\naccount-001, card-001, home-001, home-040, people-001, settings-001, settings-044\n/,
    );
    assert.match(
      toText(runtime.fs.files.get(`${CLI_DIR}/.cache/backgrounds/home.md`) ?? new Uint8Array()),
      / {2}Background:\n {4}Given I am logged in to a custodial account\n/,
    );
    assert.match(
      String(runtime.logger.lines.at(-1)?.[1]),
      /^backgrounds: 7 drafted into 5 area files in /,
    );
  });

  it('needs an import to draft against', async () => {
    const { runtime } = await contractRuntime(CONTRACT);
    runtime.fs.files.delete(`${CLI_DIR}/source.json`);
    assert.equal(await runCli(['backgrounds', '--config', CLI_CONFIG], runtime), 1);
    assert.match(
      String(runtime.logger.lines.at(-1)?.[1]),
      /has no source\.json: run the import first/,
    );
  });
});
