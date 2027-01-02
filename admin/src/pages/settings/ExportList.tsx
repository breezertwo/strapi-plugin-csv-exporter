import { useState } from 'react';
import {
  ConfirmDialog,
  Layouts,
  Page,
  useFetchClient,
  useNotification,
  useRBAC,
} from '@strapi/strapi/admin';
import {
  Badge,
  Box,
  Button,
  Dialog,
  EmptyStateLayout,
  Flex,
  IconButton,
  Link,
  LinkButton,
  MenuItem,
  Searchbar,
  SimpleMenu,
  Status,
  Table,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
  Typography,
} from '@strapi/design-system';
import {
  ArrowsCounterClockwise,
  Cog,
  Duplicate,
  Eye,
  More,
  Pencil,
  Plus,
  Trash,
} from '@strapi/icons';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { styled } from 'styled-components';

import type { ExportDescription } from '../../../../shared/settings';
import { Problems } from '../../components/Problems';
import { USAGE_PERMISSIONS } from '../../permissions';
import { useErrorMessage } from '../../utils/useErrorMessage';
import { draftColumns, toDraft } from './draft';
import type { SettingsProps } from './SettingsPage';

const SOURCES = {
  code: { label: 'Config file', backgroundColor: 'neutral150', textColor: 'neutral600' },
  edited: { label: 'Edited config', backgroundColor: 'warning100', textColor: 'warning700' },
  admin: { label: 'Admin panel', backgroundColor: 'primary100', textColor: 'primary600' },
};

const ExportTable = styled.div`
  container-type: inline-size;

  @container (max-width: 62rem) {
    table,
    tbody {
      display: block;
    }

    thead {
      position: absolute;
      clip-path: inset(100%);
    }

    tbody tr {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: ${({ theme }) => theme.spaces[2]};
      padding-block: ${({ theme }) => theme.spaces[3]};
      white-space: normal;
    }

    tbody tr td {
      padding: 0;
    }

    td:first-child {
      grid-column: 1 / -1;
    }

    td:last-child {
      grid-column: 1 / -1;
    }
  }
`;

const ColumnUnit = styled.span`
  display: none;
  @container (max-width: 62rem) {
    display: inline;
  }
`;

