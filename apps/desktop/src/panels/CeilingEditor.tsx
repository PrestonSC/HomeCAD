import type { Assembly } from '@homecad/core';
import { useState } from 'react';
import type { AppController } from '../app/app-controller';

const FT = 304.8;

/** A ceiling: a grid of recessed lights laid out for it, a few feet apart and away from the walls. */
export function CeilingEditor({
  assembly,
  app,
}: {
  readonly assembly: Assembly;
  readonly app: AppController;
}) {
  const [feet, setFeet] = useState(4);
  return (
    <section className="ceiling-layout" data-testid="ceiling-layout">
      <h4>Recessed lights</h4>
      <label className="field">
        <span>Spacing</span>
        <select
          value={feet}
          data-testid="recessed-spacing"
          onChange={(e) => setFeet(Number(e.target.value))}
        >
          <option value={4}>4 ft apart (6 in lights, a bright room)</option>
          <option value={5}>5 ft apart</option>
          <option value={6}>6 ft apart (4 in lights, soft light)</option>
        </select>
      </label>
      <button
        type="button"
        data-testid="recessed-layout"
        onClick={() =>
          app.layoutRecessedLights(assembly.id, feet * FT, Math.max((feet * FT) / 2, 2 * FT))
        }
      >
        Lay out recessed lights
      </button>
      <p className="hint">
        Lights are centred on the ceiling, at least half the spacing from the walls, and nudged into
        the bay beside any joist.
      </p>
    </section>
  );
}
