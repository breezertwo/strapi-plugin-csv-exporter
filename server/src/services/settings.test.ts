import { describe, expect, it } from 'vitest';
import { errors } from '@strapi/utils';
import type { Core } from '@strapi/strapi';

import settings from './settings';

const uid = 'api::article.article';

const relation = (target: string) => ({ type: 'relation', relation: 'manyToOne', target });
const contentType = (attributes: Record<string, any>, extra = {}) => ({
  modelType: 'contentType',
  kind: 'collectionType',
  attributes,
  ...extra,
});

const makeService = (entry: Record<string, unknown> = {}) => {
  const contentTypes: Record<string, any> = {
    [uid]: contentType({
      title: { type: 'string' },
      slug: { type: 'string' },
      ignored: { type: 'string' },
      author: relation('api::author.author'),
      audit: relation('api::audit.audit'),
    }),
    'api::author.author': contentType({ name: { type: 'string' } }),
    'api::audit.audit': contentType(
      { ip: { type: 'string' }, token: { type: 'string' } },
      { pluginOptions: { 'content-manager': { visible: false } } }
    ),
  };
  let stored: any = null;

  const strapi = {
    config: {
      get: () => ({ ignore: ['ignored'], config: { [uid]: { columns: ['title'], ...entry } } }),
    },
    contentTypes,
    getModel: (model: string) => contentTypes[model],
    store: () => ({
      get: async () => stored,
      set: async ({ value }: any) => {
        stored = JSON.parse(JSON.stringify(value));
      },
    }),
  } as unknown as Core.Strapi;

  return { service: settings({ strapi }), stored: () => stored };
};

const template = (source: string) => ({ columns: ['title'], templateColumns: { X: source } });

const sources = async (service: ReturnType<typeof settings>) =>
  (await service.find()).exports.map(({ id, source }) => [id, source]);

describe('exports', () => {
  it('creates, updates and deletes an export', async () => {
    const { service } = makeService();

    const { id } = await service.createExport({ uid, dropdownLabel: 'SEO', columns: ['slug'] });
    const updated = await service.updateExport(id, { dropdownLabel: 'SEO 2', columns: ['title'] });

    expect(updated).toMatchObject({ id, uid, source: 'admin', label: 'SEO 2' });
    expect(await sources(service)).toEqual([
      [id, 'admin'],
      [uid, 'code'],
    ]);

    await service.deleteExport(id);

    expect(await sources(service)).toEqual([[uid, 'code']]);
  });

  it('edits an export from code and resets it', async () => {
    const { service } = makeService();

    await service.updateExport(uid, { columns: ['slug'] });
    expect((await service.find()).exports).toMatchObject([
      { source: 'edited', config: { columns: ['slug'] } },
    ]);

    await service.deleteExport(uid);
    expect((await service.find()).exports).toMatchObject([
      { source: 'code', config: { columns: ['title'] } },
    ]);

    await expect(service.deleteExport(uid)).rejects.toBeInstanceOf(errors.ValidationError);
  });

  it.each([
    ['an unknown column', { columns: ['nope'] }, /unknown column\(s\): nope/],
    ['a key only code can set', { columns: ['title'], filter: {} }, /filter/],
    ['a malformed relation', { columns: ['title'], relation: { author: 'name' } }, /author/],
    ['no columns', { columns: [] }, /columns/],
    [
      'a column of a hidden type',
      { columns: ['title'], relation: { audit: { column: ['token'] } } },
      /hidden in the Content Manager: audit:token/,
    ],
    ['a malformed template', template('{{title}}'), /"X" has an invalid template/],
    ['a template with an unknown field', template('{author.nme}'), /unknown column\(s\): nme/],
    ['a template with a relation', template('{author}'), /as columns: author/],
    ['a template with an ignored field', template('{ignored}'), /ignored field\(s\): ignored/],
    ['a template with a field of a hidden type', template('{audit.ip}'), /hidden.*: audit:ip/],
    [
      'a template named like another column',
      { columns: ['title'], templateColumns: { title: '{slug}' } },
      /same name as another column/,
    ],
  ])('rejects %s without saving', async (_label, edit, message) => {
    const { service, stored } = makeService();

    await expect(service.updateExport(uid, edit)).rejects.toThrow(message);
    await expect(service.createExport({ uid, dropdownLabel: 'X', ...edit })).rejects.toBeInstanceOf(
      errors.ValidationError
    );
    expect(stored()).toBeNull();
  });

  it('keeps what code already exports of a hidden type, and no more', async () => {
    const { service } = makeService({ relation: { audit: { column: ['ip'] } } });
    const edit = (column: string[]) =>
      service.updateExport(uid, { columns: ['title'], relation: { audit: { column } } });

    await expect(edit(['ip'])).resolves.toMatchObject({ source: 'edited' });
    await expect(edit(['ip', 'token'])).rejects.toThrow(/: audit:token\./);
  });

  it('does not hold an edit responsible for problems of the code entry', async () => {
    const { service } = makeService({ order: ['ghost'] });

    await expect(
      service.updateExport(uid, { columns: ['title'], order: ['ghost'] })
    ).resolves.toMatchObject({ problems: [expect.stringContaining('ghost')] });
  });

  it('does not find an unknown export', async () => {
    const { service } = makeService();

    await expect(service.updateExport('nope', { columns: ['title'] })).rejects.toBeInstanceOf(
      errors.NotFoundError
    );
  });
});

