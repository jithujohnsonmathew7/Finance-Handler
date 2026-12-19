import { describe, expect, it } from 'vitest';
import { showApiLoader } from './pending';

describe('showApiLoader', () => {
  it('hides the overlay while a page loader is already on screen', () => {
    expect(showApiLoader(2, 1)).toBe(false);
    expect(showApiLoader(1, 0)).toBe(true);
    expect(showApiLoader(0, 0)).toBe(false);
    expect(showApiLoader(0, 1)).toBe(false);
  });
});
