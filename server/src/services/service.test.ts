import { describe, expect, it, vi } from 'vitest';
import { errors } from '@strapi/utils';
import type { Core } from '@strapi/strapi';
import type { Context } from 'koa';

import service from './service';

const uid = 'api::article.article';

const savedSettings =
  (settings: unknown = null) =>
  () => ({ get: async () => settings });

const fakeStrapi = () =>
  ({
    config: { get: () => ({ config: { [uid]: { columns: ['title'] } } }) },
    contentTypes: { [uid]: { kind: 'collectionType', attributes: { title: { type: 'string' } } } },
    log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
    store: savedSettings(),
    documents: vi.fn(() => {
      throw new Error('documents() must not be called for an invalid uid');
    }),
    plugin: vi.fn(() => {
      throw new Error('plugin() must not be called for an invalid uid');
    }),
  }) as unknown as Core.Strapi;

const locales = [
  { name: 'English (en)', code: 'en' },
  { name: 'German (de)', code: 'de' },
];

const fakePlugin =
  ({
    canRead = true,
    sanitize = (row: any) => row,
    allowFields,
  }: {
    canRead?: boolean;
    sanitize?: (row: any) => any;
    allowFields?: string[];
  } = {}) =>
  (name: string) =>
    name === 'content-manager'
      ? {
          service: () => ({
            create: () => ({
              cannot: { read: () => !canRead },
              sanitizeOutput: async (row: any) => sanitize(row),
              sanitizeQuery: async ({ fields }: any) => ({
                fields: allowFields
                  ? fields.filter((f: string) => allowFields.includes(f))
                  : fields,
              }),
            }),
          }),
        }
      : {
          service: () => ({
            find: async () => locales,
            getDefaultLocale: async () => 'en',
            setIsDefault: async (input: any[]) => input,
          }),
        };

const readCsv = async (body: any) => {
  const chunks: string[] = [];
  for await (const chunk of body) chunks.push(String(chunk));
  return chunks.join('');
};

const fakeCtx = (query: Record<string, unknown>) =>
  ({
    query,
    state: { userAbility: {} },
    badRequest: vi.fn(),
    throw: vi.fn(),
    set: vi.fn(),
  }) as unknown as Context;

describe.each(['getTableData', 'downloadCSV'] as const)('%s', (method) => {
  const invoke = (query: Record<string, unknown>) => {
    const strapi = fakeStrapi();
    const ctx = fakeCtx(query);

    return { strapi, ctx, result: service({ strapi })[method](ctx) };
  };

  it('throws a ValidationError for an unconfigured uid', async () => {
    const { result } = invoke({ id: 'api::secret.secret' });

    await expect(result).rejects.toBeInstanceOf(errors.ValidationError);
  });

  it('throws a ValidationError when the uid is missing', async () => {
    const { result } = invoke({});

    await expect(result).rejects.toThrow(/Missing required query parameter/);
  });

  it('does not resolve with undefined, which Koa would turn into a 204', async () => {
    const { result } = invoke({ id: 'api::secret.secret' });

    await expect(result).rejects.toBeDefined();
  });

  it('does not fall back to ctx.badRequest', async () => {
    const { ctx, result } = invoke({ id: 'api::secret.secret' });

    await result.catch(() => {});
    expect(ctx.badRequest).not.toHaveBeenCalled();
  });

  it('is not swallowed and rethrown as a 500', async () => {
    const { ctx, strapi, result } = invoke({ id: 'api::secret.secret' });

    await result.catch(() => {});
    expect(ctx.throw).not.toHaveBeenCalled();
    expect(strapi.log.error).not.toHaveBeenCalled();
  });

  it('rejects before doing any i18n or database work', async () => {
    const { result } = invoke({ id: 'api::secret.secret' });

    await expect(result).rejects.toBeInstanceOf(errors.ValidationError);
  });
});

