import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Core } from '@strapi/strapi';

import { validatePluginConfig } from './problems';

const log = { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() };

const fakeStrapi = (userConfig: unknown, contentTypes: Record<string, any> = {}) =>
  ({
    config: { get: () => userConfig },
    store: () => ({ get: async (): Promise<unknown> => null }),
    contentTypes,
    getModel: (uid: string) => contentTypes[uid],
    log,
  }) as unknown as Core.Strapi;

const article = {
  kind: 'collectionType',
  attributes: {
    title: { type: 'string' },
    createdAt: { type: 'datetime' },
    author: { type: 'relation', relation: 'oneToOne', target: 'api::author.author' },
    gallery: { type: 'media', multiple: true },
  },
};

const author = {
  attributes: {
    name: { type: 'string' },
    boss: { type: 'relation', relation: 'oneToOne', target: 'api::author.author' },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('validatePluginConfig', () => {
  it('stays silent for a valid config', async () => {
    await validatePluginConfig(
      fakeStrapi(
        {
          config: {
            'api::article.article': {
              columns: ['title', 'createdAt', 'id', 'documentId'],
              relation: { author: { column: ['name'] }, gallery: { column: ['name'] } },
              expand: 'gallery',
            },
          },
        },
        { 'api::article.article': article }
      )
    );

    expect(log.error).not.toHaveBeenCalled();
    expect(log.warn).not.toHaveBeenCalled();
  });

  it.each([
    ['no config', undefined, 'or in the admin under Settings'],
    ['an empty config', { config: {} }, 'or in the admin under Settings'],
    ['no config and no settings page', { settingsPage: false }, 'config/csv-exporter.ts.'],
  ])('warns about %s', async (_label, userConfig, hint) => {
    await validatePluginConfig(fakeStrapi(userConfig));
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining(hint));
  });

  it('reports an unknown content type', async () => {
    await validatePluginConfig(fakeStrapi({ config: { 'api::nope.nope': { columns: ['x'] } } }));
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining('Unknown content type'));
  });

  it('reports a content type without columns', async () => {
    await validatePluginConfig(
      fakeStrapi({ config: { 'api::article.article': {} } }, { 'api::article.article': article })
    );
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining('no "columns"'));
  });

  it('reports unknown columns', async () => {
    await validatePluginConfig(
      fakeStrapi(
        { config: { 'api::article.article': { columns: ['title', 'nope'] } } },
        { 'api::article.article': article }
      )
    );
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining('unknown column(s): nope.'));
  });

  it('reports a relation declared on a non-relation field', async () => {
    await validatePluginConfig(
      fakeStrapi(
        { config: { 'api::article.article': { columns: ['title'], relation: { title: {} } } } },
        { 'api::article.article': article }
      )
    );
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining('not a relation'));
  });

  it('reports only the ordered columns that are not exported', async () => {
    await validatePluginConfig(
      fakeStrapi(
        {
          ignore: ['createdAt'],
          config: {
            'api::article.article': {
              columns: ['title', 'createdAt'],
              relation: { author: { column: ['name', 'id'] } },
              customColumns: { slug: { column: () => 'x' } },
              order: ['author', 'author:id', 'slug', 'createdAt', 'nope'],
            },
          },
        },
        { 'api::article.article': article }
      )
    );

    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('not exported: nope.'));
  });

  it.each([
    ['victims', 'not configured under "relation"'],
    ['author', 'holds a single entry'],
  ])('reports that "%s" cannot be expanded', async (expand, message) => {
    await validatePluginConfig(
      fakeStrapi(
        {
          config: {
            'api::article.article': {
              columns: ['title'],
              relation: { author: { column: ['name'] } },
              expand,
            },
          },
        },
        { 'api::article.article': article }
      )
    );

    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining(message));
  });

  it('warns when a single type is configured', async () => {
    await validatePluginConfig(
      fakeStrapi(
        { config: { 'api::home.home': { columns: ['title'] } } },
        { 'api::home.home': { ...article, kind: 'singleType' } }
      )
    );
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('singleType'));
  });

  it('keeps going after a bad entry', async () => {
    await validatePluginConfig(
      fakeStrapi(
        {
          config: {
            'api::nope.nope': { columns: ['x'] },
            'api::article.article': { columns: ['title', 'alsoNope'] },
          },
        },
        { 'api::article.article': article }
      )
    );

    expect(log.error).toHaveBeenCalledWith(expect.stringContaining('Unknown content type'));
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining('alsoNope'));
  });

  it('reports nested unknown columns and relations listed as columns', async () => {
    await validatePluginConfig(
      fakeStrapi(
        {
          config: {
            'api::article.article': {
              columns: ['title', 'gallery'],
              relation: { author: { column: ['nme'], relation: { boss: { column: ['salry'] } } } },
            },
          },
        },
        { 'api::article.article': article, 'api::author.author': author }
      )
    );

    expect(log.error.mock.calls.map(([message]) => message)).toEqual([
      expect.stringContaining('as columns: gallery.'),
      expect.stringContaining('"author" lists unknown column(s): nme.'),
      expect.stringContaining('"author:boss" lists unknown column(s): salry.'),
    ]);
  });
});
