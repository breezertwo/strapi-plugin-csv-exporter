import {
  expectedColumns,
  followRenames,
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

export const orderForFields = (
  draft: Draft,
  fields: RelationConfig,
  context: DraftContext
): string[] =>
  followRenames(
    draft.order,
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

/** The fields of a content type and of its relations, as written in a template */
export const templatePaths = (
  uid: string,
  { models }: ModelDescriptions,
  ignore: string[]
): string[] => {
  const model = models[uid];

  return [
    ...(model?.fields ?? []).filter((name) => !ignore.includes(name)),
    ...(model?.relations ?? []).flatMap(({ name, target }) =>
      (models[target]?.fields ?? []).map((field) => `${name}.${field}`)
    ),
  ];
};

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
    errors.fields = 'Select at least one field of the content type itself';
  }

  const templates = draft.templates.map(({ name, template }, index) => {
    const others = draft.templates.filter((_, other) => other !== index);
    const isTaken =
      taken.includes(name.trim()) || others.some((other) => other.name.trim() === name.trim());

    return {
      name: !name.trim()
        ? 'Enter a name'
        : isTaken
          ? 'Another column already has this name'
          : undefined,
      template: template.trim() ? parseTemplate(template).error : 'Enter a text or a field',
    };
  });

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
