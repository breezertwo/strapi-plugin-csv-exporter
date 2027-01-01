import type { Core, UID } from '@strapi/strapi';

import { CONFIG_NAMESPACE, getPluginConfig, type ResolvedCSVExporterConfig } from './config';
import type { ContentTypeConfig, CSVExporterPlugin, RelationConfig } from './data-format';

const EDITABLE_OPTIONS = [
  'dateFormat',
  'dateOnlyFormat',
  'timeFormat',
  'timeZone',
  'bom',
] as const satisfies (keyof CSVExporterPlugin)[];

const EDITABLE_FIELDS = [
  'dropdownLabel',
  'columns',
  'relation',
  'expand',
  'order',
  'status',
] as const satisfies (keyof ContentTypeConfig)[];

export type SavedOptions = Pick<CSVExporterPlugin, (typeof EDITABLE_OPTIONS)[number]>;
export type SavedExport = Pick<ContentTypeConfig, (typeof EDITABLE_FIELDS)[number]>;

export interface SavedSettings {
  version: 1;
  options?: SavedOptions;
  edits?: Record<string, SavedExport>;
  exports?: Record<string, SavedExport & { uid: UID.ContentType }>;
}

export interface ExportDefinition {
  id: string;
  uid: UID.ContentType;
  source: 'code' | 'edited' | 'admin';
  config: ContentTypeConfig;
  /** What to fetch, which can be more than what is exported */
  query: ContentTypeConfig;
}

export type ExporterConfig = Omit<ResolvedCSVExporterConfig, 'config'> & {
  exports: Map<string, ExportDefinition>;
};

type Relations = Record<string, RelationConfig>;

const pick = <T extends object, K extends keyof T>(source: T, keys: readonly K[]): Pick<T, K> =>
  Object.fromEntries(
    keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]])
  ) as Pick<T, K>;

const mergeFields = (a?: string[], b?: string[]): string[] | undefined =>
  a && b ? [...new Set([...a, ...b])] : undefined;

const mergeRelations = (a: Relations = {}, b: Relations = {}): Relations =>
  Object.fromEntries(
    [...new Set([...Object.keys(a), ...Object.keys(b)])].map((key) => [
      key,
      a[key] && b[key]
        ? {
            column: mergeFields(a[key].column, b[key].column),
            relation: mergeRelations(a[key].relation, b[key].relation),
          }
        : (a[key] ?? b[key]),
    ])
  );

const resolveCodeExport = (
  id: string,
  code: ContentTypeConfig,
  edit?: SavedExport
): ExportDefinition => {
  const uid = (code.uid ?? id) as UID.ContentType;

  if (!edit) {
    return { id, uid, source: 'code', config: code, query: code };
  }

  const { filter, customColumns, expand } = code;
  const config: ContentTypeConfig = { ...pick(edit, EDITABLE_FIELDS), filter };

  if (Object.keys(customColumns ?? {}).length === 0) {
    return { id, uid, source: 'edited', config, query: config };
  }

  // Custom columns rely on the data and row shape of their own entry
  const pinned = { ...config, customColumns, expand };

  return {
    id,
    uid,
    source: 'edited',
    config: pinned,
    query: {
      ...pinned,
      columns: mergeFields(code.columns, config.columns),
      relation: mergeRelations(code.relation, config.relation),
    },
  };
};

const resolveAdminExport = (
  id: string,
  { uid, ...saved }: SavedExport & { uid: UID.ContentType }
): ExportDefinition => {
  const config = pick(saved, EDITABLE_FIELDS);

  return { id, uid, source: 'admin', config, query: config };
};

export const resolveExports = (
  code: CSVExporterPlugin['config'],
  saved?: SavedSettings | null
): Map<string, ExportDefinition> => {
  const definitions = [
    ...Object.entries(saved?.exports ?? {}).map(([id, entry]) => resolveAdminExport(id, entry)),
    ...Object.entries(code)
      .filter(([, entry]) => entry)
      .map(([id, entry]) => resolveCodeExport(id, entry, saved?.edits?.[id])),
  ];

  return new Map(definitions.map((definition) => [definition.id, definition]));
};

export const getExporterConfig = async (strapi: Core.Strapi): Promise<ExporterConfig> => {
  const { config, ...options } = getPluginConfig(strapi);
  const saved = (await strapi
    .store({ type: 'plugin', name: CONFIG_NAMESPACE, key: 'settings' })
    .get({})) as SavedSettings | null;

  return {
    ...options,
    ...pick(saved?.options ?? {}, EDITABLE_OPTIONS),
    exports: resolveExports(config, saved),
  };
};

export const exportLabel = ({ id, uid, config }: ExportDefinition, displayName?: string): string =>
  config.dropdownLabel ?? (id === uid ? (displayName ?? uid) : id);

export const exportFileName = ({ id, uid }: ExportDefinition, label: string): string => {
  const modelName = uid.split('.')[1] ?? uid;

  if (id === uid) {
    return modelName;
  }

  return (
    label
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '') || modelName
  );
};
