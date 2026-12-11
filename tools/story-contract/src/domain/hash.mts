import { createHash } from 'node:crypto';

/** A content hash in `algorithm:hex` form, so the algorithm can change without ambiguity. */
export const contentHash = (content: string | Uint8Array): string =>
  `sha256:${createHash('sha256').update(content).digest('hex')}`;
