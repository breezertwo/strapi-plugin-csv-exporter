import { Readable } from 'node:stream';

import type { Core } from '@strapi/strapi';
import type { Context } from 'koa';
import {
  restructureData,
  restructureObject,
  columnHeader,
  expectedColumns,
  templateConfig,
  validateFilter,
  getDefaultLocale,
  getLocaleOptions,
  isLocalizedContentType,
  getExporterConfig,
  findExport,
  assertNotOutdated,
  exportLabel,
  exportFileName,
  assertCanReadContentType,
  canReadContentType,
  scopeQueryToPermissions,
  sanitizeRows,
  permittedColumns,
  unreadableRelationColumns,
  excludedRelationColumns,
  isApplicationError,
  orderColumns,
  toCSVRow,
  toStringArray,
  batched,
  clampPageSize,
  CSV_LINE_BREAK,
  CSV_CONTENT_TYPE,
  UTF8_BOM,
  type ExportDefinition,
  type ExporterConfig,
  type PermissionChecker,
} from '../utils';

const exportableColumns = async (
  strapi: Core.Strapi,
  ctx: Context,
  { uid, config }: Pick<ExportDefinition, 'uid' | 'config'>,
  { ignore, excludePrivateFields }: Pick<ExporterConfig, 'ignore' | 'excludePrivateFields'>,
  checker: PermissionChecker
): Promise<string[]> => {
  const unreadable = await unreadableRelationColumns(strapi, ctx, uid, checker, config, ignore);
  const excluded = excludedRelationColumns(strapi, uid, config, ignore, excludePrivateFields);
  const hidden = new Set([...unreadable, ...excluded]);

  for (const [name, source] of Object.entries(config.templateColumns ?? {})) {
    const fields = templateConfig(source);
    const options = { ignore, excludePrivateFields };
    const exportable = await exportableColumns(
      strapi,
      ctx,
      { uid, config: fields },
      options,
      checker
    );

    if (exportable.length < expectedColumns(fields).length) {
      hidden.add(name);
    }
  }

  return permittedColumns(
    checker,
    expectedColumns(config, ignore).filter((column) => !hidden.has(column)),
    strapi.contentTypes[uid].attributes,
    excludePrivateFields
  );
};

const warnOncePerCustomColumn = (strapi: Core.Strapi, id: string) => {
  const warned = new Set<string>();

  return (column: string, error: unknown) => {
    if (warned.has(column)) return;

    warned.add(column);
    strapi.log.warn(
      `[csv-exporter] Custom column "${column}" of "${id}" failed, affected cells are left empty: ${error}`
    );
  };
};

