// Internal tool, not part of the game build.
// Plays games automatically using the real game rules (src/game.ts)
// and reports how often a 2048 cube is reached. A game ends as soon as
// 2048 is made (a win) or when no move is left (a loss).
//
// Usage: node scripts/simulate.ts [games=100] [random|cycle] [seed]
//   random – each turn picks one of the 6 directions at random
//   cycle  – always repeats: up, left, away, down, right, toward

import { ALL_DIRECTIONS, Game, WIN_VALUE, type Direction, type Rng } from '../src/game.ts';

// Same directions as the game's keys (as seen from the starting view).
const UP: Direction = { axis: 1, sign: 1 };
const DOWN: Direction = { axis: 1, sign: -1 };
const LEFT: Direction = { axis: 0, sign: -1 };
const RIGHT: Direction = { axis: 0, sign: 1 };
const AWAY: Direction = { axis: 2, sign: -1 };
const TOWARD: Direction = { axis: 2, sign: 1 };
const CYCLE: Direction[] = [UP, LEFT, AWAY, DOWN, RIGHT, TOWARD];

/** Picks the next direction to try; called again if that try changed nothing. */
type Strategy = () => Direction;

const STRATEGIES: Record<string, (rng: Rng) => Strategy> = {
  random: (rng) => () => ALL_DIRECTIONS[Math.floor(rng() * ALL_DIRECTIONS.length)],
  // The cycle keeps going whether or not a move changed the board.
  cycle: () => {
    let i = 0;
    return () => CYCLE[i++ % CYCLE.length];
  },
};

/** Small seeded PRNG (mulberry32), so runs can be repeated. */
function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface GameStats {
  won: boolean;
  maxValue: number;
  score: number;
  moves: number;
}

/**
 * Play one game until 2048 is reached or no move is left. A direction that would not change the board is
 * skipped and the strategy is asked for the next one, so every counted
 * move is a real move.
 */
function playOne(rng: Rng, makeStrategy: (rng: Rng) => Strategy): GameStats {
  const game = new Game(rng);
  const next = makeStrategy(rng);
  let moves = 0;
  while (!game.over && !game.won) {
    if (game.move(next()).moved) moves++;
  }
  return { won: game.won, maxValue: game.maxValue(), score: game.score, moves };
}

const games = Number(process.argv[2] ?? 100);
const strategyName = process.argv[3] ?? 'random';
const seed = process.argv[4] !== undefined ? Number(process.argv[4]) : Date.now();
const makeStrategy = STRATEGIES[strategyName];
if (!makeStrategy) {
  console.error(`Unknown strategy "${strategyName}". Use: ${Object.keys(STRATEGIES).join(', ')}`);
  process.exit(1);
}
const rng = mulberry32(seed);

const results: GameStats[] = [];
for (let i = 0; i < games; i++) results.push(playOne(rng, makeStrategy));

const wins = results.filter((r) => r.won).length;
const maxCounts = new Map<number, number>();
for (const r of results) maxCounts.set(r.maxValue, (maxCounts.get(r.maxValue) ?? 0) + 1);
const avg = (f: (r: GameStats) => number) => results.reduce((s, r) => s + f(r), 0) / results.length;

console.log(`Strategy: ${strategyName}, games: ${games} (seed ${seed})`);
console.log(`Wins (reached ${WIN_VALUE}): ${wins} = ${((wins / games) * 100).toFixed(1)}%`);
console.log(`Average score: ${avg((r) => r.score).toFixed(0)}, average moves: ${avg((r) => r.moves).toFixed(0)}`);
console.log('Biggest cube per game:');
for (const [value, count] of [...maxCounts].sort((a, b) => a[0] - b[0]))
  console.log(`  ${String(value).padStart(5)}: ${String(count).padStart(4)} games (${((count / games) * 100).toFixed(1)}%)`);
