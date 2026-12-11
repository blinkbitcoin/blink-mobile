import { featureFileWriter } from '../../src/adapters/feature-file-writer.mts';
import { gherkinParser } from '../../src/adapters/gherkin-parser.mts';
import { markdownStoriesParser } from '../../src/adapters/markdown-stories-parser.mts';
import type { PlanDeps } from '../../src/app/import-plan.mts';

/** The pure adapters of an import: they touch no I/O, so tests use the real ones. */
export const planDeps = (): PlanDeps => ({
  parser: markdownStoriesParser(),
  writer: featureFileWriter(),
  features: gherkinParser(),
});
