// The dev server port for this checkout. Each checkout or worktree gets its own port, worked out
// from its folder name, so several can run `npm run tauri dev` at once (issue #49). Vite
// (vite.config.ts) and Tauri (scripts/tauri.js) both call this, so the app window always loads
// its own checkout's server. strictPort stays on: if two folder names ever land on the same port,
// the second start stops with "Port … is already in use" instead of loading the wrong server.
import path from 'node:path';

const FIRST_PORT = 1420; // Tauri's usual dev port.
const PORT_COUNT = 1000;

/** @param {string} folder The checkout's folder, the one that holds package.json. */
export function devPort(folder) {
	let hash = 0;
	for (const char of path.basename(folder)) {
		hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % PORT_COUNT;
	}
	return FIRST_PORT + hash;
}
