'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, Menu, ipcMain, protocol, screen, session } = require('electron');

const APP_NAME = 'Maze Run';
const APP_PROTOCOL = 'app';
const APP_HOST = 'maze';
const APP_ORIGIN = `${APP_PROTOCOL}://${APP_HOST}`;

const DEFAULT_BOUNDS = { width: 1280, height: 800 };
const MIN_WIDTH = 900;
const MIN_HEIGHT = 600;
const BG_COLOR = '#101317';

const DIST_DIR = path.resolve(__dirname, '..', 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm'
};

// Strict CSP for the packaged app: no remote origins, no inline scripts, no eval.
// 'unsafe-inline' is permitted only for style-src because React renders inline style attributes.
const PROD_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'"
].join('; ');

const isPackaged = app.isPackaged;
const devUrl = !isPackaged ? (process.env.MAZE_RUN_DEV_URL || '') : '';
const isDev = !isPackaged && Boolean(devUrl);
const enableDevTools = !isPackaged && process.env.MAZE_RUN_DEVTOOLS === '1';

// Optional explicit software-rendering fallback when GPU drivers are unavailable or unstable.
if (process.env.MAZE_RUN_DISABLE_GPU === '1' || process.argv.includes('--disable-gpu')) {
  app.disableHardwareAcceleration();
}

// Pin app name and userData path to a stable folder (%APPDATA%/Maze Run on Windows)
// so localStorage saves survive future product name or version changes.
// Respect explicit --user-data-dir when passed by automated tests for isolation.
app.setName(APP_NAME);
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', path.join(app.getPath('appData'), APP_NAME));
}

// Register the custom app:// scheme as standard, secure, and fetch-capable
// before app.whenReady() so localStorage uses a stable origin across launches.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
]);

// Single-instance lock: launching a second copy focuses the existing window.
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

let mainWindow = null;
let gpuFallbackAttempted = process.argv.includes('--gpu-fallback');

app.on('second-instance', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
});

// Documented GPU fallback: Chromium automatically falls back to SwiftShader after
// repeated GPU crashes; if the GPU child process fails to launch cleanly on startup,
// relaunch once with hardware acceleration disabled.
app.on('child-process-gone', (_event, details) => {
  if (details.type !== 'GPU') return;
  if (isDev) {
    console.warn(`[gpu] GPU process exited (${details.reason}, code ${details.exitCode})`);
  }
  if (details.reason === 'launch-failed' && !gpuFallbackAttempted && !process.argv.includes('--disable-gpu')) {
    gpuFallbackAttempted = true;
    app.relaunch({ args: process.argv.slice(1).concat(['--disable-gpu', '--gpu-fallback']) });
    app.exit(0);
  }
});

function isAllowedAppUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  if (rawUrl.startsWith(`blob:${APP_ORIGIN}/`)) return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === `${APP_PROTOCOL}:` && parsed.hostname === APP_HOST) {
      return true;
    }
    if (isDev && devUrl) {
      const devParsed = new URL(devUrl);
      if (parsed.origin === devParsed.origin) return true;
      if (
        (parsed.protocol === 'ws:' || parsed.protocol === 'http:') &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
        parsed.port === devParsed.port
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function getWindowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function isRectVisibleOnDisplay(bounds, display) {
  const area = display.workArea;
  const overlapX = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
  const overlapY = Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y);
  // Require enough visible surface area and an accessible title bar region.
  return overlapX >= 100 && overlapY >= 50 && bounds.y >= area.y - 20;
}

function loadWindowState() {
  const primary = screen.getPrimaryDisplay().workArea;
  const fallbackWidth = Math.min(DEFAULT_BOUNDS.width, primary.width);
  const fallbackHeight = Math.min(DEFAULT_BOUNDS.height, primary.height);
  const defaults = {
    width: Math.max(MIN_WIDTH, fallbackWidth),
    height: Math.max(MIN_HEIGHT, fallbackHeight),
    isMaximized: false
  };

  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;

    const width = Number.isFinite(parsed.width) ? Math.max(MIN_WIDTH, Math.round(parsed.width)) : defaults.width;
    const height = Number.isFinite(parsed.height) ? Math.max(MIN_HEIGHT, Math.round(parsed.height)) : defaults.height;
    const isMaximized = Boolean(parsed.isMaximized);

    if (Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      const candidate = { x: Math.round(parsed.x), y: Math.round(parsed.y), width, height };
      const displays = screen.getAllDisplays();
      if (displays.some((d) => isRectVisibleOnDisplay(candidate, d))) {
        return { ...candidate, isMaximized };
      }
    }

    return {
      width: Math.min(width, primary.width),
      height: Math.min(height, primary.height),
      isMaximized
    };
  } catch {
    return defaults;
  }
}

