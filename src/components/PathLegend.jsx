import React from 'react';
import { PATH_COLORS } from '../game/mazeRenderer.js';

/** Legend for the comparison screens (the game screen shows none of this). */
export default function PathLegend({ algoRgb = '176, 115, 255', algoName = 'Algorithm', enemyAware = true }) {
  const items = [
    { key: 'player', label: 'Start of the search (your position)', swatch: 'dot', rgb: '25, 227, 255' },
    { key: 'destination', label: 'Destination', swatch: 'dot', rgb: PATH_COLORS.destination },
    { key: 'explored', label: `${algoName}: cells explored`, swatch: 'box', rgb: algoRgb },
    { key: 'route', label: `${algoName}: route found`, swatch: 'line', rgb: algoRgb },
    { key: 'optimal', label: 'Shortest path (ignores bots)', swatch: 'line', rgb: PATH_COLORS.optimal }
  ];
  if (enemyAware) {
    items.push(
      { key: 'safe', label: 'Enemy-aware path (predicted safe)', swatch: 'line', rgb: PATH_COLORS.safe },
      { key: 'safeTail', label: 'Beyond prediction horizon (unverified)', swatch: 'dash', rgb: PATH_COLORS.safe },
      { key: 'escape', label: 'Escape route (no safe route)', swatch: 'line', rgb: PATH_COLORS.escape },
      { key: 'collision', label: 'Predicted contact', swatch: 'box', rgb: PATH_COLORS.collision },
      { key: 'adjacent', label: 'Bot adjacent on arrival', swatch: 'box', rgb: PATH_COLORS.adjacent },
      { key: 'patrol', label: 'Thin dashed = a bot\'s fixed patrol route', swatch: 'dash', rgb: '255, 154, 61' },
      { key: 'vision', label: 'Faint cone = what a bot can see', swatch: 'box', rgb: '255, 200, 60' },
      { key: 'enemy', label: 'Predicted bot movement', swatch: 'dash', rgb: '255, 154, 61' }
    );
  }
  return (
    <div className="path-legend">
      <span className="panel-title">LEGEND</span>
      <ul>
        {items.map((it) => (
          <li key={it.key}>
            <span className={`swatch swatch-${it.swatch}`} style={{ '--c': `rgb(${it.rgb})` }} />
            {it.label}
          </li>
        ))}
      </ul>
      {enemyAware && <p className="legend-note">Predictions are estimates from the bots' patrol and chase rules, never guarantees.</p>}
    </div>
  );
}
