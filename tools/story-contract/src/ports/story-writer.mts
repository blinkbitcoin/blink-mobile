import type { Story } from '../domain/story.mts';

/**
 * Where a written story came from, for the header that marks it as generated. No commit:
 * that lives in source.json alone, so a re-import only rewrites the stories that changed.
 */
export type WriteContext = {
  readonly repo: string;
  readonly path: string;
  readonly tags: readonly string[];
};

/** Renders a story into the text of its contract file. */
export interface StoryWriter {
  render(story: Story, context: WriteContext): string;
}
