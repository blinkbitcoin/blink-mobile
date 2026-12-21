import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fetchAllCountries, fetchJSON, main, normalizeCountry } from './fetch-address-metadata.mts';

const SCRIPT = fileURLToPath(new URL('./fetch-address-metadata.mts', import.meta.url));
const API = 'https://chromium-i18n.appspot.com/ssl-address/data';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

// A fake fetch serving the given URL → body map; unknown URLs answer 404.
const fakeFetch = (routes: Record<string, unknown>, calls: string[] = []) => {
  return async (url: string) => {
    calls.push(url);
    return url in routes ? jsonResponse(routes[url]) : jsonResponse({}, 404);
  };
};

// Records what the script writes to stdout and keeps it out of the test output.
const captureStdout = (t: TestContext) => {
  const out: string[] = [];
  const original = process.stdout.write.bind(process.stdout);
  t.mock.method(process.stdout, 'write', (chunk: unknown, ...rest: unknown[]) => {
    if (typeof chunk === 'string') {
      out.push(chunk);
      return true;
    }
    return (original as (...args: unknown[]) => boolean)(chunk, ...rest);
  });
  return out;
};

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fetch-address-metadata-'));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('fetchJSON', () => {
  it('returns the parsed body of an OK response', async () => {
    const calls: string[] = [];
    const body = await fetchJSON<{ a: number }>('u', fakeFetch({ u: { a: 1 } }, calls));
    assert.deepEqual(body, { a: 1 });
    assert.deepEqual(calls, ['u']);
  });

  it('throws with the status and URL on a non-OK response', async () => {
    await assert.rejects(fetchJSON('missing', fakeFetch({})), {
      message: 'HTTP 404 for missing',
    });
  });
});

describe('normalizeCountry', () => {
  it('keeps only key and name when nothing else is set', () => {
    assert.deepEqual(normalizeCountry({ key: 'XX', name: 'X', fmt: '', sub_keys: '' }), {
      key: 'XX',
      name: 'X',
    });
  });

  it('renames snake_case fields and splits the sub-key lists', () => {
    assert.deepEqual(
      normalizeCountry({
        key: 'US',
        name: 'UNITED STATES',
        fmt: '%N%n%A',
        require: 'ACSZ',
        zip: '\\d{5}',
        zipex: '95014',
        upper: 'CS',
        zip_name_type: 'zip',
        state_name_type: 'state',
        sub_keys: 'AL~AK',
        sub_names: 'Alabama~Alaska',
      }),
      {
        key: 'US',
        name: 'UNITED STATES',
        fmt: '%N%n%A',
        require: 'ACSZ',
        zip: '\\d{5}',
        zipex: '95014',
        upper: 'CS',
        zipNameType: 'zip',
        stateNameType: 'state',
        subKeys: ['AL', 'AK'],
        subNames: ['Alabama', 'Alaska'],
      },
    );
  });

  it('uses the sub-keys as names when sub_names is missing', () => {
    assert.deepEqual(normalizeCountry({ key: 'JP', name: 'JAPAN', sub_keys: 'A~B' }), {
      key: 'JP',
      name: 'JAPAN',
      subKeys: ['A', 'B'],
      subNames: ['A', 'B'],
    });
  });
});

describe('fetchAllCountries', () => {
  it('fetches every code in batches of ten, in order, reporting progress', async (t) => {
    const out = captureStdout(t);
    const codes = Array.from({ length: 12 }, (_, i) => `C${i}`);
    const routes = Object.fromEntries(
      codes.map((code) => [`${API}/${code}`, { key: code, name: code }]),
    );
    const result = await fetchAllCountries(codes, fakeFetch(routes));
    assert.deepEqual(
      result.map((entry) => entry.key),
      codes,
    );
    assert.deepEqual(out, ['  fetched 10/12\r', '  fetched 12/12\r', '\n']);
  });
});

describe('main', () => {
  it('writes the normalized countries and fallback to the output path', async (t) => {
    const out = captureStdout(t);
    const outputPath = path.join(tmp, 'data.json');
    await main({
      outputPath,
      fetchFn: fakeFetch({
        [API]: { countries: 'SE~US' },
        [`${API}/SE`]: { key: 'SE', name: 'SWEDEN', zip_name_type: 'postal' },
        [`${API}/US`]: { key: 'US', name: 'UNITED STATES', sub_keys: 'AL' },
        [`${API}/ZZ`]: { key: 'ZZ', name: 'ZZ-NAME', fmt: '%A' },
      }),
    });

    const text = fs.readFileSync(outputPath, 'utf8');
    assert.ok(text.endsWith('}\n'));
    const written = JSON.parse(text);
    assert.match(written.generated, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(written, {
      generated: written.generated,
      fallback: { key: 'ZZ', name: 'ZZ-NAME', fmt: '%A' },
      countries: {
        SE: { key: 'SE', name: 'SWEDEN', zipNameType: 'postal' },
        US: { key: 'US', name: 'UNITED STATES', subKeys: ['AL'], subNames: ['AL'] },
      },
    });
    assert.equal(text, `${JSON.stringify(written, null, 2)}\n`);
    assert.deepEqual(out, [
      'Fetching country list...\n',
      'Fetching metadata for 2 countries...\n',
      '  fetched 2/2\r',
      '\n',
      'Fetching fallback (ZZ)...\n',
      `Done! 2 countries → ${outputPath}\n`,
    ]);
  });

  it('defaults the fallback key and name when the ZZ entry lacks them', async (t) => {
    captureStdout(t);
    const outputPath = path.join(tmp, 'data.json');
    await main({
      outputPath,
      fetchFn: fakeFetch({
        [API]: { countries: 'SE' },
        [`${API}/SE`]: { key: 'SE', name: 'SWEDEN' },
        [`${API}/ZZ`]: { zip: '\\d+' },
      }),
    });
    const written = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
    assert.deepEqual(written.fallback, { key: 'ZZ', name: 'DEFAULT', zip: '\\d+' });
  });

  it('rejects without writing when a fetch fails', async (t) => {
    captureStdout(t);
    const outputPath = path.join(tmp, 'data.json');
    await assert.rejects(main({ outputPath, fetchFn: fakeFetch({}) }), {
      message: `HTTP 404 for ${API}`,
    });
    assert.equal(fs.existsSync(outputPath), false);
  });
});

describe('command line', () => {
  it('prints the error and exits 1 when the download fails', () => {
    // The CLI always writes the real data.json, so the child only runs the failure path:
    // a preloaded stub replaces fetch with a 503 so no request leaves the machine.
    const stub = `data:text/javascript,globalThis.fetch=async()=>new Response('',{status:503})`;
    const result = spawnSync(process.execPath, ['--import', stub, SCRIPT], {
      cwd: tmp,
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, 'Fetching country list...\n');
    assert.match(result.stderr, new RegExp(`Error: HTTP 503 for ${API}`));
  });

  it('runs nothing when imported', () => {
    const result = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', `await import(${JSON.stringify(SCRIPT)})`],
      { cwd: tmp, encoding: 'utf8' },
    );
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '');
  });
});
