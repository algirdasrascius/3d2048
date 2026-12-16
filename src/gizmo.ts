import * as THREE from 'three';
import { ALL_DIRECTIONS, type Direction } from './game.ts';
import { KEY_DIRECTIONS, type Board3D, type ScreenDir } from './board3d.ts';

/** Keyboard shortcut shown for each screen-relative direction. */
const KEY_LABEL: Record<ScreenDir, string> = {
  left: '← A',
  right: '→ D',
  up: '↑ Q',
  down: '↓ E',
  away: 'W',
  toward: 'S',
};

// Conventional axis colours: x red, y green, z blue.
const AXIS_COLORS = [0xf0605a, 0x5ccf72, 0x5b9cf5];

const SHAFT_LEN = 0.62;
const HEAD_LEN = 0.34;
const LABEL_DIST = 1.32;

interface Arrow {
  dir: Direction;
  group: THREE.Group;
  material: THREE.MeshStandardMaterial;
  label: HTMLButtonElement;
  tip: THREE.Vector3;
}

function screenDirOf(d: Direction): ScreenDir {
  return (Object.keys(KEY_DIRECTIONS) as ScreenDir[]).find(
    (s) => KEY_DIRECTIONS[s].axis === d.axis && KEY_DIRECTIONS[s].sign === d.sign,
  )!;
}

/**
 * Small 3D view with 6 clickable arrows (one per move direction). It mirrors
 * the main camera's orientation; each arrow is labelled with its (fixed)
 * keyboard shortcut.
 */
export class DirectionGizmo {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private arrows: Arrow[] = [];
  private hovered: Arrow | null = null;
  private raycaster = new THREE.Raycaster();
  private container: HTMLElement;
  private board: Board3D;
  private onMove: (dir: Direction) => void;

  constructor(container: HTMLElement, board: Board3D, onMove: (dir: Direction) => void) {
    this.container = container;
    this.board = board;
    this.onMove = onMove;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(this.renderer.domElement);

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.4));
    const light = new THREE.DirectionalLight(0xffffff, 1.6);
    this.camera.add(light);
    light.position.set(2, 3, 4);
    this.scene.add(this.camera);

    // Miniature of the board in the middle, for orientation.
    const mini = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.5, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x3a4460, roughness: 0.7 }),
    );
    mini.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(mini.geometry),
      new THREE.LineBasicMaterial({ color: 0x8aa0c0 }),
    ));
    this.scene.add(mini);

    for (const dir of ALL_DIRECTIONS) this.arrows.push(this.makeArrow(dir));

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointermove', (e) => this.setHovered(this.pick(e)));
    canvas.addEventListener('pointerleave', () => this.setHovered(null));
    canvas.addEventListener('click', (e) => {
      const a = this.pick(e);
      if (a) this.onMove(a.dir);
    });

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  private makeArrow(dir: Direction): Arrow {
    const vec = new THREE.Vector3().setComponent(dir.axis, dir.sign);
    const material = new THREE.MeshStandardMaterial({
      color: AXIS_COLORS[dir.axis],
      roughness: 0.45,
      emissive: AXIS_COLORS[dir.axis],
      emissiveIntensity: 0,
    });

    // Built along +Y, then rotated to point along `vec`.
    const group = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, SHAFT_LEN, 16), material);
    shaft.position.y = 0.25 + SHAFT_LEN / 2;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.17, HEAD_LEN, 20), material);
    head.position.y = 0.25 + SHAFT_LEN + HEAD_LEN / 2;
    // Invisible, fatter hit area so the arrows are easy to click.
    const hit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, SHAFT_LEN + HEAD_LEN, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hit.position.y = 0.25 + (SHAFT_LEN + HEAD_LEN) / 2;
    group.add(shaft, head, hit);
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec);
    this.scene.add(group);

    const label = document.createElement('button');
    label.className = 'gizmo-label';
    const s = screenDirOf(dir);
    label.textContent = KEY_LABEL[s];
    label.title = `Move (${KEY_LABEL[s].replace(' ', ' / ')})`;
    label.style.setProperty('--axis-color', `#${AXIS_COLORS[dir.axis].toString(16).padStart(6, '0')}`);
    label.addEventListener('click', () => this.onMove(dir));
    label.addEventListener('pointerenter', () => this.setHovered(arrow));
    label.addEventListener('pointerleave', () => this.setHovered(null));
    this.container.appendChild(label);

    const arrow: Arrow = { dir, group, material, label, tip: vec.clone().multiplyScalar(LABEL_DIST) };
    return arrow;
  }

  private pick(e: PointerEvent | MouseEvent): Arrow | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.arrows.map((a) => a.group), true);
    if (!hits.length) return null;
    return this.arrows.find((a) => a.group === hits[0].object.parent) ?? null;
  }

  private setHovered(a: Arrow | null): void {
    if (this.hovered === a) return;
    if (this.hovered) {
      this.hovered.material.emissiveIntensity = 0;
      this.hovered.label.classList.remove('hover');
    }
    this.hovered = a;
    if (a) {
      a.material.emissiveIntensity = 0.45;
      a.label.classList.add('hover');
    }
    this.renderer.domElement.style.cursor = a ? 'pointer' : '';
  }

  private tick(): void {
    // Look at the gizmo from the same angle as the main camera.
    const main = this.board.camera;
    this.camera.position.copy(main.position).normalize().multiplyScalar(5.1);
    this.camera.up.copy(main.up);
    this.camera.quaternion.copy(main.quaternion);
    this.camera.updateMatrixWorld();

    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);
    for (const a of this.arrows) {
      const p = a.tip.clone().project(this.camera);
      a.label.style.left = `${((p.x + 1) / 2) * w}px`;
      a.label.style.top = `${((1 - p.y) / 2) * h}px`;
      // Labels of arrows pointing away from the viewer go behind the others.
      const facing = -a.tip.clone().normalize().dot(camDir);
      a.label.style.zIndex = String(Math.round(10 + facing * 5));
      a.label.style.opacity = facing < -0.6 ? '0.65' : '1';
    }
    this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
