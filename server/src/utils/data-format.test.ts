import { describe, expect, it, vi } from 'vitest';
import type { UID } from '@strapi/strapi';

import { expectedColumns, restructureData } from './data-format';

const uid = 'api::article.article' as UID.ContentType;

describe('restructureData', () => {
  const data = [{ title: 'Hello', secret: 'shhh' }];

  it('does not throw when "ignore" is omitted', async () => {
    await expect(restructureData(data, { columns: ['title'] }, uid, {})).resolves.toEqual([
      { title: 'Hello' },
    ]);
  });

  it('drops ignored columns when "ignore" is provided', async () => {
    const result = await restructureData(data, { columns: ['title', 'secret'] }, uid, {
      ignore: ['secret'],
    });

    expect(result).toEqual([{ title: 'Hello' }]);
  });

  it('keeps columns that are not ignored', async () => {
    const result = await restructureData(data, { columns: ['title', 'secret'] }, uid, {
      ignore: [],
    });

    expect(result).toEqual([{ title: 'Hello', secret: 'shhh' }]);
  });
});

describe('custom columns', () => {
  it('leaves the cell empty and reports the error when a column throws', async () => {
    const onCustomColumnError = vi.fn();
    const config = {
      columns: ['title'],
      customColumns: { byline: { column: (item: any) => item.author.name.toUpperCase() } },
    };

    const rows = await restructureData(
      [
        { title: 'A', author: { id: 1 } },
        { title: 'B', author: { id: 2, name: 'Bob' } },
      ],
      config,
      uid,
      { onCustomColumnError }
    );

    expect(rows).toEqual([{ title: 'A' }, { title: 'B', byline: 'BOB' }]);
    expect(onCustomColumnError).toHaveBeenCalledExactlyOnceWith('byline', expect.any(TypeError));
  });
});

describe('template columns', () => {
  const render = async (template: string, item: any, config = {}, options = {}) =>
    (
      await restructureData(
        [item],
        { columns: [], templateColumns: { cell: template }, ...config },
        uid,
        options
      )
    ).map(({ cell }) => cell);

  const victims = [
    { name: 'Ann', weapon: { name: 'knife' } },
    { name: 'Bob', weapon: null },
  ];

  it('joins lists, and uses the single entry of an expanded one', async () => {
    const template = '{id}: {victims.name} ({victims.weapon.name ?? "unarmed"})';

    expect(await render(template, { id: 1, victims })).toEqual(['1: Ann, Bob (knife, )']);
    expect(await render(template, { id: 1, victims }, { expand: 'victims' })).toEqual([
      '1: Ann (knife)',
      '1: Bob (unarmed)',
    ]);
  });

  it.each([
    [{ name: null }, 'nobody'],
    [{ name: '' }, 'nobody'],
    [null, 'nobody'],
    [[], 'nobody'],
    [[{ name: null }, { name: null }], 'nobody'],
    [{ id: 1 }, ''],
    [[{ id: 1 }], ''],
  ])('falls back for empty values but not for withheld ones: %j', async (author, cell) => {
    expect(await render('{author.name ?? "nobody"}', { author })).toEqual([cell]);
  });

  it('formats values like other cells', async () => {
    const item = { at: '2026-01-02T03:04:05.000Z', day: '2026-01-02', open: false, n: 0 };

    expect(await render('{at} {day} {open} {n}', item, {}, { dateFormat: 'yyyy' })).toEqual([
      '2026 02.01.2026 false 0',
    ]);
  });
});

describe('date formatting fallbacks', () => {
  const iso = [{ when: '2024-01-15T23:30:00.000Z' }];

  it('falls back to UTC, matching the documented default', async () => {
    const result = await restructureData(iso, { columns: ['when'] }, uid, {});

    expect(result[0].when).toBe('15.01.2024 23:30');
  });

  it('honours an explicit timezone', async () => {
    const result = await restructureData(iso, { columns: ['when'] }, uid, {
      timeZone: 'Europe/Berlin',
    });

    expect(result[0].when).toBe('16.01.2024 00:30');
  });
});

