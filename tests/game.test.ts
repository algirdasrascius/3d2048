import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, type Vec3 } from '../src/game.ts';

/** Deterministic RNG cycling through given values. */
function seq(...vals: number[]) {
  let i = 0;
  return () => vals[i++ % vals.length];
}

function values(g: Game) {
  return [...g.tiles.values()]
    .map((t) => `${t.pos.join(',')}=${t.value}`)
    .sort();
}

test('starts with two tiles of value 2 or 4', () => {
  for (let n = 0; n < 50; n++) {
    const g = new Game();
    assert.equal(g.tiles.size, 2);
    for (const t of g.tiles.values()) assert.ok(t.value === 2 || t.value === 4);
  }
});

test('spawn probability is ~80% for 2', () => {
  const g = new Game();
  let twos = 0;
  const N = 20000;
  for (let i = 0; i < N; i++) {
    g.load([]);
    if (g.spawn()!.value === 2) twos++;
  }
  assert.ok(Math.abs(twos / N - 0.8) < 0.02, `ratio ${twos / N}`);
});

test('slides along +x and merges equal tiles', () => {
  const g = new Game(seq(0, 0.5)); // spawn: first empty cell, value 2
  g.load([
    { value: 2, pos: [0, 0, 0] },
    { value: 2, pos: [1, 0, 0] },
  ]);
  const r = g.move({ axis: 0, sign: 1 });
  assert.equal(r.moved, true);
  assert.equal(r.scoreGained, 4);
  assert.equal(g.score, 4);
  assert.equal(r.merges.length, 1);
  assert.equal(g.tileAt([2, 0, 0])?.value, 4);
  assert.equal(g.tiles.size, 2); // merged tile + spawned one
});

test('each tile merges only once per move: 2 2 2 -> _ 2 4', () => {
  const g = new Game(seq(0.99, 0.5));
  g.load([
    { value: 2, pos: [0, 1, 1] },
    { value: 2, pos: [0, 1, 2] },
    { value: 2, pos: [0, 1, 0] },
  ]);
  g.move({ axis: 2, sign: 1 });
  assert.equal(g.tileAt([0, 1, 2])?.value, 4);
  assert.equal(g.tileAt([0, 1, 1])?.value, 2);
});

test('4 4 8 moving -y: 8 at 0 and 8 at 1, no chain merge', () => {
  const g = new Game(seq(0.99, 0.5));
  g.load([
    { value: 4, pos: [2, 0, 2] },
    { value: 4, pos: [2, 1, 2] },
    { value: 8, pos: [2, 2, 2] },
  ]);
  g.move({ axis: 1, sign: -1 });
  assert.equal(g.tileAt([2, 0, 2])?.value, 8);
  assert.equal(g.tileAt([2, 1, 2])?.value, 8);
});

test('no-op move does not spawn', () => {
  const g = new Game();
  g.load([{ value: 2, pos: [0, 0, 0] }]);
  const r = g.move({ axis: 0, sign: -1 });
  assert.equal(r.moved, false);
  assert.equal(r.spawned, null);
  assert.equal(g.tiles.size, 1);
});

test('all six directions move a center tile to the face', () => {
  const dirs = [
    [{ axis: 0, sign: 1 }, [2, 1, 1]],
    [{ axis: 0, sign: -1 }, [0, 1, 1]],
    [{ axis: 1, sign: 1 }, [1, 2, 1]],
    [{ axis: 1, sign: -1 }, [1, 0, 1]],
    [{ axis: 2, sign: 1 }, [1, 1, 2]],
    [{ axis: 2, sign: -1 }, [1, 1, 0]],
  ] as const;
  for (const [dir, expected] of dirs) {
    const g = new Game();
    g.load([{ value: 16, pos: [1, 1, 1] }]);
    g.move(dir);
    assert.equal(g.tileAt(expected as unknown as Vec3)?.value, 16, JSON.stringify(dir));
  }
});

test('game over detection', () => {
  const g = new Game();
  const layout: { value: number; pos: Vec3 }[] = [];
  for (let x = 0; x < 3; x++)
    for (let y = 0; y < 3; y++)
      for (let z = 0; z < 3; z++) layout.push({ value: (x + y + z) % 2 ? 2 : 4, pos: [x, y, z] });
  g.load(layout);
  assert.equal(g.over, true);
  layout[0].value = layout[1].value; // create one adjacent pair
  g.load(layout);
  assert.equal(g.over, false);
});

test('slides report every tile', () => {
  const g = new Game(seq(0.99, 0.5));
  g.load([
    { value: 2, pos: [0, 0, 0] },
    { value: 4, pos: [1, 0, 0] },
  ]);
  const r = g.move({ axis: 0, sign: 1 });
  assert.deepEqual(values(g).filter((s) => s.startsWith('2,0,0') || s.startsWith('1,0,0')), ['1,0,0=2', '2,0,0=4']);
  assert.equal(r.slides.length, 2);
});
