import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import vm from 'node:vm';

/* The story marker runs in Maestro's JavaScript engine: here in a bare context, as there. */

const SCRIPT = await readFile(new URL('../../../maestro/story-start.js', import.meta.url), 'utf8');

type Response = { readonly status: number; readonly body: string };

const run = (env: Record<string, string>, response: Response = { status: 200, body: '{}' }) => {
  const calls: { url: string; body: string }[] = [];
  const http = {
    post: (url: string, options: { body: string }) => {
      calls.push({ url, body: options.body });
      return response;
    },
  };
  vm.runInNewContext(SCRIPT, { ...env, http, JSON, Error });
  return calls;
};

const STORY = 'custodial/send/send-001--pay';

describe('maestro/story-start.js', () => {
  it('tells the service which story the flow is when the run collects coverage', () => {
    const calls = run({
      STORY,
      PHASE: 'steps',
      STORY_COVERAGE: '1',
      STORY_FIXTURES_URL: 'http://127.0.0.1:9',
    });
    assert.equal(calls[0]?.url, 'http://127.0.0.1:9/story');
    assert.deepEqual(JSON.parse(calls[0]?.body ?? ''), { story: STORY, phase: 'steps' });
    assert.equal(
      run({ STORY, PHASE: 'setup', STORY_COVERAGE: '1' })[0]?.url,
      'http://127.0.0.1:4010/story',
    );
    assert.equal(
      run({ STORY, PHASE: 'setup', STORY_COVERAGE: '1', STORY_FIXTURES_URL: '' })[0]?.url,
      'http://127.0.0.1:4010/story',
    );
  });

  it('does nothing when the run does not collect coverage', () => {
    assert.deepEqual(run({ STORY }), []);
    assert.deepEqual(run({ STORY, STORY_COVERAGE: '0' }), []);
  });

  it('fails the flow when the service refuses the marker', () => {
    assert.throws(
      () =>
        run(
          { STORY, PHASE: 'setup', STORY_COVERAGE: '1' },
          { status: 404, body: 'only POST /fixture' },
        ),
      /story marker "custodial\/send\/send-001--pay" \(setup\) failed \(404\): only POST \/fixture/,
    );
  });
});
