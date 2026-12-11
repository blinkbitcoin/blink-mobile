import type { SourceSnapshot } from '../domain/source.mts';

export type Availability = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** Where stories come from: a repository at a commit. */
export interface StorySource {
  /** A name for messages, such as `owner/repo`. */
  readonly name: string;
  /** Whether the source can be reached at all (tooling installed, signed in, access granted). */
  availability(): Promise<Availability>;
  /** The commit a ref (branch, tag or sha) points at. */
  resolve(ref: string): Promise<string>;
  fetch(sha: string): Promise<SourceSnapshot>;
}
