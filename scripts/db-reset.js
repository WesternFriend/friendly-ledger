// Deletes the development database, and nothing else, so the app builds it again from the
// migrations at the next start. Debug builds use friendly-ledger-dev.db; the real database
// (friendly-ledger.db) is never touched. macOS only for now.
import { rmSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import process from 'node:process';

const IDENTIFIER = 'org.westernfriend.friendlyledger';
const FILE_NAME = 'friendly-ledger-dev.db';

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
