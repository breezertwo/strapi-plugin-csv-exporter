import {
  Table,
  Thead,
  Tbody,
  Tr,
  Td,
  Th,
  Typography,
  Flex,
  SingleSelect,
  SingleSelectOption,
  Pagination,
  PageLink,
  NextLink,
  PreviousLink,
} from '@strapi/design-system';
import { styled } from 'styled-components';

import { columnHeader } from '../../../shared/columns';

const TableWrapper = styled.div`
  min-width: 0;
  & tbody td:first-of-type {
    padding-block: ${({ theme }) => theme.spaces[4]};
  }
`;

export interface PaginationProps {
  currentPage: number;
  perPage: number;
  onPageChange: (page: number) => void;
  onPerPageChange: (perPage: number) => void;
}

interface StrapiTableProps extends PaginationProps {
  columns: string[];
  data: Array<Record<string, unknown>>;
  totalEntries: number;
  expanded: boolean;
}

const StrapiTable = ({
  columns,
  data,
  totalEntries,
  expanded,
  currentPage,
  perPage,
  onPageChange,
  onPerPageChange,
}: StrapiTableProps) => {
  const totalPages = Math.ceil(totalEntries / perPage);
  const perPageLabel = expanded ? 'Source entries per page' : 'Entries per page';
  const first = totalPages <= 7 ? 1 : Math.max(2, currentPage - 1);
  const last = totalPages <= 7 ? totalPages : Math.min(totalPages - 1, currentPage + 1);
  const pageLink = (number: number) => (
    <PageLink
      key={number}
      tag="button"
      type="button"
      number={number}
      onClick={() => onPageChange(number)}
    >
      Page {number}
    </PageLink>
  );

  return (
    <Flex direction="column" alignItems="stretch" gap={4}>
      <TableWrapper>
        <Table colCount={columns.length} rowCount={data.length + 1}>
          <Thead>
            <Tr>
              {columns.map((column) => (
                <Th key={column}>
                  <Typography variant="pi" fontWeight="bold" textColor="neutral600">
                    {columnHeader(column)}
                  </Typography>
                </Th>
              ))}
            </Tr>
          </Thead>
          <Tbody>
            {data.map((row, rowIndex) => (
              <Tr key={rowIndex}>
                {columns.map((column) => (
                  <Td key={column}>
                    <Typography textColor="neutral800">
                      {String(row[column] ?? '') || '–'}
                    </Typography>
                  </Td>
                ))}
              </Tr>
            ))}
          </Tbody>
        </Table>
      </TableWrapper>

      {totalEntries === 0 ? (
        <Typography textColor="neutral600">
          No entries match this export. The CSV will contain only the column headers.
        </Typography>
      ) : (
        <Flex justifyContent="space-between" alignItems="center" gap={3} wrap="wrap">
          <Flex gap={2} alignItems="center">
            <Typography variant="omega">{perPageLabel}</Typography>
            <SingleSelect
              aria-label={perPageLabel}
              size="S"
              value={perPage}
              onChange={(value) => onPerPageChange(Number(value))}
            >
              {[1, 10, 20, 50, 100, 250].map((option) => (
                <SingleSelectOption key={option} value={option}>
                  {option}
                </SingleSelectOption>
              ))}
            </SingleSelect>
          </Flex>
          {totalPages > 1 && (
            <Pagination activePage={currentPage} pageCount={totalPages}>
              <PreviousLink
                tag="button"
                type="button"
                disabled={currentPage === 1}
                onClick={() => currentPage > 1 && onPageChange(currentPage - 1)}
              >
                Previous
              </PreviousLink>
              {first > 1 && pageLink(1)}
              {first > 2 && (
                <Typography variant="pi" textColor="neutral600">
                  …
                </Typography>
              )}
              {Array.from({ length: last - first + 1 }, (_, index) => pageLink(first + index))}
              {last < totalPages - 1 && (
                <Typography variant="pi" textColor="neutral600">
                  …
                </Typography>
              )}
              {last < totalPages && pageLink(totalPages)}
              <NextLink
                tag="button"
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => currentPage < totalPages && onPageChange(currentPage + 1)}
              >
                Next
              </NextLink>
            </Pagination>
          )}
        </Flex>
      )}
    </Flex>
  );
};

export { StrapiTable };
