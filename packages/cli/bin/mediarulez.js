#!/usr/bin/env node
import { executeCommand } from '../src/commands.js';

const result = executeCommand(process.argv.slice(2));
if (result.output) {
  const stream = result.exitCode === 0 ? process.stdout : process.stderr;
  stream.write(result.output + '\n');
}
process.exitCode = result.exitCode;
