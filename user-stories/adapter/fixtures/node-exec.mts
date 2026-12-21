import { execFile } from 'node:child_process';
import type { Exec } from './local-backend.mts';

/** Runs a program without a shell; fails with what it wrote to stderr. */
export const nodeExec: Exec = (file, args) =>
  new Promise((resolve, reject) => {
    execFile(file, [...args], { encoding: 'utf8' }, (error, stdout, stderr) => {
      if (error === null) resolve(stdout);
      else reject(new Error(`${file} ${args[0] ?? ''} failed: ${stderr.trim() || error.message}`));
    });
  });
