import type { Assembly } from '@homecad/core';
import type { AppController } from '../app/app-controller';

interface Style {
  readonly id: string;
  readonly label: string;
  readonly infill: Record<string, unknown>;
  /** The rails that go with it (the bottom one is left out for glass, cable and hog wire). */
  readonly topRail?: string;
  readonly bottomRail?: string | null;
}

/** The kinds of guard the Catalog can build, each with the infill and rails that go with it. */
const STYLES: readonly Style[] = [
  {
    id: 'wood-balusters',
    label: 'Wood balusters (2x2)',
    infill: { kind: 'balusters', item: 'pt-lumber.gc.2x2' },
    topRail: 'pt-lumber.gc.2x4',
    bottomRail: 'pt-lumber.gc.2x4',
  },
  {
    id: 'cedar-pickets',
    label: 'Cedar pickets (1x4)',
    infill: { kind: 'balusters', item: 'railing.picket.cedar-1x4' },
    topRail: 'lumber.cedar.2x4',
    bottomRail: 'lumber.cedar.2x4',
  },
  {
    id: 'vinyl-pickets',
    label: 'Vinyl pickets',
    infill: { kind: 'balusters', item: 'railing.picket.vinyl-3_5' },
    topRail: 'railing.rail.vinyl-2x3_5',
    bottomRail: 'railing.rail.vinyl-2x3_5',
  },
  {
    id: 'vinyl-balusters',
    label: 'Vinyl balusters',
    infill: { kind: 'balusters', item: 'railing.baluster.vinyl-1_5' },
    topRail: 'railing.rail.vinyl-2x3_5',
    bottomRail: 'railing.rail.vinyl-2x3_5',
  },
  {
    id: 'aluminum-balusters',
    label: 'Aluminum balusters (square)',
    infill: { kind: 'balusters', item: 'railing.baluster.aluminum-3_4' },
    topRail: 'railing.rail.aluminum-2x3',
    bottomRail: 'railing.rail.aluminum-2x3',
  },
  {
    id: 'aluminum-round',
    label: 'Aluminum balusters (round)',
    infill: { kind: 'balusters', item: 'railing.baluster.aluminum-round-5_8' },
    topRail: 'railing.rail.aluminum-2x3',
    bottomRail: 'railing.rail.aluminum-2x3',
  },
  {
    id: 'steel-balusters',
    label: 'Steel balusters',
    infill: { kind: 'balusters', item: 'railing.baluster.steel-5_8' },
    topRail: 'railing.rail.steel-round-1_5',
    bottomRail: 'railing.rail.aluminum-2x3',
  },
  {
    id: 'slats-cedar',
    label: 'Horizontal slats (cedar)',
    infill: { kind: 'slats', item: 'railing.slat.cedar-1x4' },
    topRail: 'railing.rail.composite-cap-5_5',
    bottomRail: null,
  },
  {
    id: 'slats-composite',
    label: 'Horizontal slats (composite)',
    infill: { kind: 'slats', item: 'railing.slat.composite-1x4' },
    topRail: 'railing.rail.composite-cap-5_5',
    bottomRail: null,
  },
  {
    id: 'cable',
    label: 'Stainless cable',
    infill: { kind: 'cable', item: 'railing.cable.stainless-1_8' },
    topRail: 'railing.rail.steel-round-1_5',
    bottomRail: null,
  },
  {
    id: 'glass',
    label: 'Glass panels',
    infill: { kind: 'glass' },
    topRail: 'railing.rail.aluminum-2x3',
    bottomRail: null,
  },
  {
    id: 'hogwire',
    label: 'Hog wire panels',
    infill: { kind: 'hogwire' },
    topRail: 'lumber.cedar.2x4',
    bottomRail: null,
  },
];