describe('getDropdownValues without i18n', () => {
  const noI18nStrapi = () =>
    ({
      config: { get: () => ({ config: { [uid]: { columns: ['title'] } } }) },
      contentTypes: {
        [uid]: { kind: 'collectionType', info: { displayName: 'Article' }, attributes: {} },
      },
      log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
      store: savedSettings(),
      plugin: (name: string) => (name === 'content-manager' ? fakePlugin()(name) : undefined),
    }) as unknown as Core.Strapi;

  it('still lists the configured content types', async () => {
    const strapi = noI18nStrapi();
    const result = await service({ strapi }).getDropdownValues(fakeCtx({}));

    expect(result.contentTypes).toEqual([
      { label: 'Article', value: uid, localized: false, fileName: 'article' },
    ]);
  });

  it('reports no locales instead of failing', async () => {
    const strapi = noI18nStrapi();
    const result = await service({ strapi }).getDropdownValues(fakeCtx({}));

    expect(result.locales).toEqual([]);
    expect(result.defaultLocale).toBe('en');
  });

  it('does not log an error or throw a 500', async () => {
    const strapi = noI18nStrapi();
    const ctx = fakeCtx({});

    await service({ strapi }).getDropdownValues(ctx);

    expect(strapi.log.error).not.toHaveBeenCalled();
    expect(ctx.throw).not.toHaveBeenCalled();
  });
});

describe('locale handling', () => {
  const localizedUid = uid;
  const plainUid = 'api::setting.setting';

  const spyStrapi = () => {
    const calls: { findMany: any[]; count: any[] } = { findMany: [], count: [] };

    const strapi = {
      config: {
        get: () => ({
          config: {
            [localizedUid]: { columns: ['title'] },
            [plainUid]: { columns: ['title'] },
          },
        }),
      },
      contentTypes: {
        [localizedUid]: { kind: 'collectionType', attributes: { title: { type: 'string' } } },
        [plainUid]: { kind: 'collectionType', attributes: { title: { type: 'string' } } },
      },
      log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
      store: savedSettings(),
      documents: () => ({
        findMany: async (params: any) => {
          calls.findMany.push(params);
          return [];
        },
        count: async (params: any) => {
          calls.count.push(params);
          return 0;
        },
      }),
      plugin: fakePlugin(),
    } as unknown as Core.Strapi;

    return { strapi, calls };
  };

  it.each([
    ['getTableData', 'getTableData' as const],
    ['downloadCSV', 'downloadCSV' as const],
  ])('%s passes locale as a param, not a filter', async (_label, method) => {
    const { strapi, calls } = spyStrapi();

    const result = await service({ strapi })[method](
      fakeCtx({ id: plainUid, locale: 'de', sortOrder: ['title'] })
    );
    if (method === 'downloadCSV') await readCsv(result);

    expect(calls.findMany[0].locale).toBe('de');
    expect(calls.findMany[0].filters).not.toHaveProperty('locale');
  });

  it('keeps the configured filters alongside the locale param', async () => {
    const { strapi, calls } = spyStrapi();

    await service({ strapi }).getTableData(fakeCtx({ id: localizedUid, locale: 'de' }));

    expect(calls.findMany[0]).toMatchObject({ locale: 'de' });
    expect(calls.findMany[0].filters).toEqual({});
  });

  it('counts with the same locale', async () => {
    const { strapi, calls } = spyStrapi();

    await service({ strapi }).getTableData(fakeCtx({ id: plainUid, locale: 'de' }));

    expect(calls.count[0]).toMatchObject({ locale: 'de' });
  });

  it('falls back to the default locale when none is requested', async () => {
    const { strapi, calls } = spyStrapi();

    await service({ strapi }).getTableData(fakeCtx({ id: plainUid }));

    expect(calls.findMany[0].locale).toBe('en');
  });
});

