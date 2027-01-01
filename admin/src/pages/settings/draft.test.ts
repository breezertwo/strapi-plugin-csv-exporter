import { describe, expect, it } from 'vitest';

import type { ModelDescriptions } from '../../../../shared/settings';
import { emptyDraft, toDraft, toPayload, validateDraft, type Draft } from './draft';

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
