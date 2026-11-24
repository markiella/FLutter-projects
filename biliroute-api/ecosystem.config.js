/**
 * pm2 process file for the BiliRoute API: `npm run serve` starts it, or restarts it when it already runs.
 *
 * - One instance only (fork mode, instances: 1); running the command again restarts that instance, never adds one.
 * - A crash restarts it automatically, waiting longer after each crash in a row (exponential backoff from 1 s).
 * - Code changes in server.js and src/ reload it, like nodemon; tests, scripts, backups and logs do not.
 * - Logs: logs/api-out.log and logs/api-err.log (also `npm run serve:logs`).
 */
module.exports = {
  apps: [
    {
      name: 'biliroute-api',
      script: 'server.js',
      cwd: __dirname,
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      watch: ['server.js', 'src'],
      ignore_watch: ['node_modules', 'src/__tests__', 'src/scripts', 'src/seeds', 'backups', 'logs'],
      watch_delay: 1000,
      out_file: 'logs/api-out.log',
      error_file: 'logs/api-err.log',
      time: true,
      env: { NODE_ENV: 'development' },
    },
  ],
};
