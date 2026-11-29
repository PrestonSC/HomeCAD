import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index';

describe('@homecad/ui', () => {
  it('exposes its name', () => {
    expect(PACKAGE_NAME).toBe('@homecad/ui');
  });
});
