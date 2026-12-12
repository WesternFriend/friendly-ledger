// Runs the Tauri CLI. For `tauri dev` it adds this checkout's dev URL (scripts/dev-port.js), the
// same port vite.config.ts serves on, so worktrees do not fight over one port (issue #49).
// A build without the update key leaves out the update files. Every other command is passed through
// unchanged.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import process from 'node:process';
import { devPort } from './dev-port.js';

const args = process.argv.slice(2);
// Adds a --config to the CLI's own options: before a `--`, after which arguments go to the runner.
/** @param {Record<string, unknown>} config */
function addConfig(config) {
	const end = args.indexOf('--');
	args.splice(end === -1 ? args.length : end, 0, '--config', JSON.stringify(config));
}
if (args[0] === 'dev') {
	addConfig({ build: { devUrl: `http://localhost:${devPort(process.cwd())}` } });
}
// Update files need the private update key (D77). Only scripts/release-local.sh, which runs the CLI
// itself, builds them. Any other build, such as a debug bundle, leaves them out, so it works
// without the key.
if (args[0] === 'build' && !process.env.TAURI_SIGNING_PRIVATE_KEY) {
	addConfig({ bundle: { createUpdaterArtifacts: false } });
}
// The CLI's own entry file, run with this Node, so nothing is looked up on PATH.
const cli = createRequire(import.meta.url).resolve('@tauri-apps/cli/tauri.js');
const result = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit' });
process.exit(result.status ?? 1);
