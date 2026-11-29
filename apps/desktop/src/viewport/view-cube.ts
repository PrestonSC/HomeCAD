import {
  BoxGeometry,
  CanvasTexture,
  Color,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector4,
  type WebGLRenderer,
} from 'three';
import { cameraPose, type Ndc, type StandardView, type ViewState } from './view-state';

export const CUBE_SIZE_PX = 104;
export const CUBE_MARGIN_PX = 12;

/** BoxGeometry face order is +X, −X, +Y, −Y, +Z, −Z. In our Z-up world +Y is north (the Back view side), −Y is south (Front). */
export const CUBE_FACES: ReadonlyArray<{ readonly view: StandardView; readonly label: string }> = [
  { view: 'right', label: 'RIGHT' },
  { view: 'left', label: 'LEFT' },
  { view: 'back', label: 'BACK' },
  { view: 'front', label: 'FRONT' },
  { view: 'top', label: 'TOP' },
  { view: 'bottom', label: 'BOTTOM' },
];

interface Palette {
  readonly face: string;
  readonly hover: string;
  readonly text: string;
  readonly hoverText: string;
  readonly edge: number;
}
const LIGHT: Palette = {
  face: '#f4f6f9',
  hover: '#2563eb',
  text: '#1c2430',
  hoverText: '#ffffff',
  edge: 0x6b7686,
};
const DARK: Palette = {
  face: '#2a3340',
  hover: '#60a5fa',
  text: '#e6e9ee',
  hoverText: '#0b1220',
  edge: 0x8d99aa,
};

function faceTexture(label: string, bg: string, fg: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = fg;
  g.font = '600 24px system-ui, -apple-system, "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, 64, 66);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** The little orientation cube in the corner. Drawn into the same canvas with its own scene and camera; click a face to look from that side. */
export class ViewCube {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-0.95, 0.95, 0.95, -0.95, 0.1, 20);
  private readonly mesh: Mesh<BoxGeometry, MeshBasicMaterial[]>;
  private readonly edges: LineSegments;
  private readonly ray = new Raycaster();
  private palette: Palette = LIGHT;
  private hover: StandardView | null = null;
  private textures: CanvasTexture[] = [];

  constructor(dark: boolean) {
    const geometry = new BoxGeometry(1, 1, 1);
    this.mesh = new Mesh(
      geometry,
      CUBE_FACES.map(() => new MeshBasicMaterial()),
    );
    this.edges = new LineSegments(new EdgesGeometry(geometry), new LineBasicMaterial({ color: 0 }));
    this.scene.add(this.mesh, this.edges);
    this.camera.up.set(0, 0, 1);
    this.setDark(dark);
  }

  setDark(dark: boolean): void {
    this.palette = dark ? DARK : LIGHT;
    this.paint();
  }

  setHover(face: StandardView | null): boolean {
    if (face === this.hover) return false;
    this.hover = face;
    this.paint();
    return true;
  }

  get hovered(): StandardView | null {
    return this.hover;
  }

  private paint(): void {
    for (const t of this.textures) t.dispose();
    this.textures = CUBE_FACES.map((f, i) => {
      const on = f.view === this.hover;
      const tex = faceTexture(
        f.label,
        on ? this.palette.hover : this.palette.face,
        on ? this.palette.hoverText : this.palette.text,
      );
      const mat = this.mesh.material[i]!;
      mat.map = tex;
      mat.color = new Color(0xffffff);
      mat.needsUpdate = true;
      return tex;
    });
    (this.edges.material as LineBasicMaterial).color.setHex(this.palette.edge);
  }

  private orient(state: ViewState): void {
    // The cube is a picture of the *orientation*: same yaw and pitch as the main camera, fixed size and position.
    const p = cameraPose({ ...state, target: { x: 0, y: 0, z: 0 }, distance: 5 });
    this.camera.position.set(p.position.x, p.position.y, p.position.z);
    this.camera.up.set(p.up.x, p.up.y, p.up.z);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld(true);
  }

  /** Which face is under `ndc` (−1…1 across the cube's own square), or `null`. */
  pick(ndc: Ndc, state: ViewState): StandardView | null {
    this.orient(state);
    this.ray.setFromCamera(new Vector2(ndc.x, ndc.y), this.camera);
    const hit = this.ray.intersectObject(this.mesh, false)[0];
    const index = hit?.face?.materialIndex;
    return index === undefined ? null : (CUBE_FACES[index]?.view ?? null);
  }

  /** Draws into the square whose bottom-left corner is (x, y) in CSS pixels. Leaves the renderer's state as it found it. */
  render(renderer: WebGLRenderer, state: ViewState, x: number, y: number, size: number): void {
    this.orient(state);
    const autoClear = renderer.autoClear;
    const viewport = renderer.getViewport(new Vector4());
    renderer.autoClear = false;
    renderer.setScissorTest(true);
    renderer.setScissor(x, y, size, size);
    renderer.setViewport(x, y, size, size);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.setScissorTest(false);
    renderer.setViewport(viewport);
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    for (const t of this.textures) t.dispose();
    for (const m of this.mesh.material) m.dispose();
    this.mesh.geometry.dispose();
    this.edges.geometry.dispose();
    (this.edges.material as LineBasicMaterial).dispose();
  }
}