describe('row count', () => {
  const filteredUid = 'api::article.article';

  const spyStrapi = (contentTypeConfig: Record<string, unknown>) => {
    const calls: { findMany: any[]; count: any[] } = { findMany: [], count: [] };

    const strapi = {
      config: { get: () => ({ config: { [filteredUid]: contentTypeConfig } }) },
      contentTypes: {
        [filteredUid]: {
          kind: 'collectionType',
          attributes: { title: { type: 'string' }, createdAt: { type: 'datetime' } },
        },
      },
      log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
      store: savedSettings(),
      documents: () => ({
        findMany: async (params: any) => {
          calls.findMany.push(params);
          return [];
        },
        count: async (params: any) => {
          calls.count.push(params);
          return 0;
        },
      }),
      plugin: fakePlugin(),
    } as unknown as Core.Strapi;

    return { strapi, calls };
  };

  it('counts with the configured filters', async () => {
    const { strapi, calls } = spyStrapi({
      columns: ['title'],
      filter: { title: { $contains: 'Hello' } },
    });

    await service({ strapi }).getTableData(fakeCtx({ id: filteredUid }));

    expect(calls.count[0].filters).toEqual({ title: { $contains: 'Hello' } });
  });

  it('counts the same set the rows come from', async () => {
    const { strapi, calls } = spyStrapi({
      columns: ['title'],
      filter: { title: { $contains: 'Hello' } },
      status: 'published',
    });

    await service({ strapi }).getTableData(fakeCtx({ id: filteredUid }));

    expect(calls.count[0].filters).toEqual(calls.findMany[0].filters);
    expect(calls.count[0].status).toBe(calls.findMany[0].status);
    expect(calls.count[0].locale).toBe(calls.findMany[0].locale);
  });

  it('counts with the configured status', async () => {
    const { strapi, calls } = spyStrapi({ columns: ['title'], status: 'published' });

    await service({ strapi }).getTableData(fakeCtx({ id: filteredUid }));

    expect(calls.count[0].status).toBe('published');
  });

  it('defaults the counted status to draft like the query does', async () => {
    const { strapi, calls } = spyStrapi({ columns: ['title'] });

    await service({ strapi }).getTableData(fakeCtx({ id: filteredUid }));

    expect(calls.count[0].status).toBe('draft');
  });

  it('does not count with pagination params', async () => {
    const { strapi, calls } = spyStrapi({ columns: ['title'] });

    await service({ strapi }).getTableData(fakeCtx({ id: filteredUid, limit: '5', offset: '10' }));

    expect(calls.count[0]).not.toHaveProperty('limit');
    expect(calls.count[0]).not.toHaveProperty('start');
    expect(calls.findMany[0]).toMatchObject({ limit: 5, start: 10 });
    expect(calls.findMany[0]).not.toHaveProperty('offset');
  });

  it('drops filters on fields that do not exist', async () => {
    const { strapi, calls } = spyStrapi({
      columns: ['title'],
      filter: { title: { $eq: 'a' }, ghost: { $eq: 'b' } },
    });

    await service({ strapi }).getTableData(fakeCtx({ id: filteredUid }));

    expect(calls.count[0].filters).toEqual({ title: { $eq: 'a' } });
  });
});

describe('column set', () => {
  const columnUid = 'api::article.article';

  const spyStrapi = (
    contentTypeConfig: Record<string, unknown>,
    rows: any[],
    ignore?: string[]
  ) => {
    const strapi = {
      config: { get: () => ({ config: { [columnUid]: contentTypeConfig }, ignore }) },
      contentTypes: {
        [columnUid]: {
          kind: 'collectionType',
          attributes: { title: { type: 'string' }, subtitle: { type: 'string' } },
        },
      },
      log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
      store: savedSettings(),
      documents: () => ({
        findMany: async () => rows,
        count: async () => rows.length,
      }),
      plugin: fakePlugin(),
    } as unknown as Core.Strapi;

    return strapi;
  };

  it('reports a column that is null on the visible page', async () => {
    const strapi = spyStrapi({ columns: ['title', 'subtitle'] }, [{ title: 'Hi' }]);

    const result = await service({ strapi }).getTableData(fakeCtx({ id: columnUid }));

    expect(result.columns).toEqual(['title', 'subtitle']);
  });

  it('reports columns even when the page is empty', async () => {
    const strapi = spyStrapi({ columns: ['title', 'subtitle'] }, []);

    const result = await service({ strapi }).getTableData(fakeCtx({ id: columnUid }));

    expect(result.columns).toEqual(['title', 'subtitle']);
  });

  it('honours ignore in the reported columns', async () => {
    const strapi = spyStrapi({ columns: ['title', 'subtitle'] }, [{ title: 'Hi' }], ['subtitle']);

    const result = await service({ strapi }).getTableData(fakeCtx({ id: columnUid }));

    expect(result.columns).toEqual(['title']);
  });

  it('exports a column that is null in every row', async () => {
    const strapi = spyStrapi({ columns: ['title', 'subtitle'] }, [{ title: 'Hi' }]);

    const csv = await readCsv(
      await service({ strapi }).downloadCSV(
        fakeCtx({ id: columnUid, sortOrder: ['title', 'subtitle'] })
      )
    );

    expect(csv).toContain('Title,Subtitle');
    expect(csv).toContain('Hi,');
  });
});

