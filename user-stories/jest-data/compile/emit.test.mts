import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { type Io, main } from './emit.mts';
import type { Plan } from './plans.mts';

const plan = (storyId: string, overrides: Partial<Plan> = {}): Plan => ({
  storyId,
  area: 'send',
  namespace: 'custodial',
  fixture: null,
  scenario: 'Pay',
  slug: 'pay',
  scenarioHash: 'sha256:x',
  actions: [{ kind: 'back' }],
  requirements: [],
  status: { kind: 'ready', reason: '' },
  ...overrides,
});

const STORY = 'custodial/send/send-001--pay.story.spec.tsx';

describe('emit.mts', () => {
  let root: string;
  let said: { out: string[]; err: string[] };
  let askedFor: readonly string[];

  const io = (plans: Plan[], pending: string[] = []): Io => ({
    root,
    app: join(root, 'app'),
    stories: join(root, 'stories'),
    readPlans: async (alsoHas) => {
      askedFor = alsoHas;
      return { plans, pending, fixtureFlows: { account: 'fixtures/account.yaml' } };
    },
    out: (line) => void said.out.push(line),
    err: (line) => void said.err.push(line),
  });
  const put = (path: string, text: string): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const written = (): string[] =>
    readdirSync(join(root, 'stories'), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(join(root, 'stories').length + 1))
      .sort();
  const read = (path: string): string => readFileSync(join(root, 'stories', path), 'utf8');

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'emit-'));
    said = { out: [], err: [] };
    put('app/exclusive.json', '[{ "fixture": "account", "param": "username" }]');
    put('app/builds.json', '{ "release": ["backend:bundled-js"] }');
    put('app/hardware.json', '{ "stories": {} }');
    put(
      'app/iphone.json',
      '{ "words": [], "labels": {}, "swipesBack": {}, "tapsBack": {}, "androidOnly": { "send-005": "it is about the back key" } }',
    );
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  describe('writing', () => {
    it("writes a test per plan and the fixtures' flows, and counts what it marked", async () => {
      const code = await main(
        [],
        io([
          plan('send-001'),
          plan('send-002', { requirements: [{ kind: 'physical-device:nfc', reason: 'x' }] }),
          plan('send-003', { status: { kind: 'blocked', reason: 'needs backend:x' } }),
          plan('send-004', {
            actions: [{ kind: 'runFixture', name: 'account', params: { username: 'maria' } }],
          }),
          plan('send-005'),
          plan('send-006', { requirements: [{ kind: 'backend:bundled-js', reason: 'x' }] }),
          plan('send-007', { requirements: [{ kind: 'platform:ios', reason: 'x' }] }),
        ]),
      );
      assert.equal(code, 0);
      assert.deepEqual(said.err, []);
      assert.deepEqual(said.out, [
        '7 story tests written under stories: 1 need a physical phone (skipped), 1 need what the setup lacks (skipped), 1 run one at a time (.serial), 1 run on Android only, 1 run on an iPhone only, 1 run on a release build',
      ]);
      assert.deepEqual(written(), [
        STORY,
        'custodial/send/send-002--pay.story.spec.tsx',
        'custodial/send/send-003--pay.story.spec.tsx',
        'custodial/send/send-004--pay.serial.story.spec.tsx',
        'custodial/send/send-005--pay.story.spec.tsx',
        'custodial/send/send-006--pay.story.spec.tsx',
        'custodial/send/send-007--pay.story.spec.tsx',
        'fixture-flows.json',
      ]);
      assert.match(read(STORY), /await app\.back\(\);/);
      assert.equal(read('fixture-flows.json'), '{\n  "account": "fixtures/account.yaml"\n}\n');
    });

    it('asks for the plans with what a release build answers added', async () => {
      await main([], io([]));
      assert.deepEqual(askedFor, ['backend:bundled-js']);
    });

    it('takes away the test of a story that is gone', async () => {
      put('stories/custodial/send/send-000--gone.story.spec.tsx', 'old');
      await main([], io([plan('send-001')]));
      assert.deepEqual(written(), [STORY, 'fixture-flows.json']);
    });

    it('names the scenarios that have no plan, and so no test', async () => {
      assert.equal(await main([], io([plan('send-001')], ['send-009: Refund'])), 0);
      assert.deepEqual(said.err, [
        '1 scenarios have no plan yet, and so no test: send-009: Refund',
      ]);
    });

    it('fails when two plans would be one file, and leaves the folder as it was', async () => {
      put(`stories/${STORY}`, 'old');
      await assert.rejects(
        main([], io([plan('send-001'), plan('send-001')])),
        /two plans would be written to custodial\/send\/send-001--pay\.story\.spec\.tsx/,
      );
      assert.equal(read(STORY), 'old');
    });
  });

  describe('--check', () => {
    it('passes when the folder is what the generator gives', async () => {
      await main([], io([plan('send-001')]));
      said.out = [];
      assert.equal(await main(['--check'], io([plan('send-001')])), 0);
      assert.deepEqual(said, { out: ['stories is up to date (1 story tests)'], err: [] });
    });

    it('fails and names what is missing, stale and extra, and writes nothing', async () => {
      await main([], io([plan('send-001'), plan('send-002')]));
      put(`stories/${STORY}`, 'edited by hand');
      assert.equal(await main(['--check'], io([plan('send-001'), plan('send-003')])), 1);
      assert.deepEqual(said.err, [
        [
          'stories is not what the generator gives: run node user-stories/jest-data/compile/emit.mts',
          '  stale: custodial/send/send-001--pay.story.spec.tsx',
          '  missing: custodial/send/send-003--pay.story.spec.tsx',
          '  extra: custodial/send/send-002--pay.story.spec.tsx',
        ].join('\n'),
      ]);
      assert.equal(read(STORY), 'edited by hand');
      assert.deepEqual(written(), [
        STORY,
        'custodial/send/send-002--pay.story.spec.tsx',
        'fixture-flows.json',
      ]);
    });

    it('fails, naming every file, when there is no folder at all', async () => {
      assert.equal(await main(['--check'], io([plan('send-001')])), 1);
      assert.match(said.err.join('\n'), /missing: custodial\/send\/send-001--pay/);
      assert.match(said.err.join('\n'), /missing: fixture-flows\.json/);
    });
  });

  it('refuses an argument it does not know, before it reads or writes anything', async () => {
    put(`stories/${STORY}`, 'old');
    assert.equal(await main(['--verify'], io([])), 2);
    assert.deepEqual(said.err, ['usage: emit.mts [--check] (not --verify)']);
    assert.equal(read(STORY), 'old');
  });

  describe('run as a program', () => {
    const run = (argument: string) =>
      spawnSync(process.execPath, [join(import.meta.dirname, 'emit.mts'), argument], {
        cwd: join(import.meta.dirname, '../../..'),
        encoding: 'utf8',
      });

    it("finds the app's own story tests up to date", () => {
      const result = run('--check');
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /user-stories\/jest-data\/stories is up to date/);
    });

    it('exits with what went wrong on stderr', () => {
      const result = run('--nope');
      assert.equal(result.status, 2);
      assert.equal(result.stderr, 'usage: emit.mts [--check] (not --nope)\n');
    });
  });
});
