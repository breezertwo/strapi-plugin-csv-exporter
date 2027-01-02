import { describe, expect, it } from 'vitest';
import type { Core } from '@strapi/strapi';

import { getExporterConfig, resolveExports } from './exports';

const uid = 'api::article.article';

describe('resolveExports', () => {
  it('replaces the whole entry with its edit, except for what only code can define', () => {
    const filter = { title: { $ne: null } };
    const edit = { columns: ['slug'], status: 'published' as const };

    const definition = resolveExports(
      { [uid]: { dropdownLabel: 'Articles', columns: ['title'], order: ['title'], filter } },
      { version: 1, edits: { [uid]: { ...edit, filter: {} } as typeof edit } }
    ).get(uid);

    expect(definition).toMatchObject({ source: 'edited', query: { columns: ['slug'] } });
    expect(definition.config).toEqual({ ...edit, filter });
  });

  it('fetches what the code entry needs for its custom columns, at any depth', () => {
    const { config, query } = resolveExports(
      {
        [uid]: {
          columns: ['title'],
          relation: {
            author: { column: ['name'], relation: { team: { column: ['name'] } } },
            tags: { column: ['name'] },
          },
          expand: 'tags',
          customColumns: { byline: { column: () => 'x' } },
        },
      },
      {
        version: 1,
        edits: {
          [uid]: {
            columns: ['slug'],
            relation: {
              author: { column: ['email'], relation: { team: { column: ['city'] } } },
              category: { column: ['name'] },
            },
            expand: 'category',
          },
        },
      }
    ).get(uid);

    expect(query.columns).toEqual(['slug', 'title']);
    expect(query.relation).toMatchObject({
      author: { column: ['email', 'name'], relation: { team: { column: ['city', 'name'] } } },
      tags: { column: ['name'] },
      category: { column: ['name'] },
    });
    expect(config.expand).toBe('tags');
    expect(Object.keys(config.relation)).toEqual(['author', 'category']);
  });

  it('fetches the fields of templates without exporting them', () => {
    const { config, query } = resolveExports(
      {},
      {
        version: 1,
        exports: {
          x: {
            uid,
            columns: ['title'],
            relation: { author: { column: ['name'] } },
            templateColumns: { Info: '{slug}: {author.email}, {author.team.city}' },
          },
        },
      }
    ).get('x');

    expect(query).toMatchObject({
      columns: ['title', 'slug'],
      relation: { author: { column: ['name', 'email'], relation: { team: { column: ['city'] } } } },
    });
    expect(config.relation).toEqual({ author: { column: ['name'] } });
  });

  it('ignores the edit of an export that was removed from code', () => {
    const exports = resolveExports({}, { version: 1, edits: { [uid]: { columns: ['title'] } } });

    expect(exports.size).toBe(0);
  });
});

describe('getExporterConfig', () => {
  it('lets saved settings change the formats but not the safeguards', async () => {
    const strapi = {
      config: {
        get: () => ({ config: {}, dateFormat: 'dd.MM.yyyy', ignore: ['secret'], maxRows: 10 }),
      },
      store: () => ({
        get: async () => ({
          options: { dateFormat: 'yyyy', ignore: [], maxRows: 99, escapeFormulas: false },
        }),
      }),
    } as unknown as Core.Strapi;

    await expect(getExporterConfig(strapi)).resolves.toMatchObject({
      dateFormat: 'yyyy',
      ignore: ['secret'],
      maxRows: 10,
      escapeFormulas: true,
    });
  });
});
