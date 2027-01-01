import { errors } from '@strapi/utils';
import type { Core } from '@strapi/strapi';

import { MissingConfigError } from './config';
import { parseTemplate } from '../../../shared/template';
import {
  expectedColumns,
  relationCells,
  templateConfig,
  type ContentTypeConfig,
  type RelationConfig,
} from './data-format';
import { getExporterConfig, type ExportDefinition } from './exports';
import { isManagedContentType, relatedModel } from './permissions';
import { toStringArray } from './query';

export interface Problem {
  /** An export with an error cannot be created */
  level: 'error' | 'warn';
  message: string;
}

interface RelationNode {
  path: string;
  attribute: any;
  model: any;
  columns: string[];
}

export const IMPLICIT_COLUMNS = ['id', 'documentId'];
export const RELATION_TYPES = ['relation', 'component', 'media'];
export const HIDDEN_BUT_EXPORTABLE = ['plugin::upload.file', 'admin::user'];

const walkRelations = (
  strapi: Core.Strapi,
  parent: any,
  relations: Record<string, RelationConfig> = {},
  parentPath = ''
): RelationNode[] =>
  Object.entries(relations).flatMap(([key, relation]) => {
    const path = parentPath ? `${parentPath}:${key}` : key;
    const attribute = parent?.attributes?.[key];
    const model = relatedModel(strapi, attribute);

    return [
      { path, attribute, model, columns: relation?.column ?? [] },
      ...(model ? walkRelations(strapi, model, relation?.relation, path) : []),
    ];
  });

const findColumnProblems = (name: string, model: any, columns: string[]): Problem[] => {
  const attributes = model.attributes ?? {};
  const unknown = columns.filter(
    (column) => !attributes[column] && !IMPLICIT_COLUMNS.includes(column)
  );
  const relations = columns.filter((column) =>
    [...RELATION_TYPES, 'dynamiczone'].includes(attributes[column]?.type)
  );

  return [
    ...(unknown.length > 0
      ? [
          {
            level: 'error' as const,
            message: `${name} lists unknown column(s): ${unknown.join(', ')}.`,
          },
        ]
      : []),
    ...(relations.length > 0
      ? [
          {
            level: 'error' as const,
            message: `${name} lists relation(s) or component(s) as columns: ${relations.join(', ')}. Configure them under "relation".`,
          },
        ]
      : []),
  ];
};

const findRelationProblems = (
  strapi: Core.Strapi,
  name: string,
  nodes: RelationNode[]
): Problem[] =>
  nodes.flatMap(({ path, attribute, model, columns }): Problem[] => {
    if (!attribute) {
      return [
        { level: 'error', message: `${name} declares a relation on unknown field "${path}".` },
      ];
    }

    if (!RELATION_TYPES.includes(attribute.type)) {
      return [
        {
          level: 'error',
          message: `${name} declares a relation on "${path}", which is of type "${attribute.type}", not a relation.`,
        },
      ];
    }

    return model ? findColumnProblems(`${name} > "${path}"`, model, columns) : [];
  });

const hiddenColumns = (nodes: RelationNode[]): string[] =>
  nodes
    .filter(
      ({ model }) =>
        model?.modelType === 'contentType' &&
        !isManagedContentType(model) &&
        !HIDDEN_BUT_EXPORTABLE.includes(model.uid)
    )
    .flatMap(({ path, columns }) => columns.map((column) => `${path}:${column}`));

const findTemplateProblems = (
  strapi: Core.Strapi,
  name: string,
  contentType: any,
  { templateColumns = {}, ...config }: ContentTypeConfig,
  ignore: string[]
): Problem[] => {
  const taken = expectedColumns(config, ignore);

  return Object.entries(templateColumns).flatMap(([column, source]): Problem[] => {
    const columnName = `${name} > "${column}"`;
    const { error } = parseTemplate(source);

    if (error) {
      return [{ level: 'error', message: `${columnName} has an invalid template: ${error}` }];
    }

    const { columns, relation } = templateConfig(source);
    const ignored = columns.filter((field) => ignore.includes(field));

    return [
      ...(taken.includes(column)
        ? [
            {
              level: 'error' as const,
              message: `${columnName} has the same name as another column.`,
            },
          ]
        : []),
      ...(ignored.length > 0
        ? [
            {
              level: 'warn' as const,
              message: `${columnName} is not exported because it uses ignored field(s): ${ignored.join(', ')}.`,
            },
          ]
        : []),
      ...findColumnProblems(columnName, contentType, columns),
      ...findRelationProblems(strapi, columnName, walkRelations(strapi, contentType, relation)),
    ];
  });
};

