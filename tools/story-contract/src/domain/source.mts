/** A file of the story source, its name relative to the source path (`shots/x.webp`). */
export type SourceFile = { readonly name: string; readonly bytes: Uint8Array };

/** Everything an import needs from the story source at one commit. */
export type SourceSnapshot = {
  readonly repo: string;
  readonly sha: string;
  readonly path: string;
  /** Where a person browses the source path at this commit; linked shots point under it. */
  readonly browseUrl: string;
  readonly areas: readonly SourceFile[];
  readonly glossary: SourceFile;
  readonly noShots: SourceFile;
  readonly decisions: SourceFile;
  readonly shots: readonly SourceFile[];
};

/** What source.json records: enough to re-derive the import byte for byte. */
export type SourceRecord = {
  readonly repo: string;
  readonly ref: string;
  readonly sha: string;
  readonly path: string;
  readonly files: readonly string[];
  readonly shots: {
    readonly mode: string;
    readonly count: number;
    readonly bytes: number;
    readonly limitBytes: number;
  };
};
