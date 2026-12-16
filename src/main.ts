import './style.css';
import { Game, SIZE, WIN_VALUE } from './game.ts';
import { Board3D, type ScreenDir } from './board3d.ts';
import { tileColors } from './colors.ts';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const game = new Game();
const board = new Board3D($('#scene'));
board.sync(game);

const BEST_KEY = 'cube2048.best';
let best = Number(localStorage.getItem(BEST_KEY) ?? 0);
let winShown = false;

const scoreEl = $('#score');
const bestEl = $('#best');
const overlay = $('#overlay');
const overlayTitle = $('#overlay-title');
const overlayText = $('#overlay-text');
const overlayBtn = $<HTMLButtonElement>('#overlay-btn');
const layersEl = $('#layers');

function renderLayers(): void {
  // One 3x3 grid per horizontal layer (y), top layer first.
  // Columns are x (left→right), rows are z (back→front).
  layersEl.innerHTML = '';
  const names = ['Bottom', 'Middle', 'Top'];
  for (let y = SIZE - 1; y >= 0; y--) {
    const wrap = document.createElement('div');
    wrap.className = 'layer';
    const label = document.createElement('div');
    label.className = 'layer-label';
    label.textContent = names[y] ?? `Layer ${y}`;
    const grid = document.createElement('div');
    grid.className = 'layer-grid';
    for (let z = 0; z < SIZE; z++)
      for (let x = 0; x < SIZE; x++) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        const t = game.tileAt([x, y, z]);
        if (t) {
          const { bg, fg } = tileColors(t.value);
          cell.style.background = bg;
          cell.style.color = fg;
          cell.textContent = String(t.value);
          if (t.value >= 1000) cell.classList.add('small');
        }
        grid.appendChild(cell);
      }
    wrap.append(label, grid);
    layersEl.appendChild(wrap);
  }
}

function updateHud(): void {
  if (game.score > best) {
    best = game.score;
    localStorage.setItem(BEST_KEY, String(best));
  }
  scoreEl.textContent = String(game.score);
  bestEl.textContent = String(best);
  renderLayers();
}

function showOverlay(title: string, text: string, button: string, onClick: () => void): void {
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  overlayBtn.textContent = button;
  overlayBtn.onclick = () => {
    overlay.hidden = true;
    onClick();
  };
  overlay.hidden = false;
  overlayBtn.focus();
}

function newGame(): void {
  overlay.hidden = true;
  winShown = false;
  game.reset();
  board.sync(game);
  updateHud();
}

function move(screen: ScreenDir): void {
  if (!overlay.hidden) return;
  const result = game.move(board.directionFor(screen));
  if (!result.moved) return;
  board.applyMove(result, game);
  updateHud();
  if (game.won && !winShown) {
    winShown = true;
    setTimeout(() => showOverlay('You made 2048!', `Score: ${game.score}. Keep going for a bigger cube?`, 'Keep going', () => {}), 350);
  } else if (game.over) {
    setTimeout(() => showOverlay('No more moves', `Final score: ${game.score} · biggest cube: ${game.maxValue()}`, 'Play again', newGame), 350);
  }
}

const KEYS: Record<string, ScreenDir> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  KeyA: 'left',
  KeyD: 'right',
  KeyW: 'away',
  KeyS: 'toward',
  KeyQ: 'up',
  KeyE: 'down',
};

window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const dir = KEYS[e.code];
  if (dir) {
    e.preventDefault();
    move(dir);
  } else if (e.code === 'KeyN') {
    newGame();
  } else if (e.code === 'KeyR') {
    board.resetCamera();
  }
});

document.querySelectorAll<HTMLButtonElement>('[data-dir]').forEach((btn) =>
  btn.addEventListener('click', () => move(btn.dataset.dir as ScreenDir)),
);
$('#new-game').addEventListener('click', newGame);
$('#reset-view').addEventListener('click', () => board.resetCamera());
$<HTMLInputElement>('#spacing').addEventListener('input', (e) =>
  board.setSpacing(Number((e.target as HTMLInputElement).value)),
);

$('#goal').textContent = String(WIN_VALUE);
updateHud();

// Debug handle for the dev server only (e.g. `cube.game.load([...]); cube.board.sync(cube.game)`).
if (import.meta.env.DEV) Object.assign(window, { cube: { game, board, updateHud } });
