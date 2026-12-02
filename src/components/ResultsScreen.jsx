import React from 'react';
import { formatTime } from '../game/gameUtils.js';
import '../styles/ResultsScreen.css';

/** "+7" / "-7" / "even" style diff label — deliberately neutral, never
 *  framed as better/worse (moves alone don't say which route was smarter). */
function diffLabel(a, b, nounForMore, nounForFewer) {
  const d = a - b;
  if (d === 0) return 'same number of moves';
  if (d > 0) return `${d} ${d === 1 ? 'move' : 'moves'} more than ${nounForMore}`;
  return `${-d} ${-d === 1 ? 'move' : 'moves'} fewer than ${nounForFewer}`;
}

export default function ResultsScreen({ attempt, isLastLevel, onNextLevel, onLevelSelect, onViewComparison, onReplay }) {
  const { level, label, playerMoves, playerTime, backtrackingResult, dijkstraResult, bfsResult, astarResult, greedyResult, status } = attempt;
  const quit = status === 'quit';

  const btMoves = backtrackingResult.pathLength;
  const djMoves = dijkstraResult.pathLength;

  // Every solver run this attempt, sorted shortest-first, for the full
  // leaderboard below — additive to the three headline cards above, which
  // stay exactly as they were.
  const leaderboard = [
    { key: 'bfs', label: 'BFS', result: bfsResult },
    { key: 'backtracking', label: 'Backtracking', result: backtrackingResult },
    { key: 'dijkstra', label: 'Dijkstra', result: dijkstraResult },
    { key: 'astar', label: 'A*', result: astarResult },
    { key: 'greedy', label: 'Greedy Best-First', result: greedyResult }
  ].sort((a, b) => a.result.pathLength - b.result.pathLength);

  return (
    <div className="screen results-screen">
      <div className="parchment-panel results-panel">
        <div className="results-heading">
          <span className={`results-status ${quit ? 'status-quit' : 'status-complete'}`}>
            {quit ? 'ATTEMPT QUIT' : `LEVEL ${level} COMPLETE`}
          </span>
          <h1 className="screen-title results-title">{label}</h1>
        </div>

        <div className="results-cards">
          <div className="result-card result-card-player">
            <span className="result-card-tag">YOUR SOLUTION</span>
            <span className="result-card-value">{playerMoves}</span>
            <span className="result-card-unit">moves</span>
            <span className="result-card-sub">time: {formatTime(playerTime)}</span>
          </div>

          <div className="result-card result-card-backtracking">
            <span className="result-card-tag">BACKTRACKING</span>
            <span className="result-card-value">{btMoves >= 0 ? btMoves : '—'}</span>
            <span className="result-card-unit">moves</span>
            <span className="result-card-sub">{diffLabel(btMoves, playerMoves, 'you', 'you')}</span>
          </div>

          <div className="result-card result-card-dijkstra">
            <span className="result-card-tag">DIJKSTRA</span>
            <span className="result-card-value">{djMoves >= 0 ? djMoves : '—'}</span>
            <span className="result-card-unit">moves</span>
            <span className="result-card-sub">{diffLabel(djMoves, playerMoves, 'you', 'you')}</span>
          </div>
        </div>

        <div className="results-diffs">
          {attempt.enemyInfo && (
            <div className="diff-row">
              <span>{attempt.enemyInfo.botsEnabled === false ? 'Bot mode' : `Enemies evaded (${attempt.enemyInfo.difficulty})`}</span>
              {attempt.enemyInfo.botsEnabled === false
                ? <strong>OFF · {attempt.directionChanges} turns</strong>
                : <strong>{attempt.enemyInfo.count} · {attempt.directionChanges} turns</strong>}
            </div>
          )}
          <div className="diff-row">
            <span>Player vs Backtracking</span>
            <strong>{signed(playerMoves - btMoves)}</strong>
          </div>
          <div className="diff-row">
            <span>Player vs Dijkstra</span>
            <strong>{signed(playerMoves - djMoves)}</strong>
          </div>
          <div className="diff-row">
            <span>Backtracking vs Dijkstra</span>
            <strong>{signed(btMoves - djMoves)}</strong>
          </div>
        </div>

        <div className="leaderboard">
          <span className="leaderboard-title">ALL FIVE ALGORITHMS, SAME MAZE</span>
          <table className="leaderboard-table">
            <thead>
              <tr>
                <th>Algorithm</th>
                <th>Moves</th>
                <th>vs you</th>
                <th>Explored</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.map(({ key, label: algoLabel, result }) => (
                <tr key={key} className={`row-${key}`}>
                  <td>{algoLabel}</td>
                  <td>{result.pathLength >= 0 ? result.pathLength : '—'}</td>
                  <td>{signed(result.pathLength - playerMoves)}</td>
                  <td>{result.cellsExplored}</td>
                  <td>{result.executionTimeMs < 1 ? '<1ms' : `${result.executionTimeMs.toFixed(1)}ms`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="leaderboard-note">
            BFS and Dijkstra return the same move count here — with every move costing exactly 1,
            Dijkstra provably reduces to BFS. A* matches them too (it's also optimal) but usually
            explores fewer cells to get there. Greedy Best-First is the outlier: fastest to explore,
            but not guaranteed to find the shortest route — compare its Moves to BFS/Dijkstra/A*
            above to see whether it found the optimal route this time.
          </p>
        </div>

        <p className="results-note">
          Dijkstra always finds the shortest route because it searches for one. Backtracking finds
          <em> a</em> route by committing and reversing out of dead ends, so it can easily be longer
          — neither is "better" than your route, they simply solve the maze a different way.
        </p>

        <div className="results-actions">
          {!quit && !isLastLevel && (
            <button className="btn btn-primary" onClick={onNextLevel}>NEXT LEVEL</button>
          )}
          <button className="btn" onClick={onViewComparison}>VIEW PATH COMPARISON</button>
          <button className="btn" onClick={onReplay}>REPLAY</button>
          <button className="btn" onClick={onLevelSelect}>LEVEL SELECT</button>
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
