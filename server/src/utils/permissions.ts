import { errors } from "@strapi/utils";
import type { Core, UID } from "@strapi/strapi";
import type { Context } from "koa";

import { relationCells, type ContentTypeConfig } from "./data-format";

export const permissions = [
  {
    section: "plugins",
    pluginName: "csv-exporter",
    displayName: "Usage",
    uid: "usage",
  },
];

export const settingsPermissions = [
  {
    section: "settings",
    category: "CSV Exporter",
    pluginName: "csv-exporter",
    displayName: "Manage exports",
    uid: "settings.manage",
  },
];

export interface PermissionChecker {
  cannot: { read: () => boolean };
  sanitizeOutput: (data: Record<string, any>) => Promise<Record<string, any>>;
  sanitizeQuery: (query: Record<string, any>) => Promise<Record<string, any>>;
  sanitizedQuery: { read: (query: Record<string, any>) => Promise<Record<string, any>> };
  readRules?: unknown;
}

const READ_ACTION = "plugin::content-manager.explorer.read";

const RELATED_ENTRY_BASE_FIELDS = ["id", "documentId", "locale", "publishedAt", "updatedAt"];

const createChecker = (
  strapi: Core.Strapi,
  ctx: Context,
  uid: UID.ContentType,
): PermissionChecker | null => {
  const userAbility = ctx.state?.userAbility;

  if (!userAbility) {
    return null;
  }

  try {
    return strapi
      .plugin("content-manager")
      ?.service("permission-checker")
      ?.create({ userAbility, model: uid });
  } catch {
    return null;
  }
};

export const canReadContentType = (
  strapi: Core.Strapi,
  ctx: Context,
  uid: UID.ContentType,
): boolean => {
  const checker = createChecker(strapi, ctx, uid);

  return checker ? !checker.cannot.read() : false;
};

export const assertCanReadContentType = (
  strapi: Core.Strapi,
  ctx: Context,
  uid: UID.ContentType,
): PermissionChecker => {
  const checker = createChecker(strapi, ctx, uid);

  if (!checker || checker.cannot.read()) {
    throw new errors.ForbiddenError(`You are not allowed to read "${uid}".`);
  }

  return checker;
};

const conditionPaths = (conditions: unknown, paths = new Set<string>()): Set<string> => {
  if (!conditions || typeof conditions !== "object") {
    return paths;
  }

  for (const [key, value] of Object.entries(conditions)) {
    if (key.startsWith("$")) {
      for (const entry of Array.isArray(value) ? value : [value]) {
        conditionPaths(entry, paths);
      }
    } else {
      paths.add(key);
    }
  }

  return paths;
};

const readConditionPaths = (ctx: Context, uid: UID.ContentType): string[] => {
  const userAbility = ctx.state?.userAbility;

  if (typeof userAbility?.rulesFor !== "function") {
    return [];
  }

  try {
    const rules = userAbility.rulesFor(READ_ACTION, uid) as { conditions?: unknown }[];

    return [
      ...rules.reduce((paths, rule) => conditionPaths(rule.conditions, paths), new Set<string>()),
    ];
  } catch {
    return [];
  }
};

const populateForPath = (strapi: Core.Strapi, attribute: any, segments: string[]): any => {
  const [next, ...rest] = segments;
  const nested = next ? strapi.getModel(attribute.target)?.attributes?.[next] : undefined;

  if (nested?.type !== "relation") {
    return true;
  }

  return { populate: { [next]: populateForPath(strapi, nested, rest) } };
};

export const scopeQueryToPermissions = async <
  T extends { fields?: string[]; populate?: Record<string, any>; filters?: Record<string, any> },
>(
  strapi: Core.Strapi,
  ctx: Context,
  uid: UID.ContentType,
  checker: PermissionChecker,
  query: T,
): Promise<T> => {
  const attributes = strapi.contentTypes[uid]?.attributes ?? {};
  const fields = Array.isArray(query.fields) ? [...query.fields] : undefined;
  const populate = { ...query.populate };

  for (const path of readConditionPaths(ctx, uid)) {
    const [root, ...nested] = path.split(".");
    const attribute = attributes[root];

    if (!attribute || root in populate) {
      continue;
    }

    if (attribute.type === "relation") {
      populate[root] = populateForPath(strapi, attribute, nested);
    } else if (fields && !fields.includes(root)) {
      fields.push(root);
    }
  }

  let filters = query.filters;

  try {
    const scoped = await checker.sanitizedQuery.read({});

    if (scoped?.filters && Object.keys(scoped.filters).length > 0) {
      filters =
        filters && Object.keys(filters).length > 0
          ? { $and: [filters, scoped.filters] }
          : scoped.filters;
    }
  } catch (error) {
    strapi.log.warn("[csv-exporter] Could not scope the query to the read permission:", error);
  }

  return { ...query, fields, populate, filters };
};

