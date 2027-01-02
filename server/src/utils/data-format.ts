import { TZDate } from '@date-fns/tz';
import type { UID } from '@strapi/strapi';
import { parseISO, format, isValid } from 'date-fns';

import { cellName, relationCells, type RelationConfig } from '../../../shared/columns';
import { parseTemplate, type Template } from '../../../shared/template';

export {
  columnHeader,
  expectedColumns,
  relationCells,
  templateConfig,
} from '../../../shared/columns';
export type { RelationConfig } from '../../../shared/columns';

export interface ContentTypeConfig {
  uid?: UID.ContentType;
  columns: string[];
  relation?: {
    [key: string]: RelationConfig;
  };
  expand?: string;
  order?: string[];
  dropdownLabel?: string;
  filter?: Record<string, any>;
  status?: 'draft' | 'published';
  customColumns?: {
    [key: string]: {
      column: (item: any, uid: UID.ContentType) => string;
    };
  };
  templateColumns?: {
    [key: string]: string;
  };
}

export interface CSVExporterPlugin {
  dateFormat?: string;
  dateOnlyFormat?: string;
  timeFormat?: string;
  timeZone?: string;
  ignore?: string[];
  excludePrivateFields?: boolean;
  escapeFormulas?: boolean;
  bom?: boolean;
  batchSize?: number;
  maxRows?: number;
  settingsPage?: boolean;
  config?: { [uid in UID.ContentType]?: ContentTypeConfig } & { [id: string]: ContentTypeConfig };
}

const processRelations = (relations: { [key: string]: RelationConfig }): Record<string, any> => {
  const populate = {};

  for (const key in relations || {}) {
    const relation = relations[key];
    populate[key] = {
      fields: relation.column,
    };

    if (relation.relation) {
      populate[key].populate = processRelations(relation.relation);
    }
  }

  return populate;
};

export const restructureObject = async (
  config: ContentTypeConfig,
  filter?: Record<string, any>,
  limit?: number,
  start?: number
) => {
  const filters = {
    ...filter,
  };

  const restructuredObject = {
    fields: config.columns || undefined,
    filters,
    status: config.status || 'draft',
    populate: {},
    sort: 'id:asc',
    limit: limit,
    start: start,
  };

  restructuredObject.populate = processRelations(config.relation || {});
  return restructuredObject;
};

export const DEFAULT_FORMATS = {
  dateFormat: 'dd.MM.yyyy HH:mm',
  dateOnlyFormat: 'dd.MM.yyyy',
  timeFormat: 'HH:mm',
};

interface FormatOptions {
  dateFormat?: string;
  dateOnlyFormat?: string;
  timeFormat?: string;
  timeZone?: string;
  ignore?: string[];
  onCustomColumnError?: (column: string, error: unknown) => void;
}

const formatValue = (value: any, options: FormatOptions): any => {
  if (isISODateString(value)) {
    return format(
      new TZDate(value, options.timeZone ?? '+00:00'),
      options.dateFormat ?? DEFAULT_FORMATS.dateFormat
    );
  }

  if (isISODateOnlyString(value)) {
    return format(parseISO(value), options.dateOnlyFormat ?? DEFAULT_FORMATS.dateOnlyFormat);
  }

  if (isISOTimeOnlyString(value)) {
    return format(
      parseISO(`1970-01-01T${value}`),
      options.timeFormat ?? DEFAULT_FORMATS.timeFormat
    );
  }

  if (Array.isArray(value)) {
    return value.every(
      (e) => typeof e === 'string' || typeof e === 'number' || typeof e === 'boolean'
    )
      ? value.join(', ')
      : JSON.stringify(value);
  }

  return isPlainObject(value) ? JSON.stringify(value) : value;
};

const expandRows = (rows: Record<string, any>[], key?: string): Record<string, any>[] =>
  rows.flatMap((row) => {
    const entries = row[key];

    if (!Array.isArray(entries)) {
      return [row];
    }

    return (entries.length > 0 ? entries : [null]).map((entry) => ({ ...row, [key]: entry }));
  });

// Strapi removes the fields of an entry that the user may not read, but keeps empty ones as null
const WITHHELD = Symbol('withheld');

const readPath = (value: any, [key, ...rest]: string[]): any => {
  if (key === undefined || value === null || value === undefined) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((entry) => readPath(entry, [key, ...rest]));
  }

  return key in value ? readPath(value[key], rest) : WITHHELD;
};

