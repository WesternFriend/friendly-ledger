// Runs the Tauri CLI. For `tauri dev` it adds this checkout's dev URL (scripts/dev-port.js), the
// same port vite.config.ts serves on, so worktrees do not fight over one port (issue #49).
// Every other command, such as `tauri build`, is passed through unchanged.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import process from 'node:process';
import { devPort } from './dev-port.js';

const args = process.argv.slice(2);
if (args[0] === 'dev') {
	const devUrl = `http://localhost:${devPort(process.cwd())}`;
	args.push('--config', JSON.stringify({ build: { devUrl } }));
}
// The CLI's own entry file, run with this Node, so nothing is looked up on PATH.
const cli = createRequire(import.meta.url).resolve('@tauri-apps/cli/tauri.js');
const result = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit' });
process.exit(result.status ?? 1);
