# Cube 2048

2048 on a 3×3×3 cube, in the browser. TypeScript + three.js + Vite.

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

Controls follow the camera, so "right" is always right on your screen:

| Key | Move |
| --- | --- |
| ← → / A D | left / right |
| ↑ ↓ / Q E | up / down |
| W / S | away from you / toward you |
| R / N | reset view / new game |

Drag to rotate, scroll to zoom, and use **Spread** to pull the cubes apart
so you can see the center one. The **Layers** panel shows the board as
three flat 3×3 slices.

## Code

- `src/game.ts` – pure game rules (no DOM), covered by `tests/game.test.ts`
- `src/board3d.ts` – three.js scene, animations, camera-relative directions
- `src/main.ts` – input, score, overlays, layer panel
