import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  Combobox,
  ComboboxOption,
  Field,
  Flex,
  Grid,
  IconButton,
  TextInput,
} from '@strapi/design-system';
import { Plus, Trash } from '@strapi/icons';

import type { DraftErrors, TemplateColumn } from './draft';

interface TemplateColumnsProps {
  value: TemplateColumn[];
  paths: string[];
  errors?: DraftErrors['templates'];
  onChange: (value: TemplateColumn[]) => void;
  onRename: (from: string, to: string) => void;
}

interface TemplateRowProps {
  value: TemplateColumn;
  paths: string[];
  error?: NonNullable<DraftErrors['templates']>[number];
  onChange: (value: TemplateColumn) => void;
  onRemove: () => void;
}

const TemplateRow = ({ value, paths, error, onChange, onRemove }: TemplateRowProps) => {
  const input = useRef<HTMLInputElement>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [insertions, setInsertions] = useState(0);

  const insert = (path: string) => {
    const { template } = value;
    const start = input.current?.selectionStart ?? template.length;
    const end = input.current?.selectionEnd ?? start;
    const before = `${template.slice(0, start)}{${path}}`;

    onChange({ ...value, template: before + template.slice(end) });
    setCursor(before.length);
    setInsertions(insertions + 1);
  };

  useEffect(() => {
    if (cursor !== null) {
      input.current?.focus();
      input.current?.setSelectionRange(cursor, cursor);
    }
  }, [insertions]);

  return (
    <Flex gap={4} alignItems="flex-start">
      <Box flex="1">
        <Grid.Root gap={4}>
          <Grid.Item col={3} s={12} direction="column" alignItems="stretch">
            <Field.Root error={error?.name} required>
              <Field.Label>Column name</Field.Label>
              <TextInput
                value={value.name}
                onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                  onChange({ ...value, name: event.target.value })
                }
              />
              <Field.Error />
            </Field.Root>
          </Grid.Item>
          <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
            <Field.Root error={error?.template} required>
              <Field.Label>Content</Field.Label>
              <TextInput
                ref={input}
                value={value.template}
                placeholder={'{title} by {author.name ?? "unknown"}'}
                onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                  onChange({ ...value, template: event.target.value })
                }
              />
              <Field.Error />
            </Field.Root>
          </Grid.Item>
          <Grid.Item col={3} s={12} direction="column" alignItems="stretch">
            <Field.Root>
              <Field.Label>Insert field</Field.Label>
              <Combobox
                // Starts over empty, as it would insert its text again when it loses the focus
                key={insertions}
                value=""
                placeholder="Search"
                autocomplete={{ type: 'list', filter: 'contains' }}
                onChange={(path) => path && insert(path)}
              >
                {paths.map((path) => (
                  <ComboboxOption key={path} value={path}>
                    {path}
                  </ComboboxOption>
                ))}
              </Combobox>
            </Field.Root>
          </Grid.Item>
        </Grid.Root>
      </Box>
      <Box paddingTop={5}>
        <IconButton label="Delete column" variant="ghost" onClick={onRemove}>
          <Trash />
        </IconButton>
      </Box>
    </Flex>
  );
};

const TemplateColumns = ({ value, paths, errors, onChange, onRename }: TemplateColumnsProps) => (
  <Flex direction="column" alignItems="stretch" gap={4}>
    {value.map((column, index) => (
      <TemplateRow
        key={index}
        value={column}
        paths={paths}
        error={errors?.[index]}
        onChange={(next) => {
          onChange(value.map((entry, other) => (other === index ? next : entry)));

          if (next.name !== column.name) {
            onRename(column.name.trim(), next.name.trim());
          }
        }}
        onRemove={() => onChange(value.filter((_, other) => other !== index))}
      />
    ))}
    <Box>
      <Button
        variant="secondary"
        size="S"
        startIcon={<Plus />}
        onClick={() => onChange([...value, { name: '', template: '' }])}
      >
        Add column
      </Button>
    </Box>
  </Flex>
);

export { TemplateColumns };
