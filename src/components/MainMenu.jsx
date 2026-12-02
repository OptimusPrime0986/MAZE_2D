import React from 'react';
import '../styles/MainMenu.css';

export default function MainMenu({ onPlay, onLevelSelect, onHowToPlay, onBenchmark }) {
  const desktopBridge = typeof window !== 'undefined' ? window.mazeRunDesktop : null;
  const isElectron = Boolean(desktopBridge && desktopBridge.isElectron && typeof desktopBridge.quit === 'function');
  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : null;

  return (
    <div className="screen menu-screen">
      <div className="menu-glow" aria-hidden="true" />
      <div className="menu-content">
        <div className="menu-emblem" aria-hidden="true">
          <svg viewBox="0 0 120 120" width="76" height="76">
            <rect x="26" y="30" width="68" height="62" rx="20" fill="#ef5b6b" />
            <circle cx="60" cy="58" r="17" fill="#f6f7f9" />
            <circle cx="64" cy="58" r="8" fill="#14181d" />
            <line x1="60" y1="30" x2="68" y2="14" stroke="#98a2ad" strokeWidth="4" strokeLinecap="round" />
            <circle cx="69" cy="12" r="5" fill="#98a2ad" />
            <rect x="34" y="92" width="22" height="10" rx="3" fill="#2a313a" />
            <rect x="64" y="92" width="22" height="10" rx="3" fill="#2a313a" />
          </svg>
        </div>

        <h1 className="menu-title">MAZE RUN</h1>
        <p className="menu-subtitle">ALGORITHMS IN ACTION</p>

        <div className="menu-buttons">
          <button className="btn btn-primary menu-btn" onClick={onPlay}>PLAY</button>
          <button className="btn menu-btn" onClick={onLevelSelect}>LEVEL SELECT</button>
          <button className="btn menu-btn" onClick={onHowToPlay}>HOW TO PLAY</button>
          <button className="btn menu-btn" onClick={onBenchmark}>ALGORITHM LAB</button>
          {isElectron && (
            <button className="btn btn-danger menu-btn" onClick={() => desktopBridge.quit()}>QUIT</button>
          )}
        </div>

        <p className="menu-footnote">Player · Backtracking · BFS · Dijkstra · A* · Greedy — one maze, six solutions — and bots on patrol.</p>
        {appVersion && <p className="menu-version">v{appVersion}</p>}
      </div>
    </div>
  );
}
