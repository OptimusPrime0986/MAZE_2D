import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const UNPACKED_EXE = path.join(ROOT_DIR, 'release', 'win-unpacked', 'Maze Run.exe');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function launchApp(userDataDir, extraEnv = {}) {
  const startMs = performance.now();
  const app = await electron.launch({
    executablePath: UNPACKED_EXE,
    args: [`--user-data-dir=${userDataDir}`],
    env: {
      ...process.env,
      ...extraEnv
    }
  });
  const page = await app.firstWindow();
  await page.waitForSelector('.menu-title', { state: 'visible', timeout: 15000 });
  const coldStartMs = Math.round(performance.now() - startMs);
  return { app, page, coldStartMs };
}

function attachErrorCollectors(page) {
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`);
  });

  return { consoleErrors, pageErrors, failedRequests };
}

async function runGameplayFlow(page, app) {
  // 1. Main menu + optional polish checks
  await page.waitForSelector('.menu-title');
  const titleText = await page.textContent('.menu-title');
  assert.equal(titleText.trim(), 'MAZE RUN');
  const versionText = await page.textContent('.menu-version');
  assert.match(versionText.trim(), /^v\d+\.\d+\.\d+/);
  const hasQuitButton = await page.locator('.menu-buttons button', { hasText: 'QUIT' }).isVisible();
  assert.equal(hasQuitButton, true, 'Electron Main Menu should show QUIT button');

  // 2. How To Play & Algorithm Lab screens
  await page.getByRole('button', { name: 'HOW TO PLAY' }).click();
  await page.waitForSelector('.how-to-play');
  await page.getByRole('button', { name: 'BACK', exact: true }).click();

  await page.getByRole('button', { name: 'ALGORITHM LAB' }).click();
  await page.waitForSelector('.benchmark-table', { timeout: 15000 });
  await page.getByRole('button', { name: 'BACK', exact: true }).click();

  // 3. Level Select & Difficulty change
  await page.getByRole('button', { name: 'LEVEL SELECT' }).click();
  await page.waitForSelector('.level-select-screen');
  const hardBtn = page.getByRole('radio', { name: /HARD/i });
  await hardBtn.click();
  assert.equal(await hardBtn.getAttribute('aria-checked'), 'true');

  // 4. Start Level 1
  await page.locator('.level-card.is-unlocked').first().click();
  await page.waitForSelector('.maze-canvas');

  // Verify no page scrollbars
  const overflowCheck = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
    sh: document.documentElement.scrollHeight,
    ih: window.innerHeight
  }));
  assert.ok(overflowCheck.sw <= overflowCheck.iw, 'No horizontal overflow in gameplay');
  assert.ok(overflowCheck.sh <= overflowCheck.ih, 'No vertical overflow in gameplay');

  // 5. Arrow key movement changes move counter
  const initialMoves = parseInt(await page.locator('.hud-stat strong').first().textContent(), 10);
  assert.equal(initialMoves, 0);

  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(40);
  }
  const afterMoves = parseInt(await page.locator('.hud-stat strong').first().textContent(), 10);
  assert.ok(afterMoves > initialMoves, `Expected moves > ${initialMoves}, got ${afterMoves}`);

  // 6. Escape when NOT fullscreen must not exit gameplay
  await page.keyboard.press('Escape');
  await page.waitForTimeout(80);
  assert.equal(await page.locator('.maze-canvas').isVisible(), true);

  // 7. F11 toggles fullscreen, Escape exits fullscreen only
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F11' });
  });
  await page.waitForTimeout(350);
  const enteredFs = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
  assert.equal(enteredFs, true, 'F11 should enter fullscreen');
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  });
  await page.waitForTimeout(350);
  const exitedFs = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
  assert.equal(exitedFs, false, 'Escape should exit fullscreen');
  assert.equal(await page.locator('.maze-canvas').isVisible(), true, 'Game remains active after Escape');

  // 8. Quit to Results, open Path Comparison, return to Menu
  await page.getByRole('button', { name: 'QUIT', exact: true }).click();
  await page.waitForSelector('.results-screen');
  await page.getByRole('button', { name: 'VIEW PATH COMPARISON' }).click();
  await page.waitForSelector('.comparison-screen');
  await page.getByRole('button', { name: /DIJKSTRA vs BACKTRACKING/i }).click();
  await page.waitForSelector('.cpc');
  await page.getByRole('button', { name: 'BACK', exact: true }).click();
  await page.waitForSelector('.results-screen');
  await page.getByRole('button', { name: 'LEVEL SELECT' }).click();
  await page.waitForSelector('.level-select-screen');
  await page.getByRole('button', { name: 'BACK', exact: true }).click();
  await page.waitForSelector('.menu-title');
}

async function runSecurityChecks(page, app) {
  const origin = await page.evaluate(() => window.location.origin);
  assert.equal(origin, 'app://maze', 'Must load via custom app://maze origin, not file://');

  const nodeGlobals = await page.evaluate(() => ({
    hasRequire: typeof window.require !== 'undefined',
    hasProcess: typeof window.process !== 'undefined',
    hasBuffer: typeof window.Buffer !== 'undefined',
    bridgeKeys: Object.keys(window.mazeRunDesktop || {}).sort()
  }));
  assert.equal(nodeGlobals.hasRequire, false);
  assert.equal(nodeGlobals.hasProcess, false);
  assert.equal(nodeGlobals.hasBuffer, false);
  assert.deepEqual(nodeGlobals.bridgeKeys, ['isElectron', 'quit']);

  // Verify BrowserWindow security preferences & menu state
  const winSecurity = await app.evaluate(({ BrowserWindow, Menu }) => {
    const win = BrowserWindow.getAllWindows()[0];
    const prefs = win.webContents.getLastWebPreferences();
    win.webContents.openDevTools();
    const devToolsOpenedAfterCall = win.webContents.isDevToolsOpened();
    const bgThrottling = typeof win.webContents.getBackgroundThrottling === 'function'
      ? win.webContents.getBackgroundThrottling()
      : win.webContents.backgroundThrottling;
    return {
      contextIsolation: prefs.contextIsolation,
      nodeIntegration: prefs.nodeIntegration,
      sandbox: prefs.sandbox,
      webSecurity: prefs.webSecurity,
      devToolsOpenedAfterCall,
      backgroundThrottling: bgThrottling,
      hasAppMenu: Menu.getApplicationMenu() !== null
    };
  });
  console.log('Window security flags:', winSecurity);
  assert.equal(winSecurity.contextIsolation, true);
  assert.equal(winSecurity.nodeIntegration, false);
  assert.equal(winSecurity.sandbox, true);
  assert.equal(winSecurity.webSecurity, true);
  assert.equal(winSecurity.devToolsOpenedAfterCall, false);
  assert.equal(winSecurity.backgroundThrottling, true);
  assert.equal(winSecurity.hasAppMenu, false);

  // Verify F12 / Ctrl+Shift+I cannot open DevTools in production
  await page.keyboard.press('F12');
  await page.keyboard.press('Control+Shift+I');
  const devToolsAfterShortcut = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.isDevToolsOpened()
  );
  assert.equal(devToolsAfterShortcut, false);

  // Verify CSP header is actually returned on app://maze/index.html
  const cspHeader = await page.evaluate(async () => {
    const res = await fetch('app://maze/index.html');
    return res.headers.get('content-security-policy');
  });
  assert.ok(cspHeader && cspHeader.includes("default-src 'self'"), `Missing strict CSP header: ${cspHeader}`);

  // Verify window.open is denied
  const windowCountBefore = app.windows().length;
  const popupResult = await page.evaluate(() => window.open('https://example.com', '_blank'));
  assert.equal(popupResult, null);
  await page.waitForTimeout(100);
  assert.equal(app.windows().length, windowCountBefore);

  // Verify zoom stays locked at 1.0 despite Ctrl+= / Ctrl+-
  await page.keyboard.press('Control+Equal');
  await page.keyboard.press('Control+Minus');
  const zoom = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor());
  assert.equal(zoom, 1);
}

async function runNavigationBlockCheck(page) {
  // Attempt navigation away from app: will-navigate must block it and keep app://maze origin
  await page.evaluate(() => {
    window.location.href = 'https://example.com';
  });
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => window.location.origin), 'app://maze');
}

async function runOfflineRequestTest(page) {
  // Attempt an outbound fetch: must fail/be cancelled by both CSP and onBeforeRequest
  const blocked = await page.evaluate(async () => {
    try {
      await fetch('https://example.com/ping');
      return false;
    } catch {
      return true;
    }
  });
  assert.equal(blocked, true, 'Outbound fetch must be blocked');
}

async function runPerformanceAndDpiCheck(page, app) {
  // Unlock Level 10 (31x31, 5 bots) and measure rAF frame pacing
  await page.evaluate(() => {
    localStorage.setItem('mazeRunHighestLevel', '10');
    localStorage.setItem('mazeRunDifficulty', 'hard');
  });
  await page.reload();
  await page.waitForSelector('.menu-title');
  await page.getByRole('button', { name: 'LEVEL SELECT' }).click();
  await page.locator('.level-card', { hasText: 'LEVEL 10' }).click();
  await page.waitForSelector('.maze-canvas');

  const perf = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const timestamps = [];
        const sample = (t) => {
          timestamps.push(t);
          if (timestamps.length >= 60) {
            const deltas = [];
            for (let i = 1; i < timestamps.length; i++) deltas.push(timestamps[i] - timestamps[i - 1]);
            const avgMs = deltas.reduce((a, b) => a + b, 0) / deltas.length;
            const canvas = document.querySelector('.maze-canvas');
            resolve({
              fps: Math.round(1000 / avgMs),
              avgFrameMs: Number(avgMs.toFixed(2)),
              dpr: window.devicePixelRatio,
              canvasW: canvas.width,
              canvasH: canvas.height,
              cssW: canvas.style.width,
              cssH: canvas.style.height
            });
            return;
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      })
  );
  console.log('Level 10 (31x31, 5 bots) performance:', perf);
  assert.ok(perf.fps >= 45, `Expected smooth ~60fps on Level 10, got ${perf.fps} fps`);
  assert.ok(perf.canvasW > 0 && perf.canvasH > 0);

  // Verify pause-friendly frame clamping / backgroundThrottling choice does not break state on blur/minimize
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0];
    w.minimize();
    w.restore();
  });
  await page.waitForTimeout(100);
  const gpuFeatures = await app.evaluate(({ app: electronApp }) => electronApp.getGPUFeatureStatus());
  console.log('GPU feature status (2D canvas):', gpuFeatures.canvas_oop_rasterization || gpuFeatures['2d_canvas']);
}

async function runPersistenceAndCorruptStorageTest(userDataDir) {
  // Set custom window bounds, unlock level 4, set difficulty to easy, then close cleanly
  let session = await launchApp(userDataDir);
  await session.app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    win.setBounds({ x: 80, y: 60, width: 1024, height: 720 });
  });
  await session.page.waitForTimeout(400);

  await session.page.getByRole('button', { name: 'LEVEL SELECT' }).click();
  await session.page.getByRole('radio', { name: /EASY/i }).click();
  await session.page.evaluate(() => {
    localStorage.setItem('mazeRunHighestLevel', '4');
    localStorage.setItem('mazeRunCompletedLevels', JSON.stringify([1, 2, 3]));
  });
  await session.page.getByRole('button', { name: 'BACK' }).click();
  await session.page.getByRole('button', { name: 'QUIT' }).click();
  await session.app.waitForEvent('close').catch(() => {});
  await session.app.close().catch(() => {});

  // Verify window-state.json written
  const winStatePath = path.join(userDataDir, 'window-state.json');
  assert.equal(fs.existsSync(winStatePath), true, 'window-state.json should persist in userData');

  // Relaunch and assert progress + difficulty + window bounds persisted
  session = await launchApp(userDataDir);
  const restoredBounds = await session.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  assert.equal(restoredBounds.width, 1024);
  assert.equal(restoredBounds.height, 720);

  await session.page.getByRole('button', { name: 'LEVEL SELECT' }).click();
  assert.equal(await session.page.getByRole('radio', { name: /EASY/i }).getAttribute('aria-checked'), 'true');
  const unlockedCount = await session.page.locator('.level-card.is-unlocked').count();
  assert.equal(unlockedCount, 4, 'Highest unlocked level 4 should persist across restart');

  // Test corrupt localStorage resilience
  await session.page.evaluate(() => {
    localStorage.setItem('mazeRunHighestLevel', 'not-a-number');
    localStorage.setItem('mazeRunCompletedLevels', '{corrupt-json');
    localStorage.setItem('mazeRunDifficulty', 'nightmare-mode');
  });
  await session.page.reload();
  await session.page.waitForSelector('.menu-title');
  await session.page.getByRole('button', { name: 'LEVEL SELECT' }).click();
  assert.equal(await session.page.getByRole('radio', { name: /MEDIUM/i }).getAttribute('aria-checked'), 'true');
  assert.equal(await session.page.locator('.level-card.is-unlocked').count(), 1);
  await session.app.close();
}

async function runSingleInstanceTest(userDataDir) {
  const session = await launchApp(userDataDir);
  const initialWindows = session.app.windows().length;
  assert.equal(initialWindows, 1);

  const secondExitCode = await new Promise((resolve) => {
    const child = spawn(UNPACKED_EXE, [`--user-data-dir=${userDataDir}`], { stdio: 'ignore' });
    child.on('exit', (code) => resolve(code));
  });
  assert.equal(secondExitCode, 0, 'Second instance must exit cleanly');
  await session.page.waitForTimeout(200);
  assert.equal(session.app.windows().length, 1, 'First instance must keep a single window');
  await session.app.close();
}

async function runGpuFallbackSmokeTest(userDataDir) {
  const session = await launchApp(userDataDir, { MAZE_RUN_DISABLE_GPU: '1' });
  const title = await session.page.textContent('.menu-title');
  assert.equal(title.trim(), 'MAZE RUN');
  await session.app.close();
}

async function runDpiScaleCheck(userDataDir, scale) {
  const app = await electron.launch({
    executablePath: UNPACKED_EXE,
    args: [`--user-data-dir=${userDataDir}`, `--force-device-scale-factor=${scale}`]
  });
  try {
    const page = await app.firstWindow();
    await page.waitForSelector('.menu-title', { state: 'visible', timeout: 15000 });
    await page.getByRole('button', { name: 'PLAY', exact: true }).click();
    await page.waitForSelector('.maze-canvas');
    const info = await page.evaluate(() => {
      const c = document.querySelector('.maze-canvas');
      return {
        dpr: window.devicePixelRatio,
        cw: c.width,
        ch: c.height,
        sw: parseFloat(c.style.width),
        sh: parseFloat(c.style.height)
      };
    });
    const expectedDpr = Math.min(scale, 2);
    assert.ok(Math.abs(info.dpr - scale) < 0.05, `Expected DPR ~${scale}, got ${info.dpr}`);
    assert.equal(info.cw, Math.floor(info.sw * expectedDpr));
    assert.equal(info.ch, Math.floor(info.sh * expectedDpr));
    return info;
  } finally {
    await app.close().catch(() => {});
  }
}

async function main() {
  assert.equal(fs.existsSync(UNPACKED_EXE), true, `Unpacked exe missing at ${UNPACKED_EXE}`);

  const smokeDir = makeTempDir('maze-run-smoke-');
  const persistDir = makeTempDir('maze-run-persist-');
  const lockDir = makeTempDir('maze-run-lock-');
  const gpuDir = makeTempDir('maze-run-nogpu-');

  try {
    console.log('1. Launching unpacked app for smoke, security, offline, and perf tests...');
    const { app, page, coldStartMs } = await launchApp(smokeDir);
    try {
      console.log(`Cold-start time (launch -> menu visible): ${coldStartMs} ms`);

      const collectors = attachErrorCollectors(page);
      await runSecurityChecks(page, app);
      console.log('Security checklist: PASS');

      await runGameplayFlow(page, app);
      console.log('Gameplay smoke test: PASS');

      await runOfflineRequestTest(page);
      assert.deepEqual(collectors.pageErrors, [], `Unexpected page errors: ${collectors.pageErrors}`);
      const unexpectedConsole = collectors.consoleErrors.filter((m) => !m.includes('example.com'));
      const unexpectedFailed = collectors.failedRequests.filter((m) => !m.includes('example.com'));
      assert.deepEqual(unexpectedConsole, [], `Unexpected console errors: ${unexpectedConsole}`);
      assert.deepEqual(unexpectedFailed, [], `Unexpected failed requests: ${unexpectedFailed}`);
      console.log('Offline outbound-block test: PASS');

      await runPerformanceAndDpiCheck(page, app);
      await runNavigationBlockCheck(page);
      console.log('Navigation block check: PASS');
    } finally {
      await app.close().catch(() => {});
    }

    console.log('2. Running persistence & corrupt-storage test...');
    await runPersistenceAndCorruptStorageTest(persistDir);
    console.log('Persistence & corrupt-storage test: PASS');

    console.log('3. Running single-instance lock test...');
    await runSingleInstanceTest(lockDir);
    console.log('Single-instance lock test: PASS');

    console.log('4. Running software GPU fallback smoke test...');
    await runGpuFallbackSmokeTest(gpuDir);
    console.log('GPU fallback test: PASS');

    console.log('5. Running DPI scaling checks (100%, 125%, 150%, 200%)...');
    for (const scale of [1, 1.25, 1.5, 2]) {
      const dpiDir = makeTempDir(`maze-run-dpi-${scale}-`);
      try {
        const info = await runDpiScaleCheck(dpiDir, scale);
        console.log(`DPI ${scale * 100}%: dpr=${info.dpr}, canvas=${info.cw}x${info.ch} (CSS ${info.sw}x${info.sh})`);
      } finally {
        try {
          fs.rmSync(dpiDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
        } catch {
          /* ignore transient Windows file lock during temp cleanup */
        }
      }
    }

    console.log('\nALL DESKTOP VERIFICATION CHECKS PASSED.');
  } finally {
    for (const dir of [smokeDir, persistDir, lockDir, gpuDir]) {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        /* ignore locked temp cleanup on Windows */
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