describe('expectedColumns', () => {
  it('lists the configured columns in order', () => {
    expect(expectedColumns({ columns: ['title', 'createdAt'] })).toEqual(['title', 'createdAt']);
  });

  it('drops ignored columns', () => {
    expect(expectedColumns({ columns: ['title', 'secret'] }, ['secret'])).toEqual(['title']);
  });

  it('adds relation keys after the plain columns', () => {
    const columns = expectedColumns({
      columns: ['title'],
      relation: { author: { column: ['name'] } },
    });

    expect(columns).toEqual(['title', 'author']);
  });

  it('flattens nested relations the way restructureData writes them', () => {
    const columns = expectedColumns({
      columns: ['title'],
      relation: {
        author: {
          column: ['name'],
          relation: { publisher: { column: ['name'] } },
        },
      },
    });

    expect(columns).toEqual(['title', 'author', 'publisher']);
  });

  it('adds custom columns last', () => {
    const columns = expectedColumns({
      columns: ['title'],
      customColumns: { slug: { column: () => 'x' } },
    });

    expect(columns).toEqual(['title', 'slug']);
  });

  it('does not repeat a name shared by a column and a relation', () => {
    const columns = expectedColumns({
      columns: ['author'],
      relation: { author: { column: ['name'] } },
    });

    expect(columns).toEqual(['author']);
  });

  it('tolerates a config without relations or custom columns', () => {
    expect(expectedColumns({ columns: ['title'] })).toEqual(['title']);
  });

  it('matches the keys restructureData produces when every field is populated', async () => {
    const config = {
      columns: ['title'],
      relation: { author: { column: ['name'] } },
      customColumns: { slug: { column: () => 'a-slug' } },
    };
    const rows = await restructureData([{ title: 'Hi', author: { name: 'Ada' } }], config, uid, {});

    expect(Object.keys(rows[0])).toEqual(expectedColumns(config));
  });

  it('keeps columns that are null across every row', async () => {
    const config = { columns: ['title', 'subtitle'] };
    const rows = await restructureData([{ title: 'Hi' }], config, uid, {});

    expect(Object.keys(rows[0])).toEqual(['title']);
    expect(expectedColumns(config)).toEqual(['title', 'subtitle']);
  });
});

describe('order', () => {
  const config = {
    columns: ['title', 'slug', 'imageLegend'],
    relation: { image: { column: ['name'] }, author: { column: ['name', 'id'] } },
    customColumns: { summary: { column: () => 'x' } },
  };

  it('mixes columns, relations and custom columns, and appends whatever is not listed', () => {
    expect(
      expectedColumns({ ...config, order: ['summary', 'title', 'image', 'nope', 'imageLegend'] })
    ).toEqual(['summary', 'title', 'image', 'imageLegend', 'slug', 'author:name', 'author:id']);
  });

  it('expands a relation in place, except for columns that are listed on their own', () => {
    expect(expectedColumns({ ...config, order: ['author', 'title'] }).slice(0, 3)).toEqual([
      'author:name',
      'author:id',
      'title',
    ]);
    expect(
      expectedColumns({ ...config, order: ['author', 'title', 'author:id'] }).slice(0, 3)
    ).toEqual(['author:name', 'title', 'author:id']);
  });
});

describe('relations sharing a name', () => {
  it('uses the full path for the nested relation and keeps both values', async () => {
    const config = {
      columns: ['identifier'],
      relation: {
        weapon: { column: ['name'] },
        victims: { column: ['name'], relation: { weapon: { column: ['name'] } } },
      },
    };
    const rows = await restructureData(
      [
        {
          identifier: '001',
          weapon: { name: 'rope' },
          victims: [
            { name: 'a', weapon: { name: 'knife' } },
            { name: 'b', weapon: null },
          ],
        },
      ],
      config,
      uid,
      {}
    );

    expect(rows).toEqual([
      { identifier: '001', weapon: 'rope', victims: 'a, b', 'victims:weapon': 'knife, ' },
    ]);
    expect(expectedColumns(config)).toEqual(['identifier', 'weapon', 'victims', 'victims:weapon']);
  });

  it('tells nested relations apart regardless of how many columns they have', () => {
    expect(
      expectedColumns({
        columns: [],
        relation: {
          victims: { column: ['age'], relation: { weapon: { column: ['name', 'id'] } } },
          suspects: { column: ['age'], relation: { weapon: { column: ['name'] } } },
        },
        order: ['suspects:weapon', 'victims:weapon'],
      })
    ).toEqual([
      'suspects:weapon',
      'victims:weapon:name',
      'victims:weapon:id',
      'victims',
      'suspects',
    ]);
  });

  it('treats a plain column as a clash unless it is ignored', () => {
    const config = {
      columns: ['status'],
      relation: { author: { column: ['name'], relation: { status: { column: ['label'] } } } },
    };

    expect(expectedColumns(config)).toEqual(['status', 'author', 'author:status']);
    expect(expectedColumns(config, ['status'])).toEqual(['author', 'status']);
  });
});

