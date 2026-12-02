import React, { useEffect, useMemo, useRef, useState } from 'react';
import { computeCellSize } from '../game/gameUtils.js';
import {
  drawStaticMaze, drawMarkers, drawRoute, drawExploredCells, drawEnemy, drawDangerCells, drawPathLine, drawEnemyTrail, drawPlayerProbe, drawPatrolRoute, drawVisionBeam, PATH_COLORS
} from '../game/mazeRenderer.js';
import PathLegend from './PathLegend.jsx';
import { compareOrdinary, compareEnemyAware } from '../algorithms/currentPositionComparison.js';
import { PLAYER_STEPS_PER_TICK } from '../enemies/enemyPrediction.js';
import '../styles/CurrentPositionComparison.css';

const COLORS = { dijkstra: '176, 115, 255', backtracking: '103, 214, 240' };

/**
 * Dijkstra vs Backtracking from the player's CURRENT cell.
 * Props: maze, pos, end, enemies (snapshot), ctx ({distToGoal}).
 * Results are computed once per (snapshot, mode) in a deferred task with a
 * cancellation token, then cached — nothing re-runs per animation frame.
 */
export default function CurrentPositionComparison({ maze, pos, end, enemies, ctx, hasEnemies = true }) {
  const [mode, setMode] = useState(hasEnemies ? 'enemy-aware' : 'ordinary');
  const [algo, setAlgo] = useState('dijkstra');
  const [cache, setCache] = useState({});
  const [busy, setBusy] = useState(false);
  const [cellSize, setCellSize] = useState(16);
  // Every visualisation type, individually switchable.
  const [layers, setLayers] = useState({ search: true, route: true, optimal: true, safe: true, danger: true, prediction: true, patrol: true });
  const layersRef = useRef(layers);
  useEffect(() => { layersRef.current = layers; }, [layers]);
  const toggle = (k) => setLayers((l) => ({ ...l, [k]: !l[k] }));

  const viewportRef = useRef(null);
  const canvasRef = useRef(null);
  const snapshotKey = useMemo(
    () => `${pos.x},${pos.y}|${enemies.map((e) => `${e.x},${e.y},${e.acc ?? 0}`).join(';')}`,
    [pos, enemies]
  );

  // (Re)compute on open / snapshot change / mode switch — cached per mode.
  const result = cache[`${snapshotKey}|${mode}`];
  useEffect(() => {
    if (result) return undefined;
    let cancelled = false;
    setBusy(true);
    const id = setTimeout(() => {
      const r = mode === 'ordinary'
        ? compareOrdinary(maze, pos, end)
        : compareEnemyAware({ maze, pos, end, enemies, ctx });
      if (cancelled) return; // closed/changed while computing: discard
      setCache((c) => ({ ...c, [`${snapshotKey}|${mode}`]: r }));
      setBusy(false);
    }, 20);
    return () => { cancelled = true; clearTimeout(id); };
  }, [result, mode, snapshotKey, maze, pos, end, enemies, ctx]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;
    const recompute = () => {
      const r = el.getBoundingClientRect();
      setCellSize(computeCellSize(r.width - 12, r.height - 12, maze.width, maze.height));
    };
    recompute();
    const ob = new ResizeObserver(recompute);
    ob.observe(el);
    return () => ob.disconnect();
  }, [maze]);

  // Continuous loop: replays the exploration sweep + route draw whenever the
  // result / algorithm / mode changes, and keeps the bots animating after.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = maze.width * cellSize;
    const h = maze.height * cellSize;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const off = document.createElement('canvas');
    off.width = canvas.width; off.height = canvas.height;
    const octx = off.getContext('2d');
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStaticMaze(octx, maze, cellSize);

    const r = result && result[algo];
    const ref = result && result.reference;
    const plan = ref && ref.plan;
    const ctx2 = canvas.getContext('2d');
    const explore = r ? r.explorationOrder : [];
    const path = r ? r.path : [];
    const exploreMs = explore.length <= 1 ? 0 : Math.min(2000, Math.max(400, explore.length * 4));
    const pathMs = path.length <= 1 ? 0 : Math.min(800, Math.max(200, path.length * 10));
    const t0 = performance.now();
    let raf;
    const frame = (t) => {
      const L = layersRef.current;
      const el = t - t0;
      ctx2.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx2.clearRect(0, 0, w, h);
      ctx2.drawImage(off, 0, 0, off.width, off.height, 0, 0, w, h);

      // reference layers: wide shortest path underneath, enemy-aware path over it
      if (L.optimal && ref) drawPathLine(ctx2, ref.optimal, cellSize, PATH_COLORS.optimal, { width: 0.3, alpha: 0.7 });
      if (L.safe && plan) {
        if (plan.outcome === 'none') {
          if (plan.escape) drawPathLine(ctx2, plan.escape.path, cellSize, PATH_COLORS.escape, { width: 0.16 });
        } else {
          drawPathLine(ctx2, plan.path, cellSize, PATH_COLORS.safe, { width: 0.14 });
          if (plan.tail.length) {
            drawPathLine(ctx2, [plan.path[plan.path.length - 1], ...plan.tail], cellSize, PATH_COLORS.safe, { width: 0.1, glow: false, dash: true, alpha: 0.5 });
          }
        }
      }

      // the selected algorithm: animated exploration, then its route
      if (L.search) {
        const ec = el < exploreMs ? Math.ceil(explore.length * (el / exploreMs)) : explore.length;
        drawExploredCells(ctx2, explore.slice(0, ec), cellSize, COLORS[algo]);
      }
      const pc = el < exploreMs ? 0 : Math.ceil(path.length * Math.min(1, (el - exploreMs) / (pathMs || 1)));
      if (L.route && pc > 1) drawRoute(ctx2, path.slice(0, pc), cellSize, COLORS[algo]);

      if (L.danger && plan) {
        const merged = new Map();
        const add = (list) => (list || []).forEach((c) => {
          const k = c.y * 1000 + c.x;
          if (!merged.has(k) || merged.get(k).level < c.level) merged.set(k, c);
        });
        if (L.optimal) add(plan.ordinaryDanger);
        if (L.safe) add(plan.dangerCells);
        if (r && r.dangerousCells && L.route && pc >= path.length) add(r.dangerousCells);
        drawDangerCells(ctx2, [...merged.values()], cellSize);
      }
      if (L.prediction && plan) plan.enemyTrails.forEach((tr) => drawEnemyTrail(ctx2, tr, cellSize));

      drawMarkers(ctx2, null, end, cellSize, t);
      if (mode === 'enemy-aware') {
        if (L.patrol) enemies.forEach((e) => drawPatrolRoute(ctx2, maze, e, cellSize));
        if (L.patrol) enemies.forEach((e) => drawVisionBeam(ctx2, maze, e, e, cellSize));
        enemies.forEach((e, i) => drawEnemy(ctx2, e, cellSize, e.color, t, e.heading, i, e.mode));
      }
      drawPlayerProbe(ctx2, pos, cellSize);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [maze, cellSize, result, algo, mode, pos, end, enemies]);

  const r = result && result[algo];
  const other = result && result[algo === 'dijkstra' ? 'backtracking' : 'dijkstra'];
  const enemyMode = mode === 'enemy-aware';

  return (
    <div className="cpc">
      <div className="cpc-viewport" ref={viewportRef}>
        <canvas ref={canvasRef} />
        {busy && <span className="cpc-busy">CALCULATING…</span>}
      </div>
      <div className="cpc-side">
        <p className="cpc-question">How do Dijkstra and Backtracking differ from <strong>({pos.x}, {pos.y})</strong> to the destination?</p>
        <div className="cpc-seg">
          <button className={mode === 'ordinary' ? 'on' : ''} onClick={() => setMode('ordinary')}>ORDINARY</button>
          <button className={mode === 'enemy-aware' ? 'on' : ''} onClick={() => setMode('enemy-aware')} disabled={!hasEnemies}>ENEMY-AWARE</button>
        </div>
        <div className="cpc-seg">
          <button className={`${algo === 'dijkstra' ? 'on' : ''} seg-dijkstra`} onClick={() => setAlgo('dijkstra')}>DIJKSTRA</button>
          <button className={`${algo === 'backtracking' ? 'on' : ''} seg-backtracking`} onClick={() => setAlgo('backtracking')}>BACKTRACKING</button>
        </div>

        <div className="cpc-layers">
          <span className="panel-title">LAYERS</span>
          <Toggle label="Search area (explored cells)" on={layers.search} onChange={() => toggle('search')} />
          <Toggle label="Algorithm route" on={layers.route} onChange={() => toggle('route')} />
          <Toggle label="Shortest path (ignores bots)" on={layers.optimal} onChange={() => toggle('optimal')} />
          {enemyMode && <Toggle label="Enemy-aware path" on={layers.safe} onChange={() => toggle('safe')} />}
          {enemyMode && <Toggle label="Danger cells" on={layers.danger} onChange={() => toggle('danger')} />}
          {enemyMode && <Toggle label="Bot patrol routes + vision" on={layers.patrol} onChange={() => toggle('patrol')} />}
          {enemyMode && <Toggle label="Bot predictions" on={layers.prediction} onChange={() => toggle('prediction')} />}
        </div>
        {enemyMode && result && result.reference && result.reference.plan && (
          <div className={`outcome out-${result.reference.plan.outcome}`}>
            <strong>{result.reference.plan.label}</strong>
            <span>Planner verdict for the enemy-aware path — a prediction, not a guarantee.</span>
          </div>
        )}

        <p className="comparison-blurb">
          {enemyMode
            ? `Both searches use the same maze, start, goal, enemy snapshot, predicted enemy movement (${result ? result.horizon : '…'}-step horizon, assuming ${PLAYER_STEPS_PER_TICK} of your moves per enemy move), move/wait actions and the same hard rule: no predicted collisions. Dijkstra also minimises a danger penalty; Backtracking returns the first safe route its exploration order finds.`
            : 'Original comparison: enemies ignored. Dijkstra finds the shortest route; Backtracking finds a route by committing and reversing out of dead ends — not necessarily the shortest.'}
        </p>

        {r ? (
          <div className="comparison-stats">
            <Row k="Route found" v={r.found ? 'yes' : r.limitReached ? 'no (search limit hit)' : enemyMode ? 'no safe route' : 'no'} />
            {enemyMode && <Row k="Completely safe path" v={r.completelySafe ? 'yes (predicted)' : r.found ? 'no — contact predicted' : 'no'} />}
            <Row k={enemyMode ? 'Path length (steps)' : 'Path length (moves)'} v={r.found ? r.moves : '—'} />
            {enemyMode && <Row k="Of which waits" v={r.found ? r.waits : '—'} />}
            {enemyMode && <Row k="Predicted enemy encounters" v={r.found ? r.encounters : '—'} />}
            {enemyMode && <Row k="Dangerous cells on route" v={r.found ? r.dangerousCells.length : '—'} />}
            <Row k="Cells explored" v={r.cellsExplored} />
            <Row k="Execution time" v={r.timeMs < 1 ? '<1ms' : `${r.timeMs.toFixed(1)}ms`} />
            {other && r.found && other.found && algo === 'backtracking' && (
              <Row k="vs Dijkstra" v={`${r.moves - other.moves >= 0 ? '+' : ''}${r.moves - other.moves} steps`} />
            )}
          </div>
        ) : <p className="comparison-note">Calculating from the current position…</p>}

        {algo === 'backtracking' && <p className="comparison-note">Backtracking is not an optimal shortest-path algorithm: its route depends on exploration order.</p>}
        {enemyMode && r && !r.found && (
          <p className="comparison-note comparison-note-quit">
            {r.limitReached
              ? 'Search limit reached before a safe route was found — no route is reported.'
              : result.exhaustiveNone
                ? 'A complete search found no collision-free move sequence at all under the pursuit model — the enemies can corner you from here. Nothing is drawn rather than showing an unsafe route as safe.'
                : result.survivable
                  ? 'The enemies can be evaded for the whole horizon, but no route that reaches the destination without predicted contact was found (the search is budget-limited). Nothing is drawn rather than showing an unsafe route as safe.'
                : 'No safe route was found under the shared prediction. That is not proof none exists — enemies react to your route. Nothing is drawn rather than showing an unsafe route as safe.'}
          </p>
        )}
        <PathLegend algoRgb={COLORS[algo]} algoName={algo === 'dijkstra' ? 'Dijkstra' : 'Backtracking'} enemyAware={enemyMode} />
      </div>
    </div>
  );
}

const Row = ({ k, v }) => (
  <div className="stat-row"><span>{k}</span><strong>{v}</strong></div>
);

const Toggle = ({ label, on, onChange }) => (
  <label className="toggle-row">
    <input type="checkbox" checked={on} onChange={onChange} />
    <span className="toggle-box" />
    {label}
  </label>
);
