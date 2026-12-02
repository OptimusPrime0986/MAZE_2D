import React from 'react';
import { formatTime } from '../game/gameUtils.js';

const DANGER_TEXT = { clear: 'CLEAR', caution: 'CAUTION', danger: 'DANGER' };

/** Slim readout for the game screen: player + bots. No route information. */
export default function EnemyStatusPanel({ info, survivalMs }) {
  if (!info) return null;
  return (
    <div className="status-panel">
      <section>
        <span className="panel-title">PLAYER</span>
        <Row k="Position" v={`(${info.pos.x}, ${info.pos.y})`} />
        <Row k="Destination" v={`(${info.end.x}, ${info.end.y})`} />
        <Row k="Steps taken" v={info.moves} />
        <Row k="Survival time" v={formatTime(survivalMs)} />
      </section>
      <section>
        <span className="panel-title">BOTS</span>
        <Row k="Active" v={info.enemyCount} />
        <Row k="Nearest" v={info.nearest ? `${info.nearest.id} · ${info.nearest.distance} steps` : '—'} />
        <Row k="Chasing you" v={info.alerted} />
        <Row k="Threat level" v={<span className={`danger-${info.dangerLevel}`}>{DANGER_TEXT[info.dangerLevel]}</span>} />
      </section>
    </div>
  );
}

const Row = ({ k, v }) => (
  <div className="stat-row"><span>{k}</span><strong>{v}</strong></div>
);
