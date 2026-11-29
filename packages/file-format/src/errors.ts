export type FileFormatErrorCode =
  | 'NOT_A_ZIP'
  | 'BAD_MANIFEST'
  | 'NOT_HOMECAD'
  | 'NEWER_FORMAT'
  | 'NEWER_SCHEMA'
  | 'MISSING_PROJECT'
  | 'INVALID_JSON'
  | 'MIGRATION_FAILED'
  | 'INVALID_PROJECT';

export interface FileFormatError {
  readonly code: FileFormatErrorCode;
  /** Safe to show to the user. */
  readonly message: string;
}

export const fileError = (code: FileFormatErrorCode, message: string): FileFormatError => ({
  code,
  message,
});

export type FileWarningCode = 'CHECKSUM_MISMATCH' | 'MISSING_FILE' | 'UNKNOWN_FIELD';

export interface FileWarning {
  readonly code: FileWarningCode;
  readonly message: string;
  readonly path?: string;
}
