import { useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Field,
  Flex,
  SingleSelect,
  SingleSelectOption,
  Typography,
} from '@strapi/design-system';
import { FileCsv, Plus } from '@strapi/icons';
import { styled } from 'styled-components';

import type { RelationConfig } from '../../../../shared/columns';
import type { ModelDescriptions } from '../../../../shared/settings';
import { ColumnSorter } from '../../components/ColumnSorter';
import { Section } from '../../components/Section';
import {
  draftColumns,
  expandableRelations,
  fieldPaths,
  orderForFields,
  selectFields,
  type Draft,
  type DraftContext,
  type DraftErrors,
  type TemplateColumn,
} from './draft';
import { FieldPicker } from './FieldPicker';
import { TemplateDialog } from './TemplateDialog';

interface ColumnEditorProps {
  draft: Draft;
  context: DraftContext;
  models: ModelDescriptions;
  errors: DraftErrors;
  onChange: (field: keyof Draft, value: Draft[keyof Draft]) => void;
}

const Panels = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(36rem, 100%), 1fr));
  align-items: start;
  gap: ${({ theme }) => theme.spaces[5]};
`;

const ColumnEditor = ({ draft, context, models, errors, onChange }: ColumnEditorProps) => {
  const [templateIndex, setTemplateIndex] = useState<number>();
  const columns = draftColumns(draft, context);
  const paths = fieldPaths(draft, context);
  const template = templateIndex === undefined ? undefined : draft.templates[templateIndex];
  const expandable = expandableRelations(draft, models);
  const locked = context.customColumns.length > 0;
  // Custom columns can depend on a list even if none of its fields are visible.
  const expand = locked || expandable.includes(draft.expand) ? draft.expand : '';
  const type = models.models[draft.uid]?.label ?? 'Entry';

  const setFields = (fields: RelationConfig) => {
    onChange('order', orderForFields(draft, fields, context));
    onChange('fields', fields);
  };

  const saveTemplate = (next: TemplateColumn) => {
    const templates = [...draft.templates];
    if (templateIndex === undefined) return;
    templates[templateIndex] = next;
    onChange('templates', templates);
    onChange(
      'order',
      template
        ? columns.map((column) => (column === template.name ? next.name : column))
        : [...columns, next.name]
    );
    setTemplateIndex(undefined);
  };

  const remove = (column: string) => {
    const path = paths.get(column);
    if (path) {
      setFields(selectFields(draft.fields, path.slice(0, -1), path.slice(-1), false));
    } else {
      onChange(
        'templates',
        draft.templates.filter(({ name }) => name !== column)
      );
      onChange(
        'order',
        columns.filter((name) => name !== column)
      );
    }
  };

  return (
    <Panels>
      <Section
        title="Available fields"
        description={`Choose at least one field directly from ${type}.`}
      >
        {errors.fields && (
          <Typography role="alert" textColor="danger600">
            {errors.fields}
          </Typography>
        )}
        <FieldPicker
          uid={draft.uid}
          models={models.models}
          ignore={context.ignore}
          value={draft.fields}
          onChange={setFields}
        />
      </Section>
      <Section
        title={
          <>
            CSV columns <Badge>{columns.length}</Badge>
          </>
        }
        action={
          <Button
            size="S"
            startIcon={<Plus />}
            variant="secondary"
            onClick={() => setTemplateIndex(draft.templates.length)}
          >
            Add template column
          </Button>
        }
        description={
          columns.length > 1 ? 'Drag columns or use the arrows to change their order.' : undefined
        }
      >
        {columns.length > 0 ? (
          <ColumnSorter
            columns={columns}
            maxHeight="48rem"
            onColumnsReorder={(order) => onChange('order', order)}
            onColumnDelete={remove}
            describe={(column) => {
              if (context.customColumns.includes(column)) {
                return { source: 'Custom column from config file', locked: true };
              }
              const index = draft.templates.findIndex(({ name }) => name === column);
              if (index >= 0) {
                const error = errors.templates?.[index];
                return {
                  badge: 'Template',
                  source: draft.templates[index].template,
                  onEdit: () => setTemplateIndex(index),
                  error: error?.name ?? error?.template,
                };
              }
              const path = paths.get(column);
              return { source: path && path.length > 1 ? path.join('.') : undefined };
            }}
          />
        ) : (
          <Flex direction="column" gap={3} background="neutral100" hasRadius padding={6}>
            <FileCsv fill="neutral500" width="3.2rem" height="3.2rem" />
            <Typography textAlign="center" textColor="neutral600">
              Select fields to see your CSV headers here.
            </Typography>
          </Flex>
        )}
        {(locked || expandable.length > 0) && (
          <Box paddingTop={3} borderColor="neutral150" borderStyle="solid" borderWidth="1px 0 0">
            <Field.Root
              hint={
                locked
                  ? 'Custom columns in the config file depend on this row layout.'
                  : expand
                    ? `Each item in ${expand} gets its own row. The other values repeat.`
                    : 'Multiple items in a list share one cell, separated by commas.'
              }
            >
              <Field.Label>One row per</Field.Label>
              <SingleSelect
                value={expand || '__entry__'}
                disabled={locked}
                onChange={(value) => onChange('expand', value === '__entry__' ? '' : String(value))}
              >
                <SingleSelectOption value="__entry__">{type}</SingleSelectOption>
                {(locked && expand ? [expand] : expandable).map((name) => (
                  <SingleSelectOption
                    key={name}
                    value={name}
                  >{`Item in ${name}`}</SingleSelectOption>
                ))}
              </SingleSelect>
              <Field.Hint />
            </Field.Root>
          </Box>
        )}
      </Section>
      {templateIndex !== undefined && (
        <TemplateDialog
          uid={draft.uid}
          models={models.models}
          ignore={context.ignore}
          initial={template}
          taken={columns.filter((column) => column !== template?.name)}
          onSave={saveTemplate}
          onClose={() => setTemplateIndex(undefined)}
        />
      )}
    </Panels>
  );
};

export { ColumnEditor };
