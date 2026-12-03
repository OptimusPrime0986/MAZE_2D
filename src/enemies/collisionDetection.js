/**
 * Pure collision test for one logical step. Enemies and the player never
 * move "at the same time" inside the engine — events are processed one at
 * a time — but this function also covers the simultaneous case so that
 * tests (and the predictor) can reason about it:
 *   - player-into-enemy: player steps onto a cell an enemy occupies
 *   - enemy-into-player: an enemy steps onto the player's cell
 *   - swap: player and enemy exchange cells (cross paths)
 * Positions are {x, y}; enemies carry id.
 */
export function detectCollision({ playerFrom, playerTo, enemiesFrom, enemiesTo }) {
  const same = (a, b) => a.x === b.x && a.y === b.y;
  for (let i = 0; i < enemiesTo.length; i++) {
    const eTo = enemiesTo[i];
    const eFrom = enemiesFrom ? enemiesFrom[i] : eTo;
    const playerMoved = !same(playerFrom, playerTo);
    const enemyMoved = !same(eFrom, eTo);
    if (playerMoved && enemyMoved && same(playerFrom, eTo) && same(playerTo, eFrom)) {
      return { kind: 'swap', enemyId: eTo.id, cell: { ...playerTo } };
    }
    if (same(playerTo, eTo)) {
      const kind = !enemyMoved ? 'player-into-enemy' : !playerMoved ? 'enemy-into-player' : 'enemy-into-player';
      return { kind, enemyId: eTo.id, cell: { ...playerTo } };
    }
    if (eTo.traversed && eTo.traversed.some((cell) => same(playerTo, cell))) {
      return { kind: 'enemy-into-player', enemyId: eTo.id, cell: { ...playerTo } };
    }
    // player steps into the cell an enemy is leaving this same step
    if (playerMoved && same(playerTo, eFrom)) {
      return { kind: 'player-into-enemy', enemyId: eTo.id, cell: { ...playerTo } };
    }
  }
  return null;
}