describe('admin permissions', () => {
  const permUid = 'api::article.article';

  const makeStrapi = (pluginDouble: any, rows: any[] = [{ title: 'Hi', secret: 'shh' }]) =>
    ({
      config: {
        get: () => ({ config: { [permUid]: { columns: ['title', 'createdAt', 'secret'] } } }),
      },
      contentTypes: {
        [permUid]: {
          kind: 'collectionType',
          info: { displayName: 'Article' },
          attributes: {
            title: { type: 'string' },
            createdAt: { type: 'datetime' },
            secret: { type: 'string' },
          },
        },
      },
      log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
      store: savedSettings(),
      documents: () => ({ findMany: async () => rows, count: async () => rows.length }),
      plugin: pluginDouble,
    }) as unknown as Core.Strapi;

  it.each(['getTableData', 'downloadCSV'] as const)(
    '%s is forbidden without Content-Manager read access',
    async (method) => {
      const strapi = makeStrapi(fakePlugin({ canRead: false }));

      await expect(
        service({ strapi })[method](fakeCtx({ id: permUid, sortOrder: ['title'] }))
      ).rejects.toBeInstanceOf(errors.ForbiddenError);
    }
  );

  it('denies when the request carries no userAbility', async () => {
    const strapi = makeStrapi(fakePlugin());
    const ctx = { query: { id: permUid }, state: {}, throw: vi.fn() } as unknown as Context;

    await expect(service({ strapi }).getTableData(ctx)).rejects.toBeInstanceOf(
      errors.ForbiddenError
    );
  });

  it('omits fields the role may not read', async () => {
    const strapi = makeStrapi(fakePlugin({ allowFields: ['title', 'createdAt'] }));

    const csv = await readCsv(
      await service({ strapi }).downloadCSV(
        fakeCtx({ id: permUid, sortOrder: ['title', 'secret'] })
      )
    );

    expect(csv).toContain('Title');
    expect(csv).not.toContain('Secret');
    expect(csv).not.toContain('shh');
  });

  it('omits unreadable fields from the table columns too', async () => {
    const strapi = makeStrapi(fakePlugin({ allowFields: ['title', 'createdAt'] }));

    const result = await service({ strapi }).getTableData(fakeCtx({ id: permUid }));

    expect(result.columns).toEqual(['title', 'createdAt']);
  });

  it('omits template columns that use a field the role may not read', async () => {
    const strapi = makeStrapi(fakePlugin({ allowFields: ['title'] }));
    strapi.store = savedSettings({
      exports: {
        x: {
          uid: permUid,
          columns: ['title'],
          templateColumns: { Shown: '<{title}>', Hidden: '{title} {secret ?? "no secret"}' },
        },
      },
    }) as unknown as Core.Strapi['store'];

    const result = await service({ strapi }).getTableData(fakeCtx({ id: 'x' }));

    expect(result.columns).toEqual(['title', 'Shown']);
    expect(result.data).toEqual([{ title: 'Hi', Shown: '<Hi>' }]);
  });

  it('does not send the values of hidden columns to the preview', async () => {
    const strapi = makeStrapi(fakePlugin({ allowFields: ['title'] }));

    const result = await service({ strapi }).getTableData(fakeCtx({ id: permUid }));

    expect(result.data).toEqual([{ title: 'Hi' }]);
  });

  it('keeps createdAt for a role with field restrictions', async () => {
    const strapi = makeStrapi(
      fakePlugin({
        allowFields: ['title', 'createdAt'],
        sanitize: ({ secret, ...rest }: any) => rest,
      }),
      [{ title: 'Hi', createdAt: '2024-01-15T10:00:00.000Z', secret: 'shh' }]
    );

    const result = await service({ strapi }).getTableData(fakeCtx({ id: permUid }));

    expect(result.columns).toContain('createdAt');
    expect(result.columns).not.toContain('secret');
  });

  it('keeps every column for a role without field restrictions', async () => {
    const strapi = makeStrapi(fakePlugin());

    const result = await service({ strapi }).getTableData(fakeCtx({ id: permUid }));

    expect(result.columns).toEqual(['title', 'createdAt', 'secret']);
  });

  it('hides unreadable content types from the dropdown', async () => {
    const strapi = makeStrapi(fakePlugin({ canRead: false }));

    const result = await service({ strapi }).getDropdownValues(fakeCtx({}));

    expect(result.contentTypes).toEqual([]);
  });
});