const renderTemplate = ({ parts }: Template, item: any, options: FormatOptions): string =>
  parts
    .map((part) => {
      if (typeof part === 'string') {
        return part;
      }

      const values = [readPath(item, part.path)].flat(Infinity);
      const cells = values.map((value) =>
        value === WITHHELD ? '' : String(formatValue(value, options) ?? '')
      );

      if (cells.some((cell) => cell !== '')) {
        return cells.join(', ');
      }

      return values.includes(WITHHELD) ? '' : (part.fallback ?? '');
    })
    .join('');

export const restructureData = async (
  data: any,
  config: ContentTypeConfig,
  uid: UID.ContentType,
  options: FormatOptions
): Promise<Record<string, string>[]> => {
  const relationNames = new Map(
    relationCells(config, options.ignore).map(({ path, name }) => [path, name])
  );
  const templates = Object.entries(config.templateColumns ?? {}).map(
    ([name, source]) => [name, parseTemplate(source)] as const
  );

  return expandRows(data, config.expand).map((item) => {
    const restructuredItem = {};

    // Process regular columns
    // filter out documentId - for some reason it gets added somewhere and i can not fathom where
    const ignore = options.ignore ?? [];

    for (const key of config.columns.filter((c) => !ignore.includes(c))) {
      if (key in item) {
        restructuredItem[key] = formatValue(item[key], options);
      }
    }

    // Process relations
    for (const [relationKey, relationConfig] of Object.entries(config.relation || {})) {
      if (relationKey in item) {
        parseNestedRelations(
          item[relationKey],
          relationConfig,
          restructuredItem,
          relationKey,
          relationNames,
          options
        );
      }
    }

    // Process custom columns
    for (const key in config.customColumns || {}) {
      try {
        restructuredItem[key] = config.customColumns[key].column(item, uid);
      } catch (error) {
        options.onCustomColumnError?.(key, error);
      }
    }

    for (const [name, template] of templates) {
      restructuredItem[name] = renderTemplate(template, item, options);
    }

    return restructuredItem;
  });
};

const parseNestedRelations = (
  item: any,
  relationConfig: RelationConfig,
  result: Record<string, any>,
  path: string,
  relationNames: Map<string, string>,
  options: FormatOptions
) => {
  if (!item || typeof item !== 'object') {
    return;
  }

  const columns = relationConfig.column ?? [];
  const name = relationNames.get(path);

  // Handle arrays
  if (Array.isArray(item)) {
    if (item.length === 0) {
      return;
    }

    // Format every related record first so each column retains the same positions,
    // including duplicates, falsy values, and blanks for missing fields or relations.
    const rows: Record<string, any>[] = item.map((arrayItem) => {
      const row: Record<string, any> = {};
      parseNestedRelations(arrayItem, relationConfig, row, path, relationNames, options);
      return row;
    });
    const keys = new Set([
      ...columns.map((column) => cellName(name, column, columns)),
      ...rows.flatMap((row) => Object.keys(row)),
    ]);

    for (const key of keys) {
      result[key] = rows.map((row) => row[key] ?? '').join(', ');
    }

    return;
  }

  // Handle single objects
  // Get each configured column's value
  for (const column of columns) {
    if (column in item) {
      result[cellName(name, column, columns)] = formatValue(item[column], options);
    }
  }

  // Recursively parse nested relations
  if (relationConfig.relation) {
    for (const [nestedKey, nestedConfig] of Object.entries(relationConfig.relation)) {
      if (nestedKey in item) {
        parseNestedRelations(
          item[nestedKey],
          nestedConfig,
          result,
          `${path}:${nestedKey}`,
          relationNames,
          options
        );
      }
    }
  }
};

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIME = /^\d{2}:\d{2}(:\d{2})?(\.\d{1,3})?$/;

const matchesIso = (value: any, pattern: RegExp, prefix = '') =>
  typeof value === 'string' && pattern.test(value) && isValid(parseISO(`${prefix}${value}`));

const isISODateString = (value: any) => matchesIso(value, ISO_DATE_TIME);
const isISODateOnlyString = (value: any) => matchesIso(value, ISO_DATE);
const isISOTimeOnlyString = (value: any) => matchesIso(value, ISO_TIME, '1970-01-01T');

const isPlainObject = (value: any) =>
  value !== null && typeof value === 'object' && !(value instanceof Date);
