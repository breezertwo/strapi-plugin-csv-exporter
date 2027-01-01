import type { Core } from '@strapi/strapi';

import { expectedColumns, relationCells, type CSVExporterPlugin } from './data-format';
import { toStringArray } from './query';

export const CONFIG_NAMESPACE = 'csv-exporter';

const IMPLICIT_COLUMNS = ['id', 'documentId'];

export type ResolvedCSVExporterConfig = CSVExporterPlugin &
  Required<Pick<CSVExporterPlugin, 'ignore' | 'excludePrivateFields' | 'escapeFormulas' | 'bom'>>;

export class MissingConfigError extends Error {
  constructor() {
    super(
      `Missing or invalid "config/${CONFIG_NAMESPACE}.ts": it must export an object with a "config" key. ` +
        `See https://github.com/breezertwo/strapi-plugin-csv-exporter#-quick-start`
    );
    this.name = 'MissingConfigError';
  }
}

export const getPluginConfig = (strapi: Core.Strapi): ResolvedCSVExporterConfig => {
  const userConfig = strapi.config.get<CSVExporterPlugin | undefined>(CONFIG_NAMESPACE);

  if (!userConfig || typeof userConfig !== 'object' || !userConfig.config) {
    throw new MissingConfigError();
  }

  return {
    ...userConfig,
    ignore: userConfig.ignore ?? [],
    excludePrivateFields: userConfig.excludePrivateFields ?? false,
    escapeFormulas: userConfig.escapeFormulas ?? true,
    bom: userConfig.bom ?? true,
  };
};

export const validatePluginConfig = (strapi: Core.Strapi): void => {
  let pluginConfig: ResolvedCSVExporterConfig;

  try {
    pluginConfig = getPluginConfig(strapi);
  } catch (error) {
    strapi.log.error(`[csv-exporter] ${(error as Error).message}`);
    return;
  }

  const entries = Object.entries(pluginConfig.config);

  if (entries.length === 0) {
    strapi.log.warn(
      `[csv-exporter] "config" is empty - no content type will be available for export.`
    );
    return;
  }

  for (const [id, contentTypeConfig] of entries) {
    const uid = contentTypeConfig?.uid ?? id;
    const contentType = strapi.contentTypes[uid];

    if (!contentType) {
      strapi.log.error(`[csv-exporter] Unknown content type "${uid}" - it will be skipped.`);
      continue;
    }

    if (contentType.kind !== 'collectionType') {
      strapi.log.warn(
        `[csv-exporter] "${uid}" is a ${contentType.kind}, only collection types can be exported.`
      );
    }

    if (!Array.isArray(contentTypeConfig?.columns) || contentTypeConfig.columns.length === 0) {
      strapi.log.error(`[csv-exporter] "${id}" has no "columns" - nothing would be exported.`);
      continue;
    }

    const known = [...Object.keys(contentType.attributes ?? {}), ...IMPLICIT_COLUMNS];

    const unknownColumns = contentTypeConfig.columns.filter((column) => !known.includes(column));
    if (unknownColumns.length > 0) {
      strapi.log.warn(
        `[csv-exporter] "${id}" lists unknown column(s): ${unknownColumns.join(', ')}.`
      );
    }

    const orderable = [
      ...contentTypeConfig.columns,
      ...expectedColumns(contentTypeConfig, pluginConfig.ignore),
      ...relationCells(contentTypeConfig, pluginConfig.ignore).map(({ name }) => name),
    ];
    const unknownOrder = toStringArray(contentTypeConfig.order).filter(
      (column) => !orderable.includes(column)
    );
    if (unknownOrder.length > 0) {
      strapi.log.warn(
        `[csv-exporter] "${id}" orders column(s) that are not exported: ${unknownOrder.join(', ')}. ` +
          `Available: ${[...new Set(orderable)].join(', ')}.`
      );
    }

    const { expand } = contentTypeConfig;
    if (expand) {
      const attribute = contentType.attributes?.[expand] as any;
      const isList =
        attribute?.repeatable || attribute?.multiple || /Many$/.test(attribute?.relation ?? '');

      if (!contentTypeConfig.relation?.[expand]) {
        strapi.log.warn(
          `[csv-exporter] "${id}" expands "${expand}", which is not configured under "relation".`
        );
      } else if (attribute && !isList) {
        strapi.log.warn(
          `[csv-exporter] "${uid}.${expand}" holds a single entry, "expand" has no effect.`
        );
      }
    }

    for (const relationKey of Object.keys(contentTypeConfig.relation ?? {})) {
      const attribute = contentType.attributes?.[relationKey];

      if (!attribute) {
        strapi.log.warn(
          `[csv-exporter] "${id}" declares a relation on unknown field "${relationKey}".`
        );
      } else if (!['relation', 'component', 'media'].includes(attribute.type)) {
        strapi.log.warn(
          `[csv-exporter] "${uid}.${relationKey}" is of type "${attribute.type}", not a relation.`
        );
      }
    }
  }
};
