import { describe, expect, it } from 'vitest';

import { columnHeader, expectedColumns, followRenames, type RelationConfig } from './columns';

const config = (relation: Record<string, RelationConfig>) => ({ columns: ['title'], relation });

describe('columnHeader', () => {
  it.each([
    ['first_name', 'First Name'],
    ['author:full_name', 'Author:full Name'],
    ['URL & title', 'URL & title'],
  ])('displays the CSV header for %s', (column, expected) => {
    expect(columnHeader(column)).toBe(expected);
  });
});

describe('expectedColumns', () => {
  it('has no column for a relation of which only nested fields are exported', () => {
    expect(
      expectedColumns(config({ author: { column: [], relation: { team: { column: ['name'] } } } }))
    ).toEqual(['title', 'team']);
  });
});

describe('followRenames', () => {
  const one = config({ author: { column: ['name'] } });
  const two = config({ author: { column: ['name', 'email'] } });

  it.each([
    [['author', 'title'], one, two, ['author:name', 'author:email', 'title']],
    [['author:name', 'author:email', 'title'], two, one, ['author', 'title']],
    [['author:email', 'title', 'author:name'], two, one, ['title', 'author']],
    [['author:email', 'title', 'author:name'], two, two, ['author:email', 'title', 'author:name']],
    [['author', 'title'], one, config({}), ['title']],
  ])('keeps the position of %j', (order, previous, next, expected) => {
    expect(expectedColumns({ ...next, order: followRenames(order, previous, next) })).toEqual(
      expected
    );
  });
});