describe('dropdown content type matching', () => {
  it('does not offer a content type whose uid merely contains a configured one', async () => {
    const strapi = {
      config: { get: () => ({ config: { 'api::post.post': { columns: ['title'] } } }) },
      contentTypes: {
        'api::post.post': { kind: 'collectionType', info: { displayName: 'Post' }, attributes: {} },
        'api::post.post-archive': {
          kind: 'collectionType',
          info: { displayName: 'Post Archive' },
          attributes: {},
        },
      },
      log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
      store: savedSettings(),
      plugin: fakePlugin(),
    } as unknown as Core.Strapi;

    const result = await service({ strapi }).getDropdownValues(fakeCtx({}));

    expect(result.contentTypes).toEqual([
      { label: 'Post', value: 'api::post.post', localized: false, fileName: 'post' },
    ]);
  });

  it('skips a configured uid that is not a collection type', async () => {
    const strapi = {
      config: { get: () => ({ config: { 'api::home.home': { columns: ['title'] } } }) },
      contentTypes: { 'api::home.home': { kind: 'singleType', attributes: {} } },
      log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
      store: savedSettings(),
      plugin: fakePlugin(),
    } as unknown as Core.Strapi;

    const result = await service({ strapi }).getDropdownValues(fakeCtx({}));

    expect(result.contentTypes).toEqual([]);
  });
});

describe('streamed export', () => {
  const streamUid = 'api::article.article';

  const spyStrapi = (total: number, pluginConfig: Record<string, unknown> = {}) => {
    const rows = Array.from({ length: total }, (_, i) => ({
      title: `row${i}`,
      tags: [{ name: 'a' }, { name: 'b' }],
    }));
    const calls: { limit: number; start: number }[] = [];

    const strapi = {
      config: {
        get: () => ({ config: { [streamUid]: { columns: ['title'] } }, ...pluginConfig }),
      },
      contentTypes: {
        [streamUid]: { kind: 'collectionType', attributes: { title: { type: 'string' } } },
      },
      log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
      store: savedSettings(),
      documents: () => ({
        findMany: async ({ limit, start }: any) => {
          calls.push({ limit, start });
          return rows.slice(start, start + limit);
        },
        count: async () => rows.length,
      }),
      plugin: fakePlugin(),
    } as unknown as Core.Strapi;

    return { strapi, calls };
  };

  const download = (strapi: Core.Strapi) =>
    service({ strapi }).downloadCSV(fakeCtx({ id: streamUid, sortOrder: ['title'] }));

  it('fetches in batches instead of loading everything at once', async () => {
    const { strapi, calls } = spyStrapi(12, { batchSize: 5 });

    await readCsv(await download(strapi));

    expect(calls).toEqual([
      { limit: 5, start: 0 },
      { limit: 5, start: 5 },
      { limit: 5, start: 10 },
    ]);
  });

  it('exports every row across batches, with one header', async () => {
    const { strapi } = spyStrapi(12, { batchSize: 5 });

    const csv = await readCsv(await download(strapi));
    const lines = csv.replace(/^﻿/, '').trim().split('\r\n');

    expect(lines[0]).toBe('Title');
    expect(lines).toHaveLength(13);
    expect(lines[lines.length - 1]).toBe('row11');
  });

  it('stops at maxRows', async () => {
    const { strapi } = spyStrapi(100, { batchSize: 10, maxRows: 25 });

    const csv = await readCsv(await download(strapi));

    expect(csv.trim().split('\r\n')).toHaveLength(26);
  });

  it('counts expanded rows against maxRows across batches', async () => {
    const { strapi } = spyStrapi(10, {
      batchSize: 2,
      maxRows: 5,
      config: {
        [streamUid]: {
          columns: ['title'],
          relation: { tags: { column: ['name'] } },
          expand: 'tags',
        },
      },
    });

    const csv = await readCsv(await service({ strapi }).downloadCSV(fakeCtx({ id: streamUid })));

    expect(csv.trim().split('\r\n').slice(1)).toEqual([
      'row0,a',
      'row0,b',
      'row1,a',
      'row1,b',
      'row2,a',
    ]);
  });

  it('still emits a header when the collection is empty', async () => {
    const { strapi } = spyStrapi(0);

    const csv = await readCsv(await download(strapi));

    expect(csv.replace(/^﻿/, '')).toBe('Title\r\n');
  });

  it('closes the connection when fetching fails midway', async () => {
    const { strapi } = spyStrapi(3);
    const ctx = fakeCtx({ id: streamUid });
    ctx.res = { headersSent: true, destroy: vi.fn() } as unknown as Context['res'];
    strapi.documents = (() => ({
      findMany: async () => {
        throw new Error('boom');
      },
    })) as unknown as Core.Strapi['documents'];

    await expect(readCsv(await service({ strapi }).downloadCSV(ctx))).rejects.toThrow('boom');

    expect(ctx.res.destroy).toHaveBeenCalledOnce();
  });

  it('returns a stream rather than a buffered body', async () => {
    const { strapi } = spyStrapi(3);

    const body = await download(strapi);

    expect(typeof (body as any).pipe).toBe('function');
  });
});

