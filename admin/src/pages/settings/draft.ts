import {
  expectedColumns,
  followRenames,
  relationCells,
  templateConfig,
  type ColumnConfig,
  type RelationConfig,
} from '../../../../shared/columns';
import type { ExportDescription, ModelDescriptions } from '../../../../shared/settings';
import { parseTemplate } from '../../../../shared/template';

export interface TemplateColumn {
  name: string;
  template: string;
}

export interface Draft {
  label: string;
  uid: string;
  status: string;
  fields: RelationConfig;
  templates: TemplateColumn[];
  expand: string;
  order: string[];
}

export interface DraftContext {
  ignore: string[];
  customColumns: string[];
}

export interface DraftErrors {
  label?: string;
  uid?: string;
  fields?: string;
  templates?: { name?: string; template?: string }[];
}

export const emptyDraft = (uid = ''): Draft => ({
  label: '',
  uid,
  status: '',
  fields: { column: [] },
  templates: [],
  expand: '',
  order: [],
});

export const toDraft = ({ uid, config }: Pick<ExportDescription, 'uid' | 'config'>): Draft => ({
  label: config.dropdownLabel ?? '',
  uid,
  status: config.status ?? '',
  fields: { column: config.columns ?? [], relation: config.relation },
  templates: Object.entries(config.templateColumns ?? {}).map(([name, template]) => ({
    name,
    template,
  })),
  expand: config.expand ?? '',
  order: [config.order ?? []].flat(),
});

const withoutEmpty = (relations: ColumnConfig['relation'] = {}): ColumnConfig['relation'] => {
  const entries = Object.entries(relations)
    .map(([key, { column, relation }]) => [
      key,
      { column: column ?? [], relation: withoutEmpty(relation) },
    ])
    .filter(([, { column, relation }]: any) => column.length > 0 || relation);

  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
};

const toConfig = (
  { fields, templates, order }: Draft,
  { customColumns }: DraftContext
): ColumnConfig => ({
  columns: fields.column,
  relation: withoutEmpty(fields.relation),
  order,
  customColumns: Object.fromEntries(customColumns.map((name) => [name, null])),
  templateColumns: Object.fromEntries(
    templates.filter(({ name }) => name.trim()).map(({ name, template }) => [name.trim(), template])
  ),
});

export const draftColumns = (draft: Draft, context: DraftContext): string[] =>
  expectedColumns(toConfig(draft, context), context.ignore);

/** A CSV header alone cannot identify its field, e.g. "author" can mean author.name. */
export const fieldPaths = (draft: Draft, context: DraftContext): Map<string, string[]> => {
  const paths = new Map(draft.fields.column.map((name) => [name, [name]]));
  for (const { path, columns, cells } of relationCells(toConfig(draft, context), context.ignore)) {
    cells.forEach((name, index) => paths.set(name, [...path.split(':'), columns[index]]));
  }
  return paths;
};

/** Apply a selection only to the current level of the field browser. */
export const selectFields = (
  fields: RelationConfig,
  [parent, ...path]: string[],
  names: string[],
  selected: boolean
): RelationConfig => {
  if (!parent) {
    const column = fields.column ?? [];
    return {
      ...fields,
      column: selected
        ? [...new Set([...column, ...names])]
        : column.filter((name) => !names.includes(name)),
    };
  }
  const relation = { ...fields.relation };
  const nested = selectFields(relation[parent] ?? { column: [] }, path, names, selected);
  if (nested.column?.length || nested.relation) {
    relation[parent] = nested;
  } else {
    delete relation[parent];
  }
  return { ...fields, relation: Object.keys(relation).length ? relation : undefined };
};

export const orderForFields = (
  draft: Draft,
  fields: RelationConfig,
  context: DraftContext
): string[] =>
  followRenames(
    draftColumns(draft, context),
    toConfig(draft, context),
    toConfig({ ...draft, fields }, context),
    context.ignore
  );

export const expandableRelations = (
  { uid, fields, templates }: Draft,
  { models }: ModelDescriptions
): string[] => {
  const used = [
    withoutEmpty(fields.relation),
    ...templates.map(({ template }) => templateConfig(template).relation),
  ].flatMap((relation) => Object.keys(relation ?? {}));

  return (models[uid]?.relations ?? [])
    .filter(({ name, isList }) => isList && used.includes(name))
    .map(({ name }) => name);
};

export const validateTemplate = ({ name, template }: TemplateColumn, taken: string[]) => ({
  name: !name.trim()
    ? 'Enter a column name'
    : taken.includes(name.trim())
      ? 'Another column already has this name'
      : undefined,
  template: !template.trim()
    ? 'Enter text or insert a field'
    : template.length > 2000
      ? 'Use at most 2,000 characters'
      : parseTemplate(template).error,
});

export const validateDraft = (
  draft: Draft,
  context: DraftContext,
  requiresLabel: boolean
): DraftErrors => {
  const errors: DraftErrors = {};
  const taken = draftColumns({ ...draft, templates: [] }, context);

  if (requiresLabel && !draft.label.trim()) {
    errors.label = 'Enter a name';
  }

  if (!draft.uid) {
    errors.uid = 'Select a content type';
  }

  if (draft.fields.column.length === 0) {
    errors.fields = 'Choose at least one field from the content type itself.';
  }

  const templates = draft.templates.map((column, index) =>
    validateTemplate(column, [
      ...taken,
      ...draft.templates.filter((_, other) => other !== index).map(({ name }) => name.trim()),
    ])
  );

  if (templates.some(({ name, template }) => name || template)) {
    errors.templates = templates;
  }

  return errors;
};

export const toPayload = (draft: Draft, context: DraftContext, models: ModelDescriptions) => {
  const { columns, relation, templateColumns } = toConfig(draft, context);

  return {
    dropdownLabel: draft.label.trim() || undefined,
    columns,
    relation,
    templateColumns: draft.templates.length > 0 ? templateColumns : undefined,
    expand: expandableRelations(draft, models).includes(draft.expand) ? draft.expand : undefined,
    order: draft.order.length > 0 ? draftColumns(draft, context) : undefined,
    status: draft.status || undefined,
  };
};
