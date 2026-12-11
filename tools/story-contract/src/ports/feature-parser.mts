import type { ParsedFeature } from '../domain/story.mts';

/** Reads a written feature file back, which proves it parses and yields its scenarios. */
export interface FeatureParser {
  parse(path: string, text: string): ParsedFeature;
}
