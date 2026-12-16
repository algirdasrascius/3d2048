# Cube 2048

2048 on a 3×3×3 cube, in the browser. TypeScript + three.js + Vite.

**Play:** https://algirdasrascius.github.io/3d2048/ (deployed to GitHub Pages
by `.github/workflows/deploy.yml` on every push to `main`).

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # game logic tests (node:test)
npm run build    # static site in dist/
```

## How to play

- Every move slides **all** cubes as far as they go in one of 6 directions;
  two equal cubes that collide merge into one with double the value
  (each cube merges at most once per move).
- After every move that changes the board, a new cube appears in a random
  empty cell: a 2 (80%) or a 4 (20%).
- The game ends when no move can change the board.

Click one of the 6 arrows in the Move panel (they turn with the view), or use
the keyboard. Each key is tied to a fixed direction, named as seen from the
starting view, and keeps it when you rotate the board; the arrow labels show
which key is which:

| Key | Move |
| --- | --- |
| ← → / A D | left / right (−x / +x) |
| ↑ ↓ / Q E | up / down (+y / −y) |
| W / S | away / toward (−z / +z) |
| R / N | reset view / new game |

Drag to rotate, scroll to zoom, and use **Spread** to pull the cubes apart
so you can see the center one. The **Layers** panel shows the board as
three flat 3×3 slices.

## Simulations: the game is pointless

`scripts/simulate.ts` plays games automatically with the game's own rules
(`src/game.ts`) and counts how often 2048 is reached. A game ends as soon as
2048 is made (a win) or when no move is left (a loss). If a move would not
change the board, the strategy simply tries its next direction.

```bash
npm run simulate -- <games> <random|cycle> [seed]
```

Two strategies were tested:

- **random** – each turn, one of the 6 directions at random.
- **cycle** – the same 6 moves over and over, without looking at the board:
  up, left, away, down, right, toward.

| Strategy | Games | Wins (reached 2048) |
| --- | --- | --- |
| random | 100 | 0% |
| random | 10,000 | 0.9% |
| cycle | 100 | 95% |
| cycle | 10,000 | 95.6% |

In the 100-game runs, random play mostly topped out at 512 (48 games) or
1024 (31 games). The cycle lost only 5 games, each with a 1024 on the board.

Random moves almost never win, but a blind, fixed cycle wins about
**19 games out of 20**. If pressing the same six keys in turn, without
looking at the board, wins 95% of the time, then the game is close to
pointless: there is no real decision to make. The likely reason is that in
the 3×3×3 cube every cube can be pushed along three axes, and cycling
through all six directions keeps bringing equal cubes together on every
axis, so merges almost never run out. Making it a
real game would need a change to the rules, such as a bigger goal or a
bigger cube.

## Code

- `src/game.ts` – pure game rules (no DOM), covered by `tests/game.test.ts`
- `src/board3d.ts` – three.js scene, animations, key-to-direction mapping
- `src/gizmo.ts` – clickable direction arrows that follow the camera
- `src/main.ts` – input, score, overlays, layer panel
- `scripts/simulate.ts` – automatic play for testing strategies (not part of the site)