function saveWindowState(win, normalBounds) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized || win.isFullScreen() ? normalBounds : win.getNormalBounds();
    if (!bounds) return;
    const payload = {
      x: bounds.x,
      y: bounds.y,
      width: Math.max(MIN_WIDTH, bounds.width),
      height: Math.max(MIN_HEIGHT, bounds.height),
      isMaximized
    };
    fs.mkdirSync(path.dirname(getWindowStatePath()), { recursive: true });
    fs.writeFileSync(getWindowStatePath(), JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    /* ignore non-fatal window-state write errors */
  }
}

function resolveDistFile(requestUrl) {
  let parsed;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return { status: 400 };
  }

  if (parsed.protocol !== `${APP_PROTOCOL}:` || parsed.hostname !== APP_HOST) {
    return { status: 403 };
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return { status: 400 };
  }

  if (decodedPath.includes('\0')) {
    return { status: 403 };
  }

  const trimmed = decodedPath.replace(/^\/+/, '');
  const relativePath = trimmed === '' ? 'index.html' : trimmed;
  const resolvedPath = path.resolve(DIST_DIR, relativePath);
  const distPrefix = DIST_DIR.endsWith(path.sep) ? DIST_DIR : `${DIST_DIR}${path.sep}`;

  // Block path traversal outside dist/
  if (resolvedPath !== DIST_DIR && !resolvedPath.startsWith(distPrefix)) {
    return { status: 403 };
  }

  return { status: 200, filePath: resolvedPath };
}

function registerAppProtocol() {
  protocol.handle(APP_PROTOCOL, async (request) => {
    const target = resolveDistFile(request.url);
    if (target.status !== 200) {
      return new Response(target.status === 403 ? 'Forbidden' : 'Bad Request', {
        status: target.status,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }

    try {
      const stat = await fs.promises.stat(target.filePath);
      if (!stat.isFile()) {
        return new Response('Not Found', { status: 404 });
      }
      const data = await fs.promises.readFile(target.filePath);
      const ext = path.extname(target.filePath).toLowerCase();
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff'
        }
      });
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        return new Response('Not Found', { status: 404 });
      }
      return new Response('Internal Server Error', { status: 500 });
    }
  });
}

function configureSessionSecurity() {
  const ses = session.defaultSession;

  ses.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  ses.setPermissionCheckHandler(() => false);

  // Block every outbound request whose URL is not our local app protocol (or dev server in dev mode).
  ses.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url || '';
    if (isAllowedAppUrl(url)) {
      callback({ cancel: false });
      return;
    }
    if (enableDevTools && url.startsWith('devtools://')) {
      callback({ cancel: false });
      return;
    }
    if (isDev || !isPackaged) {
      console.warn(`[offline-guard] Blocked outbound request: ${url}`);
    }
    callback({ cancel: true });
  });

  // Apply strict CSP header to packaged app:// responses.
  ses.webRequest.onHeadersReceived((details, callback) => {
    if (!details.url.startsWith(`${APP_ORIGIN}/`)) {
      callback({ responseHeaders: details.responseHeaders });
      return;
    }
    const headers = { ...(details.responseHeaders || {}) };
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === 'content-security-policy') {
        delete headers[key];
      }
    }
    headers['Content-Security-Policy'] = [PROD_CSP];
    callback({ responseHeaders: headers });
  });
}

function resolveWindowIcon() {
  const ext = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const candidate = path.join(__dirname, 'assets', ext);
  return fs.existsSync(candidate) ? candidate : undefined;
}

