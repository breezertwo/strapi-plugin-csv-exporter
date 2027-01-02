import { useState } from 'react';
import {
  Badge,
  Box,
  Button,
  EmptyStateLayout,
  Flex,
  Loader,
  TextButton,
  Typography,
} from '@strapi/design-system';
import { Plus, SlidersHorizontal } from '@strapi/icons';

import { columnHeader } from '../../../shared/columns';
import { previewCount, type TableData } from '../utils/preview';
import { ColumnSorter } from './ColumnSorter';
import { Section } from './Section';
import { StrapiTable, type PaginationProps } from './StrapiTable';

interface PreviewProps extends PaginationProps {
  table: TableData;
  loading: boolean;
  visible: string[];
  onOrderChange: (columns?: string[]) => void;
}

const Preview = ({ table, loading, visible, onOrderChange, ...pagination }: PreviewProps) => {
  const [customizing, setCustomizing] = useState(false);
  const hidden = table.columns.filter((name) => !visible.includes(name));
  const modified = table.columns.some((name, index) => name !== visible[index]);

  if (!table.columns.length) {
    return (
      <EmptyStateLayout content="No columns are available for this export. Check the selected fields and your permissions." />
    );
  }

  return (
    <>
      <Flex gap={3} justifyContent="space-between" wrap="wrap">
        <Flex gap={3} wrap="wrap">
          <Typography tag="h2" variant="delta">
            Preview
          </Typography>
          <Flex gap={2} wrap="wrap">
            <Badge>{previewCount(table)}</Badge>
            <Badge>{visible.length === 1 ? '1 column' : `${visible.length} columns`}</Badge>
          </Flex>
        </Flex>
        <Flex gap={3} wrap="wrap">
          {modified && <TextButton onClick={() => onOrderChange()}>Reset columns</TextButton>}
          <Button
            variant={customizing ? 'secondary' : 'tertiary'}
            size="S"
            aria-expanded={customizing}
            startIcon={<SlidersHorizontal />}
            onClick={() => setCustomizing(!customizing)}
          >
            {customizing ? 'Hide column settings' : 'Customize columns'}
          </Button>
        </Flex>
      </Flex>
      <Flex alignItems="flex-start" gap={5} wrap="wrap">
        {customizing && (
          <Box flex="1 1 32rem" minWidth={0}>
            <Section
              title="Columns"
              description="Reorder or remove columns for this download only."
            >
              <ColumnSorter
                columns={visible}
                onColumnsReorder={onOrderChange}
                onColumnDelete={(name) =>
                  onOrderChange(visible.filter((column) => column !== name))
                }
              />
              {hidden.length > 0 && (
                <Flex gap={3} wrap="wrap">
                  {hidden.map((name) => (
                    <TextButton
                      key={name}
                      startIcon={<Plus />}
                      onClick={() => onOrderChange([...visible, name])}
                      aria-label={`Restore ${columnHeader(name)}`}
                    >
                      {columnHeader(name)}
                    </TextButton>
                  ))}
                </Flex>
              )}
            </Section>
          </Box>
        )}
        <Box flex="3 1 52rem" minWidth={0}>
          {loading ? (
            <Flex padding={6} justifyContent="center">
              <Loader>Loading preview</Loader>
            </Flex>
          ) : visible.length === 0 ? (
            <EmptyStateLayout
              content="Restore at least one column to preview or download this export."
              action={
                <Button variant="secondary" onClick={() => onOrderChange()}>
                  Restore all columns
                </Button>
              }
            />
          ) : (
            <StrapiTable
              columns={visible}
              data={table.data}
              totalEntries={table.count}
              expanded={table.expandedFrom !== undefined}
              {...pagination}
            />
          )}
        </Box>
      </Flex>
    </>
  );
};

export { Preview };
