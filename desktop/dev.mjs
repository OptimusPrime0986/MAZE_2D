import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DEV_URL = 'http://127.0.0.1:5173';

function waitForServer(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const probe = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve();
          return;
        }
        retry();
      });
      req.on('error', retry);
      req.setTimeout(1000, () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() > deadline) {
        reject(new Error(`Timed out waiting for Vite dev server at ${url}`));
        return;
      }
      setTimeout(probe, 200);
    };

    probe();
  });
}

const binExt = process.platform === 'win32' ? '.cmd' : '';
const viteBin = path.join(ROOT_DIR, 'node_modules', '.bin', `vite${binExt}`);
const electronBin = path.join(ROOT_DIR, 'node_modules', '.bin', `electron${binExt}`);

const viteProc = spawn(viteBin, ['--host', '127.0.0.1', '--port', '5173', '--strictPort'], {
  cwd: ROOT_DIR,
  stdio: 'inherit',
  shell: process.platform === 'win32'
});

let electronProc = null;
let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (electronProc && !electronProc.killed) electronProc.kill();
  if (viteProc && !viteProc.killed) viteProc.kill();
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

viteProc.on('exit', (code) => {
  if (!shuttingDown) shutdown(code ?? 1);
});

try {
  await waitForServer(DEV_URL);
  electronProc = spawn(electronBin, ['.'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      MAZE_RUN_DEV_URL: DEV_URL,
      MAZE_RUN_DEVTOOLS: process.env.MAZE_RUN_DEVTOOLS ?? '1'
    }
  });
  electronProc.on('exit', (code) => shutdown(code ?? 0));
} catch (err) {
  console.error(err.message);
  shutdown(1);
}