describe('expand', () => {
  const config = {
    columns: ['identifier'],
    relation: {
      victims: { column: ['name', 'age'], relation: { weapon: { column: ['name'] } } },
      tags: { column: ['name'] },
    },
    customColumns: { label: { column: (item: any) => `victim ${item.victims?.name ?? '-'}` } },
    expand: 'victims',
  };

  it('writes one row per entry and repeats everything else', async () => {
    const rows = await restructureData(
      [
        {
          identifier: '001',
          tags: [{ name: 'x' }, { name: 'y' }],
          victims: [
            { name: 'victim-a', age: 31, weapon: { name: 'knife' } },
            { name: 'victim-b', age: 44, weapon: null },
          ],
        },
      ],
      config,
      uid,
      {}
    );

    expect(rows).toEqual([
      {
        identifier: '001',
        tags: 'x, y',
        'victims:name': 'victim-a',
        'victims:age': 31,
        weapon: 'knife',
        label: 'victim victim-a',
      },
      {
        identifier: '001',
        tags: 'x, y',
        'victims:name': 'victim-b',
        'victims:age': 44,
        label: 'victim victim-b',
      },
    ]);
  });

  it('keeps one row when there is nothing to expand', async () => {
    const rows = await restructureData(
      [{ identifier: '002', victims: [] }, { identifier: '003' }],
      config,
      uid,
      {}
    );

    expect(rows).toEqual([
      { identifier: '002', label: 'victim -' },
      { identifier: '003', label: 'victim -' },
    ]);
  });
});

describe('relation value formatting', () => {
  it('formats relation columns like regular columns', async () => {
    const config = {
      columns: [],
      relation: {
        victims: {
          column: ['born', 'foundAt', 'meta'],
          relation: { weapon: { column: ['seizedOn'] } },
        },
      },
    };
    const victim = {
      born: '1990-01-02',
      foundAt: '2026-08-03T10:00:00.000Z',
      meta: { a: 1 },
      weapon: { seizedOn: '2026-08-04' },
    };
    const rows = await restructureData(
      [{ victims: [victim, { ...victim, born: null }] }],
      config,
      uid,
      { timeZone: 'Europe/Berlin' }
    );

    expect(rows[0]).toEqual({
      'victims:born': '02.01.1990, ',
      'victims:foundAt': '03.08.2026 12:00, 03.08.2026 12:00',
      'victims:meta': '{"a":1}, {"a":1}',
      weapon: '04.08.2026, 04.08.2026',
    });
  });
});

describe('relation with multiple configured columns', () => {
  it('splits every configured column into its own cell, not just the first', async () => {
    const config = {
      columns: ['title'],
      relation: { category: { column: ['name', 'id', 'slug'] } },
    };
    const rows = await restructureData(
      [{ title: 'Hi', category: { id: 3, name: 'News', slug: 'news' } }],
      config,
      uid,
      {}
    );

    expect(rows[0]).toEqual({
      title: 'Hi',
      'category:name': 'News',
      'category:id': 3,
      'category:slug': 'news',
    });
    expect(expectedColumns(config)).toEqual([
      'title',
      'category:name',
      'category:id',
      'category:slug',
    ]);
  });

  it('keeps writing to the relation key when only one column is configured', async () => {
    const config = {
      columns: ['title'],
      relation: { category: { column: ['id'] } },
    };
    const rows = await restructureData([{ title: 'Hi', category: { id: 3 } }], config, uid, {});

    expect(rows[0]).toEqual({ title: 'Hi', category: 3 });
    expect(expectedColumns(config)).toEqual(['title', 'category']);
  });

  it('collects each configured column across every item in a to-many relation', async () => {
    const config = {
      columns: ['title'],
      relation: { tags: { column: ['name', 'id'] } },
    };
    const rows = await restructureData(
      [
        {
          title: 'Hi',
          tags: [
            { id: 1, name: 'a' },
            { id: 2, name: 'b' },
          ],
        },
      ],
      config,
      uid,
      {}
    );

    expect(rows[0]).toEqual({ title: 'Hi', 'tags:name': 'a, b', 'tags:id': '1, 2' });
  });
});

