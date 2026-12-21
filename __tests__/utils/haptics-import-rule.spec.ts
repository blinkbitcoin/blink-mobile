/**
 * @jest-environment node
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * Every haptic goes through app/utils/haptics.ts, so each intent keeps one feel and one
 * silent-mode rule (blinkbitcoin/blink-wip#2041). The lint rule is what keeps a new
 * screen from calling the library directly again.
 *
 * Main enforces it with ESLint's no-restricted-imports; here it is Biome's
 * noRestrictedImports in biome.json. Biome lints from stdin without reporting, so each case
 * lints real files in a scratch project that has this repo's biome.json and node_modules
 * (for the shared preset it extends), at the paths the overrides match.
 */

const ROOT = join(__dirname, '..', '..');
const BIOME = require.resolve('@biomejs/biome/bin/biome');

const HAPTICS_IMPORT = `import { trigger } from 'react-native-haptic-feedback';

export const buzz = (): void => trigger('impactLight');
`;
const CRASHLYTICS_IMPORT = `import { getCrashlytics } from '@react-native-firebase/crashlytics';

export const crashlytics = getCrashlytics;
`;

type Diagnostic = { category: string; location: { path: string } };

let project: string;

beforeAll(() => {
  project = mkdtempSync(join(tmpdir(), 'haptics-import-rule-'));
  copyFileSync(join(ROOT, 'biome.json'), join(project, 'biome.json'));
  // The preset biome.json extends comes from node_modules.
  symlinkSync(join(ROOT, 'node_modules'), join(project, 'node_modules'));
});

afterAll(() => {
  rmSync(project, { recursive: true, force: true });
});

/** The restricted-import findings Biome reports for `code` at `filePath`. */
const restrictedImportErrors = (filePath: string, code = HAPTICS_IMPORT): Diagnostic[] => {
  const file = join(project, filePath);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, code);
  let output: string;
  try {
    output = execFileSync(
      process.execPath,
      [BIOME, 'lint', '--vcs-enabled=false', '--reporter=json', filePath],
      {
        cwd: project,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    );
  } catch (error) {
    // Biome exits non-zero when it reports an error; the report is still on stdout.
    output = (error as { stdout: string }).stdout;
  } finally {
    rmSync(file);
  }
  const { diagnostics } = JSON.parse(output) as { diagnostics: Diagnostic[] };
  return diagnostics.filter(({ category }) => category === 'lint/style/noRestrictedImports');
};

describe('react-native-haptic-feedback import rule', () => {
  jest.setTimeout(60_000);

  it('refuses the library in a screen', () => {
    expect(restrictedImportErrors('app/screens/some-screen/some-screen.tsx')).toHaveLength(1);
  });

  it('refuses the library in a component or hook', () => {
    expect(restrictedImportErrors('app/components/some/some.tsx')).toHaveLength(1);
    expect(restrictedImportErrors('app/hooks/use-some.ts')).toHaveLength(1);
  });

  it('allows it in the haptics helper', () => {
    expect(restrictedImportErrors('app/utils/haptics.ts')).toHaveLength(0);
  });

  it('allows it in specs, which mock and assert on the library', () => {
    expect(restrictedImportErrors('__tests__/utils/some.spec.ts')).toHaveLength(0);
    expect(restrictedImportErrors('app/components/some/some.spec.tsx')).toHaveLength(0);
  });

  it('refuses the library in the files exempt from the other restricted paths', () => {
    expect(restrictedImportErrors('app/utils/storage/legacy-key-store.ts')).toHaveLength(1);
    expect(restrictedImportErrors('app/utils/error-reporting.ts')).toHaveLength(1);
  });

  it('still refuses Crashlytics in the files exempt from the haptics path', () => {
    expect(restrictedImportErrors('app/utils/haptics.ts', CRASHLYTICS_IMPORT)).toHaveLength(1);
    expect(
      restrictedImportErrors('app/components/some/some.spec.tsx', CRASHLYTICS_IMPORT),
    ).toHaveLength(1);
  });
});
