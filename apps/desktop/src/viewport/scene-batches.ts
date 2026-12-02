import type { GeometryCache } from './geometry-cache';
import { BatchTable, type Batch, type ResolvedPart, type SyncStats } from '@homecad/geometry';
import {
  DataTexture,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RepeatWrapping,
  type BufferGeometry,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { TEXTURE_SIZE_MM, textureKind, texturePixels, type TextureKind } from './materials';

interface Entry {
  /** Small number the picker writes into the id buffer to say which batch this is. */
  number: number;
  mesh: InstancedMesh;
  generation: number;
  geometry: BufferGeometry;
  material: MeshStandardMaterial;
}

/**
 * The three.js side of the batch table: one `InstancedMesh` per batch, sharing the table's matrix buffers directly, so a
 * change to a few parts uploads a few matrices. Geometry and materials are cached and shared between batches.
 */
/** How much of the scene shows through a pane of glass in the realistic look. */
export const GLASS_OPACITY = 0.3;

/** Items that are glass: panes (`display.mat.glass`), glazing and glass units. */
export function isGlass(catalogItemId: string): boolean {
  return (
    catalogItemId === 'display.mat.glass' ||
    catalogItemId.startsWith('glazing.') ||
    /(^|\.)glass(\.|-|$)/.test(catalogItemId)
  );
}

export class SceneBatches {
  readonly group = new Group();
  readonly table = new BatchTable();
  private readonly entries = new Map<string, Entry>();
  private readonly numbers = new Map<number, string>();
  private readonly freeNumbers: number[] = [];
  private nextNumber = 0;
  private readonly geometries = new Map<
    string,
    { geometry: BufferGeometry; users: number; final: boolean }
  >();
  private readonly materials = new Map<string, { material: MeshStandardMaterial; users: number }>();
  private readonly textures = new Map<TextureKind, DataTexture>();
  private realistic = false;

  /** The realistic look: textured materials and shadows. Existing meshes change over at once. */
  setRealistic(on: boolean): void {
    if (this.realistic === on) return;
    this.realistic = on;
    for (const [key, entry] of this.entries) {
      const batch = this.table.batches.get(key);
      if (!batch) continue;
      // drop the old material's claim, take the new one
      for (const [k, m] of this.materials)
        if (m.material === entry.material && --m.users === 0) {
          m.material.dispose();
          this.materials.delete(k);
        }
      entry.material = this.acquireMaterial(batch);
      entry.material.needsUpdate = true; // shadows change the shader, and so do textures
      entry.mesh.material = entry.material;
      entry.mesh.castShadow = on;
      entry.mesh.receiveShadow = on;
    }
  }

  /** How many batches are drawn with a texture: for tests. */
  get texturedBatches(): number {
    let n = 0;
    for (const e of this.entries.values()) if (e.material.userData['texture']) n++;
    return n;
  }

  private textureFor(kind: TextureKind): DataTexture {
    let t = this.textures.get(kind);
    if (!t) {
      const px = texturePixels(kind);
      t = new DataTexture(px.data, px.width, px.height);
      t.wrapS = t.wrapT = RepeatWrapping;
      t.magFilter = LinearFilter;
      t.minFilter = LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.needsUpdate = true;
      this.textures.set(kind, t);
    }
    return t;
  }

  constructor(private readonly shapes: GeometryCache) {
    this.group.name = 'parts';
  }

  /** The exact shape of `hash` has arrived: batches drawing its stand-in switch to it. */
  refreshShape(hash: string): void {
    const g = this.geometries.get(hash);
    if (!g || g.final) return;
    const sample = [...this.table.batches.values()].find((b) => b.geometryHash === hash)?.sample;
    if (!sample) return;
    const next = this.shapes.shapeFor(sample);
    if (!next.final) return;
    for (const e of this.entries.values())
      if (e.mesh.geometry === g.geometry) e.mesh.geometry = next.geometry;
    g.geometry.dispose();
    this.geometries.set(hash, { geometry: next.geometry, users: g.users, final: true });
    for (const e of this.entries.values())
      if (e.mesh.geometry === next.geometry) e.geometry = next.geometry;
  }

  /** Brings the scene in line with `parts`. Returns what changed so the caller knows whether to redraw. */
  sync(parts: readonly ResolvedPart[]): SyncStats {
    const stats = this.table.sync(parts);

    for (const [key, entry] of [...this.entries]) {
      if (this.table.batches.has(key)) continue;
      this.group.remove(entry.mesh);
      entry.mesh.dispose();
      this.release(key, entry);
      this.entries.delete(key);
      this.numbers.delete(entry.number);
      this.freeNumbers.push(entry.number);
    }

    for (const batch of this.table.batches.values()) {
      let entry = this.entries.get(batch.key);
      if (!entry) {
        entry = this.create(batch);
        this.entries.set(batch.key, entry);
        this.group.add(entry.mesh);
      }
      this.upload(batch, entry);
    }
    return stats;
  }

  /** The part in a picked instance, from the numbers the picker read back. */
  partIdAt(batchNumber: number, instance: number): string | null {
    const key = this.numbers.get(batchNumber);
    return (key !== undefined && this.table.batches.get(key)?.ids[instance]) || null;
  }

  forEachMesh(fn: (mesh: InstancedMesh, batchNumber: number) => void): void {
    for (const e of this.entries.values()) fn(e.mesh, e.number);
  }

  get maxBatchNumber(): number {
    return this.nextNumber;
  }

  /** Shapes still showing their uncut stand-in while the worker builds the exact one. */
  get pendingShapes(): number {
    let n = 0;
    for (const g of this.geometries.values()) if (!g.final) n++;
    return n;
  }

  get drawCalls(): number {
    return this.entries.size;
  }

  dispose(): void {
    for (const t of this.textures.values()) t.dispose();
    this.textures.clear();
    for (const [key, entry] of this.entries) {
      entry.mesh.dispose();
      this.release(key, entry);
    }
    this.entries.clear();
    this.group.clear();
  }

  // ───────────────────────────── internals ─────────────────────────────

  private create(batch: Batch): Entry {
    const geometry = this.acquireGeometry(batch);
    const material = this.acquireMaterial(batch);
    const mesh = new InstancedMesh(geometry, material, batch.capacity);
    mesh.userData = { batchKey: batch.key };
    mesh.castShadow = this.realistic;
    mesh.receiveShadow = this.realistic;
    mesh.frustumCulled = false; // bounds of thousands of moving instances are not worth tracking yet
    mesh.instanceMatrix = this.attribute(batch);
    mesh.count = batch.count;
    const number = this.freeNumbers.pop() ?? this.nextNumber++;
    this.numbers.set(number, batch.key);
    return { number, mesh, generation: batch.generation, geometry, material };
  }

  private attribute(batch: Batch): InstancedBufferAttribute {
    const a = new InstancedBufferAttribute(batch.matrices, 16);
    a.setUsage(35048); // DynamicDrawUsage
    return a;
  }

  private upload(batch: Batch, entry: Entry): void {
    const mesh = entry.mesh;
    if (entry.generation !== batch.generation) {
      // the buffer was replaced by a bigger one: a new instanced mesh capacity is needed
      mesh.instanceMatrix.dispose();
      mesh.instanceMatrix = this.attribute(batch);
      entry.generation = batch.generation;
      this.table.clearDirty(batch);
    } else if (batch.dirtyEnd > batch.dirtyStart) {
      const attr = mesh.instanceMatrix;
      attr.clearUpdateRanges();
      attr.addUpdateRange(batch.dirtyStart * 16, (batch.dirtyEnd - batch.dirtyStart) * 16);
      attr.needsUpdate = true;
      this.table.clearDirty(batch);
    }
    mesh.count = batch.count;
  }

  private acquireGeometry(batch: Batch): BufferGeometry {
    const hit = this.geometries.get(batch.geometryHash);
    if (hit) {
      hit.users++;
      return hit.geometry;
    }
    const shape = this.shapes.shapeFor(batch.sample);
    this.geometries.set(batch.geometryHash, {
      geometry: shape.geometry,
      users: 1,
      final: shape.final,
    });
    return shape.geometry;
  }

  private acquireMaterial(batch: Batch): MeshStandardMaterial {
    const kind = this.realistic ? textureKind(batch.sample.catalogItemId) : null;
    // glass lets you see through it in the realistic look (the render view): a pane, a screen door, a skylight
    const glass = this.realistic && isGlass(batch.sample.catalogItemId);
    const key = `${batch.color}/${batch.roughness}/${batch.metalness}/${kind ?? ''}${glass ? '/glass' : ''}`;
    const hit = this.materials.get(key);
    if (hit) {
      hit.users++;
      return hit.material;
    }
    const material = new MeshStandardMaterial({
      color: batch.color,
      roughness: batch.roughness,
      metalness: batch.metalness,
      ...(glass
        ? { transparent: true, opacity: GLASS_OPACITY, depthWrite: false, roughness: 0.05 }
        : {}),
    });
    if (kind) {
      material.userData['texture'] = kind;
      this.triplanar(material, this.textureFor(kind), TEXTURE_SIZE_MM[kind]);
    }
    this.materials.set(key, { material, users: 1 });
    return material;
  }

  /**
   * Wraps a texture round the part by its position in the world, the way it falls on each face (the parts have no UV
   * coordinates, and a board and the wall it sits on should share one grain).
   */
  private triplanar(material: MeshStandardMaterial, texture: DataTexture, sizeMm: number): void {
    material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms): void => {
      shader.uniforms['uTex'] = { value: texture };
      shader.uniforms['uScale'] = { value: 1 / sizeMm };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            mat4 hcModel = modelMatrix * instanceMatrix;
          #else
            mat4 hcModel = modelMatrix;
          #endif
          vWPos = (hcModel * vec4(transformed, 1.0)).xyz;
          vWNrm = normalize(mat3(hcModel) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;\nuniform sampler2D uTex;\nuniform float uScale;',
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          {
            vec3 an = pow(abs(normalize(vWNrm)), vec3(4.0));
            an /= (an.x + an.y + an.z + 1e-5);
            vec3 tx = texture2D(uTex, vWPos.yz * uScale).rgb * an.x
                    + texture2D(uTex, vWPos.xz * uScale).rgb * an.y
                    + texture2D(uTex, vWPos.xy * uScale).rgb * an.z;
            diffuseColor.rgb *= tx;
          }`,
        );
    };
    material.customProgramCacheKey = () => `hc-triplanar-${sizeMm}`;
  }

  private release(_key: string, entry: Entry): void {
    for (const [k, g] of this.geometries)
      if (g.geometry === entry.mesh.geometry && --g.users === 0) {
        this.shapes.drop(k);
        this.geometries.delete(k);
      }
    for (const [k, m] of this.materials)
      if (m.material === entry.material && --m.users === 0) {
        m.material.dispose();
        this.materials.delete(k);
      }
  }
}
