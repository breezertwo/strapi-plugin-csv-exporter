export interface TemplateField {
  path: string[];
  fallback?: string;
}

export interface Template {
  parts: (string | TemplateField)[];
  error?: string;
}

const FIELD = /\{\s*([\w-]+(?:\.[\w-]+)*)\s*(?:\?\?\s*"([^"]*)"\s*)?\}/y;
const FIELDS = new RegExp(String.raw`\\\{|${FIELD.source}`, 'g');

export const parseTemplate = (source: string): Template => {
  const parts: Template['parts'] = [];
  let text = '';
  let index = 0;

  while (index < source.length) {
    if (source.startsWith('\\{', index)) {
      text += '{';
      index += 2;
      continue;
    }

    if (source[index] !== '{') {
      text += source[index];
      index += 1;
      continue;
    }

    FIELD.lastIndex = index;
    const match = FIELD.exec(source);

    if (!match) {
      return {
        parts: [],
        error:
          `"${source.slice(index, index + 20)}" is not a valid field. ` +
          'Use {field}, {relation.field} or {field ?? "fallback"}, and \\{ for a plain brace.',
      };
    }

    const [placeholder, path, fallback] = match;

    if (text) {
      parts.push(text);
      text = '';
    }

    parts.push({ path: path.split('.'), ...(fallback !== undefined && { fallback }) });
    index += placeholder.length;
  }

  if (text) {
    parts.push(text);
  }

  return { parts };
};

export const templateFields = (source: string): TemplateField[] =>
  parseTemplate(source).parts.filter((part): part is TemplateField => typeof part !== 'string');

/** Unlike templateFields, this also finds fields while the template is still being typed. */
export const fallbacks = (source: string): { path: string; fallback: string }[] =>
  [...source.matchAll(FIELDS)]
    .filter(([, path]) => path)
    .map(([, path, fallback = '']) => ({ path, fallback }));

export const setFallback = (source: string, index: number, fallback: string): string => {
  const text = fallback.replace(/"/g, "'");
  let field = 0;
  return source.replace(FIELDS, (match, path?: string) => {
    if (!path || field++ !== index) return match;
    return text ? `{${path} ?? "${text}"}` : `{${path}}`;
  });
};
