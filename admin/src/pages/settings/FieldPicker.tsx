import { useState } from 'react';
import { Badge, Box, Checkbox, Flex, Grid, TextButton, Typography } from '@strapi/design-system';
import { ChevronDown, ChevronRight } from '@strapi/icons';

import type { RelationConfig } from '../../../../shared/columns';
import type { ModelDescriptions } from '../../../../shared/settings';

interface FieldPickerProps {
  uid?: string;
  models: ModelDescriptions['models'];
  ignore?: string[];
  value: RelationConfig;
  onChange: (value: RelationConfig) => void;
}

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

const countFields = ({ column, relation }: RelationConfig): number =>
  Object.values(relation ?? {}).reduce(
    (count, nested) => count + countFields(nested),
    column?.length ?? 0
  );

const RelationPicker = ({ name, ...props }: FieldPickerProps & { name: string }) => {
  const [isOpen, setIsOpen] = useState(false);
  const count = countFields(props.value);
  const label = props.uid && props.models[props.uid]?.label;

  return (
    <Box>
      <Flex gap={2}>
        <TextButton
          startIcon={isOpen ? <ChevronDown /> : <ChevronRight />}
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
        >
          {name}
        </TextButton>
        {label && (
          <Typography variant="pi" textColor="neutral600">
            {label}
          </Typography>
        )}
        {count > 0 && <Badge active>{count} selected</Badge>}
      </Flex>
      {isOpen && (
        <Box
          marginTop={3}
          marginLeft={2}
          paddingLeft={4}
          borderColor="neutral200"
          borderStyle="solid"
          borderWidth="0 0 0 1px"
        >
          <FieldPicker {...props} />
        </Box>
      )}
    </Box>
  );
};

const FieldPicker = ({ uid, models, ignore = [], value, onChange }: FieldPickerProps) => {
  const model = uid ? models[uid] : undefined;
  const selected = value.column ?? [];
  const available = (model?.fields ?? []).filter((name) => !ignore.includes(name));
  const relations = new Map(model?.relations.map(({ name, target }) => [name, target]));
  const isAllSelected = available.every((name) => selected.includes(name));

  const toggle = (name: string) =>
    onChange({
      ...value,
      column: selected.includes(name)
        ? selected.filter((column) => column !== name)
        : [...selected, name],
    });

  return (
    <Flex direction="column" alignItems="stretch" gap={4}>
      <Grid.Root gap={3}>
        {union(available, selected).map((name) => (
          <Grid.Item key={name} col={3} s={6} xs={12}>
            <Checkbox checked={selected.includes(name)} onCheckedChange={() => toggle(name)}>
              {name}
            </Checkbox>
          </Grid.Item>
        ))}
      </Grid.Root>
      {available.length > 1 && (
        <Box>
          <TextButton
            onClick={() =>
              onChange({ ...value, column: isAllSelected ? [] : union(selected, available) })
            }
          >
            {isAllSelected ? 'Clear selection' : 'Select all'}
          </TextButton>
        </Box>
      )}
      {union([...relations.keys()], Object.keys(value.relation ?? {})).map((name) => (
        <RelationPicker
          key={name}
          name={name}
          uid={relations.get(name)}
          models={models}
          value={value.relation?.[name] ?? { column: [] }}
          onChange={(nested) =>
            onChange({ ...value, relation: { ...value.relation, [name]: nested } })
          }
        />
      ))}
    </Flex>
  );
};

export { FieldPicker };
