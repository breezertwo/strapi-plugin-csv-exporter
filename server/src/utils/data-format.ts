import { TZDate } from '@date-fns/tz';
import type { UID } from '@strapi/strapi';
import { parseISO, format, isValid } from 'date-fns';

import { parseTemplate, templateFields, type Template } from '../../../shared/template';
import { toStringArray } from './query';

export interface RelationConfig {
  column: string[];
  relation?: {
    [key: string]: RelationConfig;
  };
}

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
  config: { [uid in UID.ContentType]?: ContentTypeConfig } & { [id: string]: ContentTypeConfig };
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

export const templateConfig = (source: string): ContentTypeConfig => {
  const config: ContentTypeConfig = { columns: [], relation: {} };

  for (const { path } of templateFields(source)) {
    let columns = config.columns;
    let relations = config.relation;

    for (const key of path.slice(0, -1)) {
      relations[key] ??= { column: [], relation: {} };
      columns = relations[key].column;
      relations = relations[key].relation;
    }

    const field = path[path.length - 1];

    if (!columns.includes(field)) {
      columns.push(field);
    }
  }

  return config;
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

interface RelationCells {
  path: string;
  name: string;
  columns: string[];
  cells: string[];
}

// A relation with a single configured column keeps writing to its own key,
// a relation with multiple configured columns is split
const cellName = (name: string, column: string, columns: string[]): string =>
  columns.length > 1 ? `${name}:${column}` : name;

const cellNames = (name: string, columns: string[]): string[] =>
  columns.length > 0 ? columns.map((column) => cellName(name, column, columns)) : [name];

const flattenRelations = (
  relations: { [key: string]: RelationConfig } = {},
  parentPath = ''
): { path: string; key: string; columns: string[] }[] =>
  Object.entries(relations).flatMap(([key, relation]) => {
    const path = parentPath ? `${parentPath}:${key}` : key;

    return [
      { path, key, columns: relation.column ?? [] },
      ...flattenRelations(relation.relation, path),
    ];
  });

const exportedFields = (config: ContentTypeConfig, ignore: string[]): string[] =>
  (config.columns ?? []).filter((column) => !ignore.includes(column));

// Relations are named after their own key, or their full path if that name clashes
export const relationCells = (
  config: ContentTypeConfig,
  ignore: string[] = []
): RelationCells[] => {
  const relations = flattenRelations(config.relation);
  const names = [...new Set(exportedFields(config, ignore)), ...relations.map(({ key }) => key)];

  return relations.map(({ path, key, columns }) => {
    const name = names.indexOf(key) === names.lastIndexOf(key) ? key : path;

    return { path, name, columns, cells: cellNames(name, columns) };
  });
};

export const expectedColumns = (config: ContentTypeConfig, ignore: string[] = []): string[] => {
  const relations = relationCells(config, ignore);
  const order = toStringArray(config.order);

  const columns = [
    ...exportedFields(config, ignore),
    ...relations.flatMap(({ cells }) => cells),
    ...Object.keys(config.customColumns ?? {}),
    ...Object.keys(config.templateColumns ?? {}),
  ];

  const ordered = order.flatMap((entry) => [
    entry,
    ...(relations.find(({ name }) => name === entry)?.cells ?? []).filter(
      (cell) => !order.includes(cell)
    ),
  ]);

  return [...new Set([...ordered.filter((column) => columns.includes(column)), ...columns])];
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
      options.dateFormat ?? 'dd.MM.yyyy HH:mm'
    );
  }

  if (isISODateOnlyString(value)) {
    return format(parseISO(value), options.dateOnlyFormat ?? 'dd.MM.yyyy');
  }

  if (isISOTimeOnlyString(value)) {
    return format(parseISO(`1970-01-01T${value}`), options.timeFormat ?? 'HH:mm');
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
