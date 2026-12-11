export type ProcessResult = {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
};

export type RunOptions = {
  /** Variables set on top of the process's own environment. */
  readonly env?: Readonly<Record<string, string>>;
};

/** Runs a program without a shell. A program that cannot start reports code 127. */
export interface ProcessRunner {
  run(command: string, args: readonly string[], options?: RunOptions): Promise<ProcessResult>;
}
