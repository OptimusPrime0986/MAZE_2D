import React, { useEffect, useMemo, useRef, useState } from 'react';
import { computeCellSize } from '../game/gameUtils.js';
import { drawStaticMaze, drawGlow, drawRoute, drawExploredCells } from '../game/mazeRenderer.js';
import { getAlgorithmInfo } from '../algorithms/complexityInfo.js';
import CurrentPositionComparison from './CurrentPositionComparison.jsx';
import { bfsField, cellIndex } from '../game/mazeGraph.js';
import '../styles/AlgorithmComparison.css';

const ROUTE_COLORS = {
  player: '79, 216, 255',        // blue
  backtracking: '103, 214, 240', // light blue / cyan
  bfs: '255, 196, 77',           // amber
  dijkstra: '176, 115, 255',     // purple
  astar: '255, 122, 184',        // pink/magenta
  greedy: '255, 138, 61'         // orange
};

// Ordered player → uninformed searches → informed searches, so the tab bar
// itself reads as the taxonomy: human, then "search everything", then
// "search smarter".
const TAB_META = {
  player: { title: 'YOUR SOLUTION', blurb: 'The exact route you walked, cell by cell — including any backtracking you did yourself.' },
  backtracking: { title: 'BACKTRACKING', blurb: 'Depth-first search: commits to a direction, and only reverses out of a cell when every neighbour is a dead end.' },
  bfs: { title: 'BFS', blurb: 'Breadth-first search expands outward one ring at a time. With every move costing 1, this always finds a shortest route.' },
  dijkstra: { title: 'DIJKSTRA', blurb: "Shortest-path search: every move costs 1, so the route returned is provably the shortest — watch its explored cells: they're nearly identical to BFS's, since uniform costs make Dijkstra reduce to BFS." },
  astar: { title: 'A*', blurb: 'Like Dijkstra, but guided by a distance-to-goal estimate — same optimal guarantee, usually far fewer cells explored.' },
  greedy: { title: 'GREEDY BEST-FIRST', blurb: "Chases the distance estimate alone, ignoring cost already spent. Fast, but — unlike A* — not guaranteed to find the shortest route." }
};

