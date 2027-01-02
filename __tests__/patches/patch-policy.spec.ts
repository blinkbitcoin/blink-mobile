import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The patch policy from docs/pr-review.md (Native / dependencies), for every file in
 * patches/ (pnpm's `pnpm patch` / `pnpm patch-commit`, applied through
 * `patchedDependencies` in pnpm-workspace.yaml):
 *
 * - The dependency is pinned to exactly the patched version, so an install can't resolve a
 *   release the patch wasn't written for. A git dependency counts when it names a commit.
 * - The patch links an issue or PR (in our org or upstream) whose resolution is the
 *   condition for deleting it, so no patch outlives its reason.
 *
 * KNOWN_EXCEPTIONS lists the patches that predate the rule, with the checks each one still
 * fails: https://github.com/blinkbitcoin/blink-wip/issues/2333. Ported from main's
 * patch-package version of this spec, so the list is this stack's own patches as they
 * stood when the rule arrived. Never add a new patch to it. An entry that starts passing
 * fails the spec until it is removed, so the list only shrinks.
 */

/** `declared`: uniffi-bindgen-react-native is patched where the Breez SDK pulls it in,
 *  not as a dependency of the app's own. */
type Check = 'declared' | 'exactPin' | 'linkedIssue';

const KNOWN_EXCEPTIONS: Record<string, Check[]> = {
  '@react-native-firebase__crashlytics@26.4.2.patch': ['exactPin', 'linkedIssue'],
  '@rn-vui__base@5.1.10.patch': ['exactPin', 'linkedIssue'],
  '@rn-vui__themed@5.1.10.patch': ['exactPin', 'linkedIssue'],
  'react-native-camera-kit@18.0.1.patch': ['exactPin', 'linkedIssue'],
  'react-native-credentials-manager@0.9.1.patch': ['linkedIssue'],
  'react-native-fast-confetti@2.0.2.patch': ['exactPin', 'linkedIssue'],
  'react-native-fs@2.20.0.patch': ['exactPin'],
  'react-native-image-picker@8.3.0.patch': ['exactPin', 'linkedIssue'],
  'react-native-modal@13.0.2.patch': ['exactPin', 'linkedIssue'],
  'react-native-secure-key-store@2.0.10.patch': ['exactPin', 'linkedIssue'],
  'react-native-securerandom@1.0.1.patch': ['exactPin', 'linkedIssue'],
  'react-native-share@12.3.1.patch': ['exactPin', 'linkedIssue'],
  'react-native-text-size-latest@1.9.0.patch': ['exactPin', 'linkedIssue'],
  'react-native-webview@14.0.1.patch': ['linkedIssue'],
  'typesafe-i18n@5.27.1.patch': ['exactPin', 'linkedIssue'],
  'uniffi-bindgen-react-native@0.29.3-1.patch': ['declared', 'exactPin', 'linkedIssue'],
};

const REPO_ROOT = join(__dirname, '..', '..');
const PATCHES_DIR = join(REPO_ROOT, 'patches');

const ISSUE_OR_PR_URL = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(issues|pull)\/\d+/;
const GIT_COMMIT_PIN = /#[0-9a-f]{40}$/;

const packageJson = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
const declaredRanges: Record<string, string> = {
  ...packageJson.dependencies,
  ...packageJson.devDependencies,
};

/** `@scope__name@1.2.3.patch` → `@scope/name` and `1.2.3`. */
const parsePatchName = (file: string) => {
  const base = file.slice(0, -'.patch'.length);
  const at = base.lastIndexOf('@');
  return { pkg: base.slice(0, at).replace('__', '/'), version: base.slice(at + 1) };
};

const passes = (file: string): Record<Check, boolean> => {
  const { pkg, version } = parsePatchName(file);
  const range = declaredRanges[pkg] ?? '';
  return {
    declared: declaredRanges[pkg] !== undefined,
    exactPin: range === version || GIT_COMMIT_PIN.test(range),
    linkedIssue: ISSUE_OR_PR_URL.test(readFileSync(join(PATCHES_DIR, file), 'utf8')),
  };
};

const patchFiles = readdirSync(PATCHES_DIR).filter((name) => name.endsWith('.patch'));

describe('patch policy', () => {
  it('finds the patches', () => {
    expect(patchFiles.length).toBeGreaterThan(0);
  });

  for (const file of patchFiles) {
    const waived = KNOWN_EXCEPTIONS[file] ?? [];

    describe(file, () => {
      for (const check of ['declared', 'exactPin', 'linkedIssue'] as const) {
        if (waived.includes(check)) {
          it(`still fails ${check}, so its exception is still needed`, () => {
            expect(passes(file)[check]).toBe(false);
          });
        } else {
          it(`passes ${check}`, () => {
            expect(passes(file)[check]).toBe(true);
          });
        }
      }
    });
  }

  it('lists no exception for a patch that is gone', () => {
    expect(Object.keys(KNOWN_EXCEPTIONS).filter((f) => !patchFiles.includes(f))).toEqual([]);
  });
});
