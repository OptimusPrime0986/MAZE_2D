import React, { useMemo } from 'react';
import { LEVELS } from '../levels/levels.js';
import { getHighestUnlockedLevel, getCompletedLevels } from '../game/gameUtils.js';
import { DIFFICULTIES } from '../enemies/difficulty.js';
import '../styles/LevelSelect.css';

export default function LevelSelect({
  onSelectLevel,
  onBack,
  difficulty = 'medium',
  onChangeDifficulty = () => {},
  botsEnabled = true,
  onChangeBotsEnabled = () => {}
}) {
  const highestUnlocked = useMemo(() => getHighestUnlockedLevel(), []);
  const completed = useMemo(() => new Set(getCompletedLevels()), []);

  return (
    <div className="screen level-select-screen">
      <div className="level-select-header">
        <h1 className="screen-title">SELECT LEVEL</h1>
        <button className="btn" onClick={onBack}>BACK</button>
      </div>

      <div className="difficulty-bar" role="radiogroup" aria-label="Difficulty">
        <span className="difficulty-title">ENEMIES</span>
        {Object.values(DIFFICULTIES).map((d) => (
          <button
            key={d.key}
            role="radio"
            aria-checked={difficulty === d.key}
            className={`difficulty-btn ${difficulty === d.key ? 'is-active' : ''}`}
            onClick={() => onChangeDifficulty(d.key)}
          >
            {d.label}<small>{d.enemyCount} enemies · {d.tickMs}ms</small>
          </button>
        ))}
      </div>

      <div className="bot-mode-bar" role="radiogroup" aria-label="Bot mode">
        <span className="difficulty-title">BOT MODE</span>
        <button
          type="button"
          role="radio"
          aria-checked={botsEnabled}
          className={`difficulty-btn ${botsEnabled ? 'is-active' : ''}`}
          onClick={() => onChangeBotsEnabled(true)}
        >
          WITH BOTS<small>Patrols and chases enabled</small>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={!botsEnabled}
          className={`difficulty-btn ${!botsEnabled ? 'is-active' : ''}`}
          onClick={() => onChangeBotsEnabled(false)}
        >
          WITHOUT BOTS<small>Play the level solo</small>
        </button>
      </div>

      <div className="level-grid">
        {LEVELS.map((cfg) => {
          const unlocked = cfg.level <= highestUnlocked;
          const isCompleted = completed.has(cfg.level);
          const status = !unlocked ? 'LOCKED' : isCompleted ? 'COMPLETED' : 'UNLOCKED';

          return (
            <button
              key={cfg.level}
              className={`level-card ${unlocked ? 'is-unlocked' : 'is-locked'} ${isCompleted ? 'is-completed' : ''}`}
              disabled={!unlocked}
              onClick={() => unlocked && onSelectLevel(cfg.level)}
            >
              <span className="level-number">LEVEL {cfg.level}</span>
              <span className="level-label">{cfg.label}</span>
              <span className="level-size">{cfg.size} × {cfg.size}</span>
              <span className="level-bot-mode">{botsEnabled ? 'BOTS ON' : 'SOLO'}</span>
              <span className={`level-status status-${status.toLowerCase()}`}>
                {!unlocked && <LockIcon />}
                {status}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LockIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" style={{ marginRight: 4, verticalAlign: '-1px' }}>
      <rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
