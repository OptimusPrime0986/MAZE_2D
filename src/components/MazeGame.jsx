import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getMazeForLevel } from '../levels/levels.js';
import { solveBacktracking } from '../algorithms/backtracking.js';
import { solveDijkstra } from '../algorithms/dijkstra.js';
import { solveBFS } from '../algorithms/bfs.js';
import { solveAStar } from '../algorithms/astar.js';
import { solveGreedyBestFirst } from '../algorithms/greedyBestFirst.js';
import { computeCellSize, formatTime, setHighestUnlockedLevel, markLevelCompleted } from '../game/gameUtils.js';
import { drawDestination, drawEnemy, drawPlayerProbe, drawStaticMaze, drawVisionBeam } from '../game/mazeRenderer.js';
import { bfsField, cellIndex } from '../game/mazeGraph.js';
import { createRun, movePlayer, advanceTime, quitRun, snapshotEnemies, enemyVisualPos } from '../game/gameState.js';
import EnemyStatusPanel from './EnemyStatusPanel.jsx';
import '../styles/MazeGame.css';

const KEY_TO_DIR = {
  w: 'top', arrowup: 'top',
  d: 'right', arrowright: 'right',
  s: 'bottom', arrowdown: 'bottom',
  a: 'left', arrowleft: 'left'
};

// How quickly the drawn player catches up with the logical cell (ms).
// Purely visual: collisions always use the logical position.
const PLAYER_SMOOTHING_MS = 45;

/**
 * Gameplay screen. The route is NOT shown here — finding it is the game.
 * (Every visualisation lives in the algorithm comparison screens.)
 */
