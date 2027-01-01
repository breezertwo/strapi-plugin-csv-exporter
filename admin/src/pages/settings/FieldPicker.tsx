import { Fragment, useRef, useState } from 'react';
import {
  Badge,
  Box,
  Checkbox,
  Flex,
  Searchbar,
  TextButton,
  Typography,
} from '@strapi/design-system';
import { ChevronRight, Plus } from '@strapi/icons';
import { styled } from 'styled-components';

import type { RelationConfig } from '../../../../shared/columns';
import type { ModelDescriptions } from '../../../../shared/settings';
import { selectFields } from './draft';

type FieldPickerProps = {
  uid: string;
  models: ModelDescriptions['models'];
  ignore: string[];
} & (
  | { value: RelationConfig; onChange: (value: RelationConfig) => void; onInsert?: never }
  | { value?: never; onChange?: never; onInsert: (path: string) => void }
);

const FieldGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr));
  gap: ${({ theme }) => theme.spaces[1]};

  label {
    flex: 1;
    cursor: pointer;
    overflow-wrap: anywhere;
    padding-block: ${({ theme }) => theme.spaces[2]};
  }
`;

const PickerButton = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spaces[2]};
  padding: ${({ theme }) => theme.spaces[2]};
  border-radius: ${({ theme }) => theme.borderRadius};
  text-align: start;
  overflow-wrap: anywhere;
  cursor: pointer;

  svg {
    flex-shrink: 0;
  }

  &:hover {
    background: ${({ theme }) => theme.colors.primary100};
  }
`;

const countFields = (fields?: RelationConfig): number =>
  Object.values(fields?.relation ?? {}).reduce(
    (count, nested) => count + countFields(nested),
    fields?.column?.length ?? 0
  );

