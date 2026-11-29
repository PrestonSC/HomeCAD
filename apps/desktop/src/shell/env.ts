/** True on macOS (and iOS), where `Mod` means Cmd. */
export const IS_MAC: boolean =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
