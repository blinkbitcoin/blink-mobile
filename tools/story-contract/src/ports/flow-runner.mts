import type { FlowVerdict } from '../domain/run.mts';

/** One flow to run: its variant name, which the verdicts are keyed by, and its file. */
export type FlowFile = { readonly name: string; readonly file: string };

/** Runs flows on a device and answers each one's verdict, by variant name. */
export interface FlowRunner {
  run(flows: readonly FlowFile[]): Promise<ReadonlyMap<string, FlowVerdict>>;
}