const FieldPicker = ({ uid, models, ignore, value, onChange, onInsert }: FieldPickerProps) => {
  const [path, setPath] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const input = useRef<HTMLInputElement>(null);

  // Only visit the chosen path. Relations can point back to the same content type.
  const current = path.reduce(
    (key, name) => models[key]?.relations.find((relation) => relation.name === name)?.target ?? '',
    uid
  );
  const model = models[current];
  const selection = path.reduce<RelationConfig | undefined>(
    (fields, name) => fields?.relation?.[name],
    value
  );
  const selected = selection?.column ?? [];
  const query = search.trim().toLowerCase();
  const matches = (name: string) => name.toLowerCase().includes(query);
  const available = (model?.fields ?? []).filter(
    (name) => path.length > 0 || !ignore.includes(name)
  );
  const fields = [...new Set([...available, ...selected])].filter(matches);
  const visible = available.filter(matches);
  const allSelected = visible.every((name) => selected.includes(name));
  const relations = new Map(model?.relations.map((relation) => [relation.name, relation]));
  const names = [
    ...new Set([...relations.keys(), ...Object.keys(selection?.relation ?? {})]),
  ].filter(
    (name) => matches(name) || matches(models[relations.get(name)?.target ?? '']?.label ?? '')
  );

  const browse = (next: string[]) => {
    setPath(next);
    setSearch('');
    input.current?.focus();
  };

  const field = (name: string, parent?: string) => {
    const level = parent ? [...path, parent] : path;
    const label = parent ? `${parent}.${name}` : name;
    const fullPath = [...level, name].join('.');
    if (onInsert) {
      return (
        <PickerButton
          type="button"
          key={label}
          onClick={() => onInsert(fullPath)}
          aria-label={`Insert ${fullPath}`}
        >
          <Plus fill="primary600" />
          <Typography>{label}</Typography>
        </PickerButton>
      );
    }
    const checked = parent
      ? selection?.relation?.[parent]?.column?.includes(name)
      : selected.includes(name);
    return (
      <Box
        key={label}
        hasRadius
        paddingLeft={2}
        paddingRight={2}
        background={checked ? 'primary100' : 'neutral0'}
      >
        <Checkbox
          checked={Boolean(checked)}
          aria-label={fullPath}
          onCheckedChange={() => onChange(selectFields(value, level, [name], !checked))}
        >
          {label}
          {!parent && !available.includes(name) && (
            <Typography variant="pi" textColor="danger600">
              {' '}
              (unavailable)
            </Typography>
          )}
        </Checkbox>
      </Box>
    );
  };

  // Include one level of related fields in search without traversing the entire model graph.
  const relatedMatches = query
    ? (model?.relations ?? []).flatMap(({ name, target }) =>
        (models[target]?.fields ?? [])
          .filter((child) => matches(`${name}.${child}`))
          .map((child) => field(child, name))
      )
    : [];

  return (
    <Flex direction="column" alignItems="stretch" gap={3}>
      {path.length > 0 && (
        <Flex gap={2} wrap="wrap" aria-label="Field path" tag="nav">
          <TextButton onClick={() => browse([])}>{models[uid]?.label ?? 'All fields'}</TextButton>
          {path.map((name, index) => (
            <Fragment key={index}>
              <ChevronRight fill="neutral500" width="1.2rem" />
              {index === path.length - 1 ? (
                <Typography fontWeight="semiBold">{name}</Typography>
              ) : (
                <TextButton onClick={() => browse(path.slice(0, index + 1))}>{name}</TextButton>
              )}
            </Fragment>
          ))}
        </Flex>
      )}
      <Searchbar
        ref={input}
        name={onInsert ? 'template-fields' : 'fields'}
        value={search}
        placeholder="Search fields and relations"
        clearLabel="Clear search"
        onClear={() => setSearch('')}
        onChange={(event) => setSearch(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault();
          if (event.key === 'Escape' && search) {
            event.stopPropagation();
            setSearch('');
          }
        }}
      >
        Search fields and relations
      </Searchbar>
      <Flex
        key={path.join('.')}
        direction="column"
        alignItems="stretch"
        gap={3}
        maxHeight="46rem"
        overflow="auto"
        padding={1}
      >
        {fields.length > 0 && (
          <>
            <Flex justifyContent="space-between" gap={2} wrap="wrap">
              <Typography variant="sigma" textColor="neutral600">
                {model?.label ?? 'Unavailable'} fields
              </Typography>
              {onChange && visible.length > 1 && (
                <TextButton
                  onClick={() => onChange(selectFields(value, path, visible, !allSelected))}
                >
                  {allSelected ? 'Deselect all' : 'Select all'}
                  {query ? ' results' : ''}
                </TextButton>
              )}
            </Flex>
            <FieldGrid>{fields.map((name) => field(name))}</FieldGrid>
          </>
        )}
        {relatedMatches.length > 0 && (
          <>
            <Typography variant="sigma" textColor="neutral600">
              Related fields
            </Typography>
            <FieldGrid>{relatedMatches}</FieldGrid>
          </>
        )}
        {names.length > 0 && (
          <>
            <Typography variant="sigma" textColor="neutral600">
              Relations and components
            </Typography>
            <Flex direction="column" alignItems="stretch" gap={1}>
              {names.map((name) => {
                const relation = relations.get(name);
                const count = countFields(selection?.relation?.[name]);
                const label = relation ? models[relation.target]?.label : 'Unavailable';
                const detail = [
                  label?.toLowerCase() !== name.toLowerCase() && label,
                  relation?.isList && 'List',
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <PickerButton
                    key={name}
                    type="button"
                    onClick={() => browse([...path, name])}
                    aria-label={`Browse ${name}`}
                  >
                    <Typography fontWeight="semiBold">{name}</Typography>
                    {detail && (
                      <Typography variant="pi" textColor="neutral600">
                        {detail}
                      </Typography>
                    )}
                    <Box marginLeft="auto">
                      {count > 0 && <Badge active>{count} selected</Badge>}
                    </Box>
                    <ChevronRight fill="neutral500" />
                  </PickerButton>
                );
              })}
            </Flex>
          </>
        )}
        {!fields.length && !names.length && !relatedMatches.length && (
          <Typography textColor="neutral600">
            {query ? 'No matching fields. Try a different name.' : 'No fields available here.'}
          </Typography>
        )}
      </Flex>
    </Flex>
  );
};

export { FieldPicker };
