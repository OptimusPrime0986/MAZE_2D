# MAZE RUN — Windows Desktop Build Guide

This document describes how to develop, verify, package, and sign the offline Windows desktop build of **Maze Run** (`Electron 45.6.0` + `electron-builder 26.18.0`).

---

## 1. Prerequisites

- **Windows 10 / 11 (x64)** for building the Windows NSIS installer and portable `.exe` natively (cross-building from macOS/Linux requires Wine).
- **Node.js 20+** and **npm**.
- Install dependencies:
  ```bash
  npm install
  ```

---

## 2. Running in Development & Local Desktop Modes

| Command | Behavior |
| --- | --- |
| `npm run dev` | Original Vite browser dev server (`http://localhost:5173`) |
| `npm run build` | Original web production build into `dist/` |
| `npm test` | Runs all existing Node unit tests (`tests/*.test.js`) |
| `npm run desktop:dev` | Starts Vite dev server and launches Electron with hot reload and DevTools enabled (`MAZE_RUN_DEVTOOLS=1`) |
| `npm run desktop:start` | Builds `dist/` and launches Electron against the built files via `app://maze/index.html` (production security settings, DevTools off) |
| `node desktop/verify-desktop.mjs` | Runs the automated Playwright + Electron verification suite against `release/win-unpacked/Maze Run.exe` |

### Environment Flags

- `MAZE_RUN_DEVTOOLS=1` — enables DevTools when running unpackaged (`desktop:dev` sets this by default; ignored in packaged builds).
- `MAZE_RUN_DISABLE_GPU=1` (or `--disable-gpu`) — forces software rendering if a machine has broken GPU drivers. Electron also automatically falls back to software rendering if the GPU process fails to launch.

---

## 3. Building the Windows Installer & Portable `.exe`

- **Fast unpacked smoke build** (`release/win-unpacked/`):
  ```bash
  npm run desktop:pack
  ```
- **Full Windows x64 release** (produces both the NSIS installer and portable `.exe` in `release/`):
  ```bash
  npm run desktop:dist
  ```

Generated artifacts in `release/`:
- `Maze-Run-Setup-<version>-x64.exe` — NSIS installer (wizard with install-directory selection, Desktop + Start Menu shortcuts, clean uninstaller that preserves user saves).
- `Maze-Run-Portable-<version>-x64.exe` — standalone portable x64 executable.
- `win-unpacked/` — unpacked application directory for smoke testing.

### App Icon Regeneration

The multi-size Windows icon (`desktop/assets/icon.ico`, containing `16, 24, 32, 48, 64, 128, 256` px frames) and `desktop/assets/icon.png` are generated from a zero-dependency script:

```bash
node desktop/generate-icon.mjs
```

---

## 4. Where Saves & Window State Are Stored

Progress (`mazeRunHighestLevel`, `mazeRunCompletedLevels`, `mazeRunDifficulty`) continues to use standard `localStorage` under the stable custom origin `app://maze`.

Electron pins `app.setName('Maze Run')` and `userData` to:

```text
%APPDATA%\Maze Run\
├── Local Storage\leveldb\   # Game progress (localStorage)
└── window-state.json        # Last window size, position, and maximized state
```

Because `userData` is pinned to `%APPDATA%\Maze Run` and `deleteAppDataOnUninstall` is `false` in `electron-builder.yml`, saves survive app updates, reinstalls, and uninstalls (unless the user manually deletes `%APPDATA%\Maze Run`).

---

## 5. Window, Security & Offline Architecture

- **Offline guarantee**: `desktop/main.cjs` cancels every outbound network request outside `app://maze/` (and localhost Vite in `desktop:dev`) and enforces a strict `Content-Security-Policy` (`default-src 'self'`, `'unsafe-inline'` for `style-src` only).
- **Security**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, DevTools disabled in production, `window.open` and external navigation blocked, path traversal outside `dist/` blocked with `403`.
- **Shortcuts**: `F11` toggles fullscreen, `Esc` exits fullscreen only (never interferes with in-game keys), `Ctrl+Q` quits. Page zoom is locked at `100%` (`setZoomFactor(1)`, zoom shortcuts and `Ctrl+wheel`/pinch disabled).
- **Background throttling**: `backgroundThrottling: true` is intentionally enabled to save CPU/battery when minimized or unfocused; `MazeGame.jsx` clamps frame delta to `100ms` and `gameState.js` prevents catch-up enemy bursts on resume.

---

## 6. Code Signing & SmartScreen

Builds are **unsigned** by default. Launching an unsigned `.exe` on Windows triggers a **Windows Defender SmartScreen** prompt ("Windows protected your PC" → click **More info** → **Run anyway**).

To produce signed builds with `electron-builder`, configure a code-signing certificate via standard environment variables before running `npm run desktop:dist`:

```powershell
$env:CSC_LINK = "C:\path\to\certificate.pfx"
$env:CSC_KEY_PASSWORD = "your-certificate-password"
npm run desktop:dist
```

---

## 7. Bumping the Version

1. Update `"version"` in `package.json` (e.g., `"1.0.1"`).
2. Run `npm run desktop:dist`.
   - Vite injects `__APP_VERSION__` from `package.json` at build time for the Main Menu version label.
   - `electron-builder` reads `package.json` `"version"` for the installer, portable `.exe`, and Windows file metadata.