describe('column set does not depend on the data', () => {
  const colUid = 'api::article.article';

  const makeStrapi = (rows: any[], allowFields?: string[]) =>
    ({
      config: {
        get: () => ({
          config: { [colUid]: { columns: ['title', 'secret'] } },
          batchSize: 1,
        }),
      },
      contentTypes: {
        [colUid]: {
          kind: 'collectionType',
          attributes: { title: { type: 'string' }, secret: { type: 'string' } },
        },
      },
      log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
      store: savedSettings(),
      documents: () => ({
        findMany: async ({ limit, start }: any) => rows.slice(start, start + limit),
        count: async () => rows.length,
      }),
      plugin: fakePlugin({
        allowFields,
        sanitize: ({ secret, ...rest }: any) => (allowFields ? rest : { secret, ...rest }),
      }),
    }) as unknown as Core.Strapi;

  it('omits a restricted field even when it is absent from the first batch', async () => {
    // The restricted field only appears in the second batch. Deciding the header from batch one
    // would have listed it.
    const rows = [{ title: 'a' }, { title: 'b', secret: 'shh' }];
    const strapi = makeStrapi(rows, ['title']);

    const csv = await readCsv(
      await service({ strapi }).downloadCSV(fakeCtx({ id: colUid, sortOrder: ['title', 'secret'] }))
    );

    expect(csv).not.toContain('Secret');
    expect(csv).not.toContain('shh');
  });

  it('keeps a permitted field that no row happens to populate', async () => {
    const strapi = makeStrapi([{ title: 'a' }]);

    const csv = await readCsv(
      await service({ strapi }).downloadCSV(fakeCtx({ id: colUid, sortOrder: ['title', 'secret'] }))
    );

    expect(csv).toContain('Title,Secret');
  });
});

describe('localized flag in the dropdown', () => {
  const makeStrapi = (localized: boolean) =>
    ({
      config: { get: () => ({ config: { [uid]: { columns: ['title'] } } }) },
      contentTypes: {
        [uid]: { kind: 'collectionType', info: { displayName: 'Article' }, attributes: {} },
      },
      log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
      store: savedSettings(),
      plugin: (name: string) =>
        name === 'content-manager'
          ? fakePlugin()(name)
          : {
              service: (service: string) =>
                service === 'content-types'
                  ? { isLocalizedContentType: () => localized }
                  : {
                      find: async () => locales,
                      getDefaultLocale: async () => 'en',
                      setIsDefault: async (input: any[]) => input,
                    },
            },
    }) as unknown as Core.Strapi;

  it.each([[true], [false]])('reports localized: %p', async (localized) => {
    const result = await service({ strapi: makeStrapi(localized) }).getDropdownValues(fakeCtx({}));

    expect(result.contentTypes[0]).toMatchObject({ value: uid, localized });
  });

  it('reports localized: false when i18n is unavailable', async () => {
    const strapi = {
      config: { get: () => ({ config: { [uid]: { columns: ['title'] } } }) },
      contentTypes: {
        [uid]: { kind: 'collectionType', info: { displayName: 'Article' }, attributes: {} },
      },
      log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
      store: savedSettings(),
      plugin: (name: string) => (name === 'content-manager' ? fakePlugin()(name) : undefined),
    } as unknown as Core.Strapi;

    const result = await service({ strapi }).getDropdownValues(fakeCtx({}));

    expect(result.contentTypes[0].localized).toBe(false);
  });
});