export default function AlgorithmComparison({ attempt, onBack }) {
  const { maze, start, end, playerPath, playerMoves, backtrackingResult, dijkstraResult, bfsResult, astarResult, greedyResult, status } = attempt;
  const [activeTab, setActiveTab] = useState('player');
  const [phase, setPhase] = useState('exploring'); // 'exploring' | 'path' | 'done'
  const [showPseudocode, setShowPseudocode] = useState(false);
  // 'all' = the original six-way comparison from the start cell;
  // 'current' = Dijkstra vs Backtracking from where the attempt ended.
  const [view, setView] = useState('all');
  // Completed runs end ON the destination, so for them the "current position"
  // view starts from the start cell with the bots' starting positions.
  const hasFinalSnapshot = !!attempt.finalPlayerPos && !!attempt.enemyInfo;
  const fromStart = status === 'completed';
  const snapPos = fromStart ? start : attempt.finalPlayerPos;
  const finalEnemies = attempt.enemyInfo ? (fromStart ? attempt.enemyInfo.initialEnemies : attempt.enemyInfo.finalEnemies) : [];
  const finalCtx = useMemo(() => ({ distToGoal: bfsField(maze, cellIndex(maze, end.x, end.y)) }), [maze, end]);

  const viewportRef = useRef(null);
  const canvasRef = useRef(null);
  const staticCanvasRef = useRef(null);
  const [cellSize, setCellSize] = useState(16);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;
    const recompute = () => {
      const rect = el.getBoundingClientRect();
      setCellSize(computeCellSize(rect.width - 16, rect.height - 16, maze.width, maze.height));
    };
    recompute();
    const observer = new ResizeObserver(recompute);
    observer.observe(el);
    window.addEventListener('resize', recompute);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', recompute);
    };
  }, [maze]);

  // Player's "exploration" is simply the cells they actually visited, in
  // the order they visited them (backtracks and all) — their route IS
  // their search. Backtracking and Dijkstra get real exploration orders
  // from the solvers themselves, never faked.
  const routes = useMemo(() => ({
    player: {
      path: playerPath,
      explorationOrder: playerPath,
      moves: playerMoves,
      cellsExplored: new Set(playerPath.map((c) => `${c.x},${c.y}`)).size,
      peakSpace: playerPath.length,
      time: attempt.playerTime
    },
    backtracking: {
      path: backtrackingResult.path,
      explorationOrder: backtrackingResult.explorationOrder,
      moves: backtrackingResult.pathLength,
      cellsExplored: backtrackingResult.cellsExplored,
      peakSpace: backtrackingResult.peakSpace,
      time: backtrackingResult.executionTimeMs
    },
    bfs: {
      path: bfsResult.path,
      explorationOrder: bfsResult.explorationOrder,
      moves: bfsResult.pathLength,
      cellsExplored: bfsResult.cellsExplored,
      peakSpace: bfsResult.peakSpace,
      time: bfsResult.executionTimeMs
    },
    dijkstra: {
      path: dijkstraResult.path,
      explorationOrder: dijkstraResult.explorationOrder,
      moves: dijkstraResult.pathLength,
      cellsExplored: dijkstraResult.cellsExplored,
      peakSpace: dijkstraResult.peakSpace,
      time: dijkstraResult.executionTimeMs
    },
    astar: {
      path: astarResult.path,
      explorationOrder: astarResult.explorationOrder,
      moves: astarResult.pathLength,
      cellsExplored: astarResult.cellsExplored,
      peakSpace: astarResult.peakSpace,
      time: astarResult.executionTimeMs
    },
    greedy: {
      path: greedyResult.path,
      explorationOrder: greedyResult.explorationOrder,
      moves: greedyResult.pathLength,
      cellsExplored: greedyResult.cellsExplored,
      peakSpace: greedyResult.peakSpace,
      time: greedyResult.executionTimeMs
    }
  }), [playerPath, playerMoves, backtrackingResult, dijkstraResult, bfsResult, astarResult, greedyResult, attempt.playerTime]);

  // Collapse any expanded pseudocode when switching tabs, so it never shows
  // stale code for the tab that was previously selected.
  useEffect(() => {
    setShowPseudocode(false);
  }, [activeTab]);

  // Build the static floor/walls/glow layer once per maze/cellSize — the
  // per-frame animation work below only ever has to draw a `drawImage`
  // plus a handful of small rects/lines on top of it, even on Level 10.
  useEffect(() => {
    const w = maze.width * cellSize;
    const h = maze.height * cellSize;
    let off = staticCanvasRef.current;
    if (!off) {
      off = document.createElement('canvas');
      staticCanvasRef.current = off;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    off.width = Math.max(1, Math.floor(w * dpr));
    off.height = Math.max(1, Math.floor(h * dpr));
    const ctx = off.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStaticMaze(ctx, maze, cellSize);
    drawGlow(ctx, start, cellSize, 'rgba(75, 224, 138,');
    drawGlow(ctx, end, cellSize, 'rgba(255, 80, 96,');

    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = off.width;
      canvas.height = off.height;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
  }, [maze, start, end, cellSize]);

  // Animate the selected solution: sweep through the cells it explored,
  // then draw in the route it decided on — replayed every time the tab
  // (or the underlying maze) changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    const off = staticCanvasRef.current;
    if (!canvas || !off) return undefined;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = maze.width * cellSize;
    const h = maze.height * cellSize;

    const route = routes[activeTab];
    const explorationOrder = route.explorationOrder && route.explorationOrder.length ? route.explorationOrder : route.path;
    const path = route.path;
    const totalExplore = explorationOrder.length;
    const totalPath = path.length;

    // Duration scales gently with size so a 900-cell Level 10 sweep and a
    // 40-cell Level 1 sweep both feel intentional rather than instant or
    // sluggish.
    const exploreDuration = totalExplore <= 1 ? 0 : Math.min(2200, Math.max(450, totalExplore * 4.5));
    const pathDuration = totalPath <= 1 ? 0 : Math.min(900, Math.max(220, totalPath * 11));

    setPhase(exploreDuration > 0 ? 'exploring' : totalPath > 0 ? 'path' : 'done');

    let raf = null;
    const startTime = performance.now();

    const renderFrame = (exploredCount, pathCount) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(off, 0, 0, off.width, off.height, 0, 0, w, h);
      drawExploredCells(ctx, explorationOrder.slice(0, exploredCount), cellSize, ROUTE_COLORS[activeTab]);
      if (pathCount > 1) drawRoute(ctx, path.slice(0, pathCount), cellSize, ROUTE_COLORS[activeTab]);
    };

    const tick = (t) => {
      const elapsed = t - startTime;

      if (elapsed < exploreDuration) {
        const exploredCount = Math.ceil(totalExplore * (elapsed / exploreDuration));
        renderFrame(exploredCount, 0);
        raf = requestAnimationFrame(tick);
        return;
      }

      if (phase !== 'path') setPhase('path');
      const pElapsed = elapsed - exploreDuration;
      const pathCount = Math.ceil(totalPath * Math.min(1, pElapsed / (pathDuration || 1)));
      renderFrame(totalExplore, pathCount);

      if (pElapsed < pathDuration) {
        raf = requestAnimationFrame(tick);
      } else {
        setPhase('done');
      }
    };

    raf = requestAnimationFrame(tick);
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maze, cellSize, activeTab, routes]);

  const active = routes[activeTab];
  const diffFromPlayer = activeTab === 'player' ? 0 : active.moves - playerMoves;
  const info = getAlgorithmInfo(activeTab);
  const efficiency = active.moves >= 0 && active.cellsExplored > 0
    ? Math.round((active.path.length / active.cellsExplored) * 100)
    : null;

  return (
    <div className="screen comparison-screen">
      <div className="comparison-header">
        <div>
          <span className={`results-status ${status === 'quit' || status === 'captured' ? 'status-quit' : 'status-complete'}`}>
            {status === 'quit' ? 'ATTEMPT QUIT' : status === 'captured' ? 'GAME OVER' : `LEVEL ${attempt.level}`}
          </span>
          <h1 className="screen-title comparison-title">PATH COMPARISON</h1>
        </div>
        <div className="btn-row">
          {hasFinalSnapshot && (
            <>
              <button className={`btn ${view === 'all' ? 'btn-primary' : ''}`} onClick={() => setView('all')}>ALL ALGORITHMS (FROM START)</button>
              <button className={`btn ${view === 'current' ? 'btn-primary' : ''}`} onClick={() => setView('current')}>DIJKSTRA vs BACKTRACKING + ALL LAYERS ({fromStart ? 'FROM START' : 'FROM YOUR POSITION'})</button>
            </>
          )}
          <button className="btn" onClick={onBack}>BACK</button>
        </div>
      </div>

      {view === 'current' && hasFinalSnapshot && (
        <CurrentPositionComparison
          maze={maze} pos={snapPos} end={end}
          enemies={finalEnemies} ctx={finalCtx} hasEnemies={finalEnemies.length > 0}
        />
      )}

      <div className="comparison-body" style={view === 'current' && hasFinalSnapshot ? { display: 'none' } : undefined}>
        <div className="comparison-viewport" ref={viewportRef}>
          <canvas ref={canvasRef} className="comparison-canvas" />
          <span className={`comparison-phase-tag phase-${phase}`}>
            {phase === 'exploring' ? 'EXPLORING…' : phase === 'path' ? 'ROUTE DECIDED' : 'ROUTE DECIDED'}
          </span>
        </div>

        <div className="comparison-sidebar">
          <div className="comparison-tabs">
            {Object.keys(TAB_META).map((key) => (
              <button
                key={key}
                className={`comparison-tab tab-${key} ${activeTab === key ? 'is-active' : ''}`}
                onClick={() => setActiveTab(key)}
              >
                {TAB_META[key].title}
              </button>
            ))}
          </div>

          <p className="comparison-blurb">{TAB_META[activeTab].blurb}</p>

          <div className="comparison-stats">
            <div className="stat-row">
              <span>Path length</span>
              <strong>{active.moves >= 0 ? `${active.moves} moves` : 'no route found'}</strong>
            </div>
            <div className="stat-row">
              <span>Cells in route</span>
              <strong>{active.path.length}</strong>
            </div>
            <div className="stat-row">
              <span>Cells explored</span>
              <strong>{active.cellsExplored}</strong>
            </div>
            <div className="stat-row">
              <span>Search efficiency</span>
              <strong>{efficiency !== null ? `${efficiency}%` : '—'}</strong>
            </div>
            <div className="stat-row">
              <span>Peak space used</span>
              <strong>{active.peakSpace} cells</strong>
            </div>
            <div className="stat-row">
              <span>Difference from your route</span>
              <strong>{activeTab === 'player' ? '—' : `${signed(diffFromPlayer)} moves`}</strong>
            </div>
          </div>

          {efficiency !== null && (
            <p className="comparison-note">
              Search efficiency = route length ÷ cells explored — how much of what it searched actually ended up on the route.
            </p>
          )}

          {info && info.timeComplexity !== '—' && (
            <div className="complexity-panel">
              <div className="complexity-header">
                <span className={`complexity-category cat-${info.category}`}>{info.category}</span>
                {info.optimal !== null && (
                  <span className={`complexity-flag ${info.optimal ? 'flag-yes' : 'flag-no'}`}>
                    {info.optimal ? 'Optimal' : 'Not guaranteed optimal'}
                  </span>
                )}
              </div>

              <div className="complexity-row">
                <span>Time</span>
                <code>{info.timeComplexity}</code>
              </div>
              <p className="complexity-explain">{info.timeNote}</p>

              <div className="complexity-row">
                <span>Space</span>
                <code>{info.spaceComplexity}</code>
              </div>
              <p className="complexity-explain">{info.spaceNote}</p>

              {info.pseudocode && (
                <>
                  <button className="pseudocode-toggle" onClick={() => setShowPseudocode((v) => !v)}>
                    {showPseudocode ? '▾ HIDE PSEUDOCODE' : '▸ SHOW PSEUDOCODE'}
                  </button>
                  {showPseudocode && (
                    <pre className="pseudocode-block">{info.pseudocode.join('\n')}</pre>
                  )}
                </>
              )}
            </div>
          )}

          {status === 'quit' && activeTab === 'player' && (
            <p className="comparison-note comparison-note-quit">
              You quit before reaching the goal — this shows your partial route, not a full solution.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function signed(n) {
  if (n > 0) return `+${n}`;
  if (n < 0) return `${n}`;
  return '0';
}
