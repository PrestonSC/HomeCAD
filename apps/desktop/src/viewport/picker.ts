import {
  Color,
  NoColorSpace,
  ShaderMaterial,
  WebGLRenderTarget,
  type Camera,
  type InstancedMesh,
  type Material,
  type OrthographicCamera,
  type PerspectiveCamera,
  type WebGLRenderer,
} from 'three';
import { INSTANCE_BITS, MAX_BATCHES, nearestHit } from './pick';
import type { SceneBatches } from './scene-batches';

/** How far from the cursor (in pixels) a thin object can be and still be hit. The block read back is `2 × RADIUS + 1` square. */
export const PICK_RADIUS = 2;
const BLOCK = PICK_RADIUS * 2 + 1;

// Must agree with `encodePick` in pick.ts: top 14 bits = batch + 1, low 18 bits = instance.
const VERTEX = /* glsl */ `
#include <clipping_planes_pars_vertex>
uniform float uBatch;
flat varying vec4 vPick;
void main() {
  uint id = ((uint(uBatch) + 1u) << ${INSTANCE_BITS}u) | uint(gl_InstanceID);
  vPick = vec4(float(id & 255u), float((id >> 8u) & 255u), float((id >> 16u) & 255u), float((id >> 24u) & 255u)) / 255.0;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
}`;
const FRAGMENT = /* glsl */ `
#include <clipping_planes_pars_fragment>
flat varying vec4 vPick;
void main() {
  #include <clipping_planes_fragment>
  gl_FragColor = vPick;
}`;

/**
 * GPU picking: draws the parts in id colours into a tiny render target around the cursor and reads that block back. The cost
 * does not depend on how many parts there are beyond drawing them once, and only the few pixels near the cursor are shaded.
 */
export class Picker {
  private readonly target = new WebGLRenderTarget(BLOCK, BLOCK, {
    depthBuffer: true,
    samples: 0,
    colorSpace: NoColorSpace,
  });
  private readonly pixels = new Uint8Array(BLOCK * BLOCK * 4);
  private readonly materials = new Map<number, ShaderMaterial>();

  private materialFor(batch: number): ShaderMaterial {
    let m = this.materials.get(batch);
    if (!m) {
      m = new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: { uBatch: { value: batch } },
        // the plan's cut plane hides what is above it from picking too
        clipping: true,
      });
      this.materials.set(batch, m);
    }
    return m;
  }

  /** The part under CSS pixel (`x`, `y`) of a `width`×`height` view, or `null` for empty space. */
  pick(
    renderer: WebGLRenderer,
    camera: PerspectiveCamera | OrthographicCamera,
    batches: SceneBatches,
    x: number,
    y: number,
    width: number,
    height: number,
  ): string | null {
    if (batches.table.partCount === 0) return null;
    if (batches.maxBatchNumber >= MAX_BATCHES) return null;

    const swapped: Array<[InstancedMesh, Material | Material[]]> = [];
    batches.forEachMesh((mesh, batchNumber) => {
      swapped.push([mesh, mesh.material]);
      mesh.material = this.materialFor(batchNumber);
    });

    const prevTarget = renderer.getRenderTarget();
    const prevColor = renderer.getClearColor(new Color());
    const prevAlpha = renderer.getClearAlpha();
    const prevAuto = renderer.autoClear;
    try {
      camera.setViewOffset(
        width,
        height,
        Math.round(x) - PICK_RADIUS,
        Math.round(y) - PICK_RADIUS,
        BLOCK,
        BLOCK,
      );
      renderer.setRenderTarget(this.target);
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = true;
      batches.group.updateMatrixWorld(true);
      renderer.render(
        batches.group as unknown as Parameters<WebGLRenderer['render']>[0],
        camera as Camera,
      );
      renderer.readRenderTargetPixels(this.target, 0, 0, BLOCK, BLOCK, this.pixels);
    } finally {
      camera.clearViewOffset();
      camera.updateProjectionMatrix();
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevColor, prevAlpha);
      renderer.autoClear = prevAuto;
      for (const [mesh, material] of swapped) mesh.material = material;
    }

    const hit = nearestHit(this.pixels, BLOCK);
    return hit ? batches.partIdAt(hit.batch, hit.instance) : null;
  }

  dispose(): void {
    this.target.dispose();
    for (const m of this.materials.values()) m.dispose();
    this.materials.clear();
  }
}