describe('several exports per content type', () => {
  const crimeUid = 'api::crime.crime';
  const victims = [{ name: 'Ann' }, { name: 'Bob' }];

  const makeStrapi = (settings?: unknown, total = 1) => {
    const findMany = vi.fn(async (_params: any) => [
      { identifier: '001', place: 'Berlin', victims },
    ]);
    const strapi = {
      config: {
        get: () => ({
          config: {
            [crimeUid]: {
              columns: ['identifier'],
              relation: { victims: { column: ['name'] } },
              expand: 'victims',
              customColumns: {
                summary: { column: (item: any) => `${item.identifier}: ${item.victims.name}` },
              },
            },
            'crimes-short': { uid: crimeUid, columns: ['identifier'] },
          },
        }),
      },
      contentTypes: {
        [crimeUid]: {
          kind: 'collectionType',
          info: { displayName: 'Crime' },
          attributes: { identifier: { type: 'string' }, place: { type: 'string' } },
        },
      },
      log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
      store: savedSettings(settings),
      documents: () => ({ findMany, count: async () => total }),
      plugin: fakePlugin(),
    } as unknown as Core.Strapi;

    return { strapi, findMany };
  };

  it('lists the exports from code and the admin', async () => {
    const { strapi } = makeStrapi({
      exports: {
        'f3b1-42': { uid: crimeUid, dropdownLabel: 'Fälle & Orte', columns: ['identifier'] },
      },
    });

    const { contentTypes } = await service({ strapi }).getDropdownValues(fakeCtx({}));

    expect(contentTypes.map(({ label, value, fileName }) => [label, value, fileName])).toEqual([
      ['Crime', crimeUid, 'crime'],
      ['crimes-short', 'crimes-short', 'crimes-short'],
      ['Fälle & Orte', 'f3b1-42', 'fälle-orte'],
    ]);
  });

  it('exports the definition that was asked for', async () => {
    const { strapi } = makeStrapi();

    const csv = await readCsv(
      await service({ strapi }).downloadCSV(fakeCtx({ id: 'crimes-short' }))
    );

    expect(csv).toBe('\uFEFFIdentifier\r\n001\r\n');
  });

  it('distinguishes source entries on the page from expanded rows and the total', async () => {
    const { strapi } = makeStrapi(undefined, 3);
    const exporter = service({ strapi });

    const expanded = await exporter.getTableData(fakeCtx({ id: crimeUid, limit: '1' }));
    expect(expanded).toMatchObject({ count: 3, expandedFrom: 1 });
    expect(expanded.data).toHaveLength(2);

    const plain = await exporter.getTableData(fakeCtx({ id: 'crimes-short', limit: '1' }));
    expect(plain).not.toHaveProperty('expandedFrom');
    expect(plain.count).toBe(3);
  });

  it.each(['getTableData', 'downloadCSV'] as const)(
    '%s rejects a saved export whose column no longer exists before fetching anything',
    async (method) => {
      const { strapi, findMany } = makeStrapi({
        exports: { x: { uid: crimeUid, dropdownLabel: 'X', columns: ['identifier', 'renamed'] } },
      });

      await expect(service({ strapi })[method](fakeCtx({ id: 'x' }))).rejects.toThrow(
        /has to be updated in the settings.*unknown column\(s\): renamed/
      );
      expect(findMany).not.toHaveBeenCalled();
    }
  );

  it('keeps custom columns working after the admin removed what they read', async () => {
    const { strapi, findMany } = makeStrapi({ edits: { [crimeUid]: { columns: ['place'] } } });

    const result = await service({ strapi }).getTableData(fakeCtx({ id: crimeUid }));

    expect(findMany.mock.calls[0][0]).toMatchObject({
      fields: ['place', 'identifier'],
      populate: { victims: { fields: ['name'] } },
    });
    expect(result.data).toEqual([
      { place: 'Berlin', summary: '001: Ann' },
      { place: 'Berlin', summary: '001: Bob' },
    ]);
  });
});
