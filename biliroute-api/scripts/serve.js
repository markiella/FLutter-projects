// `npm run serve`: starts the API under pm2 (one instance, restarted on crash), or restarts it if pm2 already runs it.
// Refuses when port 5000 is taken by something else (e.g. an old `npm run dev`): a second server would only crash-loop.
const net = require('net');
const path = require('path');
const { execFileSync } = require('child_process');

const PORT = Number(process.env.PORT || 5000);
const pm2 = path.join(__dirname, '..', 'node_modules', 'pm2', 'bin', 'pm2');
const run = (args) => execFileSync(process.execPath, [pm2, ...args], { cwd: path.join(__dirname, '..'), stdio: 'inherit' });

function pm2Runs() {
  try {
    const list = JSON.parse(execFileSync(process.execPath, [pm2, 'jlist'], { encoding: 'utf8' }));
    return list.some((p) => p.name === 'biliroute-api' && p.pm2_env && p.pm2_env.status === 'online');
  } catch {
    return false;
  }
}

function portInUse(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

(async () => {
  if (!pm2Runs() && await portInUse(PORT)) {
    console.error(`Port ${PORT} is already used by another process (not this pm2 app). Stop it first — e.g. an old`);
    console.error('"npm run dev" window (Ctrl+C) — then run "npm run serve" again. Only one API may run.');
    process.exit(1);
  }
  run(['startOrRestart', 'ecosystem.config.js']); // prints the process table itself
})();
