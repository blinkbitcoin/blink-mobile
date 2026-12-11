export type ProcessResult = {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
};

/** Runs a program without a shell. A program that cannot start reports code 127. */
export interface ProcessRunner {
  run(command: string, args: readonly string[]): Promise<ProcessResult>;
}
