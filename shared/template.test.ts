import { describe, expect, it } from 'vitest';

import { parseTemplate } from './template';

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