const service = ({ strapi }: { strapi: Core.Strapi }) => ({
  async getDropdownValues(ctx: Context) {
    try {
      const { exports } = await getExporterConfig(strapi);
      const dropDownValues = [...exports.values()]
        .filter(
          ({ uid }) =>
            strapi.contentTypes[uid]?.kind === 'collectionType' &&
            canReadContentType(strapi, ctx, uid)
        )
        .map((definition) => {
          const label = exportLabel(
            definition,
            strapi.contentTypes[definition.uid]?.info?.displayName
          );

          return {
            label,
            value: definition.id,
            localized: isLocalizedContentType(strapi, definition.uid),
            fileName: exportFileName(definition, label),
          };
        });

      dropDownValues.sort((a, b) => a.label.localeCompare(b.label));

      // get available locales & default locale
      const { locales, defaultLocale } = await getLocaleOptions(strapi);

      return {
        locales,
        contentTypes: dropDownValues,
        defaultLocale,
      };
    } catch (error) {
      if (isApplicationError(error)) throw error;

      strapi.log.error('Error fetching dropdown data:', error);
      ctx.throw(500, 'internal server error while fetching dropdown data');
    }
  },
  async getTableData(ctx: Context) {
    try {
      const exporterConfig = await getExporterConfig(strapi);
      const {
        dateFormat,
        dateOnlyFormat,
        timeFormat,
        timeZone: configTimeZone,
        ignore,
      } = exporterConfig;

      const definition = findExport(ctx.query.id, exporterConfig.exports, strapi.contentTypes);
      const { id, uid, config } = definition;
      const permissionChecker = assertCanReadContentType(strapi, ctx, uid);
      assertNotOutdated(strapi, definition, ignore);

      const limit = clampPageSize(parseInt(ctx.query.limit as string, 10) || 10);
      const offset = parseInt(ctx.query.offset as string, 10) || 0;
      const locale = (ctx.query.locale as string) || (await getDefaultLocale(strapi));
      const timeZone = (ctx.query.timezone as string) || '+00:00';

      const validatedFilters = validateFilter(config.filter, strapi.contentTypes[uid].attributes);

      const query = await scopeQueryToPermissions(
        strapi,
        ctx,
        uid,
        permissionChecker,
        await restructureObject(definition.query, validatedFilters, limit, offset)
      );

      const response = await strapi.documents(uid).findMany({
        ...query,
        locale,
      });

      const data = await restructureData(
        await sanitizeRows(permissionChecker, response),
        config,
        uid,
        {
          dateFormat,
          dateOnlyFormat,
          timeFormat,
          timeZone: configTimeZone ?? timeZone,
          ignore,
          onCustomColumnError: warnOncePerCustomColumn(strapi, id),
        }
      );

      const count = await strapi.documents(uid).count({
        filters: query.filters,
        status: query.status,
        locale,
      });

      const columns = await exportableColumns(
        strapi,
        ctx,
        definition,
        exporterConfig,
        permissionChecker
      );

      return {
        columns,
        data: data.map((row) =>
          Object.fromEntries(Object.entries(row).filter(([column]) => columns.includes(column)))
        ),
        count,
        // Pagination counts source entries, even when each entry produces several CSV rows.
        ...(config.expand && { expandedFrom: response.length }),
      };
    } catch (error) {
      if (isApplicationError(error)) throw error;

      strapi.log.error('Error fetching table data:', error);
      ctx.throw(500, 'Internal server error while fetching table data');
    }
  },
  async downloadCSV(ctx: Context) {
    try {
      const exporterConfig = await getExporterConfig(strapi);
      const {
        dateFormat,
        dateOnlyFormat,
        timeFormat,
        timeZone: configTimeZone,
        ignore,
        escapeFormulas,
        bom,
        batchSize,
        maxRows,
      } = exporterConfig;

      const definition = findExport(ctx.query.id, exporterConfig.exports, strapi.contentTypes);
      const { id, uid, config } = definition;
      const permissionChecker = assertCanReadContentType(strapi, ctx, uid);
      assertNotOutdated(strapi, definition, ignore);

      const sortOrder = toStringArray(ctx.query.sortOrder);
      const locale = (ctx.query.locale as string) || (await getDefaultLocale(strapi));
      const timeZone = (ctx.query.timezone as string) || '+00:00';

      const validatedFilters = validateFilter(config.filter, strapi.contentTypes[uid].attributes);

      const query = await scopeQueryToPermissions(
        strapi,
        ctx,
        uid,
        permissionChecker,
        await restructureObject(definition.query, validatedFilters)
      );
      const csvOptions = { escapeFormulas };
      const onCustomColumnError = warnOncePerCustomColumn(strapi, id);

      const fetchPage = (limit: number, start: number) =>
        strapi.documents(uid).findMany({ ...query, locale, limit, start });

      const columns = orderColumns(
        await exportableColumns(strapi, ctx, definition, exporterConfig, permissionChecker),
        sortOrder
      );

      const header = columns.map(columnHeader);

      const rows = async function* () {
        if (bom) {
          yield UTF8_BOM;
        }

        yield toCSVRow(header, csvOptions) + CSV_LINE_BREAK;

        let remaining = maxRows ?? Infinity;

        for await (const page of batched(fetchPage, { batchSize, maxRows })) {
          const restructured = await restructureData(
            await sanitizeRows(permissionChecker, page),
            config,
            uid,
            {
              dateFormat,
              dateOnlyFormat,
              timeFormat,
              ignore,
              timeZone: configTimeZone ?? timeZone,
              onCustomColumnError,
            }
          );

          for (const row of restructured) {
            if (remaining-- <= 0) {
              return;
            }

            yield (
              toCSVRow(
                columns.map((column) => row[column]),
                csvOptions
              ) + CSV_LINE_BREAK
            );
          }
        }
      };

      ctx.set('Content-Disposition', 'attachment; filename=export.csv');
      ctx.set('Content-Type', CSV_CONTENT_TYPE);

      const csv = Readable.from(rows());

      csv.once('error', () => {
        if (ctx.res.headersSent) {
          ctx.res.destroy();
        }
      });

      return csv;
    } catch (error) {
      if (isApplicationError(error)) throw error;

      strapi.log.error('Error generating CSV file:', error);
      ctx.throw(500, 'Internal server error while generating CSV file');
    }
  },
});

export default service;