export const sanitizeRows = async (
  checker: PermissionChecker,
  rows: Record<string, any>[],
): Promise<Record<string, any>[]> => Promise.all(rows.map((row) => checker.sanitizeOutput(row)));

const readableFields = async (
  checker: PermissionChecker,
  fields: string[],
): Promise<Set<string>> => {
  try {
    const sanitized = await checker.sanitizeQuery({ fields });

    return new Set(Array.isArray(sanitized?.fields) ? sanitized.fields : fields);
  } catch {
    return new Set(fields);
  }
};

export const isManagedContentType = (model: any): boolean =>
  model?.modelType === "contentType" &&
  (model.pluginOptions?.["content-manager"]?.visible ?? true) === true;

export const relatedModel = (strapi: Core.Strapi, attribute: any): any => {
  const target =
    attribute?.type === "media"
      ? "plugin::upload.file"
      : (attribute?.component ?? attribute?.target);

  return target ? strapi.getModel(target) : undefined;
};

const readableRelationFields = async (
  strapi: Core.Strapi,
  ctx: Context,
  uid: UID.ContentType,
  rootChecker: PermissionChecker,
  path: string[],
  columns: string[],
): Promise<Set<string>> => {
  let model: any = strapi.contentTypes[uid];
  let checker: PermissionChecker | null = rootChecker;

  for (const [index, key] of path.entries()) {
    const attribute = model?.attributes?.[key];

    if (checker && attribute?.type === "relation") {
      const readable = await readableFields(checker, [key]);

      if (!readable.has(key)) {
        return new Set();
      }
    }

    model = relatedModel(strapi, attribute);
    checker = isManagedContentType(model) ? createChecker(strapi, ctx, model.uid) : null;

    if (checker?.cannot.read()) {
      return new Set(index === path.length - 1 ? RELATED_ENTRY_BASE_FIELDS : []);
    }
  }

  return checker
    ? new Set([...(await readableFields(checker, columns)), ...RELATED_ENTRY_BASE_FIELDS])
    : new Set(columns);
};

export const unreadableRelationColumns = async (
  strapi: Core.Strapi,
  ctx: Context,
  uid: UID.ContentType,
  checker: PermissionChecker,
  config: ContentTypeConfig,
  ignore: string[] = [],
): Promise<Set<string>> => {
  const unreadable = new Set<string>();

  // Before 5.68 Strapi does not apply the permissions of related content types
  if (!checker.readRules) {
    return unreadable;
  }

  for (const { path, columns, cells } of relationCells(config, ignore)) {
    const readable = await readableRelationFields(
      strapi,
      ctx,
      uid,
      checker,
      path.split(":"),
      columns,
    );

    columns.forEach((column, index) => {
      if (!readable.has(column)) {
        unreadable.add(cells[index]);
      }
    });
  }

  return unreadable;
};

export const isExcluded = (attribute: any, excludePrivateFields: boolean): boolean =>
  attribute?.type === "password" || (excludePrivateFields && Boolean(attribute?.private));

export const excludedRelationColumns = (
  strapi: Core.Strapi,
  uid: UID.ContentType,
  config: ContentTypeConfig,
  ignore: string[] = [],
  excludePrivateFields = false,
): Set<string> => {
  const excluded = new Set<string>();

  for (const { path, columns, cells } of relationCells(config, ignore)) {
    let model: any = strapi.contentTypes[uid];
    let isPathExcluded = false;

    for (const key of path.split(":")) {
      const attribute = model?.attributes?.[key];

      isPathExcluded ||= isExcluded(attribute, excludePrivateFields);
      model = relatedModel(strapi, attribute);
    }

    cells.forEach((cell, index) => {
      if (isPathExcluded || isExcluded(model?.attributes?.[columns[index]], excludePrivateFields)) {
        excluded.add(cell);
      }
    });
  }

  return excluded;
};

export const permittedColumns = async (
  checker: PermissionChecker,
  columns: string[],
  attributes: Record<string, any> = {},
  excludePrivateFields = false,
): Promise<string[]> => {
  const candidates = columns.filter(
    (column) => !isExcluded(attributes[column], excludePrivateFields),
  );

  const fields = candidates.filter((column) => attributes[column]);

  if (fields.length === 0) {
    return candidates;
  }

  const allowed = await readableFields(checker, fields);

  return candidates.filter((column) => !attributes[column] || allowed.has(column));
};
