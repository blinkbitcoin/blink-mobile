export type ProcessResult = {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
};

export type RunOptions = {
  /** Variables set on top of the process's own environment. */
  readonly env?: Readonly<Record<string, string>>;
  /** The working directory; the process's own when unset. */
  readonly cwd?: string;
  /** Text written to the program's stdin, which is then closed; no stdin when unset. */
  readonly input?: string;
};

/** Runs a program without a shell. A program that cannot start reports code 127. */
export interface ProcessRunner {
  run(command: string, args: readonly string[], options?: RunOptions): Promise<ProcessResult>;
}
