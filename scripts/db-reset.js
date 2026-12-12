// Deletes this checkout's development database, and nothing else, so the app builds it again
// from the migrations, with fake data, at the next start. Each checkout or worktree has its own
// file, friendly-ledger-dev-<folder>.db, the same name src-tauri/src/lib.rs works out (D75).
// The real database (friendly-ledger.db) is never touched. macOS only for now.
import { rmSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import process from 'node:process';

const IDENTIFIER = 'org.westernfriend.friendlyledger';
// The folder that holds package.json and src-tauri, with the same character rule as lib.rs.
const folderName = path.basename(process.cwd()).replaceAll(/[^\w-]/gu, '-');
const FILE_NAME = `friendly-ledger-dev-${folderName}.db`;

if (process.platform !== 'darwin') {
	process.stderr.write('db:reset only knows the macOS data folder.\n');
	process.exit(1);
}

const folder = path.join(homedir(), 'Library', 'Application Support', IDENTIFIER);
// SQLite keeps two helper files beside the database while it is open.
for (const name of [FILE_NAME, `${FILE_NAME}-wal`, `${FILE_NAME}-shm`]) {
	rmSync(path.join(folder, name), { force: true });
}
process.stdout.write(`Removed ${FILE_NAME} from ${folder}. Close the app before running this.\n`);