const POSTS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'pt-lumber.gc.4x4', label: '4x4 pressure-treated' },
  { id: 'pt-lumber.gc.6x6', label: '6x6 pressure-treated' },
  { id: 'railing.post.cedar-4x4-stainable', label: '4x4 cedar (stain grade)' },
  { id: 'railing.post.cedar-6x6-stainable', label: '6x6 cedar (stain grade)' },
  { id: 'railing.post.vinyl-4x4', label: 'Vinyl-wrapped 4x4' },
  { id: 'railing.post.vinyl-6x6', label: 'Vinyl-wrapped 6x6' },
  { id: 'railing.post.steel-2x2', label: 'Steel post 2 in' },
  { id: 'railing.post.steel-3x3', label: 'Steel post 3 in' },
  { id: 'railing.post.aluminum-2_5', label: 'Aluminum post 2-1/2 in' },
  { id: 'railing.post.aluminum-4x4', label: 'Aluminum post 4 in' },
];

const RAILS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'pt-lumber.gc.2x4', label: '2x4 pressure-treated' },
  { id: 'lumber.cedar.2x4', label: '2x4 cedar' },
  { id: 'railing.rail.composite-cap-5_5', label: 'Composite cap, 5-1/2 in' },
  { id: 'railing.rail.vinyl-2x3_5', label: 'Vinyl rail' },
  { id: 'railing.rail.aluminum-2x3', label: 'Aluminum rail' },
  { id: 'railing.rail.steel-round-1_5', label: 'Steel round rail' },
];

/** What the guard is made of: its style (the infill and the rails that go with it), the posts, and the stain or paint colours. */
export function RailingEditor({
  assembly,
  app,
}: {
  readonly assembly: Assembly;
  readonly app: AppController;
}) {
  const p = assembly.params as {
    postItem?: string;
    topRail?: string;
    infill?: { kind?: string; item?: string };
    postColor?: string;
    railColor?: string;
    infillColor?: string;
  };
  const patch = (more: Record<string, unknown>): void => {
    const r = app.bus.dispatch({
      type: 'assembly.updateParams',
      payload: { id: assembly.id, patch: more },
    });
    if (!r.ok) app.notify('error', r.error.message);
  };
  const style = STYLES.find(
    (s) =>
      s.infill['kind'] === p.infill?.kind &&
      (s.infill['item'] ?? '') === (p.infill?.item ?? s.infill['item'] ?? ''),
  );
  const colour = (
    label: string,
    key: 'postColor' | 'railColor' | 'infillColor',
    testId: string,
  ) => (
    <label className="field layer-color">
      <span>{label}</span>
      <input
        type="color"
        value={p[key] ?? '#8a6a45'}
        data-testid={testId}
        onChange={(e) => patch({ [key]: e.target.value })}
      />{' '}
      <button
        type="button"
        className="link"
        disabled={!p[key]}
        onClick={() => patch({ [key]: undefined })}
      >
        Natural
      </button>
    </label>
  );
  return (
    <section className="railing-editor" data-testid="railing-editor">
      <h4>Style</h4>
      <label className="field">
        <span>Guard</span>
        <select
          value={style?.id ?? ''}
          data-testid="railing-style"
          onChange={(e) => {
            const s = STYLES.find((x) => x.id === e.target.value);
            if (!s) return;
            patch({
              infill: s.infill,
              ...(s.topRail ? { topRail: s.topRail } : {}),
              ...(s.bottomRail !== undefined ? { bottomRail: s.bottomRail } : {}),
            });
          }}
        >
          {style ? null : <option value="">Custom</option>}
          {STYLES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Posts</span>
        <select
          value={p.postItem ?? ''}
          data-testid="railing-post"
          onChange={(e) => patch({ postItem: e.target.value })}
        >
          {POSTS.some((x) => x.id === p.postItem) ? null : (
            <option value={p.postItem}>{p.postItem}</option>
          )}
          {POSTS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Top rail</span>
        <select
          value={p.topRail ?? ''}
          data-testid="railing-toprail"
          onChange={(e) => patch({ topRail: e.target.value })}
        >
          {RAILS.some((x) => x.id === p.topRail) ? null : (
            <option value={p.topRail}>{p.topRail}</option>
          )}
          {RAILS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
      </label>
      {colour('Post stain or paint', 'postColor', 'railing-post-color')}
      {colour('Rail stain or paint', 'railColor', 'railing-rail-color')}
      {colour('Infill stain or paint', 'infillColor', 'railing-infill-color')}
    </section>
  );
}
