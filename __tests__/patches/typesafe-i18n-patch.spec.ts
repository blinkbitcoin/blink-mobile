import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Pins the typesafe-i18n patch. TypeScript 7 ships no compiler API, so the generator
 * (pnpm typesafe-i18n), the exporter (typesafe-i18n:export, check:generated) and the
 * importer can no longer compile the base locale with ts.createProgram. The patch
 * makes each of them import the .ts source and leave the types to Node. The artifact
 * under test is a source patch, so source-coupling here is intentional.
 */

const REPO_ROOT = join(__dirname, '..', '..');
const PKG = 'typesafe-i18n';
const BUNDLES = [
  'cli/typesafe-i18n.mjs',
  'exporter/index.mjs',
  'exporter/index.cjs',
  'importer/index.mjs',
  'importer/index.cjs',
];

const installedVersion = (): string =>
  JSON.parse(readFileSync(join(REPO_ROOT, 'node_modules', PKG, 'package.json'), 'utf8')).version;

const patchVersion = (): string => {
  const file = readdirSync(join(REPO_ROOT, 'patches')).find(
    (name) => name.startsWith(`${PKG}@`) && name.endsWith('.patch'),
  );
  if (!file) throw new Error(`No patch file found for ${PKG}`);
  return file.slice(`${PKG}@`.length, -'.patch'.length);
};

const bundle = (path: string): string =>
  readFileSync(join(REPO_ROOT, 'node_modules', PKG, path), 'utf8');

describe('typesafe-i18n TypeScript 7 patch', () => {
  it('targets the installed package version (bumping the dep without re-pinning fails here)', () => {
    expect(patchVersion()).toBe(installedVersion());
  });

  it.each(BUNDLES)('%s no longer calls the TypeScript compiler API', (path) => {
    expect(bundle(path)).not.toMatch(/createProgram\(/);
  });

  it.each(BUNDLES)('%s imports the base locale source directly', (path) => {
    expect(bundle(path)).toMatch(
      /var transpileTypescriptFiles = async \([^)]*\) => \{[^}]*return languageFilePath;/,
    );
  });
});
