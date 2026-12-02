'use strict';

const { contextBridge, ipcRenderer, webFrame } = require('electron');

// Lock zoom factor and disable pinch-to-zoom inside the renderer frame.
webFrame.setZoomFactor(1);
webFrame.setVisualZoomLevelLimits(1, 1);

window.addEventListener(
  'wheel',
  (event) => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
    }
  },
  { passive: false, capture: true }
);

window.addEventListener(
  'gesturestart',
  (event) => {
    event.preventDefault();
  },
  { passive: false, capture: true }
);

// Minimal, explicit desktop bridge for optional desktop-only UI (Quit button).
contextBridge.exposeInMainWorld(
  'mazeRunDesktop',
  Object.freeze({
    isElectron: true,
    quit: () => ipcRenderer.invoke('maze-run:quit')
  })
);
