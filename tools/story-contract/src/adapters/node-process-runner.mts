import { spawn } from 'node:child_process';
import type { ProcessResult, ProcessRunner } from '../ports/process-runner.mts';

/** The exit code a shell gives a program it cannot start. */
const NOT_STARTED = 127;

const collect = (stream: NodeJS.ReadableStream): (() => string) => {
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  return () => Buffer.concat(chunks).toString('utf8');
};

const runProcess = (command: string, args: readonly string[]): Promise<ProcessResult> =>
  new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const stdout = collect(child.stdout);
    const stderr = collect(child.stderr);
    child.on('error', (error) => resolve({ code: NOT_STARTED, stdout: '', stderr: error.message }));
    child.on('close', (code) => resolve({ code: code ?? 1, stdout: stdout(), stderr: stderr() }));
  });

export const nodeProcessRunner = (): ProcessRunner => ({ run: runProcess });
