import { Readable } from 'node:stream';

import type { Core, UID } from '@strapi/strapi';
import type { Context } from 'koa';
import {
  restructureData,
  restructureObject,
  expectedColumns,
  validateFilter,
  getDefaultLocale,
  getLocaleOptions,
  isLocalizedContentType,
  getPluginConfig,
  assertExportableUid,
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
  type PermissionChecker,
} from '../utils';

const exportableColumns = async (
  strapi: Core.Strapi,
  ctx: Context,
  uid: UID.ContentType,
  checker: PermissionChecker
): Promise<string[]> => {
  const { config, ignore, excludePrivateFields } = getPluginConfig(strapi);
  const unreadable = await unreadableRelationColumns(
    strapi,
    ctx,
    uid,
    checker,
    config[uid],
    ignore
  );
  const excluded = excludedRelationColumns(strapi, uid, config[uid], ignore, excludePrivateFields);

  return permittedColumns(
    checker,
    expectedColumns(config[uid], ignore).filter(
      (column) => !unreadable.has(column) && !excluded.has(column)
    ),
    strapi.contentTypes[uid].attributes,
    excludePrivateFields
  );
};

const warnOncePerCustomColumn = (strapi: Core.Strapi, uid: UID.ContentType) => {
  const warned = new Set<string>();

  return (column: string, error: unknown) => {
    if (warned.has(column)) return;

    warned.add(column);
    strapi.log.warn(
      `[csv-exporter] Custom column "${column}" of "${uid}" failed, affected cells are left empty: ${error}`
    );
  };
};

const service = ({ strapi }: { strapi: Core.Strapi }) => ({
  async getDropdownValues(ctx: Context) {
    try {
      const { config } = getPluginConfig(strapi);
      const dropDownValues = (Object.keys(config) as UID.ContentType[])
        .filter(
          (uid) =>
            strapi.contentTypes[uid]?.kind === 'collectionType' &&
            canReadContentType(strapi, ctx, uid)
        )
        .map((uid) => ({
          label: config[uid]?.dropdownLabel ?? strapi.contentTypes[uid]?.info?.displayName ?? uid,
          value: uid,
          localized: isLocalizedContentType(strapi, uid),
        }));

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
      const {
        config,
        dateFormat,
        dateOnlyFormat,
        timeFormat,
        timeZone: configTimeZone,
        ignore,
      } = getPluginConfig(strapi);

      const uid = ctx.query.uid as UID.ContentType;

      assertExportableUid(uid, config, strapi.contentTypes);
      const permissionChecker = assertCanReadContentType(strapi, ctx, uid);

      const limit = clampPageSize(parseInt(ctx.query.limit as string, 10) || 10);
      const offset = parseInt(ctx.query.offset as string, 10) || 0;
      const locale = (ctx.query.locale as string) || (await getDefaultLocale(strapi));
      const timeZone = (ctx.query.timezone as string) || '+00:00';

      const validatedFilters = validateFilter(
        config[uid].filter,
        strapi.contentTypes[uid].attributes
      );

      const query = await scopeQueryToPermissions(
        strapi,
        ctx,
        uid,
        permissionChecker,
        await restructureObject(config[uid], validatedFilters, limit, offset)
      );

      const response = await strapi.documents(uid).findMany({
        ...query,
        locale,
      });

      const data = await restructureData(
        await sanitizeRows(permissionChecker, response),
        config[uid],
        uid,
        {
          dateFormat,
          dateOnlyFormat,
          timeFormat,
          timeZone: configTimeZone ?? timeZone,
          ignore,
          onCustomColumnError: warnOncePerCustomColumn(strapi, uid),
        }
      );

      const count = await strapi.documents(uid).count({
        filters: query.filters,
        status: query.status,
        locale,
      });

      const columns = await exportableColumns(strapi, ctx, uid, permissionChecker);

      return {
        columns,
        data: data.map((row) =>
          Object.fromEntries(Object.entries(row).filter(([column]) => columns.includes(column)))
        ),
        count,
      };
    } catch (error) {
      if (isApplicationError(error)) throw error;

      strapi.log.error('Error fetching table data:', error);
      ctx.throw(500, 'Internal server error while fetching table data');
    }
  },
  async downloadCSV(ctx: Context) {
    try {
      const {
        config,
        dateFormat,
        dateOnlyFormat,
        timeFormat,
        timeZone: configTimeZone,
        ignore,
        escapeFormulas,
        bom,
        batchSize,
        maxRows,
      } = getPluginConfig(strapi);
      const uid = ctx.query.uid as UID.ContentType;

      assertExportableUid(uid, config, strapi.contentTypes);
      const permissionChecker = assertCanReadContentType(strapi, ctx, uid);

      const sortOrder = toStringArray(ctx.query.sortOrder);
      const locale = (ctx.query.locale as string) || (await getDefaultLocale(strapi));
      const timeZone = (ctx.query.timezone as string) || '+00:00';

      const validatedFilters = validateFilter(
        config[uid].filter,
        strapi.contentTypes[uid].attributes
      );

      const query = await scopeQueryToPermissions(
        strapi,
        ctx,
        uid,
        permissionChecker,
        await restructureObject(config[uid], validatedFilters)
      );
      const csvOptions = { escapeFormulas };
      const onCustomColumnError = warnOncePerCustomColumn(strapi, uid);

      const fetchPage = (limit: number, start: number) =>
        strapi.documents(uid).findMany({ ...query, locale, limit, start });

      const columns = orderColumns(
        await exportableColumns(strapi, ctx, uid, permissionChecker),
        sortOrder
      );

      const header = columns.map((column) =>
        column
          .split('_')
          .map((word: string) => word.charAt(0).toUpperCase() + word.slice(1))
          .join(' ')
      );

      const rows = async function* () {
        if (bom) {
          yield UTF8_BOM;
        }

        yield toCSVRow(header, csvOptions) + CSV_LINE_BREAK;

        let remaining = maxRows ?? Infinity;

        for await (const page of batched(fetchPage, { batchSize, maxRows })) {
          const restructured = await restructureData(
            await sanitizeRows(permissionChecker, page),
            config[uid],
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

            yield toCSVRow(
              columns.map((column) => row[column]),
              csvOptions
            ) + CSV_LINE_BREAK;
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
