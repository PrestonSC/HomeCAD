import type { BuildOptions, BuiltList } from '@homecad/bom';
import type { MaterialScope, ProjectDocument } from '@homecad/core';

/** What a material list needs: the document as it is now, the scope, and the choices that belong to the list. */
export interface BomRequest {
  readonly doc: ProjectDocument;
  readonly scope: MaterialScope;
  readonly options: BuildOptions;
}

/** What the BOM worker can do. */
export interface BomApi {
  /** Derives the parts, picks the ones in scope, and builds the material list, cut plans and sheet layouts. */
  build(request: BomRequest): BuiltList;
}
