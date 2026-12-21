import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_RAW_EXPORT_PATH,
  exportTranslationsForLocale,
  resolveArgs,
} from './export-language.mts';

const scriptPath = fileURLToPath(new URL('./export-language.mts', import.meta.url));
const repoRoot = path.resolve(path.dirname(scriptPath), '..');

let tmp = '';
before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'export-language-'));
});
after(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

// The script writes with the callback form of fs.writeFile and does not wait
// for it, so the test waits until the file holds the expected bytes.
const waitForFile = async (filePath: string, expected: string) => {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (fs.existsSync(filePath) && fs.readFileSync(filePath, 'utf8') === expected) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail(`${filePath} never held the expected content`);
};

describe('resolveArgs', () => {
  it('defaults to en and the source directory', () => {
    assert.deepEqual(resolveArgs(['node', 'script']), {
      locale: 'en',
      exportDirectory: `${DEFAULT_RAW_EXPORT_PATH}/source`,
    });
  });

  it('sends other locales to the translations directory', () => {
    assert.deepEqual(resolveArgs(['node', 'script', 'de']), {
      locale: 'de',
      exportDirectory: `${DEFAULT_RAW_EXPORT_PATH}/translations`,
    });
  });

  it('uses the directory given', () => {
    assert.deepEqual(resolveArgs(['node', 'script', 'es', '/some/dir']), {
      locale: 'es',
      exportDirectory: '/some/dir',
    });
  });

  it('points at app/i18n/raw-i18n', () => {
    assert.equal(path.resolve(DEFAULT_RAW_EXPORT_PATH), path.join(repoRoot, 'app/i18n/raw-i18n'));
  });
});

describe('exportTranslationsForLocale', () => {
  it('writes a single translation as 4-space JSON with a trailing newline', async () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'single-'));
    const translation = { greeting: 'Hello', nested: { name: '{name}' } };
    const written = await exportTranslationsForLocale('en', dir, async (locale) => {
      assert.equal(locale, 'en');
      return { translations: translation };
    });
    assert.equal(written, true);
    await waitForFile(path.join(dir, 'en.json'), `${JSON.stringify(translation, null, 4)}\n`);
  });

  it('writes the first translation when the reader returns a list', async () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'list-'));
    const written = await exportTranslationsForLocale('de', dir, async () => ({
      translations: [{ greeting: 'Hallo' }, { greeting: 'ignored' }],
    }));
    assert.equal(written, true);
    await waitForFile(
      path.join(dir, 'de.json'),
      `${JSON.stringify({ greeting: 'Hallo' }, null, 4)}\n`,
    );
  });

  it('writes nothing when there is no translation', async () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'empty-'));
    assert.equal(
      await exportTranslationsForLocale('fr', dir, async () => ({ translations: [] })),
      false,
    );
    assert.equal(
      await exportTranslationsForLocale('fr', dir, async () => ({ translations: undefined })),
      false,
    );
    assert.deepEqual(fs.readdirSync(dir), []);
  });
});

describe('command line', () => {
  const run = (args: string[]) =>
    spawnSync(process.execPath, [scriptPath, ...args], { cwd: repoRoot, encoding: 'utf8' });

  it('exports the real en translation into the directory given', () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'cli-'));
    const result = run(['en', dir]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /exporting translations for locale 'en' completed/);
    const expected = fs.readFileSync(
      path.join(repoRoot, 'app/i18n/raw-i18n/source/en.json'),
      'utf8',
    );
    assert.equal(fs.readFileSync(path.join(dir, 'en.json'), 'utf8'), expected);
  });

  it('logs and throws when the directory cannot be written', () => {
    const missing = path.join(tmp, 'does-not-exist');
    const result = run(['en', missing]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /ENOENT/);
    assert.equal(fs.existsSync(missing), false);
  });
});
