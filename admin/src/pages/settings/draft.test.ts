import { describe, expect, it } from 'vitest';

import type { ModelDescriptions } from '../../../../shared/settings';
import {
  draftColumns,
  emptyDraft,
  fieldPaths,
  orderForFields,
  selectFields,
  toDraft,
  toPayload,
  validateDraft,
  validateTemplate,
  type Draft,
} from './draft';

const uid = 'api::article.article';
const context = { ignore: ['secret'], customColumns: [] };
const models: ModelDescriptions = {
  contentTypes: [],
  models: {
    [uid]: {
      label: 'Article',
      fields: ['title', 'slug'],
      relations: [
        { name: 'author', target: 'api::author.author', isList: false },
        { name: 'tags', target: 'api::tag.tag', isList: true },
      ],
    },
  },
};

const draft = (values: Partial<Draft>): Draft => ({
  ...emptyDraft(uid),
  label: 'Articles',
  fields: { column: ['title'] },
  ...values,
});

describe('choosing CSV columns', () => {
  it('only changes the selected fields at the current level', () => {
    const root = { column: ['title'] };
    const author = selectFields(root, ['author'], ['name', 'email'], true);
    const team = selectFields(author, ['author', 'team'], ['name'], true);
    const selected = selectFields(team, ['author'], ['name'], false);

    expect(selected).toEqual({
      column: ['title'],
      relation: { author: { column: ['email'], relation: { team: { column: ['name'] } } } },
    });
    expect(author.relation?.author.column).toEqual(['name', 'email']);
    expect(root).toEqual({ column: ['title'] });
  });

  it('cleans up an empty branch without losing its siblings', () => {
    const fields = { column: ['title'], relation: { tags: { column: ['name'] } } };
    const next = selectFields(fields, ['author', 'team'], ['name'], true);
    expect(selectFields(next, ['author', 'team'], ['name'], false)).toEqual(fields);
  });

  it('resolves shortened and disambiguated headers back to the original fields', () => {
    const fields = {
      column: ['title'],
      relation: {
        author: { column: ['name'], relation: { team: { column: ['name', 'email'] } } },
        team: { column: ['name'] },
      },
    };
    const value = draft({ fields, templates: [{ name: 'Link', template: '/{slug}' }] });
    const paths = fieldPaths(value, context);

    expect(paths.get('author')).toEqual(['author', 'name']);
    expect(paths.get('author:team:email')).toEqual(['author', 'team', 'email']);
    expect(paths.get('team')).toEqual(['team', 'name']);
    expect(paths.has('Link')).toBe(false);
  });

  it('appends a newly picked field after previously selected relation and template columns', () => {
    const value = draft({
      fields: { column: ['title'], relation: { tags: { column: ['name'] } } },
      templates: [{ name: 'Link', template: '/{slug}' }],
    });
    const fields = selectFields(value.fields, [], ['slug'], true);
    const order = orderForFields(value, fields, context);
    expect(draftColumns({ ...value, fields, order }, context)).toEqual([
      'title',
      'tags',
      'Link',
      'slug',
    ]);
  });
});

describe('toPayload', () => {
  it('returns a saved export unchanged', () => {
    const config = {
      dropdownLabel: 'Articles',
      columns: ['title', 'slug'],
      relation: { tags: { column: ['name'] } },
      templateColumns: { Link: '/{slug}' },
      expand: 'tags',
      order: ['Link', 'tags', 'title', 'slug'],
      status: 'published' as const,
    };

    expect(
      JSON.parse(JSON.stringify(toPayload(toDraft({ uid, config }), context, models)))
    ).toEqual(config);
  });

  it('leaves out what no longer applies to the selected fields', () => {
    const payload = toPayload(
      draft({
        fields: { column: ['title'], relation: { tags: { column: [] } } },
        expand: 'tags',
        order: ['tags', 'title'],
      }),
      context,
      models
    );

    expect(payload).toMatchObject({ relation: undefined, expand: undefined, order: ['title'] });
  });
});

describe('validateDraft', () => {
  it('reports an oversized template before the dialog is closed', () => {
    expect(
      validateTemplate({ name: 'Long', template: 'a'.repeat(2001) }, []).template
    ).toBeTruthy();
  });

  it('finds nothing wrong with a complete draft', () => {
    const templates = [{ name: 'Link', template: '/{slug}' }];

    expect(validateDraft(draft({ templates }), context, true)).toEqual({});
  });

  it('names what is missing', () => {
    expect(validateDraft(emptyDraft(), context, true)).toEqual({
      label: expect.any(String),
      uid: expect.any(String),
      fields: expect.any(String),
    });
  });

  it.each([
    ['a taken name', [{ name: 'title', template: '{slug}' }], [{ name: expect.any(String) }]],
    [
      'a repeated name',
      [
        { name: 'Link', template: '{slug}' },
        { name: 'Link ', template: '{title}' },
      ],
      [{ name: expect.any(String) }, { name: expect.any(String) }],
    ],
    ['an invalid template', [{ name: 'X', template: '{' }], [{ template: expect.any(String) }]],
  ])('reports %s', (_label, templates, expected) => {
    expect(validateDraft(draft({ templates }), context, true).templates).toEqual(expected);
  });
});