describe('relation list value preservation', () => {
  const records = [
    { id: 1, name: 'Same', score: 0, active: false },
    { id: 2, name: 'Same', score: 5, active: true },
    { id: 3, name: null, score: null },
    { id: 4, name: '', active: false },
    { id: 5, score: 0, active: true },
  ];
  const tagConfig = { column: ['id', 'name', 'score', 'active'] };
  const expected = {
    'tags:id': '1, 2, 3, 4, 5',
    'tags:name': 'Same, Same, , , ',
    'tags:score': '0, 5, , , 0',
    'tags:active': 'false, true, , false, true',
  };

  it('preserves duplicates, falsy values, and missing fields in corresponding positions', async () => {
    const rows = await restructureData(
      [{ tags: records }],
      { columns: [], relation: { tags: tagConfig } },
      uid,
      {}
    );

    expect(rows).toEqual([expected]);
  });

  it.each(['to-one', 'to-many'])('preserves nested %s relation values across parents', async (kind) => {
    const parents = records.map((record) => ({
      tags: kind === 'to-one' ? record : [record],
    }));
    const rows = await restructureData(
      [{ parents }],
      { columns: [], relation: { parents: { column: [], relation: { tags: tagConfig } } } },
      uid,
      {}
    );

    expect(rows[0]).toMatchObject(expected);
  });

  it('keeps placeholders for missing and empty nested relations', async () => {
    const rows = await restructureData(
      [{ parents: [{}, { tags: records[0] }, { tags: null }, { tags: [] }, { tags: records[1] }] }],
      { columns: [], relation: { parents: { column: [], relation: { tags: tagConfig } } } },
      uid,
      {}
    );

    expect(rows[0]).toMatchObject({
      'tags:id': ', 1, , , 2',
      'tags:name': ', Same, , , Same',
      'tags:score': ', 0, , , 5',
      'tags:active': ', false, , , true',
    });
  });

  it('preserves values under the relation name for single-column lists', async () => {
    const rows = await restructureData(
      [{ tags: [{ value: 0 }, { value: false }, {}, { value: 'Same' }, { value: 'Same' }] }],
      { columns: [], relation: { tags: { column: ['value'] } } },
      uid,
      {}
    );

    expect(rows).toEqual([{ tags: '0, false, , Same, Same' }]);
  });

  it('keeps empty or null relations blank', async () => {
    const rows = await restructureData(
      [{ tags: [] }, { tags: null }, {}],
      { columns: [], relation: { tags: tagConfig } },
      uid,
      {}
    );

    expect(rows).toEqual([{}, {}, {}]);
  });
});

describe('non-datetime values', () => {
  const run = (value: any, options = {}) =>
    restructureData([{ v: value }], { columns: ['v'] }, uid, options);

  it('formats a date-only field without shifting the day', async () => {
    const result = await run('2024-01-15', { timeZone: 'Pacific/Kiritimati' });

    expect(result[0].v).toBe('15.01.2024');
  });

  it('formats a time-only field', async () => {
    expect((await run('10:30:00.000'))[0].v).toBe('10:30');
  });

  it('honours dateOnlyFormat and timeFormat', async () => {
    expect((await run('2024-01-15', { dateOnlyFormat: 'yyyy/MM/dd' }))[0].v).toBe('2024/01/15');
    expect((await run('10:30:00.000', { timeFormat: 'HH:mm:ss' }))[0].v).toBe('10:30:00');
  });

  it('still formats full datetimes with the timezone', async () => {
    const result = await run('2024-01-15T23:30:00.000Z', { timeZone: 'Europe/Berlin' });

    expect(result[0].v).toBe('16.01.2024 00:30');
  });

  it('serializes objects as JSON instead of [object Object]', async () => {
    expect((await run({ a: 1 }))[0].v).toBe('{"a":1}');
  });

  it('serializes arrays of objects instead of dropping them', async () => {
    expect((await run([{ a: 1 }, { a: 2 }]))[0].v).toBe('[{"a":1},{"a":2}]');
  });

  it('still joins arrays of scalars', async () => {
    expect((await run(['a', 'b']))[0].v).toBe('a, b');
  });

  it('leaves scalars alone', async () => {
    expect((await run(0))[0].v).toBe(0);
    expect((await run(false))[0].v).toBe(false);
    expect((await run('plain'))[0].v).toBe('plain');
  });
});