function createMainWindow() {
  const savedState = loadWindowState();
  let lastNormalBounds = {
    x: savedState.x,
    y: savedState.y,
    width: savedState.width,
    height: savedState.height
  };

  const winOptions = {
    width: savedState.width,
    height: savedState.height,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    resizable: true,
    show: false,
    title: APP_NAME,
    backgroundColor: BG_COLOR,
    autoHideMenuBar: true,
    icon: resolveWindowIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: enableDevTools,
      spellcheck: false,
      // Keep backgroundThrottling enabled deliberately: saves CPU/battery when
      // minimized or occluded while MazeGame.jsx clamps frame dt to <=100ms
      // and gameState.js prevents enemy catch-up bursts on resume.
      backgroundThrottling: true
    }
  };

  if (Number.isFinite(savedState.x) && Number.isFinite(savedState.y)) {
    winOptions.x = savedState.x;
    winOptions.y = savedState.y;
  }

  const win = new BrowserWindow(winOptions);
  mainWindow = win;

  if (!isDev) {
    win.setMenuBarVisibility(false);
  }

  const updateNormalBounds = () => {
    if (!win.isDestroyed() && !win.isMaximized() && !win.isFullScreen() && !win.isMinimized()) {
      lastNormalBounds = win.getNormalBounds();
    }
  };

  let saveTimer = null;
  const scheduleSave = () => {
    updateNormalBounds();
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWindowState(win, lastNormalBounds), 250);
  };

  win.on('resize', scheduleSave);
  win.on('move', scheduleSave);
  win.on('maximize', () => saveWindowState(win, lastNormalBounds));
  win.on('unmaximize', () => {
    updateNormalBounds();
    saveWindowState(win, lastNormalBounds);
  });
  win.on('close', () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveWindowState(win, lastNormalBounds);
  });
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  // Security & navigation lock-down
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedAppUrl(url)) {
      event.preventDefault();
    }
  });
  win.webContents.on('will-redirect', (event, url) => {
    if (!isAllowedAppUrl(url)) {
      event.preventDefault();
    }
  });
  win.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  if (!enableDevTools) {
    win.webContents.on('context-menu', (event) => {
      event.preventDefault();
    });
  }

  // Keep zoom strictly at 100% so viewport-derived canvas sizing stays crisp and exact.
  const lockZoom = () => {
    if (!win.isDestroyed()) {
      win.webContents.setZoomFactor(1);
      win.webContents.setVisualZoomLevelLimits(1, 1);
    }
  };
  win.webContents.on('did-finish-load', lockZoom);
  win.webContents.on('zoom-changed', (event) => {
    event.preventDefault();
    lockZoom();
  });

  // Window & zoom keyboard shortcuts. Esc leaves fullscreen ONLY when fullscreened;
  // otherwise it passes through untouched.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;

    const key = (input.key || '').toLowerCase();
    const mod = input.control || input.meta;

    if (input.key === 'F11' && !input.isAutoRepeat) {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
      return;
    }

    if (input.key === 'Escape' && win.isFullScreen()) {
      event.preventDefault();
      win.setFullScreen(false);
      return;
    }

    if (mod && !input.alt && !input.shift && key === 'q') {
      event.preventDefault();
      app.quit();
      return;
    }

    // Block Ctrl+/Ctrl-/Ctrl+0 zoom shortcuts
    if (mod && ['+', '=', '-', '_', '0'].includes(key)) {
      event.preventDefault();
      lockZoom();
      return;
    }

    // Block DevTools shortcuts when DevTools is disabled
    if (!enableDevTools && (input.key === 'F12' || (mod && input.shift && ['i', 'j', 'c'].includes(key)))) {
      event.preventDefault();
    }
  });

  win.once('ready-to-show', () => {
    lastNormalBounds = win.getNormalBounds();
    if (savedState.isMaximized) {
      win.maximize();
    }
    win.show();
  });

  if (isDev && devUrl) {
    win.loadURL(devUrl);
    if (enableDevTools) {
      win.webContents.openDevTools({ mode: 'detach' });
    }
  } else {
    win.loadURL(`${APP_ORIGIN}/index.html`);
  }
}

if (gotSingleInstanceLock) {
  app.whenReady().then(() => {
    if (!isDev) {
      Menu.setApplicationMenu(null);
    }

    registerAppProtocol();
    configureSessionSecurity();

    ipcMain.handle('maze-run:quit', (event) => {
      const senderUrl = event.senderFrame ? event.senderFrame.url : '';
      if (isAllowedAppUrl(senderUrl)) {
        app.quit();
      }
    });

    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
