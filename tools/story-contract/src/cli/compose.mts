import { featureFileWriter } from '../adapters/feature-file-writer.mts';
import { gherkinParser } from '../adapters/gherkin-parser.mts';
import { githubMarkdownSource } from '../adapters/github-markdown-source.mts';
import { markdownStoriesParser } from '../adapters/markdown-stories-parser.mts';
import type { ImportDeps } from '../app/import-stories.mts';
import type { VerifyDeps } from '../app/verify-stories.mts';
import type { ImportConfig } from '../domain/config.mts';
import type { Runtime } from './runtime.mts';

/** The one place adapters are chosen and wired to the ports. */
export const importDeps = (config: ImportConfig, runtime: Runtime): ImportDeps => ({
  source: githubMarkdownSource({ ...config.source, runner: runtime.runner, fs: runtime.fs }),
  parser: markdownStoriesParser(),
  writer: featureFileWriter(),
  features: gherkinParser(),
  fs: runtime.fs,
});

export const verifyDeps = (runtime: Runtime): VerifyDeps => ({
  fs: runtime.fs,
  features: gherkinParser(),
});
