import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getMazeForLevel, LEVELS } from '../levels/levels.js';
import { solveBacktracking } from '../algorithms/backtracking.js';
import { solveBFS } from '../algorithms/bfs.js';
import { solveDijkstra } from '../algorithms/dijkstra.js';
import { solveAStar } from '../algorithms/astar.js';
import { solveGreedyBestFirst } from '../algorithms/greedyBestFirst.js';
import { ALGORITHM_INFO } from '../algorithms/complexityInfo.js';
import '../styles/BenchmarkScreen.css';

const SOLVERS = [
  { key: 'backtracking', label: 'Backtracking', color: '103, 214, 240', run: solveBacktracking },
  { key: 'bfs', label: 'BFS', color: '255, 196, 77', run: solveBFS },
  { key: 'dijkstra', label: 'Dijkstra', color: '176, 115, 255', run: solveDijkstra },
  { key: 'astar', label: 'A*', color: '255, 122, 184', run: solveAStar },
  { key: 'greedy', label: 'Greedy Best-First', color: '255, 138, 61', run: solveGreedyBestFirst }
];

/** Runs every solver against a fresh maze at each of the 10 level sizes.
 *  Pure computation, no rendering — kept separate so it's easy to reason
 *  about / re-run without touching any canvas code. */
function runBenchmark() {
  return LEVELS.map((cfg) => {
    const { maze, start, end } = getMazeForLevel(cfg.level, { forceNewSeed: true });
    const cells = cfg.size * cfg.size;
    const perAlgorithm = {};
    for (const solver of SOLVERS) {
      perAlgorithm[solver.key] = solver.run(maze, start, end);
    }
    return { level: cfg.level, size: cfg.size, cells, perAlgorithm };
  });
}

