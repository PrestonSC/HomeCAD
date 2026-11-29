import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index';

describe('@homecad/file-format', () => {
  it('exposes its name', () => {
    expect(PACKAGE_NAME).toBe('@homecad/file-format');
  });
});
