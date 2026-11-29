import { describe, expect, it } from 'vitest';
import {
  buildKeymap,
  canonical,
  eventKey,
  formatShortcut,
  isTypingTarget,
  matches,
  parseShortcut,
  parseUserBindings,
  nativeAccelerator,
  toAccelerator,
  type KeyLike,
} from './shortcuts';

const ev = (
  key: string,
  mods: Partial<Pick<KeyLike, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>> = {},
  code?: string,
): KeyLike => ({
  key,
  ...(code ? { code } : {}),
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe('parseShortcut', () => {
  it.each([
    ['Mod+S', { mod: true, shift: false, key: 's' }],
    ['mod+shift+z', { mod: true, shift: true, key: 'z' }],
    ['Ctrl+Alt+Delete', { ctrl: true, alt: true, key: 'delete' }],
    ['Cmd+K', { mod: false, meta: true, key: 'k' }],
    ['CmdOrCtrl+N', { mod: true, key: 'n' }],
    ['Option+H', { alt: true, key: 'h' }],
    ['F5', { key: 'f5' }],
    ['Shift+F12', { shift: true, key: 'f12' }],
    ['Escape', { key: 'escape' }],
    ['Esc', { key: 'escape' }],
    ['Space', { key: ' ' }],
    ['Tab', { key: 'tab' }],
    ['Mod+Up', { mod: true, key: 'arrowup' }],
    ['Mod+/', { mod: true, key: '/' }],
    ['Mod+Plus', { mod: true, key: '+' }],
    ['Mod++', { mod: true, key: '+' }],
    ['Mod+1', { mod: true, key: '1' }],
    ['V', { key: 'v' }],
  ])('%s', (text, expected) => {
    expect(parseShortcut(text)).toMatchObject(expected);
  });
  it.each([
    '',
    '+',
    'Mod',
    'Mod+',
    'Shift',
    'Mod+Shift',
    'Mod+S+D',
    'Mod+Banana',
    'Mod+F25',
    'Mod+F0',
    '++',
  ])('rejects %j', (text) => {
    expect(parseShortcut(text)).toBeNull();
  });
  it('canonical form is order- and case-independent', () => {
    expect(canonical(parseShortcut('shift+mod+s')!)).toBe('Mod+Shift+S');
    expect(canonical(parseShortcut('MOD+SHIFT+S')!)).toBe('Mod+Shift+S');
    expect(canonical(parseShortcut('cmdorctrl+Shift+s')!)).toBe('Mod+Shift+S');
    expect(canonical(parseShortcut('Space')!)).toBe('Space');
    expect(canonical(parseShortcut('Mod+Up')!)).toBe('Mod+Arrowup');
  });
});

describe('matching events', () => {
  const save = parseShortcut('Mod+S')!;
  it('Mod is Cmd on macOS and Ctrl elsewhere', () => {
    expect(matches(save, ev('s', { metaKey: true }), true)).toBe(true);
    expect(matches(save, ev('s', { ctrlKey: true }), true)).toBe(false);
    expect(matches(save, ev('s', { ctrlKey: true }), false)).toBe(true);
    expect(matches(save, ev('s', { metaKey: true }), false)).toBe(false);
  });
  it('requires exactly the modifiers asked for', () => {
    expect(matches(save, ev('s'), false)).toBe(false);
    expect(matches(save, ev('s', { ctrlKey: true, shiftKey: true }), false)).toBe(false);
    expect(matches(save, ev('s', { ctrlKey: true, altKey: true }), false)).toBe(false);
  });
  it('a plain key does not fire with Ctrl/Cmd held (so V and Mod+V stay different)', () => {
    const v = parseShortcut('V')!;
    expect(matches(v, ev('v'), false)).toBe(true);
    expect(matches(v, ev('v', { ctrlKey: true }), false)).toBe(false);
    expect(matches(v, ev('v', { metaKey: true }), true)).toBe(false);
    expect(matches(v, ev('V', { shiftKey: true }), false)).toBe(false);
  });
  it('Shift with a letter arrives upper-cased and still matches', () => {
    expect(
      matches(parseShortcut('Mod+Shift+Z')!, ev('Z', { ctrlKey: true, shiftKey: true }), false),
    ).toBe(true);
    expect(
      matches(parseShortcut('Mod+Z')!, ev('Z', { ctrlKey: true, shiftKey: true }), false),
    ).toBe(false);
  });
  it('digits match by position, so Shift+1 (a "!") still counts as 1', () => {
    expect(eventKey(ev('!', { shiftKey: true }, 'Digit1'))).toBe('1');
    expect(
      matches(
        parseShortcut('Mod+Shift+1')!,
        ev('!', { ctrlKey: true, shiftKey: true }, 'Digit1'),
        false,
      ),
    ).toBe(true);
    expect(matches(parseShortcut('1')!, ev('1', {}, 'Digit1'), false)).toBe(true);
  });
  it('named keys and function keys', () => {
    expect(matches(parseShortcut('Escape')!, ev('Escape'), false)).toBe(true);
    expect(matches(parseShortcut('Mod+Up')!, ev('ArrowUp', { ctrlKey: true }), false)).toBe(true);
    expect(matches(parseShortcut('F5')!, ev('F5'), false)).toBe(true);
    expect(matches(parseShortcut('Shift+Tab')!, ev('Tab', { shiftKey: true }), false)).toBe(true);
    expect(matches(parseShortcut('Space')!, ev(' '), false)).toBe(true);
  });
  it('symbol keys ignore the Shift they need to be typed', () => {
    expect(
      matches(parseShortcut('Mod+Plus')!, ev('+', { ctrlKey: true, shiftKey: true }), false),
    ).toBe(true);
    expect(matches(parseShortcut('Mod+/')!, ev('/', { ctrlKey: true }), false)).toBe(true);
  });
});

describe('display', () => {
  it.each([
    ['Mod+S', true, '⌘S'],
    ['Mod+Shift+S', true, '⇧⌘S'],
    ['Mod+Alt+B', true, '⌥⌘B'],
    ['Ctrl+Alt+K', true, '⌃⌥K'],
    ['Mod+S', false, 'Ctrl+S'],
    ['Mod+Shift+Z', false, 'Ctrl+Shift+Z'],
    ['Mod+Alt+B', false, 'Ctrl+Alt+B'],
    ['Escape', false, 'Esc'],
    ['Mod+Up', false, 'Ctrl+↑'],
    ['F5', true, 'F5'],
    ['not a shortcut', false, 'not a shortcut'],
  ])('%s (mac=%s) → %s', (text, mac, shown) => {
    expect(formatShortcut(text, mac)).toBe(shown);
  });
  it.each([
    ['Mod+S', 'CmdOrCtrl+S'],
    ['Mod+Shift+Z', 'CmdOrCtrl+Shift+Z'],
    ['Mod+Alt+B', 'CmdOrCtrl+Alt+B'],
    ['Mod+Up', 'CmdOrCtrl+Up'],
    ['Escape', 'Esc'],
    ['F11', 'F11'],
  ])('accelerator for %s', (text, accel) => {
    expect(toAccelerator(text)).toBe(accel);
  });
  it('returns null accelerators for junk', () => {
    expect(toAccelerator('???+')).toBeNull();
  });
});

describe('keymap', () => {
  const defaults = {
    'file.save': ['Mod+S'],
    'file.open': ['Mod+O'],
    'edit.undo': ['Mod+Z'],
    'edit.redo': ['Mod+Shift+Z', 'Mod+Y'],
    'view.left': ['Mod+B'],
  };
  const press = (key: string, mods: Partial<KeyLike> = { ctrlKey: true }) => ev(key, mods);

  it('resolves defaults and looks actions up from events', () => {
    const k = buildKeymap(defaults);
    expect(k.warnings).toEqual([]);
    expect(k.actionFor(press('s'), false)).toBe('file.save');
    expect(k.actionFor(press('Z', { ctrlKey: true, shiftKey: true }), false)).toBe('edit.redo');
    expect(k.actionFor(press('y'), false)).toBe('edit.redo');
    expect(k.actionFor(press('q'), false)).toBeUndefined();
    expect(k.byAction.get('edit.redo')).toEqual(['Mod+Shift+Z', 'Mod+Y']);
  });
  it('bindingFor says which shortcut matched (so a native menu can own just its own accelerator)', () => {
    const k = buildKeymap(defaults);
    expect(k.bindingFor(press('Z', { ctrlKey: true, shiftKey: true }), false)).toEqual({
      action: 'edit.redo',
      shortcut: 'Mod+Shift+Z',
    });
    expect(k.bindingFor(press('y'), false)).toEqual({ action: 'edit.redo', shortcut: 'Mod+Y' });
    expect(k.bindingFor(press('q'), false)).toBeUndefined();
  });
  it('a user binding replaces the default for that action only', () => {
    const k = buildKeymap(defaults, { 'file.save': 'Mod+Alt+S' });
    expect(k.actionFor(press('s'), false)).toBeUndefined();
    expect(k.actionFor(press('s', { ctrlKey: true, altKey: true }), false)).toBe('file.save');
    expect(k.actionFor(press('o'), false)).toBe('file.open');
  });
  it('accepts a list, and null or [] to unbind', () => {
    const k = buildKeymap(defaults, {
      'file.open': ['Mod+O', 'F3'],
      'view.left': null,
      'edit.undo': [],
    });
    expect(k.actionFor(ev('F3'), false)).toBe('file.open');
    expect(k.actionFor(press('b'), false)).toBeUndefined();
    expect(k.actionFor(press('z'), false)).toBeUndefined();
    expect(k.byAction.get('view.left')).toEqual([]);
    expect(k.warnings).toEqual([]);
  });
  it('reports unknown actions and bad shortcuts without throwing, keeping the rest working', () => {
    const k = buildKeymap(defaults, {
      'file.nope': 'Mod+Q',
      'file.save': 'Mod+Banana',
      'file.open': 42 as never,
    });
    const kinds = k.warnings.map((w) => w.kind).sort();
    expect(kinds).toEqual(['invalid-shortcut', 'invalid-shortcut', 'unknown-action']);
    expect(k.actionFor(press('s'), false)).toBeUndefined(); // the invalid override replaced the default with nothing usable
    expect(k.actionFor(press('o'), false)).toBe('file.open'); // a bad value leaves the default alone
    expect(k.actionFor(press('z'), false)).toBe('edit.undo');
  });
  it('reports a conflict and lets the untouched default keep the key', () => {
    const k = buildKeymap(defaults, { 'view.left': 'Mod+S' });
    expect(k.warnings).toEqual([expect.objectContaining({ kind: 'conflict' })]);
    expect(k.warnings[0]!.message).toContain("'file.save' keeps it");
    expect(k.actionFor(press('s'), false)).toBe('file.save');
  });
  it('treats differently written but equal shortcuts as the same key', () => {
    const k = buildKeymap(defaults, { 'view.left': 'shift+cmdorctrl+z' });
    expect(k.warnings.map((w) => w.kind)).toEqual(['conflict']);
  });
  it('does not warn when an action lists the same shortcut twice', () => {
    expect(
      buildKeymap(defaults, { 'file.save': ['Mod+S', 'ctrl+s'] }).warnings.map((w) => w.kind),
    ).toEqual([]);
  });
  it('every action appears in byAction, even unbound ones', () => {
    expect([...buildKeymap(defaults, { 'file.save': null }).byAction.keys()].sort()).toEqual(
      Object.keys(defaults).sort(),
    );
  });
});

describe('parseUserBindings', () => {
  it('reads a plain object or one wrapped in "bindings"', () => {
    expect(parseUserBindings('{"file.save":"Mod+S"}').bindings).toEqual({ 'file.save': 'Mod+S' });
    expect(parseUserBindings('{"bindings":{"file.save":null}}').bindings).toEqual({
      'file.save': null,
    });
  });
  it('treats a missing or empty file as no overrides', () => {
    expect(parseUserBindings(null)).toEqual({ bindings: {}, warnings: [] });
    expect(parseUserBindings('   ')).toEqual({ bindings: {}, warnings: [] });
  });
  it.each(['{broken', '[1,2]', '42', '"str"', 'null'])(
    'survives %s with a warning and the defaults',
    (text) => {
      const r = parseUserBindings(text);
      expect(r.bindings).toEqual({});
      expect(r.warnings.map((w) => w.kind)).toEqual(['invalid-file']);
    },
  );
});

describe('isTypingTarget: inputs that take no text', () => {
  it.each(['checkbox', 'radio', 'button', 'range'])('%s is not typing', (type) =>
    expect(isTypingTarget({ tagName: 'INPUT', type })).toBe(false),
  );
  it.each(['text', 'search', 'number', '', 'email'])('%j is typing', (type) =>
    expect(isTypingTarget({ tagName: 'INPUT', type })).toBe(true),
  );
});

describe('isTypingTarget', () => {
  it.each([['input'], ['TEXTAREA'], ['select']])('%s', (tag) =>
    expect(isTypingTarget({ tagName: tag })).toBe(true),
  );
  it('contenteditable and textbox roles', () => {
    expect(isTypingTarget({ tagName: 'div', isContentEditable: true })).toBe(true);
    expect(
      isTypingTarget({ tagName: 'div', getAttribute: (n) => (n === 'role' ? 'textbox' : null) }),
    ).toBe(true);
  });
  it('not for buttons, divs, or nothing', () => {
    expect(isTypingTarget({ tagName: 'button' })).toBe(false);
    expect(isTypingTarget({ tagName: 'div', getAttribute: () => null })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget(undefined)).toBe(false);
  });
});

describe('nativeAccelerator', () => {
  it.each([
    ['Mod+S', 'CmdOrCtrl+S'],
    ['Alt+L', 'Alt+L'],
    ['F2', 'F2'],
  ])('%s is native-safe', (text, accel) => expect(nativeAccelerator(text)).toBe(accel));
  it.each(['1', 'F', 'O', 'Shift+D', 'Escape', 'Tab'])('%s stays with the page', (text) =>
    expect(nativeAccelerator(text)).toBeNull(),
  );
});