export default function BenchmarkScreen({ onBack }) {
  const [rows, setRows] = useState(null);
  const [running, setRunning] = useState(false);
  const [metric, setMetric] = useState('cellsExplored'); // 'cellsExplored' | 'executionTimeMs'

  const exploredCanvasRef = useRef(null);

  const handleRun = useCallback(() => {
    setRunning(true);
    // Defer one tick so the "RUNNING…" state actually paints before the
    // (very fast, but synchronous) benchmark blocks the main thread.
    setTimeout(() => {
      setRows(runBenchmark());
      setRunning(false);
    }, 30);
  }, []);

  useEffect(() => {
    handleRun();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!rows) return;
    drawLineChart(exploredCanvasRef.current, rows, metric);
  }, [rows, metric]);

  return (
    <div className="screen benchmark-screen">
      <div className="benchmark-header">
        <div>
          <span className="results-status status-complete">ALGORITHM LAB</span>
          <h1 className="screen-title benchmark-title">EMPIRICAL ANALYSIS</h1>
          <p className="benchmark-subtitle">
            Every solver run fresh on a new maze at each of the 10 level sizes — the measured curve
            below, next to the theoretical complexity class each algorithm is supposed to follow.
          </p>
        </div>
        <div className="benchmark-header-actions">
          <button className="btn" onClick={handleRun} disabled={running}>
            {running ? 'RUNNING…' : 'RE-RUN BENCHMARK'}
          </button>
          <button className="btn" onClick={onBack}>BACK</button>
        </div>
      </div>

      {!rows && (
        <div className="benchmark-loading">Generating mazes and running five solvers per level…</div>
      )}

      {rows && (
        <div className="benchmark-body">
          <div className="benchmark-chart-panel">
            <div className="chart-toggle">
              <button
                className={`chart-toggle-btn ${metric === 'cellsExplored' ? 'is-active' : ''}`}
                onClick={() => setMetric('cellsExplored')}
              >
                CELLS EXPLORED vs. MAZE SIZE
              </button>
              <button
                className={`chart-toggle-btn ${metric === 'executionTimeMs' ? 'is-active' : ''}`}
                onClick={() => setMetric('executionTimeMs')}
              >
                EXECUTION TIME vs. MAZE SIZE
              </button>
            </div>
            <canvas ref={exploredCanvasRef} className="benchmark-canvas" width={760} height={360} />
            <div className="chart-legend">
              {SOLVERS.map((s) => (
                <span key={s.key} className="legend-item">
                  <span className="legend-dot" style={{ background: `rgb(${s.color})` }} />
                  {s.label}
                </span>
              ))}
            </div>
          </div>

          <div className="benchmark-table-wrap">
            <table className="benchmark-table">
              <thead>
                <tr>
                  <th>Algorithm</th>
                  <th>Time</th>
                  <th>Space</th>
                  <th>Optimal?</th>
                  <th>Avg cells explored</th>
                  <th>Avg time (ms)</th>
                  <th>Avg peak space</th>
                </tr>
              </thead>
              <tbody>
                {SOLVERS.map((s) => {
                  const stats = averageStats(rows, s.key);
                  const info = ALGORITHM_INFO[s.key];
                  return (
                    <tr key={s.key}>
                      <td>
                        <span className="legend-dot" style={{ background: `rgb(${s.color})` }} />
                        {s.label}
                      </td>
                      <td><code>{info.timeComplexity}</code></td>
                      <td><code>{info.spaceComplexity}</code></td>
                      <td className={info.optimal ? 'flag-yes' : 'flag-no'}>
                        {info.optimal ? 'Yes' : 'Not guaranteed'}
                      </td>
                      <td>{stats.avgExplored.toFixed(1)}</td>
                      <td>{stats.avgTime.toFixed(2)}</td>
                      <td>{stats.avgPeak.toFixed(1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="benchmark-note">
              Averaged across a fresh procedural maze at all 10 level sizes (11×11 through 31×31).
              Re-running generates new mazes, so exact numbers will vary slightly attempt to attempt —
              the relative ordering between algorithms should not.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function averageStats(rows, key) {
  const n = rows.length;
  let explored = 0, time = 0, peak = 0;
  for (const row of rows) {
    const r = row.perAlgorithm[key];
    explored += r.cellsExplored;
    time += r.executionTimeMs;
    peak += r.peakSpace;
  }
  return { avgExplored: explored / n, avgTime: time / n, avgPeak: peak / n };
}

/** Small dependency-free line chart: x = maze size (cells), y = the chosen
 *  metric, one line per solver. Deliberately simple — this is meant to
 *  make the growth trend legible, not to be a full charting library. */
const CHART_W = 760;
const CHART_H = 360;

function drawLineChart(canvas, rows, metricKey) {
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = CHART_W;
  const cssH = CHART_H;
  canvas.width = cssW * dpr;
  canvas.height = cssH * dpr;
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  const padding = { top: 16, right: 16, bottom: 34, left: 54 };
  const plotW = cssW - padding.left - padding.right;
  const plotH = cssH - padding.top - padding.bottom;

  const xs = rows.map((r) => r.cells);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);

  let yMax = 0;
  for (const row of rows) {
    for (const s of SOLVERS) {
      yMax = Math.max(yMax, row.perAlgorithm[s.key][metricKey]);
    }
  }
  yMax = yMax <= 0 ? 1 : yMax * 1.12;

  const xToPx = (x) => padding.left + ((x - xMin) / (xMax - xMin || 1)) * plotW;
  const yToPx = (y) => padding.top + plotH - (y / yMax) * plotH;

  // Axes
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padding.left, padding.top);
  ctx.lineTo(padding.left, padding.top + plotH);
  ctx.lineTo(padding.left + plotW, padding.top + plotH);
  ctx.stroke();

  // Y gridlines + labels
  ctx.fillStyle = 'rgba(233, 226, 207, 0.55)';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const ySteps = 4;
  for (let i = 0; i <= ySteps; i++) {
    const val = (yMax / ySteps) * i;
    const py = yToPx(val);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.moveTo(padding.left, py);
    ctx.lineTo(padding.left + plotW, py);
    ctx.stroke();
    ctx.fillText(formatMetric(val, metricKey), padding.left - 8, py);
  }

  // X labels (maze cell counts)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  rows.forEach((row) => {
    const px = xToPx(row.cells);
    ctx.fillText(`${row.size}×${row.size}`, px, padding.top + plotH + 8);
  });

  // One line per solver
  for (const s of SOLVERS) {
    ctx.strokeStyle = `rgb(${s.color})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    rows.forEach((row, i) => {
      const px = xToPx(row.cells);
      const py = yToPx(row.perAlgorithm[s.key][metricKey]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    ctx.fillStyle = `rgb(${s.color})`;
    rows.forEach((row) => {
      const px = xToPx(row.cells);
      const py = yToPx(row.perAlgorithm[s.key][metricKey]);
      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

function formatMetric(val, metricKey) {
  if (metricKey === 'executionTimeMs') return val < 1 ? val.toFixed(2) : val.toFixed(1);
  return Math.round(val).toString();
}
