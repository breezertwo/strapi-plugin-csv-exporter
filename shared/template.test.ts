import { describe, expect, it } from 'vitest';

import { fallbacks, parseTemplate, setFallback } from './template';

describe('parseTemplate', () => {
  it('splits text and fields', () => {
    expect(parseTemplate('#{id}: { author.name ?? "no one" } \\{x}')).toEqual({
      parts: [
        '#',
        { path: ['id'] },
        ': ',
        { path: ['author', 'name'], fallback: 'no one' },
        ' {x}',
      ],
    });
  });

  it.each(['{{title}}', 'a {', '{}', '{a..b}', '{a b}', '{a ?? b}', '{a + 1}'])(
    'reports %s',
    (source) => {
      expect(parseTemplate(source).error).toContain('is not a valid field');
    }
  );
});

describe('setFallback', () => {
  const source = '\\{id} {name} {name ?? "old"} {';

  it('finds the fields of an unfinished template', () => {
    expect(fallbacks(source)).toEqual([
      { path: 'name', fallback: '' },
      { path: 'name', fallback: 'old' },
    ]);
  });

  it.each([
    [0, 'none', '\\{id} {name ?? "none"} {name ?? "old"} {'],
    [1, 'the "new" $&', '\\{id} {name} {name ?? "the \'new\' $&"} {'],
    [1, '', '\\{id} {name} {name} {'],
  ])('changes only field %i to %s', (index, fallback, expected) => {
    expect(setFallback(source, index, fallback)).toBe(expected);
  });
});
