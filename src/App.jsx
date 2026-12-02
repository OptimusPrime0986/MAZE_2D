import React, { useCallback, useState } from 'react';
import MainMenu from './components/MainMenu.jsx';
import LevelSelect from './components/LevelSelect.jsx';
import MazeGame from './components/MazeGame.jsx';
import ResultsScreen from './components/ResultsScreen.jsx';
import AlgorithmComparison from './components/AlgorithmComparison.jsx';
import BenchmarkScreen from './components/BenchmarkScreen.jsx';
import GameOverScreen from './components/GameOverScreen.jsx';
import { getDifficulty, saveDifficulty } from './enemies/difficulty.js';
import { getHighestUnlockedLevel } from './game/gameUtils.js';
import { TOTAL_LEVELS } from './levels/levels.js';
import './App.css';

// SCREEN values: 'menu' | 'howToPlay' | 'levelSelect' | 'game' | 'results' | 'gameover' | 'comparison' | 'benchmark'
export default function App() {
  const [screen, setScreen] = useState('menu');
  const [activeLevel, setActiveLevel] = useState(1);
  const [lastAttempt, setLastAttempt] = useState(null); // full attempt record
  const [cameFromResults, setCameFromResults] = useState(false);
  const [difficulty, setDifficulty] = useState(getDifficulty);
  const [botsEnabled, setBotsEnabled] = useState(true);

  const handleDifficulty = useCallback((key) => {
    setDifficulty(key);
    saveDifficulty(key);
  }, []);

  const goToMenu = useCallback(() => setScreen('menu'), []);
  const goToLevelSelect = useCallback(() => setScreen('levelSelect'), []);
  const goToHowToPlay = useCallback(() => setScreen('howToPlay'), []);
  const goToBenchmark = useCallback(() => setScreen('benchmark'), []);

  const handlePlay = useCallback(() => {
    setActiveLevel(getHighestUnlockedLevel());
    setScreen('game');
  }, []);

  const handleSelectLevel = useCallback((level) => {
    setActiveLevel(level);
    setScreen('game');
  }, []);

  const handleAttemptFinished = useCallback((attempt) => {
    setLastAttempt(attempt);
    // A capture is a Game Over; completed / quit keep the original results flow.
    setScreen(attempt.status === 'captured' ? 'gameover' : 'results');
  }, []);

  const handleReplay = useCallback(() => {
    // MazeGame re-generates a fresh maze for the same level on mount.
    setScreen('game');
  }, []);

  const handleNextLevel = useCallback(() => {
    setActiveLevel((lvl) => Math.min(TOTAL_LEVELS, lvl + 1));
    setScreen('game');
  }, []);

  const handleViewComparison = useCallback(() => {
    setCameFromResults(true);
    setScreen('comparison');
  }, []);

  const handleBackFromComparison = useCallback(() => {
    if (!cameFromResults) setScreen('levelSelect');
    else setScreen(lastAttempt?.status === 'captured' ? 'gameover' : 'results');
  }, [cameFromResults, lastAttempt]);

  return (
    <div className="app-root">
      {screen === 'menu' && (
        <MainMenu onPlay={handlePlay} onLevelSelect={goToLevelSelect} onHowToPlay={goToHowToPlay} onBenchmark={goToBenchmark} />
      )}

      {screen === 'benchmark' && <BenchmarkScreen onBack={goToMenu} />}

      {screen === 'howToPlay' && <HowToPlay onBack={goToMenu} />}

      {screen === 'levelSelect' && (
        <LevelSelect
          onSelectLevel={handleSelectLevel}
          onBack={goToMenu}
          difficulty={difficulty}
          onChangeDifficulty={handleDifficulty}
          botsEnabled={botsEnabled}
          onChangeBotsEnabled={setBotsEnabled}
        />
      )}

      {screen === 'game' && (
        <MazeGame
          key={`${activeLevel}-${screen}-${lastAttempt?.finishedAt ?? 'first'}`}
          level={activeLevel}
          difficulty={difficulty}
          botsEnabled={botsEnabled}
          onFinished={handleAttemptFinished}
          onQuitToMenu={goToLevelSelect}
        />
      )}

      {screen === 'gameover' && lastAttempt && (
        <GameOverScreen
          attempt={lastAttempt}
          onRetry={handleReplay}
          onLevelSelect={goToLevelSelect}
          onMenu={goToMenu}
          onViewComparison={handleViewComparison}
        />
      )}

      {screen === 'results' && lastAttempt && (
        <ResultsScreen
          attempt={lastAttempt}
          isLastLevel={activeLevel >= TOTAL_LEVELS}
          onNextLevel={handleNextLevel}
          onLevelSelect={goToLevelSelect}
          onViewComparison={handleViewComparison}
          onReplay={handleReplay}
        />
      )}

      {screen === 'comparison' && lastAttempt && (
        <AlgorithmComparison attempt={lastAttempt} onBack={handleBackFromComparison} />
      )}
    </div>
  );
}

function HowToPlay({ onBack }) {
  return (
    <div className="screen how-to-play">
      <div className="parchment-panel">
        <h1 className="screen-title">HOW TO PLAY</h1>
        <ul className="how-list">
          <li>Move with <strong>W A S D</strong> or the <strong>Arrow Keys</strong>.</li>
          <li>Find your own way through the maze to the <span className="tag tag-gold">gold circle</span>. No route is shown while you play.</li>
          <li><strong>Bots patrol a fixed route.</strong> Every route from the start to the goal crosses a bot patrol lane, so watch their movement and time your crossing. Each bot notices you inside its <strong>vision cone</strong> (the faint beam straight ahead, limited range) or if you are right next to it. Once it spots you it chases — break its line of sight and get away, and it gives up and walks back to its patrol. Touch a bot and it is GAME OVER.</li>
          <li>Choose WITH BOTS or WITHOUT BOTS on the level screen. When bots are enabled, every level has at least one bot patrolling open maze passages. Pick EASY / MEDIUM / HARD: harder bots see further, remember longer and move faster.</li>
          <li>After every attempt, open the path comparison to see every route and search layer: shortest path, enemy-aware path, danger cells, bot patrol routes and how Dijkstra and Backtracking explored the maze.</li>
          <li>Every attempt is timed and every move is counted.</li>
          <li>Finish or press <strong>QUIT</strong> — either way, your exact maze is solved by five real algorithms: <strong>Backtracking</strong>, <strong>BFS</strong>, <strong>Dijkstra</strong>, <strong>A*</strong> and <strong>Greedy Best-First</strong>.</li>
          <li>Compare your route against all five on the results screen, with an animated replay of what each one explored.</li>
          <li>Clear a level to unlock the next. Progress is saved automatically.</li>
          <li>Curious how the algorithms scale? Check <strong>ALGORITHM LAB</strong> on the main menu for benchmarks across all 10 level sizes.</li>
        </ul>
        <button className="btn btn-primary" onClick={onBack}>BACK</button>
      </div>
    </div>
  );
}
