/**
 * Keyboard shortcuts as plain data: parse `Mod+Shift+Z`, match it against a key event, show it to the user,
 * and build a keymap from defaults plus the user's `keybindings.json`. No DOM access: events are structural.
 */

export interface Chord {
  /** Cmd on macOS, Ctrl elsewhere. */
  readonly mod: boolean;
  /** The literal Ctrl key, for the rare binding that needs Ctrl on macOS too. */
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
  /** The literal Meta/Windows key. */
  readonly meta: boolean;
  /** Normalised key: a lower-case letter or digit, `enter`, `escape`, `tab`, `delete`, `arrowup`, `f5`, `/`… */
  readonly key: string;
}

export interface KeyLike {
  readonly key: string;
  readonly code?: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

const NAMED: Readonly<Record<string, string>> = {
  enter: 'enter',
  return: 'enter',
  esc: 'escape',
  escape: 'escape',
  tab: 'tab',
  space: ' ',
  spacebar: ' ',
  del: 'delete',
  delete: 'delete',
  backspace: 'backspace',
  up: 'arrowup',
  down: 'arrowdown',
  left: 'arrowleft',
  right: 'arrowright',
  arrowup: 'arrowup',
  arrowdown: 'arrowdown',
  arrowleft: 'arrowleft',
  arrowright: 'arrowright',
  home: 'home',
  end: 'end',
  pageup: 'pageup',
  pagedown: 'pagedown',
  plus: '+',
  minus: '-',
  comma: ',',
  period: '.',
  slash: '/',
  backslash: '\\',
};
const MODIFIERS = new Set([
  'mod',
  'cmdorctrl',
  'commandorcontrol',
  'ctrl',
  'control',
  'alt',
  'option',
  'shift',
  'meta',
  'cmd',
  'command',
  'super',
  'win',
]);

/** Returns `null` for anything that is not a valid shortcut (so a typo in the settings file cannot crash the app). */
export function parseShortcut(text: string): Chord | null {
  const parts = text.split('+').map((p) => p.trim());
  // "Mod++" means Mod and the plus key
  if (text.trim().endsWith('++')) parts.splice(parts.length - 2, 2, '+');
  if (parts.length === 0 || parts.some((p) => p === '')) return null;
  let mod = false,
    ctrl = false,
    alt = false,
    shift = false,
    meta = false;
  let key: string | null = null;
  for (const raw of parts) {
    const p = raw.toLowerCase();
    if (MODIFIERS.has(p) && parts.length > 1) {
      if (p === 'mod' || p === 'cmdorctrl' || p === 'commandorcontrol') mod = true;
      else if (p === 'ctrl' || p === 'control') ctrl = true;
      else if (p === 'alt' || p === 'option') alt = true;
      else if (p === 'shift') shift = true;
      else meta = true;
      continue;
    }
    if (key !== null) return null; // two non-modifier keys
    if (NAMED[p] !== undefined) key = NAMED[p]!;
    else if (/^f([1-9]|1[0-9]|2[0-4])$/.test(p)) key = p;
    else if (p.length === 1) key = p;
    else return null;
  }
  if (key === null) return null;
  return { mod, ctrl, alt, shift, meta, key };
}

/** Canonical text for a chord: modifiers in a fixed order. Equal chords have equal canonical text. */
export function canonical(c: Chord): string {
  const key =
    c.key.length === 1
      ? c.key === ' '
        ? 'Space'
        : c.key.toUpperCase()
      : c.key.charAt(0).toUpperCase() + c.key.slice(1);
  return [
    c.mod && 'Mod',
    c.ctrl && 'Ctrl',
    c.alt && 'Alt',
    c.shift && 'Shift',
    c.meta && 'Meta',
    key,
  ]
    .filter(Boolean)
    .join('+');
}

/** `Mod+Shift+S` → `⌘⇧S` (macOS) or `Ctrl+Shift+S`. */
export function formatShortcut(text: string, isMac: boolean): string {
  const c = parseShortcut(text);
  if (!c) return text;
  const key =
    c.key.length === 1
      ? c.key === ' '
        ? 'Space'
        : c.key.toUpperCase()
      : ((
          {
            arrowup: '↑',
            arrowdown: '↓',
            arrowleft: '←',
            arrowright: '→',
            escape: 'Esc',
            delete: 'Del',
            enter: 'Enter',
          } as Record<string, string>
        )[c.key] ?? c.key.charAt(0).toUpperCase() + c.key.slice(1));
  if (isMac)
    return `${c.ctrl ? '⌃' : ''}${c.alt ? '⌥' : ''}${c.shift ? '⇧' : ''}${c.meta || c.mod ? '⌘' : ''}${key}`;
  return [(c.mod || c.ctrl) && 'Ctrl', c.alt && 'Alt', c.shift && 'Shift', c.meta && 'Win', key]
    .filter(Boolean)
    .join('+');
}

/**
 * Like `toAccelerator`, but `null` for shortcuts a native menu must not own: bare keys (`1`, `F`, `Shift+D`). A native accelerator
 * without Cmd/Ctrl/Alt is swallowed by the menu even while a text field has focus, so you could not type the letter "f".
 * Function keys are the exception, since they type nothing.
 */
export function nativeAccelerator(text: string): string | null {
  const c = parseShortcut(text);
  if (!c) return null;
  const safe = c.mod || c.ctrl || c.alt || c.meta || /^f\d{1,2}$/.test(c.key);
  return safe ? toAccelerator(text) : null;
}

/** Tauri/Electron accelerator syntax. */
export function toAccelerator(text: string): string | null {
  const c = parseShortcut(text);
  if (!c) return null;
  const key =
    c.key.length === 1
      ? c.key.toUpperCase()
      : ((
          {
            arrowup: 'Up',
            arrowdown: 'Down',
            arrowleft: 'Left',
            arrowright: 'Right',
            escape: 'Esc',
            delete: 'Delete',
            enter: 'Enter',
            ' ': 'Space',
          } as Record<string, string>
        )[c.key] ?? c.key.toUpperCase());
  return [
    c.mod && 'CmdOrCtrl',
    c.ctrl && 'Ctrl',
    c.alt && 'Alt',
    c.shift && 'Shift',
    c.meta && 'Super',
    key,
  ]
    .filter(Boolean)
    .join('+');
}

/** The normalised key of an event: letters by what they print (so AZERTY users get what the menu says), digits by position. */
export function eventKey(e: KeyLike): string {
  if (e.code && /^Digit[0-9]$/.test(e.code)) return e.code.slice(5);
  if (e.code && /^Numpad[0-9]$/.test(e.code) && e.key.length !== 1) return e.code.slice(6);
  const k = e.key;
  if (k.length === 1) return k.toLowerCase();
  return k.toLowerCase();
}

export function matches(c: Chord, e: KeyLike, isMac: boolean): boolean {
  const wantMeta = c.meta || (c.mod && isMac);
  const wantCtrl = c.ctrl || (c.mod && !isMac);
  if (e.metaKey !== wantMeta || e.ctrlKey !== wantCtrl || e.altKey !== c.alt) return false;
  const key = eventKey(e);
  // Shift changes what a symbol key prints (`+` is `Shift+=`), so only require Shift when it is part of the chord for letters/named keys
  if (c.key.length === 1 && !/[a-z0-9]/.test(c.key))
    return key === c.key && (c.shift ? e.shiftKey : true);
  return key === c.key && e.shiftKey === c.shift;
}

// ───────────────────────────── keymap ─────────────────────────────

export type BindingValue = string | readonly string[] | null;
/** `keybindings.json`: action id → shortcut(s); `null` (or `[]`) removes the default binding. */
export type UserBindings = Readonly<Record<string, BindingValue>>;

export interface KeymapWarning {
  readonly kind: 'unknown-action' | 'invalid-shortcut' | 'conflict' | 'invalid-file';
  readonly message: string;
}

export interface Keymap {
  /** Resolved shortcut text(s) per action, canonical form. */
  readonly byAction: ReadonlyMap<string, readonly string[]>;
  readonly warnings: readonly KeymapWarning[];
  /** The action bound to the event, if any. */
  actionFor(e: KeyLike, isMac: boolean): string | undefined;
  /** Like `actionFor`, but also says which of the action's shortcuts matched (canonical text). */
  bindingFor(
    e: KeyLike,
    isMac: boolean,
  ): { readonly action: string; readonly shortcut: string } | undefined;
}

/**
 * Defaults first, then the user's overrides replace an action's bindings wholesale. Unknown actions, invalid shortcuts and
 * conflicts are reported as warnings and never throw: a damaged settings file must not stop the app starting. On a
 * conflict the binding listed first (in `defaults` order, user-overridden actions after the rest) keeps the key.
 */
export function buildKeymap(
  defaults: Readonly<Record<string, readonly string[]>>,
  user: UserBindings = {},
): Keymap {
  const warnings: KeymapWarning[] = [];
  const wanted = new Map<string, readonly string[]>();
  for (const [action, list] of Object.entries(defaults)) wanted.set(action, list);

  for (const [action, value] of Object.entries(user)) {
    if (!(action in defaults)) {
      warnings.push({
        kind: 'unknown-action',
        message: `keybindings.json: unknown action '${action}'`,
      });
      continue;
    }
    const list =
      value === null
        ? []
        : typeof value === 'string'
          ? [value]
          : Array.isArray(value)
            ? value
            : null;
    if (list === null || list.some((s) => typeof s !== 'string')) {
      warnings.push({
        kind: 'invalid-shortcut',
        message: `keybindings.json: '${action}' must be a shortcut, a list of shortcuts, or null`,
      });
      continue;
    }
    wanted.set(action, list as readonly string[]);
  }

  const owner = new Map<string, string>(); // canonical chord -> action
  const byAction = new Map<string, string[]>();
  const chords: Array<{ chord: Chord; action: string; shortcut: string }> = [];
  // user-overridden actions are resolved last so they lose a conflict against untouched defaults only if the user asked for the clash
  const order = [...wanted.keys()]
    .filter((a) => !(a in user))
    .concat([...wanted.keys()].filter((a) => a in user));
  for (const action of order) {
    for (const text of wanted.get(action)!) {
      const chord = parseShortcut(text);
      if (!chord) {
        warnings.push({
          kind: 'invalid-shortcut',
          message: `'${text}' is not a valid shortcut (for '${action}')`,
        });
        continue;
      }
      const key = canonical(chord);
      const existing = owner.get(key);
      if (existing !== undefined && existing !== action) {
        warnings.push({
          kind: 'conflict',
          message: `${key} is bound to both '${existing}' and '${action}'; '${existing}' keeps it`,
        });
        continue;
      }
      owner.set(key, action);
      chords.push({ chord, action, shortcut: key });
      (byAction.get(action) ?? byAction.set(action, []).get(action)!).push(key);
    }
  }
  for (const action of Object.keys(defaults)) if (!byAction.has(action)) byAction.set(action, []);

  return {
    byAction,
    warnings,
    actionFor: (e, isMac) => chords.find((c) => matches(c.chord, e, isMac))?.action,
    bindingFor: (e, isMac) => {
      const hit = chords.find((c) => matches(c.chord, e, isMac));
      return hit ? { action: hit.action, shortcut: hit.shortcut } : undefined;
    },
  };
}

/** Reads `keybindings.json` text defensively. */
export function parseUserBindings(text: string | null): {
  bindings: UserBindings;
  warnings: KeymapWarning[];
} {
  if (text === null || text.trim() === '') return { bindings: {}, warnings: [] };
  try {
    const raw = JSON.parse(text) as unknown;
    const inner =
      raw && typeof raw === 'object' && 'bindings' in raw
        ? (raw as { bindings: unknown }).bindings
        : raw;
    if (inner && typeof inner === 'object' && !Array.isArray(inner))
      return { bindings: inner as UserBindings, warnings: [] };
    return {
      bindings: {},
      warnings: [
        {
          kind: 'invalid-file',
          message: 'keybindings.json must be an object of action → shortcut',
        },
      ],
    };
  } catch {
    return {
      bindings: {},
      warnings: [
        {
          kind: 'invalid-file',
          message: 'keybindings.json is not valid JSON; using the default shortcuts',
        },
      ],
    };
  }
}

/** True while the user is typing somewhere: plain-key shortcuts must not fire then. */
const NON_TEXT_INPUTS = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'range',
  'color',
  'file',
]);

export function isTypingTarget(
  el:
    | {
        tagName?: string;
        type?: string;
        isContentEditable?: boolean;
        getAttribute?: (n: string) => string | null;
      }
    | null
    | undefined,
): boolean {
  if (!el) return false;
  const tag = (el.tagName ?? '').toLowerCase();
  // checkboxes, radios and buttons take no text, so Ctrl+Z after ticking one must undo the document
  if (tag === 'input') return !NON_TEXT_INPUTS.has((el.type ?? '').toLowerCase());
  if (tag === 'textarea' || tag === 'select') return true;
  if (el.isContentEditable) return true;
  return el.getAttribute?.('role') === 'textbox';
}
