// Starts the BiliRoute API for the Playwright tests: port 5055, the "biliroute_e2e" database, NODE_ENV=test (no login
// rate limit). Values set here win over biliroute-api/.env (dotenv never overrides the environment), so the live
// database cannot be reached from this process. Refuses any database whose name does not end in "_e2e".
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TEST_DB_URI = 'mongodb://localhost:27017/biliroute_e2e';
const name = (TEST_DB_URI.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/) || [])[1] || '';
if (!name.endsWith('_e2e')) {
  console.error(`Refusing to start the test API on "${name}": the database name must end in "_e2e".`);
  process.exit(1);
}

const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'biliroute-api');
const child = spawn(process.execPath, ['server.js'], {
  cwd: apiDir,
  stdio: 'inherit',
  env: { ...process.env, MONGO_URI: TEST_DB_URI, PORT: '5055', NODE_ENV: 'test' },
});
const stop = () => child.kill();
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('exit', stop);
child.on('exit', (code) => process.exit(code ?? 0));
