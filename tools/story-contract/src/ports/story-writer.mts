import type { Story } from '../domain/story.mts';

/** Where a written story came from, for the header that marks it as generated. */
export type WriteContext = {
  readonly repo: string;
  readonly sha: string;
  readonly path: string;
  readonly tags: readonly string[];
};

/** Renders a story into the text of its contract file. */
export interface StoryWriter {
  render(story: Story, context: WriteContext): string;
}
