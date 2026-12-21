import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npm = isWin ? 'npm.cmd' : 'npm';

const server = spawn(npm, ['run', 'dev:server'], { stdio: 'inherit', shell: isWin });
const client = spawn(npm, ['run', 'dev:client'], { stdio: 'inherit', shell: isWin });

const shutdown = () => {
  server.kill('SIGINT');
  client.kill('SIGINT');
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.on('exit', (code) => {
  if (code && code !== 0) process.exit(code);
});
client.on('exit', (code) => {
  if (code && code !== 0) process.exit(code);
});
