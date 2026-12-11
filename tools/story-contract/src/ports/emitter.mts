import type { ExecutionPlan } from '../domain/ir.mts';
import type { OutputFile } from '../domain/tree.mts';

/** Turns plans into the files of a test tool, paths relative to its flows directory. */
export interface Emitter {
  /** One file per plan, plus whatever the directory needs (a config), in a fixed order. */
  emit(plans: readonly ExecutionPlan[]): OutputFile[];
  /** Whether a file in the flows directory is one it writes, and so may delete. */
  owns(path: string): boolean;
}
