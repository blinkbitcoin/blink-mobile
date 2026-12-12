import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { startFixtureServer } from '../../../src/adapters/http-fixture-server.mts';
import { fail } from '../../../src/domain/errors.mts';
import { recordingLogger } from '../../support/fakes.mts';

const post = (url: string, body: string, method = 'POST') =>
  fetch(`${url}/fixture`, { method, body: method === 'GET' ? null : body });

describe('startFixtureServer', () => {
  it('answers a fixture’s result, a refused request and a failed fixture', async () => {
    const logger = recordingLogger();
    const server = await startFixtureServer(
      {
        '/fixture': async (body) => {
          const { name } = (body ?? {}) as { name?: string };
          if (name === 'refused') fail('fixture', 'no such fixture');
          if (name === 'broken') throw new Error('backend down');
          return { phone: '+50370000001', body };
        },
        '/story': async () => ({ story: 'x' }),
      },
      logger,
      0,
    );
    try {
      assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+$/);
      const ok = await post(server.url, JSON.stringify({ name: 'account' }));
      assert.equal(ok.status, 200);
      assert.equal(ok.headers.get('content-type'), 'application/json');
      assert.deepEqual(await ok.json(), { phone: '+50370000001', body: { name: 'account' } });

      const unreadable = await post(server.url, '{');
      assert.deepEqual(await unreadable.json(), { phone: '+50370000001', body: null });

      const refused = await post(server.url, JSON.stringify({ name: 'refused' }));
      assert.equal(refused.status, 400);
      assert.deepEqual(await refused.json(), { error: 'no such fixture' });

      const broken = await post(server.url, JSON.stringify({ name: 'broken' }));
      assert.equal(broken.status, 500);
      assert.deepEqual(await broken.json(), { error: 'backend down' });
      assert.deepEqual(logger.lines.at(-1), ['error', 'fixture failed: backend down']);

      const wrong = await post(server.url, '', 'GET');
      assert.equal(wrong.status, 404);
      assert.deepEqual(await wrong.json(), { error: 'only POST /fixture, /story' });

      const story = await fetch(`${server.url}/story`, { method: 'POST', body: '{}' });
      assert.deepEqual(await story.json(), { story: 'x' });
      const elsewhere = await fetch(`${server.url}/toString`, { method: 'POST', body: '{}' });
      assert.equal(elsewhere.status, 404);
    } finally {
      await server.close();
    }
  });

  it('fails to start on a port that is taken', async () => {
    const first = await startFixtureServer({}, recordingLogger(), 0);
    try {
      const port = Number(new URL(first.url).port);
      await assert.rejects(startFixtureServer({}, recordingLogger(), port), {
        code: 'EADDRINUSE',
      });
    } finally {
      await first.close();
    }
  });
});
