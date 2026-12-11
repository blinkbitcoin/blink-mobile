import path from 'node:path';
import { renderJson } from '../domain/manifest.mts';
import { toBytes } from '../domain/text.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { ProcessRunner } from '../ports/process-runner.mts';
import type { TypeChecker, TypeDiagnostic } from '../ports/type-checker.mts';

/*
 * The library's own TypeScript, run on just the files given, with the strict options a
 * consumer's step library is checked with (module resolution as a bundler, .mts imports,
 * erasable syntax only, no unused names), from a tsconfig in a scratch directory.
 */

export type TscOptions = {
  readonly runner: ProcessRunner;
  readonly fs: FileSystem;
  /** The tsc executable. */
  readonly tsc: string;
  /** Where @types/node is, for `node:` imports in a generated test. */
  readonly typeRoots: string;
};

export const COMPILER_OPTIONS = {
  target: 'esnext',
  lib: ['esnext'],
  module: 'preserve',
  moduleResolution: 'bundler',
  types: ['node'],
  noEmit: true,
  allowImportingTsExtensions: true,
  erasableSyntaxOnly: true,
  verbatimModuleSyntax: true,
  isolatedModules: true,
  strict: true,
  noUncheckedIndexedAccess: true,
  noImplicitReturns: true,
  noUnusedLocals: true,
  noUnusedParameters: true,
  skipLibCheck: true,
} as const;

const DIAGNOSTIC = /^(.+?)\((\d+),\d+\): error (.+)$/;

/** tsc's `file(line,col): error TS…: message` lines, paths made absolute from `cwd`. */
export const parseDiagnostics = (output: string, cwd: string): TypeDiagnostic[] =>
  output.split('\n').flatMap((line) => {
    const match = DIAGNOSTIC.exec(line.trim());
    if (match === null) return [];
    const [, file, row, message] = match as unknown as [string, string, string, string];
    return [{ file: path.resolve(cwd, file), line: Number(row), message }];
  });

export const tscTypeChecker = (options: TscOptions): TypeChecker => ({
  check: async (files) => {
    const scratch = await options.fs.makeTempDir('story-contract-tsc-');
    // tsc names files relative to its working directory: the files' own, which has no
    // symlinked parent (a temp directory can: /var is /private/var on macOS).
    const cwd = path.dirname(files[0] ?? scratch);
    try {
      const config = {
        compilerOptions: { ...COMPILER_OPTIONS, typeRoots: [options.typeRoots] },
        files,
      };
      const tsconfig = `${scratch}/tsconfig.json`;
      await options.fs.write(tsconfig, toBytes(renderJson(config)));
      const args = ['-p', tsconfig, '--pretty', 'false'];
      const result = await options.runner.run(options.tsc, args, { cwd });
      return parseDiagnostics(`${result.stdout}\n${result.stderr}`, cwd);
    } finally {
      await options.fs.removeTempDir(scratch);
    }
  },
});
