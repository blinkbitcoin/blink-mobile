#!/usr/bin/env node
import { runCli } from './run.mts';
import { nodeRuntime } from './runtime.mts';

process.exitCode = await runCli(process.argv.slice(2), nodeRuntime());
