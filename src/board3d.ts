import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SIZE, type Axis, type Direction, type Game, type MoveResult, type Vec3 } from './game.ts';
import { tileColors } from './colors.ts';

export type ScreenDir = 'left' | 'right' | 'up' | 'down' | 'away' | 'toward';

const SLIDE_MS = 130;
const POP_MS = 160;
const TILE_SIZE = 0.82;

interface TileView {
  mesh: THREE.Mesh;
  cell: Vec3;
  value: number;
  // slide animation
  from: THREE.Vector3;
  to: THREE.Vector3;
  slideStart: number;
  // scale animation ("pop" for merges, "grow" for spawns)
  scaleKind: 'none' | 'pop' | 'grow';
  scaleStart: number;
  // applied when the slide finishes
  pendingValue?: number;
  removeAfterSlide?: boolean;
}

export class Board3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private geometry = new RoundedBoxGeometry(TILE_SIZE, TILE_SIZE, TILE_SIZE, 4, 0.1);
  private materials = new Map<number, THREE.MeshStandardMaterial>();
  private views = new Map<number, TileView>();
  private frame = new THREE.Group();
  private spacing = 1.4;
  private container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 22;

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(5, 8, 6);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xffffff, 0.6);
    fill.position.set(-6, -3, -4);
    this.scene.add(fill);

    this.scene.add(this.frame);
    this.buildFrame();

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.resetCamera();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  // ---------- public API ----------

  /** Rebuild all tile meshes from the game state (no animation). */
  sync(game: Game): void {
    for (const v of this.views.values()) this.scene.remove(v.mesh);
    this.views.clear();
    for (const t of game.tiles.values()) this.addView(t.id, t.value, t.pos, 'grow');
  }

  /** Animate the result of a move. */
  applyMove(result: MoveResult, game: Game): void {
    this.finishAnimations();
    const now = performance.now();
    const consumed = new Set(result.merges.map((m) => m.consumedId));

    for (const s of result.slides) {
      const v = this.views.get(s.id);
      if (!v) continue;
      v.cell = s.to;
      v.from = v.mesh.position.clone();
      v.to = this.cellToWorld(s.to);
      v.slideStart = now;
      if (consumed.has(s.id)) v.removeAfterSlide = true;
    }
    for (const m of result.merges) {
      const v = this.views.get(m.survivorId);
      if (v) v.pendingValue = m.value;
    }
    if (result.spawned) {
      const t = result.spawned;
      const v = this.addView(t.id, t.value, t.pos, 'grow');
      v.scaleStart = now + SLIDE_MS; // appear after the slide
      v.mesh.scale.setScalar(0);
    }
    // Safety: make sure views match game state ids.
    for (const id of this.views.keys()) {
      const v = this.views.get(id)!;
      if (!game.tiles.has(id) && !v.removeAfterSlide) {
        this.scene.remove(v.mesh);
        this.views.delete(id);
      }
    }
  }

  setSpacing(spacing: number): void {
    this.spacing = spacing;
    this.finishAnimations();
    for (const v of this.views.values()) {
      v.to = this.cellToWorld(v.cell);
      v.mesh.position.copy(v.to);
    }
    this.buildFrame();
  }

  resetCamera(): void {
    // Distance that fits the cube in view, more when the viewport is narrow.
    const aspect = Math.max(this.camera.aspect || 1, 0.4);
    const dist = 10.5 * Math.max(1, 1 / aspect) * (this.spacing / 1.4) * 1.12;
    this.camera.position.set(0.5, 0.45, 0.74).normalize().multiplyScalar(dist);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  /**
   * Map a screen-relative direction to the game axis that best matches it
   * from the current camera angle. Right, up and depth always get three
   * different axes.
   */
  directionFor(screen: ScreenDir): Direction {
    const m = this.camera.matrixWorld.elements;
    const right = new THREE.Vector3(m[0], m[1], m[2]);
    const up = new THREE.Vector3(m[4], m[5], m[6]);
    const away = new THREE.Vector3(-m[8], -m[9], -m[10]);

    const free: Axis[] = [0, 1, 2];
    const pick = (vec: THREE.Vector3): Direction => {
      let best = free[0];
      for (const a of free) if (Math.abs(vec.getComponent(a)) > Math.abs(vec.getComponent(best))) best = a;
      free.splice(free.indexOf(best), 1);
      return { axis: best, sign: vec.getComponent(best) >= 0 ? 1 : -1 };
    };
    // Up first (camera is usually roughly upright), then right, then depth.
    const dUp = pick(up);
    const dRight = pick(right);
    const dAway = pick(away);
    const flip = (d: Direction): Direction => ({ axis: d.axis, sign: d.sign === 1 ? -1 : 1 });

    switch (screen) {
      case 'right': return dRight;
      case 'left': return flip(dRight);
      case 'up': return dUp;
      case 'down': return flip(dUp);
      case 'away': return dAway;
      case 'toward': return flip(dAway);
    }
  }

  // ---------- internals ----------

  private cellToWorld(p: Vec3): THREE.Vector3 {
    const c = (SIZE - 1) / 2;
    return new THREE.Vector3((p[0] - c) * this.spacing, (p[1] - c) * this.spacing, (p[2] - c) * this.spacing);
  }

  private addView(id: number, value: number, cell: Vec3, scaleKind: TileView['scaleKind']): TileView {
    const mesh = new THREE.Mesh(this.geometry, this.material(value));
    const pos = this.cellToWorld(cell);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    const v: TileView = {
      mesh, cell, value,
      from: pos.clone(), to: pos.clone(), slideStart: 0,
      scaleKind, scaleStart: performance.now(),
    };
    this.views.set(id, v);
    return v;
  }

  private material(value: number): THREE.MeshStandardMaterial {
    let mat = this.materials.get(value);
    if (mat) return mat;
    const { bg, fg } = tileColors(value);
    const cnv = document.createElement('canvas');
    cnv.width = cnv.height = 256;
    const ctx = cnv.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, 228, 228);
    const text = String(value);
    const fontSize = text.length <= 2 ? 120 : text.length === 3 ? 96 : text.length === 4 ? 74 : 58;
    ctx.fillStyle = fg;
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 136);
    const tex = new THREE.CanvasTexture(cnv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.05 });
    this.materials.set(value, mat);
    return mat;
  }

  private buildFrame(): void {
    this.frame.clear();
    const extent = SIZE * this.spacing;
    const box = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(extent, extent, extent)),
      new THREE.LineBasicMaterial({ color: 0x8aa0c0, transparent: true, opacity: 0.55 }),
    );
    this.frame.add(box);

    // Small dots marking every cell centre, so empty cells are visible.
    const dotGeo = new THREE.SphereGeometry(0.05, 10, 8);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0x8aa0c0, transparent: true, opacity: 0.6 });
    for (let x = 0; x < SIZE; x++)
      for (let y = 0; y < SIZE; y++)
        for (let z = 0; z < SIZE; z++) {
          const d = new THREE.Mesh(dotGeo, dotMat);
          d.position.copy(this.cellToWorld([x, y, z]));
          this.frame.add(d);
        }
  }

  private finishAnimations(): void {
    for (const [id, v] of this.views) {
      v.mesh.position.copy(v.to);
      v.slideStart = 0;
      v.mesh.scale.setScalar(1);
      v.scaleKind = 'none';
      if (v.removeAfterSlide) {
        this.scene.remove(v.mesh);
        this.views.delete(id);
      } else if (v.pendingValue !== undefined) {
        this.setValue(v, v.pendingValue);
      }
    }
  }

  private setValue(v: TileView, value: number): void {
    v.value = value;
    v.pendingValue = undefined;
    v.mesh.material = this.material(value);
  }

  private tick(): void {
    const now = performance.now();
    for (const [id, v] of this.views) {
      if (v.slideStart) {
        const t = Math.min(1, (now - v.slideStart) / SLIDE_MS);
        const e = 1 - (1 - t) ** 3;
        v.mesh.position.lerpVectors(v.from, v.to, e);
        if (t >= 1) {
          v.slideStart = 0;
          if (v.removeAfterSlide) {
            this.scene.remove(v.mesh);
            this.views.delete(id);
            continue;
          }
          if (v.pendingValue !== undefined) {
            this.setValue(v, v.pendingValue);
            v.scaleKind = 'pop';
            v.scaleStart = now;
          }
        }
      }
      if (v.scaleKind !== 'none' && now >= v.scaleStart) {
        const t = Math.min(1, (now - v.scaleStart) / POP_MS);
        const s = v.scaleKind === 'grow' ? t : 1 + 0.22 * Math.sin(Math.PI * t);
        v.mesh.scale.setScalar(Math.max(s, 0.001));
        if (t >= 1) {
          v.scaleKind = 'none';
          v.mesh.scale.setScalar(1);
        }
      }
    }
    this.controls.update();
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
