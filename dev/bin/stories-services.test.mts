import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BASHES, sandbox } from './testing/fake-tools.mts';

const SCRIPT = 'dev/bin/stories-services.sh';

for (const { path, version } of BASHES)
  describe(`stories-services.sh on bash ${version}`, () => {
    const box = (curl: string) => {
      const here = sandbox(path, [SCRIPT]);
      here.tool('curl', curl);
      return here;
    };

    it("says nothing when every server of Breez's test network answers, whatever it answers", () => {
      const { run, calls } = box('printf 405');
      const { status, stdout } = run(SCRIPT, [], { STORIES_ADAPTER: 'jest' });
      assert.deepEqual([status, stdout], [0, '']);
      assert.equal(calls().length, 5);
    });

    it('names each server that does not answer, or answers with an error of its own', () => {
      const { run } = box(
        'case "$*" in *datasync*) printf 000; exit 28 ;; *api.lightspark*) printf 503 ;; *) printf 404 ;; esac',
      );
      const { status, stdout } = run(SCRIPT, [], { STORIES_ADAPTER: 'jest' });
      assert.equal(status, 1);
      assert.equal(
        stdout,
        "Breez's test network: api.lightspark.com does not answer\n" +
          "Breez's test network: datasync.breez.technology does not answer\n",
      );
    });

    it('asks nothing when no story of the run leaves the machine', () => {
      const { run, calls } = box('exit 1');
      const runs: Record<string, string>[] = [
        {},
        { STORIES_ADAPTER: 'browser' },
        { STORIES_ADAPTER: 'jest', STORIES_WITHOUT: 'other credentials:breez' },
      ];
      for (const env of runs) assert.equal(run(SCRIPT, [], env).status, 0);
      assert.deepEqual(calls(), []);
    });
  });
