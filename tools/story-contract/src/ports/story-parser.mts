import type { SourceFile } from '../domain/source.mts';
import type { AreaDocument } from '../domain/story.mts';

/** Reads one area file of the source into its stories. */
export interface StoryParser {
  parse(file: SourceFile): AreaDocument;
}
