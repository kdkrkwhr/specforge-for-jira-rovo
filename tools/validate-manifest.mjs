#!/usr/bin/env node
import { resolve } from 'node:path';
import { validateManifest } from './manifest-validator.mjs';

const args = process.argv.slice(2);
const rootIndex = args.findIndex((arg) => arg === '--root');
const root = rootIndex >= 0 ? resolve(args[rootIndex + 1] ?? '.') : undefined;
const { errors, warnings } = validateManifest(root ? { root } : {});
for (const warning of warnings) console.log(`warning  ${warning}`);
for (const error of errors) console.log(`error    ${error}`);
if (errors.length === 0) console.log(`\nmanifest.yml is valid (${warnings.length} warning(s)).`);
process.exit(errors.length === 0 ? 0 : 1);
