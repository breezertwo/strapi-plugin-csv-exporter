import { useState } from 'react';
import {
  ConfirmDialog,
  Layouts,
  Page,
  useFetchClient,
  useNotification,
} from '@strapi/strapi/admin';
import {
  Badge,
  Button,
  Dialog,
  Flex,
  IconButton,
  Table,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
  Typography,
  VisuallyHidden,
} from '@strapi/design-system';
import { ArrowsCounterClockwise, Duplicate, Pencil, Plus, Trash } from '@strapi/icons';
import { useNavigate } from 'react-router-dom';

import type {
  ExportDescription,
  ModelDescriptions,
  SettingsDescription,
} from '../../../../shared/settings';
import { Problems } from '../../components/Problems';
import { useErrorMessage } from '../../utils/useErrorMessage';
import { FormatSettings } from './FormatSettings';

export interface SettingsProps {
  settings: SettingsDescription;
  models: ModelDescriptions;
  onChange: () => Promise<void>;
}

const SOURCES = {
  code: { label: 'Config file', backgroundColor: 'neutral150', textColor: 'neutral600' },
  edited: {
    label: 'Config file, edited',
    backgroundColor: 'warning100',
    textColor: 'warning700',
  },
  admin: { label: 'Admin panel', backgroundColor: 'primary100', textColor: 'primary600' },
};

const ExportList = ({ settings, models, onChange }: SettingsProps) => {
  const navigate = useNavigate();
  const { del } = useFetchClient();
  const { toggleNotification } = useNotification();
  const getErrorMessage = useErrorMessage();
  const [removed, setRemoved] = useState<ExportDescription | null>(null);

  const exports = [...settings.exports].sort((a, b) => a.label.localeCompare(b.label));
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

  return (
    <Page.Main>
      <Page.Title>CSV Exporter</Page.Title>
      <Layouts.Header
        title="CSV Exporter"
        subtitle="Choose what can be exported, and in which columns"
        primaryAction={
          <Button startIcon={<Plus />} size="S" onClick={() => navigate('new')}>
            Create new export
          </Button>
        }
      />
      <Layouts.Content>
        <Flex direction="column" alignItems="stretch" gap={8}>
          <Table colCount={4} rowCount={exports.length + 1}>
            <Thead>
              <Tr>
                {['Name', 'Content type', 'Defined in'].map((title) => (
                  <Th key={title}>
                    <Typography variant="sigma" textColor="neutral600">
                      {title}
                    </Typography>
                  </Th>
                ))}
                <Th>
                  <VisuallyHidden>Actions</VisuallyHidden>
                </Th>
              </Tr>
            </Thead>
            <Tbody>
              {exports.map((entry) => {
                const { label: source, ...badge } = SOURCES[entry.source];
                const type = models.contentTypes.find(({ uid }) => uid === entry.uid);

                return (
                  <Tr key={entry.id}>
                    <Td>
                      <Flex direction="column" alignItems="flex-start" gap={1} maxWidth="40rem">
                        <Typography fontWeight="semiBold" textColor="neutral800">
                          {entry.label}
                        </Typography>
                        <Problems messages={entry.problems} />
                      </Flex>
                    </Td>
                    <Td>
                      <Typography textColor="neutral800">{type?.label ?? entry.uid}</Typography>
                    </Td>
                    <Td>
                      <Badge {...badge}>{source}</Badge>
                    </Td>
                    <Td>
                      <Flex justifyContent="flex-end" gap={1}>
                        {entry.source !== 'code' && (
                          <IconButton
                            label={
                              entry.source === 'edited'
                                ? `Reset ${entry.label}`
                                : `Delete ${entry.label}`
                            }
                            variant="ghost"
                            onClick={() => setRemoved(entry)}
                          >
                            {entry.source === 'edited' ? <ArrowsCounterClockwise /> : <Trash />}
                          </IconButton>
                        )}
                        {type && (
                          <>
                            <IconButton
                              label={`Duplicate ${entry.label}`}
                              variant="ghost"
                              onClick={() => navigate(`new?from=${encodeURIComponent(entry.id)}`)}
                            >
                              <Duplicate />
                            </IconButton>
                            <IconButton
                              label={`Edit ${entry.label}`}
                              variant="ghost"
                              onClick={() => navigate(`exports/${encodeURIComponent(entry.id)}`)}
                            >
                              <Pencil />
                            </IconButton>
                          </>
                        )}
                      </Flex>
                    </Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
          <FormatSettings settings={settings} onChange={onChange} />
        </Flex>
      </Layouts.Content>
      <Dialog.Root open={Boolean(removed)} onOpenChange={(open) => !open && setRemoved(null)}>
        <ConfirmDialog onConfirm={handleRemove}>
          {isReset
            ? `Reset "${removed?.label}" to what is set in config/csv-exporter.ts?`
            : `Delete "${removed?.label}"? This cannot be undone.`}
        </ConfirmDialog>
      </Dialog.Root>
    </Page.Main>
  );
};

export { ExportList };
