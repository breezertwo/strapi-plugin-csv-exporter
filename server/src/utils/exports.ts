import type { Core, UID } from '@strapi/strapi';

import { getPluginConfig, isSettingsPageEnabled, type ResolvedCSVExporterConfig } from './config';
import {
  templateConfig,
  type ContentTypeConfig,
  type CSVExporterPlugin,
  type RelationConfig,
} from './data-format';
import {
  EDITABLE_FIELDS,
  EDITABLE_OPTIONS,
  readSettings,
  type SavedAdminExport,
  type SavedExport,
  type SavedSettings,
} from './settings';

export interface ExportDefinition {
  id: string;
  uid: UID.ContentType;
  source: 'code' | 'edited' | 'admin';
  config: ContentTypeConfig;
  /** What to fetch, which can be more than what is exported */
  query: ContentTypeConfig;
  /** The entry an edit replaces */
  code?: ContentTypeConfig;
}

export type ExporterConfig = Omit<ResolvedCSVExporterConfig, 'config'> & {
  exports: Map<string, ExportDefinition>;
};

type Relations = Record<string, RelationConfig>;

export const pick = <T extends object, K extends keyof T>(
  source: T,
  keys: readonly K[]
): Pick<T, K> =>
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

const hasCustomColumns = (config?: ContentTypeConfig): boolean =>
  Object.keys(config?.customColumns ?? {}).length > 0;

const queryConfig = (config: ContentTypeConfig, code?: ContentTypeConfig): ContentTypeConfig =>
  [
    ...(hasCustomColumns(code) ? [code] : []),
    ...Object.values(config.templateColumns ?? {}).map(templateConfig),
  ].reduce(
    (query, { columns, relation }) => ({
      ...query,
      columns: mergeFields(query.columns, columns),
      relation: mergeRelations(query.relation, relation),
    }),
    config
  );

export const codeDefinition = (id: string, code: ContentTypeConfig): ExportDefinition => ({
  id,
  uid: (code.uid ?? id) as UID.ContentType,
  source: 'code',
  config: code,
  query: queryConfig(code),
});

const editedDefinition = (
  id: string,
  code: ContentTypeConfig,
  edit: SavedExport
): ExportDefinition => {
  const { filter, customColumns, expand } = code;
  const config: ContentTypeConfig = {
    ...pick(edit, EDITABLE_FIELDS),
    filter,
    // Custom columns rely on the data and row shape of their own entry
    ...(hasCustomColumns(code) && { customColumns, expand }),
  };

  return {
    id,
    uid: codeDefinition(id, code).uid,
    source: 'edited',
    config,
    query: queryConfig(config, code),
    code,
  };
};

const adminDefinition = (id: string, { uid, ...saved }: SavedAdminExport): ExportDefinition => {
  const config = pick(saved, EDITABLE_FIELDS);

  return { id, uid, source: 'admin', config, query: queryConfig(config) };
};

export const resolveExports = (
  code: CSVExporterPlugin['config'],
  saved: SavedSettings
): Map<string, ExportDefinition> => {
  const definitions = [
    ...Object.entries(saved.exports ?? {}).map(([id, entry]) => adminDefinition(id, entry)),
    ...Object.entries(code)
      .filter(([, entry]) => entry)
      .map(([id, entry]) => {
        const edit = saved.edits?.[id];

        return edit ? editedDefinition(id, entry, edit) : codeDefinition(id, entry);
      }),
  ];

  return new Map(definitions.map((definition) => [definition.id, definition]));
};

export const mergeSettings = (
  { config, ...options }: ResolvedCSVExporterConfig,
  saved: SavedSettings
): ExporterConfig => ({
  ...options,
  ...pick(saved.options ?? {}, EDITABLE_OPTIONS),
  exports: resolveExports(config, saved),
});

export const getExporterConfig = async (strapi: Core.Strapi): Promise<ExporterConfig> =>
  mergeSettings(
    getPluginConfig(strapi),
    isSettingsPageEnabled(strapi) ? await readSettings(strapi) : { version: 1 }
  );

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