export const isListAttribute = (attribute: any): boolean =>
  Boolean(attribute?.repeatable || attribute?.multiple || /Many$/.test(attribute?.relation ?? ''));

const findExpandProblems = (
  name: string,
  contentType: any,
  { expand, relation }: ExportDefinition['query']
): Problem[] => {
  if (!expand) {
    return [];
  }

  const attribute = contentType.attributes?.[expand];

  if (!relation?.[expand]) {
    return [
      {
        level: 'warn',
        message: `${name} expands "${expand}", which is not configured under "relation".`,
      },
    ];
  }

  return attribute && !isListAttribute(attribute)
    ? [
        {
          level: 'warn',
          message: `${name} expands "${expand}", which holds a single entry, "expand" has no effect.`,
        },
      ]
    : [];
};

export const findProblems = (
  strapi: Core.Strapi,
  { id, uid, source, config, query, code }: ExportDefinition,
  ignore: string[]
): Problem[] => {
  const name = `"${(source === 'admin' && config.dropdownLabel) || id}"`;
  const contentType = strapi.contentTypes[uid] as any;

  if (!contentType) {
    return [
      { level: 'error', message: `Unknown content type "${uid}" - ${name} will be skipped.` },
    ];
  }

  const problems: Problem[] = [];

  if (contentType.kind !== 'collectionType') {
    problems.push({
      level: 'warn',
      message: `"${uid}" is a ${contentType.kind}, only collection types can be exported.`,
    });
  }

  if (!Array.isArray(config.columns) || config.columns.length === 0) {
    return [
      ...problems,
      { level: 'error', message: `${name} has no "columns" - nothing would be exported.` },
    ];
  }

  const nodes = walkRelations(strapi, contentType, config.relation);

  problems.push(
    ...findColumnProblems(name, contentType, config.columns),
    ...findRelationProblems(strapi, name, nodes),
    ...findTemplateProblems(strapi, name, contentType, config, ignore),
    ...findExpandProblems(name, contentType, query)
  );

  if (source !== 'code') {
    const hiddenIn = (entry?: ContentTypeConfig) =>
      [
        entry?.relation,
        ...Object.values(entry?.templateColumns ?? {}).map(
          (template) => templateConfig(template).relation
        ),
      ].flatMap((relation) => hiddenColumns(walkRelations(strapi, contentType, relation)));
    const exportedByCode = hiddenIn(code);
    const hidden = [...new Set(hiddenIn(config))].filter(
      (column) => !exportedByCode.includes(column)
    );

    if (hidden.length > 0) {
      problems.push({
        level: 'error',
        message: `${name} exports column(s) of a type that is hidden in the Content Manager: ${hidden.join(', ')}.`,
      });
    }
  }

  const orderable = [
    ...config.columns,
    ...expectedColumns(config, ignore),
    ...relationCells(config, ignore).map((relation) => relation.name),
  ];
  const unknownOrder = toStringArray(config.order).filter((column) => !orderable.includes(column));

  if (unknownOrder.length > 0) {
    problems.push({
      level: 'warn',
      message:
        `${name} orders column(s) that are not exported: ${unknownOrder.join(', ')}. ` +
        `Available: ${[...new Set(orderable)].join(', ')}.`,
    });
  }

  return problems;
};

export const assertNotOutdated = (
  strapi: Core.Strapi,
  definition: ExportDefinition,
  ignore: string[]
): void => {
  if (definition.source === 'code') {
    return;
  }

  const messages = findProblems(strapi, definition, ignore)
    .filter(({ level }) => level === 'error')
    .map(({ message }) => message);

  if (messages.length > 0) {
    throw new errors.ValidationError(
      `This export no longer matches the content type and has to be updated in the settings. ${messages.join(' ')}`
    );
  }
};

export const validatePluginConfig = async (strapi: Core.Strapi): Promise<void> => {
  try {
    const { exports, ignore } = await getExporterConfig(strapi);

    if (exports.size === 0) {
      strapi.log.warn(
        `[csv-exporter] "config" is empty - no content type will be available for export.`
      );
    }

    for (const definition of exports.values()) {
      for (const { level, message } of findProblems(strapi, definition, ignore)) {
        strapi.log[level](`[csv-exporter] ${message}`);
      }
    }
  } catch (error) {
    if (!(error instanceof MissingConfigError)) throw error;

    strapi.log.error(`[csv-exporter] ${error.message}`);
  }
};