const ExportList = ({ settings, models, onChange }: SettingsProps) => {
  const navigate = useNavigate();
  const { del } = useFetchClient();
  const { allowedActions } = useRBAC(USAGE_PERMISSIONS);
  const { toggleNotification } = useNotification();
  const getErrorMessage = useErrorMessage();
  const [removed, setRemoved] = useState<ExportDescription | null>(null);
  const [search, setSearch] = useState('');

  const query = search.trim().toLowerCase();
  const exports = settings.exports
    .filter(({ label, uid }) =>
      [label, models.models[uid]?.label ?? uid].some((text) => text.toLowerCase().includes(query))
    )
    .sort((a, b) => a.label.localeCompare(b.label));
  const isReset = removed?.source === 'edited';

  const handleRemove = async () => {
    if (!removed) return;

    try {
      await del(`/csv-exporter/settings/exports/${encodeURIComponent(removed.id)}`);
      await onChange();
      toggleNotification({
        type: 'success',
        message: `"${removed.label}" was ${isReset ? 'reset' : 'deleted'}`,
      });
    } catch (error) {
      toggleNotification({ type: 'danger', message: getErrorMessage(error) });
    } finally {
      setRemoved(null);
    }
  };

  const createAction = (
    <LinkButton tag={RouterLink} to="new" startIcon={<Plus />} size="S">
      Create export
    </LinkButton>
  );

  return (
    <Page.Main>
      <Page.Title>CSV Exporter</Page.Title>
      <Layouts.Header
        title="CSV Exporter"
        subtitle="Manage the CSV exports available to your team."
        primaryAction={
          <>
            <LinkButton
              tag={RouterLink}
              to="formats"
              startIcon={<Cog />}
              size="S"
              variant="tertiary"
            >
              File settings
            </LinkButton>
            {settings.exports.length > 0 && createAction}
          </>
        }
      />
      <Layouts.Content>
        {settings.exports.length === 0 ? (
          <EmptyStateLayout
            content="Create your first export to choose a content type and its CSV columns."
            action={createAction}
          />
        ) : (
          <Flex direction="column" alignItems="stretch" gap={4}>
            <Flex justifyContent="space-between" wrap="wrap" gap={3}>
              <Flex gap={2}>
                <Typography tag="h2" variant="delta">
                  Exports
                </Typography>
                <Badge>{exports.length}</Badge>
              </Flex>
              <Box width="32rem" maxWidth="100%">
                <Searchbar
                  name="exports"
                  value={search}
                  placeholder="Search by name or content type"
                  clearLabel="Clear search"
                  onClear={() => setSearch('')}
                  onChange={(event) => setSearch(event.target.value)}
                >
                  Search exports
                </Searchbar>
              </Box>
            </Flex>
            {exports.length === 0 ? (
              <EmptyStateLayout
                content="No exports match your search."
                action={
                  <Button variant="secondary" onClick={() => setSearch('')}>
                    Clear search
                  </Button>
                }
              />
            ) : (
              <ExportTable>
                <Table colCount={4} rowCount={exports.length + 1}>
                  <Thead>
                    <Tr>
                      {['Export name', 'Columns', 'Source', 'Actions'].map((title) => (
                        <Th key={title}>
                          <Flex
                            width="100%"
                            justifyContent={title === 'Actions' ? 'flex-end' : 'flex-start'}
                          >
                            <Typography variant="sigma" textColor="neutral600">
                              {title}
                            </Typography>
                          </Flex>
                        </Th>
                      ))}
                    </Tr>
                  </Thead>
                  <Tbody>
                    {exports.map((entry) => {
                      const { label: source, ...badge } = SOURCES[entry.source];
                      const type = models.contentTypes.find(({ uid }) => uid === entry.uid);
                      const published = entry.config.status === 'published';
                      const id = encodeURIComponent(entry.id);
                      const editPath = `exports/${id}`;
                      const columns = draftColumns(toDraft(entry), {
                        ignore: settings.ignore,
                        customColumns: entry.customColumns,
                      });

                      return (
                        <Tr key={entry.id}>
                          <Td>
                            <Flex
                              direction="column"
                              alignItems="flex-start"
                              gap={1}
                              maxWidth="40rem"
                              paddingTop={3}
                              paddingBottom={3}
                              style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}
                            >
                              {type ? (
                                <Link tag={RouterLink} to={editPath}>
                                  {entry.label}
                                </Link>
                              ) : (
                                <Typography fontWeight="semiBold">{entry.label}</Typography>
                              )}
                              <Flex gap={2} wrap="wrap">
                                <Typography variant="pi" textColor="neutral600">
                                  {type?.label ?? entry.uid}
                                </Typography>
                                {type?.draftAndPublish && (
                                  <Status size="XS" variant={published ? 'success' : 'secondary'}>
                                    <Typography tag="span" variant="pi" fontWeight="bold">
                                      {published ? 'Published' : 'Draft'}
                                    </Typography>
                                  </Status>
                                )}
                              </Flex>
                              <Problems messages={entry.problems} />
                            </Flex>
                          </Td>
                          <Td>
                            <Typography>
                              {columns.length}
                              <ColumnUnit>
                                {columns.length === 1 ? ' column' : ' columns'}
                              </ColumnUnit>
                            </Typography>
                          </Td>
                          <Td>
                            <Badge {...badge}>{source}</Badge>
                          </Td>
                          <Td>
                            <Flex justifyContent="flex-end" gap={2}>
                              {type && allowedActions.canUsage && (
                                <LinkButton
                                  tag={RouterLink}
                                  to={`/plugins/csv-exporter?export=${id}`}
                                  size="S"
                                  startIcon={<Eye />}
                                  variant="ghost"
                                  aria-label={`Preview ${entry.label}`}
                                >
                                  Preview
                                </LinkButton>
                              )}
                              {type && (
                                <LinkButton
                                  tag={RouterLink}
                                  to={editPath}
                                  size="S"
                                  startIcon={<Pencil />}
                                  variant="tertiary"
                                  aria-label={`Edit ${entry.label}`}
                                >
                                  Edit
                                </LinkButton>
                              )}
                              {(type || entry.source !== 'code') && (
                                <SimpleMenu
                                  tag={IconButton}
                                  icon={<More />}
                                  label={`More actions for ${entry.label}`}
                                  variant="ghost"
                                  popoverPlacement="bottom-end"
                                >
                                  {type && (
                                    <MenuItem
                                      startIcon={<Duplicate />}
                                      onSelect={() => navigate(`new?from=${id}`)}
                                    >
                                      Duplicate
                                    </MenuItem>
                                  )}
                                  {entry.source === 'edited' && (
                                    <MenuItem
                                      startIcon={<ArrowsCounterClockwise />}
                                      onSelect={() => setRemoved(entry)}
                                    >
                                      Reset to config file
                                    </MenuItem>
                                  )}
                                  {entry.source === 'admin' && (
                                    <MenuItem
                                      startIcon={<Trash />}
                                      variant="danger"
                                      onSelect={() => setRemoved(entry)}
                                    >
                                      Delete
                                    </MenuItem>
                                  )}
                                </SimpleMenu>
                              )}
                            </Flex>
                          </Td>
                        </Tr>
                      );
                    })}
                  </Tbody>
                </Table>
              </ExportTable>
            )}
          </Flex>
        )}
      </Layouts.Content>
      <Dialog.Root open={Boolean(removed)} onOpenChange={(open) => !open && setRemoved(null)}>
        <ConfirmDialog
          title={isReset ? 'Reset to config file?' : 'Delete export?'}
          onConfirm={handleRemove}
        >
          {isReset
            ? `This will discard your changes to "${removed?.label}" and use the export from the config file again.`
            : `Delete "${removed?.label}"? This cannot be undone. Your content will stay unchanged.`}
        </ConfirmDialog>
      </Dialog.Root>
    </Page.Main>
  );
};

export { ExportList };
