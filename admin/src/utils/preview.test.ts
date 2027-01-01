import { describe, expect, it } from 'vitest';

import { previewCount } from './preview';

describe('preview counts', () => {
  it.each([
    [3, 16, 3, '16 rows from 3 entries'],
    [3, 8, 1, '8 rows from 1 of 3 entries'],
    [3, 1, 1, '1 row from 1 of 3 entries'],
    [1, 2, 1, '2 rows from 1 entry'],
    [0, 0, 0, '0 rows'],
    [12, 10, undefined, '12 entries'],
    [1, 1, undefined, '1 entry'],
  ] as const)('shows %s entries with %s rows on the page', (count, rows, expandedFrom, label) => {
    const data = Array.from({ length: rows }, () => ({}));
    expect(previewCount({ columns: ['title'], count, data, expandedFrom })).toBe(label);
  });
});
