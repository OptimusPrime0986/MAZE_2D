import React from 'react';
import { formatTime } from '../game/gameUtils.js';
import '../styles/ResultsScreen.css';

const KIND_TEXT = {
  'enemy-into-player': 'An enemy caught you',
  'player-into-enemy': 'You walked into an enemy',
  swap: 'You crossed paths with an enemy'
};

export default function GameOverScreen({ attempt, onRetry, onLevelSelect, onMenu, onViewComparison }) {
  const { level, label, survivalMs, playerMoves, directionChanges, finalPlayerPos, enemyInfo } = attempt;
  const cap = enemyInfo.capture;
  return (
    <div className="screen results-screen">
      <div className="parchment-panel results-panel">
        <div className="results-heading">
          <span className="results-status status-quit">GAME OVER</span>
          <h1 className="screen-title results-title">{cap ? KIND_TEXT[cap.kind] : 'Captured'}</h1>
          <p className="results-note" style={{ margin: 0 }}>Level {level} · {label}</p>
        </div>

        <div className="results-diffs">
          <Row k="Level reached" v={`${level} (${label})`} />
          <Row k="Survival time" v={formatTime(survivalMs)} />
          <Row k="Player movements" v={playerMoves} />
          <Row k="Direction changes" v={directionChanges} />
          <Row k="Enemies / difficulty" v={`${enemyInfo.count} · ${enemyInfo.difficulty.toUpperCase()}`} />
          <Row k="Destination reached" v="No" />
          <Row k="Final player position" v={`(${finalPlayerPos.x}, ${finalPlayerPos.y})`} />
          <Row k="Caught by" v={cap ? cap.enemyId : '—'} />
        </div>

        <div className="leaderboard">
          <span className="leaderboard-title">ENEMY POSITIONS AT CAPTURE</span>
          <table className="leaderboard-table">
            <thead><tr><th>Enemy</th><th>Position</th><th>Strategy</th></tr></thead>
            <tbody>
              {enemyInfo.atCapture.map((e) => (
                <tr key={e.id}>
                  <td style={{ color: e.color }}>{e.id}{cap && cap.enemyId === e.id ? ' ✕' : ''}</td>
                  <td>({e.x}, {e.y})</td>
                  <td>{e.strategy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="results-actions">
          <button className="btn btn-primary" onClick={onRetry}>RETRY LEVEL</button>
          <button className="btn" onClick={onLevelSelect}>LEVEL SELECT</button>
          <button className="btn" onClick={onMenu}>MAIN MENU</button>
          <button className="btn" onClick={onViewComparison}>VIEW PATH COMPARISON</button>
        </div>
      </div>
    </div>
  );
}

const Row = ({ k, v }) => (
  <div className="diff-row"><span>{k}</span><strong>{v}</strong></div>
);
