import type { Assembly, ProjectDocument } from '@homecad/core';
import type { AppController } from '../app/app-controller';
import { readLength, showLength } from './fields';
import { TextField } from './TextField';

const IN = 25.4;

/** The unit a masonry wall can be laid with: block of each width (8 inch high, 16 inch long), or a brick. */
export const BLOCK_CHOICES: ReadonlyArray<{
  readonly id: string;
  readonly label: string;
  readonly half?: string;
  readonly hollow: boolean;
  /** Where the lintel and bond-beam units exist for this size. */
  readonly accessories: boolean;
}> = [
  ...[4, 6, 8, 10, 12].map((w) => ({
    id: `masonry.cmu.${w}x8x16`,
    label: `${w}″ concrete block (${w}×8×16)`,
    half: `masonry.cmu.${w}x8x8-half`,
    hollow: true,
    accessories: w === 8,
  })),
  { id: 'masonry.brick.modular', label: 'Modular brick', hollow: false, accessories: false },
  { id: 'masonry.brick.king', label: 'King-size brick', hollow: false, accessories: false },
  {
    id: 'masonry.brick.utility',
    label: 'Utility brick (4×4×12)',
    hollow: false,
    accessories: false,
  },
];

const BARS = [
  { id: 'concrete.rebar.3', label: '#3' },
  { id: 'concrete.rebar.4', label: '#4 (½″)' },
  { id: 'concrete.rebar.5', label: '#5' },
  { id: 'concrete.rebar.6', label: '#6' },
];
const SPACINGS = [16, 24, 32, 40, 48];

type Reinforcement = {
  verticalItem: string;
  verticalSpacing: number;
  embed: number;
  groutItem: string;
  groutFill: 'none' | 'reinforcedCells' | 'all';
};
type Footing = {
  width: number;
  depth: number;
  item: string;
  barItem: string;
  bars: number;
  cover: number;
};

const REBAR_DEFAULT: Reinforcement = {
  verticalItem: 'concrete.rebar.4',
  verticalSpacing: 32 * IN,
  embed: 24 * IN,
  groutItem: 'masonry.grout.coarse',
  groutFill: 'reinforcedCells',
};
const FOOTING_DEFAULT: Footing = {
  width: 16 * IN,
  depth: 8 * IN,
  item: 'concrete.mix.general',
  barItem: 'concrete.rebar.4',
  bars: 2,
  cover: 3 * IN,
};

/**
 * What a masonry wall is made of, without hunting through the raw parameters: the size of block, rebar standing in the cores (set in
 * a footing under the wall), what the cores are filled with, and the footing. Each change is one undo step.
 */
export function MasonryEditor({
  assembly,
  doc,
  app,
}: {
  readonly assembly: Assembly;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const p = assembly.params as {
    unitItem?: string;
    reinforcement?: Reinforcement | null;
    footing?: Footing | null;
  };
  const units = doc.settings;
  const unitItem = p.unitItem ?? 'masonry.brick.modular';
  const rf = p.reinforcement ?? null;
  const footing = p.footing ?? null;
  const patch = (more: Record<string, unknown>): void => {
    const r = app.bus.dispatch({
      type: 'assembly.updateParams',
      payload: { id: assembly.id, patch: more },
    });
    if (!r.ok) app.notify('error', r.error.message);
  };
  const choose = (id: string): void => {
    const b = BLOCK_CHOICES.find((x) => x.id === id);
    if (!b) return;
    patch({
      unitItem: b.id,
      halfItem: b.half ?? '',
      hollow: b.hollow,
      // the lintel and bond-beam blocks come in 8 inch only
      ...(b.accessories ? {} : { lintelItem: '', bondBeam: null }),
      // brick has no cores to put a bar in or fill
      ...(b.hollow ? {} : { reinforcement: null }),
    });
  };
  const hollow = BLOCK_CHOICES.find((x) => x.id === unitItem)?.hollow ?? false;
  const setRf = (more: Partial<Reinforcement>): void =>
    patch({ reinforcement: { ...(rf ?? REBAR_DEFAULT), ...more } });
  const setFooting = (more: Partial<Footing>): void =>
    patch({ footing: { ...(footing ?? FOOTING_DEFAULT), ...more } });

  return (
    <section className="masonry-editor" data-testid="masonry-editor">
      <h4>Block, rebar and footing</h4>
      <label className="field">
        <span>Block</span>
        <select
          value={BLOCK_CHOICES.some((x) => x.id === unitItem) ? unitItem : ''}
          data-testid="masonry-block"
          onChange={(e) => choose(e.target.value)}
        >
          {!BLOCK_CHOICES.some((x) => x.id === unitItem) && <option value="">{unitItem}</option>}
          {BLOCK_CHOICES.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
      </label>

      {hollow && (
        <>
          <label className="field">
            <span>Rebar in the cores</span>
            <input
              type="checkbox"
              checked={rf !== null}
              data-testid="masonry-rebar"
              onChange={(e) => patch({ reinforcement: e.target.checked ? REBAR_DEFAULT : null })}
            />
          </label>
          {rf && (
            <>
              <label className="field">
                <span>Bar size</span>
                <select
                  value={rf.verticalItem}
                  data-testid="masonry-bar"
                  onChange={(e) => setRf({ verticalItem: e.target.value })}
                >
                  {BARS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Bars every</span>
                <select
                  value={String(Math.round(rf.verticalSpacing / IN))}
                  data-testid="masonry-spacing"
                  onChange={(e) => setRf({ verticalSpacing: Number(e.target.value) * IN })}
                >
                  {SPACINGS.map((s) => (
                    <option key={s} value={s}>
                      {s}″
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Fill with concrete</span>
                <select
                  value={rf.groutFill}
                  data-testid="masonry-fill"
                  onChange={(e) =>
                    setRf({ groutFill: e.target.value as Reinforcement['groutFill'] })
                  }
                >
                  <option value="none">Nothing</option>
                  <option value="reinforcedCells">The cores with a bar in them</option>
                  <option value="all">Every core</option>
                </select>
              </label>
            </>
          )}
        </>
      )}

      <label className="field">
        <span>Footing under the wall</span>
        <input
          type="checkbox"
          checked={footing !== null}
          data-testid="masonry-footing"
          onChange={(e) => patch({ footing: e.target.checked ? FOOTING_DEFAULT : null })}
        />
      </label>
      {footing && (
        <>
          <TextField
            label="Footing width"
            value={showLength(footing.width, units)}
            testId="masonry-footing-width"
            onCommit={(t) => {
              const v = readLength(t, units);
              if (!v.ok) return v.message;
              setFooting({ width: v.mm });
              return null;
            }}
          />
          <TextField
            label="Footing depth"
            value={showLength(footing.depth, units)}
            testId="masonry-footing-depth"
            onCommit={(t) => {
              const v = readLength(t, units);
              if (!v.ok) return v.message;
              setFooting({ depth: v.mm });
              return null;
            }}
          />
          <label className="field">
            <span>Bars along the footing</span>
            <select
              value={footing.bars}
              data-testid="masonry-footing-bars"
              onChange={(e) => setFooting({ bars: Number(e.target.value) })}
            >
              {[0, 1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          {rf && (
            <p className="muted">
              The wall’s bars start {showLength(footing.cover, units)} above the bottom of the
              footing and stand up into the cores.
            </p>
          )}
        </>
      )}
    </section>
  );
}
