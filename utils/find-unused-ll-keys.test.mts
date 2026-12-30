import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { findUnusedKeys, parseLocalizationFile, scanDirectory } from './find-unused-ll-keys.mts';

const SCRIPT = fileURLToPath(new URL('./find-unused-ll-keys.mts', import.meta.url));

// Every branch of the key extraction: nested objects, a quoted key and a
// shorthand property (both skipped), a declaration that is not `en`, a
// destructuring, an `en` without an initializer and one that is not an object.
const LOCALE = `const other = { ignored: 'x' };
const { destructured } = { destructured: 1 };
let en;
var en = 'not an object';
const shorthand = 'y';
const en = {
  common: { ok: 'OK', cancel: 'Cancel' },
  HomeScreen: { title: 'Home', nested: { deep: 'Deep' } },
  EarnScreen: { lesson: 'Lesson' },
  NotificationSettingsScreen: { title: 'Notifications' },
  'quoted-key': 'skipped',
  shorthand,
  topLevel: 'Top',
};
export default en;
function noop() {}
noop();
`;

const USAGE = `export const a = () => LL.common.ok();
export const b = (translate) => translate.HomeScreen.title({ x: 1 });
`;
const MORE_USAGE = 'export const c = (translations) => translations.HomeScreen.nested.deep();\n';

let root: string;

function write(relative: string, content: string): string {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'find-unused-ll-keys-'));
  write('app/i18n/en/index.ts', LOCALE);
  write('app/screens/home.tsx', USAGE);
  write('app/screens/deeper/more.js', MORE_USAGE);
  write('app/assets/readme.md', 'LL.common.cancel()\n');
});

after(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('parseLocalizationFile', () => {
  it('lists every identifier key of the en object, nested ones as dotted paths', () => {
    assert.deepEqual(parseLocalizationFile(path.join(root, 'app/i18n/en/index.ts')), [
      'common',
      'common.ok',
      'common.cancel',
      'HomeScreen',
      'HomeScreen.title',
      'HomeScreen.nested',
      'HomeScreen.nested.deep',
      'EarnScreen',
      'EarnScreen.lesson',
      'NotificationSettingsScreen',
      'NotificationSettingsScreen.title',
      'topLevel',
    ]);
  });

  it('returns no keys when the file declares no en object', () => {
    assert.deepEqual(parseLocalizationFile(write('no-en/index.ts', 'export const fr = {};\n')), []);
  });

  it('surfaces the error TypeScript throws for a file it cannot place', () => {
    assert.throws(
      () => parseLocalizationFile(path.join(root, 'missing/index.ts')),
      /no project found for opened file/,
    );
  });

  it('throws its own error, and still closes the api, when no project holds the file', () => {
    let closed = false;
    const api = {
      createSnapshot: () => ({ getDefaultProjectForFile: () => undefined }),
      close: () => {
        closed = true;
      },
    } as unknown as Parameters<typeof parseLocalizationFile>[1];
    assert.throws(
      () => parseLocalizationFile('some/index.ts', api),
      new Error('TypeScript found no project containing some/index.ts'),
    );
    assert.equal(closed, true);
  });
});

describe('scanDirectory', () => {
  it('visits script files recursively and skips everything else', () => {
    const seen: string[] = [];
    scanDirectory(path.join(root, 'app'), (file) => seen.push(path.relative(root, file)));
    assert.deepEqual(seen.sort(), [
      path.join('app', 'i18n', 'en', 'index.ts'),
      path.join('app', 'screens', 'deeper', 'more.js'),
      path.join('app', 'screens', 'home.tsx'),
    ]);
  });
});

describe('findUnusedKeys', () => {
  it('reports nested keys no source file calls, minus the excluded sections', () => {
    assert.deepEqual(
      findUnusedKeys(path.join(root, 'app/i18n/en/index.ts'), path.join(root, 'app')),
      ['common.cancel', 'HomeScreen.nested'],
    );
  });
});

describe('command line', () => {
  it('reads app/i18n/en/index.ts under the working directory and prints the report', () => {
    const output = execFileSync(process.execPath, [SCRIPT], { cwd: root, encoding: 'utf8' });
    assert.equal(output, "Unused Keys: [ 'common.cancel', 'HomeScreen.nested' ]\n");
  });
});
