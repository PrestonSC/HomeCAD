export type CatalogErrorCode =
  | 'INVALID_CATALOG'
  | 'DUPLICATE_ITEM'
  | 'UNKNOWN_ITEM'
  | 'UNKNOWN_VARIANT'
  | 'NO_SUITABLE_VARIANT';

export interface CatalogError {
  readonly code: CatalogErrorCode;
  readonly message: string;
  readonly itemId?: string;
  readonly variantId?: string;
}

export const catalogError = (
  code: CatalogErrorCode,
  message: string,
  extra: { itemId?: string; variantId?: string } = {},
): CatalogError => ({ code, message, ...extra });