export default function MazeGame({ level, difficulty = 'medium', botsEnabled = true, onFinished }) {
  const [mazeData, setMazeData] = useState(null); // { level, label, maze, start, end }
  const [elapsedDisplay, setElapsedDisplay] = useState(0);
  const [finalizing, setFinalizing] = useState(false);
  const [info, setInfo] = useState(null);

  const viewportRef = useRef(null);
  const canvasRef = useRef(null);
  const staticCanvasRef = useRef(null);
  const cellSizeRef = useRef(24);
  const [cellSize, setCellSize] = useState(24);

  // All mutable game state lives in the engine's `run` object (a ref), so the
  // frame loop and key handler always see the latest values: no stale
  // closures, one clock, nothing that re-renders by itself.
  const runRef = useRef(null);
  const dirtyRef = useRef(true);
  const finishedRef = useRef(false);
  const animFrameRef = useRef(null);
  const lastSecondRef = useRef(-1);
  const onFinishedRef = useRef(onFinished);
  const finalizeRef = useRef(null);
  const visPlayerRef = useRef({ run: null, x: 0, y: 0 });

  useEffect(() => { onFinishedRef.current = onFinished; }, [onFinished]);

  const startRun = useCallback((data) => {
    runRef.current = createRun({ maze: data.maze, start: data.start, end: data.end, level, difficultyKey: difficulty, botsEnabled });
    dirtyRef.current = true;
    finishedRef.current = false;
    lastSecondRef.current = -1;
    setElapsedDisplay(0);
    setFinalizing(false);
    setInfo(null);
  }, [level, difficulty, botsEnabled]);

  useEffect(() => {
    const data = getMazeForLevel(level, { forceNewSeed: level !== 1 });
    setMazeData(data);
    startRun(data);
  }, [level, startRun]);

  const resetAttempt = useCallback(() => {
    if (mazeData) startRun(mazeData);
  }, [mazeData, startRun]);

  // --- Responsive sizing -----------------------------------------------------
  useEffect(() => {
    if (!mazeData || !viewportRef.current) return undefined;
    const el = viewportRef.current;
    const recompute = () => {
      const rect = el.getBoundingClientRect();
      const size = computeCellSize(rect.width - 16, rect.height - 16, mazeData.maze.width, mazeData.maze.height);
      cellSizeRef.current = size;
      setCellSize(size);
    };
    recompute();
    const observer = new ResizeObserver(recompute);
    observer.observe(el);
    window.addEventListener('resize', recompute);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', recompute);
    };
  }, [mazeData]);

  // --- Static layer (floor + walls), rebuilt per maze/cellSize ---------------
  useEffect(() => {
    if (!mazeData) return;
    const { maze } = mazeData;
    const w = maze.width * cellSize;
    const h = maze.height * cellSize;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    let off = staticCanvasRef.current;
    if (!off) {
      off = document.createElement('canvas');
      staticCanvasRef.current = off;
    }
    off.width = Math.max(1, Math.floor(w * dpr));
    off.height = Math.max(1, Math.floor(h * dpr));
    const ctx = off.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStaticMaze(ctx, maze, cellSize);

    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
  }, [mazeData, cellSize]);

  // --- Finalize an attempt: completed | quit | captured ----------------------
  const finalize = useCallback((status) => {
    const run = runRef.current;
    if (!mazeData || !run || finishedRef.current) return;
    finishedRef.current = true;
    setFinalizing(true);
    if (status === 'quit') quitRun(run);

    const { maze, start, end } = mazeData;
    const backtrackingResult = solveBacktracking(maze, start, end);
    const dijkstraResult = solveDijkstra(maze, start, end);
    const bfsResult = solveBFS(maze, start, end);
    const astarResult = solveAStar(maze, start, end);
    const greedyResult = solveGreedyBestFirst(maze, start, end);

    if (status === 'completed') {
      markLevelCompleted(level);
      setHighestUnlockedLevel(level + 1);
    }

    const cap = run.capture;
    onFinishedRef.current({
      level,
      label: mazeData.label,
      maze, start, end,
      playerPath: run.path.slice(),
      playerMoves: run.moves,
      playerTime: run.survivalMs,
      survivalMs: run.survivalMs,
      directionChanges: run.dirChanges,
      finalPlayerPos: { ...run.player },
      enemyInfo: {
        difficulty: run.difficulty.key,
        botsEnabled,
        count: run.enemies.length,
        capture: cap ? { kind: cap.kind, enemyId: cap.enemyId } : null,
        atCapture: snapshotEnemies(run),
        finalEnemies: run.enemies.map((e) => ({ ...e })),
        initialEnemies: run.initialEnemies
      },
      backtrackingResult, dijkstraResult, bfsResult, astarResult, greedyResult,
      status,
      finishedAt: Date.now()
    });
  }, [mazeData, level, botsEnabled]);
  useEffect(() => { finalizeRef.current = finalize; }, [finalize]);

  // Cheap status readout (no path search): nearest enemy by maze distance.
  const refreshInfo = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    const { maze, player, end } = run;
    const dist = bfsField(maze, cellIndex(maze, player.x, player.y));
    const nearest = run.enemies
      .map((e) => ({ id: e.id, distance: dist[cellIndex(maze, e.x, e.y)] }))
      .sort((a, b) => a.distance - b.distance)[0] || null;
    setInfo({
      pos: { ...player }, end: { ...end }, moves: run.moves, enemyCount: run.enemies.length, nearest,
      alerted: run.enemies.filter((e) => e.mode === 'chase' || e.mode === 'search').length,
      dangerLevel: !nearest ? 'clear' : nearest.distance <= 2 ? 'danger' : nearest.distance <= 4 ? 'caution' : 'clear'
    });
  }, []);

  // --- Keyboard movement ------------------------------------------------------
  useEffect(() => {
    if (!mazeData) return undefined;
    const handleKeyDown = (e) => {
      const dirName = KEY_TO_DIR[e.key.toLowerCase()];
      const run = runRef.current;
      if (!dirName || !run || finishedRef.current) return;
      e.preventDefault();
      if (run.status !== 'playing') return; // game over: input disabled
      const { moved, event } = movePlayer(run, dirName);
      if (!moved) return;
      if (event === 'captured') finalizeRef.current('captured');
      else if (event === 'completed') finalizeRef.current('completed');
      else dirtyRef.current = true;
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mazeData]);

  // --- The single frame loop: clock, enemy ticks, drawing ---------------------
  useEffect(() => {
    if (!mazeData) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let lastT = null;
    let cancelled = false;

    const tick = (t) => {
      if (cancelled) return;
      const run = runRef.current;
      const dt = lastT === null ? 0 : Math.min(t - lastT, 100); // background tabs must not jump time
      lastT = t;

      if (run && !finishedRef.current) {
        const { ticked, spawned, event } = advanceTime(run, dt);
        if (event === 'captured') finalizeRef.current('captured');
        else if (ticked) dirtyRef.current = true;
        if (spawned) dirtyRef.current = true;
        if (dirtyRef.current && run.status === 'playing') {
          dirtyRef.current = false;
          refreshInfo();
        }
        const whole = Math.floor(run.survivalMs / 1000);
        if (run.status === 'playing' && whole !== lastSecondRef.current) {
          lastSecondRef.current = whole;
          setElapsedDisplay(run.survivalMs);
        }
      }

      if (run) drawFrame(ctx, canvas, dpr, run, visPlayerRef.current, dt, cellSizeRef.current, t, staticCanvasRef.current);
      animFrameRef.current = requestAnimationFrame(tick);
    };

    animFrameRef.current = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [mazeData, cellSize, refreshInfo]);

  const run = runRef.current;
  if (!mazeData || !run) {
    return (
      <div className="screen maze-screen">
        <p className="loading-text">Generating the maze…</p>
      </div>
    );
  }

  return (
    <div className="screen maze-screen">
      <div className="maze-hud">
        <div className="hud-left">
          <span className="hud-level">LEVEL {level}</span>
          <span className="hud-label">{mazeData.label} · {botsEnabled ? run.difficulty.label : 'NO BOTS'}</span>
        </div>
        <div className="hud-stats">
          <span className="hud-stat">MOVES <strong>{run.moves}</strong></span>
          <span className="hud-stat">TIME <strong>{formatTime(elapsedDisplay)}</strong></span>
          <span className="hud-stat">BOTS <strong>{run.enemies.length}</strong></span>
        </div>
        <div className="hud-right">
          <button className="btn hud-btn" onClick={resetAttempt} disabled={finalizing}>RESTART</button>
          <button className="btn btn-danger hud-btn" onClick={() => finalize('quit')} disabled={finalizing}>QUIT</button>
        </div>
      </div>

      {botsEnabled && (
        <div className={`chaser-timer${run.chaserSpawned ? ' chaser-active' : ''}`} role="status" aria-live="polite">
          {run.chaserSpawned
            ? 'CHASER ACTIVE · 1.5× SPEED'
            : `CHASER ARRIVES IN ${Math.max(0, Math.ceil((run.chaserDelayMs - elapsedDisplay) / 1000))}s`}
        </div>
      )}

      <div className="maze-main">
        <div className="maze-viewport" ref={viewportRef}>
          <canvas ref={canvasRef} className="maze-canvas" />
        </div>
        <aside className="maze-side">
          <EnemyStatusPanel info={info} survivalMs={elapsedDisplay} />
        </aside>
      </div>

      <div className="maze-controls-hint">W A S D / ARROW KEYS to move · reach the gold circle · bots patrol and chase what they see</div>
    </div>
  );
}

// ============================================================================
// Canvas rendering — plain maze, destination ring, bots, probe. Nothing else.
// ============================================================================

function drawFrame(ctx, canvas, dpr, run, vis, dt, cellSize, t, staticLayer) {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = canvas.width / dpr;
  const h = canvas.height / dpr;
  ctx.clearRect(0, 0, w, h);
  if (staticLayer) ctx.drawImage(staticLayer, 0, 0, staticLayer.width, staticLayer.height, 0, 0, w, h);

  // Smooth the drawn player toward its logical cell (visual only).
  if (vis.run !== run) { vis.run = run; vis.x = run.player.x; vis.y = run.player.y; }
  const k = 1 - Math.exp(-dt / PLAYER_SMOOTHING_MS);
  vis.x += (run.player.x - vis.x) * k;
  vis.y += (run.player.y - vis.y) * k;

  drawDestination(ctx, run.end, cellSize, t);
  const visual = run.enemies.map((e) => enemyVisualPos(run, e));
  run.enemies.forEach((e, i) => drawVisionBeam(ctx, run.maze, e, visual[i], cellSize));
  run.enemies.forEach((e, i) => drawEnemy(ctx, visual[i], cellSize, e.color, t, e.heading, i, e.mode));
  drawPlayerProbe(ctx, vis, cellSize, t);
  ctx.restore();
}
