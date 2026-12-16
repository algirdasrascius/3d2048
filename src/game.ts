// Pure game logic for 2048 on a 3x3x3 cube. No DOM / rendering here.

export const SIZE = 3;
export const WIN_VALUE = 2048;

/** Cell coordinate: [x, y, z], each in 0..SIZE-1. */
export type Vec3 = [number, number, number];
export type Axis = 0 | 1 | 2;

export interface Tile {
  id: number;
  value: number;
  pos: Vec3;
}

/** Move all tiles along `axis` towards the `sign` end (+1 => index SIZE-1, -1 => index 0). */
export interface Direction {
  axis: Axis;
  sign: 1 | -1;
}

export interface Slide {
  id: number;
  from: Vec3;
  to: Vec3;
}

export interface Merge {
  /** Tile that stays and receives the doubled value. */
  survivorId: number;
  /** Tile that slides into the survivor and disappears. */
  consumedId: number;
  value: number;
  pos: Vec3;
}

export interface MoveResult {
  moved: boolean;
  scoreGained: number;
  slides: Slide[];
  merges: Merge[];
  spawned: Tile | null;
}

export type Rng = () => number;

export const ALL_DIRECTIONS: readonly Direction[] = [
  { axis: 0, sign: 1 },
  { axis: 0, sign: -1 },
  { axis: 1, sign: 1 },
  { axis: 1, sign: -1 },
  { axis: 2, sign: 1 },
  { axis: 2, sign: -1 },
];

function samePos(a: Vec3, b: Vec3): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function cellIndex(p: Vec3): number {
  return p[0] * SIZE * SIZE + p[1] * SIZE + p[2];
}

export class Game {
  tiles = new Map<number, Tile>();
  score = 0;
  over = false;
  /** True once a WIN_VALUE tile has been made. */
  won = false;
  private nextId = 1;
  private rng: Rng;

  constructor(rng: Rng = Math.random) {
    this.rng = rng;
    this.reset();
  }

  reset(): void {
    this.tiles.clear();
    this.score = 0;
    this.over = false;
    this.won = false;
    this.spawn();
    this.spawn();
  }

  /** Replace the board with a given layout (used by tests and debugging). */
  load(layout: { value: number; pos: Vec3 }[], score = 0): void {
    this.tiles.clear();
    for (const t of layout) this.addTile(t.value, [...t.pos] as Vec3);
    this.score = score;
    this.won = layout.some((t) => t.value >= WIN_VALUE);
    this.over = !this.canMove();
  }

  tileAt(p: Vec3): Tile | undefined {
    for (const t of this.tiles.values()) if (samePos(t.pos, p)) return t;
    return undefined;
  }

  maxValue(): number {
    let m = 0;
    for (const t of this.tiles.values()) m = Math.max(m, t.value);
    return m;
  }

  private grid(): (Tile | undefined)[] {
    const g: (Tile | undefined)[] = new Array(SIZE ** 3).fill(undefined);
    for (const t of this.tiles.values()) g[cellIndex(t.pos)] = t;
    return g;
  }

  emptyCells(): Vec3[] {
    const g = this.grid();
    const out: Vec3[] = [];
    for (let x = 0; x < SIZE; x++)
      for (let y = 0; y < SIZE; y++)
        for (let z = 0; z < SIZE; z++) if (!g[cellIndex([x, y, z])]) out.push([x, y, z]);
    return out;
  }

  private addTile(value: number, pos: Vec3): Tile {
    const tile: Tile = { id: this.nextId++, value, pos };
    this.tiles.set(tile.id, tile);
    return tile;
  }

  /** Put a 2 (80%) or 4 (20%) into a random empty cell. */
  spawn(): Tile | null {
    const empty = this.emptyCells();
    if (empty.length === 0) return null;
    const pos = empty[Math.floor(this.rng() * empty.length)];
    const value = this.rng() < 0.8 ? 2 : 4;
    return this.addTile(value, pos);
  }

  /** Slide/merge everything in `dir`. Spawns a new tile if anything changed. */
  move(dir: Direction): MoveResult {
    const result: MoveResult = { moved: false, scoreGained: 0, slides: [], merges: [], spawned: null };
    if (this.over) return result;

    const g = this.grid();
    const { axis, sign } = dir;
    const [u, v] = ([0, 1, 2] as Axis[]).filter((a) => a !== axis);
    // Walk each line starting from the end the tiles move towards.
    const indices = [...Array(SIZE).keys()];
    const order = sign > 0 ? indices.reverse() : indices;

    const posAt = (k: number, i: number, j: number): Vec3 => {
      const p: Vec3 = [0, 0, 0];
      p[axis] = k;
      p[u] = i;
      p[v] = j;
      return p;
    };

    for (let i = 0; i < SIZE; i++) {
      for (let j = 0; j < SIZE; j++) {
        let target = 0; // index into `order` of next free slot
        let last: Tile | null = null; // last placed tile that can still merge
        for (const k of order) {
          const tile = g[cellIndex(posAt(k, i, j))];
          if (!tile) continue;
          const from: Vec3 = [...tile.pos] as Vec3;
          if (last && last.value === tile.value) {
            // Merge `tile` into `last`.
            last.value *= 2;
            tile.pos = [...last.pos] as Vec3;
            result.merges.push({ survivorId: last.id, consumedId: tile.id, value: last.value, pos: [...last.pos] as Vec3 });
            result.slides.push({ id: tile.id, from, to: [...tile.pos] as Vec3 });
            result.scoreGained += last.value;
            result.moved = true;
            last = null; // a tile merges at most once per move
          } else {
            tile.pos = posAt(order[target++], i, j);
            result.slides.push({ id: tile.id, from, to: [...tile.pos] as Vec3 });
            if (!samePos(from, tile.pos)) result.moved = true;
            last = tile;
          }
        }
      }
    }

    for (const m of result.merges) this.tiles.delete(m.consumedId);

    if (result.moved) {
      this.score += result.scoreGained;
      if (!this.won && this.maxValue() >= WIN_VALUE) this.won = true;
      result.spawned = this.spawn();
      this.over = !this.canMove();
    }
    return result;
  }

  /** True if any move would change the board. */
  canMove(): boolean {
    const g = this.grid();
    if (g.some((t) => !t)) return true;
    for (let x = 0; x < SIZE; x++)
      for (let y = 0; y < SIZE; y++)
        for (let z = 0; z < SIZE; z++) {
          const val = g[cellIndex([x, y, z])]!.value;
          if (x + 1 < SIZE && g[cellIndex([x + 1, y, z])]!.value === val) return true;
          if (y + 1 < SIZE && g[cellIndex([x, y + 1, z])]!.value === val) return true;
          if (z + 1 < SIZE && g[cellIndex([x, y, z + 1])]!.value === val) return true;
        }
    return false;
  }
}