describe('options', () => {
  it('saves valid options', async () => {
    const { service } = makeService();
    const options = { dateFormat: 'yyyy-MM-dd', timeZone: '+02:00', bom: false };

    await service.updateOptions(options);

    expect(await service.find()).toMatchObject({ options });
  });

  it.each([
    [{ dateFormat: 'DD.MM.YYYY' }, /dateFormat is not a valid date format/],
    [{ timeZone: 'Europe/Berln' }, /timeZone must be an IANA time zone/],
    [{ maxRows: 5 }, /maxRows/],
  ])('rejects %p', async (options, message) => {
    const { service, stored } = makeService();

    await expect(service.updateOptions(options)).rejects.toThrow(message);
    expect(stored()).toBeNull();
  });
});

describe('models', () => {
  it('describes what can be selected', async () => {
    const attributes = {
      name: { type: 'string' },
      password: { type: 'password' },
      resetToken: { type: 'string', private: true },
      hidden: { type: 'string' },
      blocks: { type: 'dynamiczone' },
      audit: relation('api::audit.audit'),
      editors: { ...relation('admin::user'), relation: 'manyToMany' },
      photo: { type: 'media', multiple: false },
    };
    const contentTypes = Object.fromEntries(
      [
        {
          uid: 'api::person.person',
          attributes,
          config: { attributes: { hidden: { hidden: true } } },
        },
        { uid: 'api::audit.audit', visible: false, attributes: { ip: { type: 'string' } } },
        {
          uid: 'admin::user',
          visible: false,
          attributes: { username: { type: 'string' }, roles: relation('admin::role') },
        },
        { uid: 'plugin::upload.file', visible: false, attributes: { url: { type: 'string' } } },
      ].map(({ visible = true, ...model }) => [
        model.uid,
        { ...contentType({}, { pluginOptions: { 'content-manager': { visible } } }), ...model },
      ])
    );
    const strapi = {
      config: { get: () => ({ excludePrivateFields: true, config: {} }) },
      contentTypes,
      components: {},
      getModel: (model: string) => contentTypes[model],
      store: () => ({ get: async () => null }),
    } as unknown as Core.Strapi;

    const { contentTypes: selectable, models } = await settings({ strapi }).findModels();

    expect(selectable.map(({ uid }) => uid)).toEqual(['api::person.person']);
    expect(models).toMatchObject({
      'api::person.person': {
        fields: ['id', 'documentId', 'name'],
        relations: [
          { name: 'editors', target: 'admin::user', isList: true },
          { name: 'photo', target: 'plugin::upload.file', isList: false },
        ],
      },
      'admin::user': { fields: ['id', 'username'], relations: [] },
    });
    expect(models).not.toHaveProperty(['api::audit.audit']);
  });
});
