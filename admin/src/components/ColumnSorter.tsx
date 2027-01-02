import { useState } from 'react';
import {
  Badge,
  Box,
  Flex,
  IconButton,
  Tooltip,
  Typography,
  VisuallyHidden,
} from '@strapi/design-system';
import { ChevronDown, ChevronUp, Cross, Drag, Lock, Pencil } from '@strapi/icons';
import { styled } from 'styled-components';

import { columnHeader } from '../../../shared/columns';

interface ColumnInfo {
  badge?: string;
  source?: string;
  locked?: boolean;
  onEdit?: () => void;
  error?: string;
}

interface ColumnSorterProps {
  columns: string[];
  maxHeight?: string;
  onColumnsReorder: (newOrder: string[]) => void;
  onColumnDelete: (column: string) => void;
  describe?: (column: string) => ColumnInfo;
}

const Row = styled.li`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spaces[2]};
  padding: ${({ theme }) => theme.spaces[2]};
  border: 1px solid ${({ theme }) => theme.colors.neutral200};
  border-radius: ${({ theme }) => theme.borderRadius};
  cursor: grab;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary500};
  }

  &[data-dragging='true'] {
    opacity: 0.5;
  }

  &[data-target='true'] {
    border-color: ${({ theme }) => theme.colors.primary600};
    background: ${({ theme }) => theme.colors.primary100};
  }
`;

const ColumnDetails = styled.div`
  flex: 1 1 17rem;
  min-width: 0;
  display: grid;
  grid-template-columns: auto 2.8rem minmax(0, 1fr);
  align-items: center;
  column-gap: ${({ theme }) => theme.spaces[2]};
  overflow-wrap: anywhere;
`;

const Position = styled(Typography)`
  display: grid;
  place-items: center;
  height: 2.4rem;
  border-radius: ${({ theme }) => theme.borderRadius};
  background: ${({ theme }) => theme.colors.neutral100};
  font-variant-numeric: tabular-nums;
`;

const Detail = styled(Typography)`
  grid-column: 3;
  margin-top: ${({ theme }) => theme.spaces[1]};
`;

const ColumnSorter = ({
  columns,
  maxHeight,
  onColumnsReorder,
  onColumnDelete,
  describe,
}: ColumnSorterProps) => {
  const [dragged, setDragged] = useState<number>();
  const [target, setTarget] = useState<number>();
  const [announcement, setAnnouncement] = useState('');

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= columns.length) return;
    const updated = [...columns];
    const [column] = updated.splice(from, 1);
    updated.splice(to, 0, column);
    onColumnsReorder(updated);
    setAnnouncement(`${columnHeader(column)} moved to position ${to + 1} of ${columns.length}.`);
  };

  const endDrag = () => {
    setDragged(undefined);
    setTarget(undefined);
  };

  return (
    <>
      <VisuallyHidden aria-live="polite">{announcement}</VisuallyHidden>
      <Flex
        tag="ol"
        aria-label="CSV column order"
        direction="column"
        alignItems="stretch"
        gap={2}
        maxHeight={maxHeight}
        overflow={maxHeight ? 'auto' : undefined}
        padding={1}
      >
        {columns.map((column, index) => {
          const label = columnHeader(column);
          const info = describe?.(column);
          return (
            <Row
              key={column}
              draggable
              data-dragging={dragged === index}
              data-target={dragged !== undefined && dragged !== index && target === index}
              onDragStart={(event) => {
                setDragged(index);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', column);
              }}
              onDragEnd={endDrag}
              onDragOver={(event) => {
                event.preventDefault();
                setTarget(index);
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragged !== undefined) move(dragged, index);
                endDrag();
              }}
            >
              <ColumnDetails>
                <Drag fill="neutral500" aria-hidden />
                <Position variant="pi" fontWeight="semiBold" textColor="neutral600" aria-hidden>
                  {index + 1}
                </Position>
                <Flex gap={2} wrap="wrap">
                  <Typography fontWeight="semiBold">{label}</Typography>
                  {info?.badge && <Badge size="S">{info.badge}</Badge>}
                </Flex>
                {info?.source && (
                  <Detail variant="pi" textColor="neutral600" ellipsis title={info.source}>
                    {info.source}
                  </Detail>
                )}
                {info?.error && (
                  <Detail variant="pi" textColor="danger600">
                    {info.error}
                  </Detail>
                )}
              </ColumnDetails>
              <Flex gap={1} marginLeft="auto">
                {info?.onEdit && (
                  <IconButton
                    label={`Edit template ${label}`}
                    variant="ghost"
                    size="XS"
                    onClick={info.onEdit}
                  >
                    <Pencil />
                  </IconButton>
                )}
                <IconButton
                  label={`Move ${label} up`}
                  variant="ghost"
                  size="XS"
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                >
                  <ChevronUp />
                </IconButton>
                <IconButton
                  label={`Move ${label} down`}
                  variant="ghost"
                  size="XS"
                  disabled={index === columns.length - 1}
                  onClick={() => move(index, index + 1)}
                >
                  <ChevronDown />
                </IconButton>
                {info?.locked ? (
                  <Tooltip label="This column is defined in the config file.">
                    <Box padding={1}>
                      <Lock fill="neutral500" aria-label="Defined in the config file" />
                    </Box>
                  </Tooltip>
                ) : (
                  <IconButton
                    label={`Remove ${label}`}
                    variant="ghost"
                    size="XS"
                    onClick={() => onColumnDelete(column)}
                  >
                    <Cross />
                  </IconButton>
                )}
              </Flex>
            </Row>
          );
        })}
      </Flex>
    </>
  );
};

export { ColumnSorter };
