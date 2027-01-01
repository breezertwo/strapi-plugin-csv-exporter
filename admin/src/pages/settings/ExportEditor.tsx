import { useMemo, useState } from 'react';
import {
  BackButton,
  Blocker,
  ConfirmDialog,
  Form,
  Layouts,
  Page,
  useFetchClient,
  useNotification,
  type FormErrors,
  type FormHelpers,
} from '@strapi/strapi/admin';
import {
  Box,
  Button,
  Dialog,
  Field,
  Flex,
  SingleSelect,
  SingleSelectOption,
  TextInput,
  Typography,
} from '@strapi/design-system';
import { Check } from '@strapi/icons';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { Problems } from '../../components/Problems';
import { useErrorMessage } from '../../utils/useErrorMessage';
import { ColumnEditor } from './ColumnEditor';
import { emptyDraft, toDraft, toPayload, validateDraft, type Draft } from './draft';
import type { SettingsProps } from './SettingsPage';

const ExportEditor = ({ settings, models, onChange: onSaved }: SettingsProps) => {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const { post, put } = useFetchClient();
  const { toggleNotification } = useNotification();
  const getErrorMessage = useErrorMessage();
  const [pendingType, setPendingType] = useState('');

  const find = (wanted: string | null | undefined) =>
    settings.exports.find((entry) => entry.id === wanted);
  const entry = find(id);
  const original = !id ? find(searchParams.get('from')) : undefined;

  const initialValues = useMemo(
    () =>
      entry
        ? toDraft(entry)
        : original
          ? { ...toDraft(original), label: `${original.label} (copy)` }
          : emptyDraft(),
    [entry, original]
  );

  if (id && !entry) {
    return <Page.Error />;
  }

  const requiresLabel = !entry || entry.source === 'admin';
  const context = { ignore: settings.ignore, customColumns: entry?.customColumns ?? [] };
  const leftOut = [
    original?.filter && 'filter',
    original?.customColumns.length && 'custom columns',
  ].filter(Boolean);

  const handleSubmit = async (draft: Draft, { setErrors }: FormHelpers<Draft>) => {
    const errors = validateDraft(draft, context, requiresLabel);
    setErrors(errors as FormErrors<Draft>);

    if (Object.keys(errors).length > 0) return;

    try {
      const payload = toPayload(draft, context, models);

      if (entry) {
        await put(`/csv-exporter/settings/exports/${encodeURIComponent(entry.id)}`, payload);
      } else {
        await post('/csv-exporter/settings/exports', { ...payload, uid: draft.uid });
      }

      await onSaved();
      toggleNotification({ type: 'success', message: 'Export saved' });
      navigate('/settings/csv-exporter', { replace: true });
    } catch (error) {
      toggleNotification({
        type: 'danger',
        message: getErrorMessage(error),
        timeout: 10000,
      });
    }
  };

  const title = entry?.label ?? (original ? 'Duplicate export' : 'New export');

  return (
    <Page.Main>
      <Page.Title>{title}</Page.Title>
      <Form<Draft>
        method={entry ? 'PUT' : 'POST'}
        initialValues={initialValues}
        onSubmit={handleSubmit}
      >
        {({ values: draft, errors: formErrors, onChange, modified, isSubmitting }) => {
          const wasRejected = Object.keys(formErrors).length > 0;
          const errors = wasRejected ? validateDraft(draft, context, requiresLabel) : {};
          const type = models.contentTypes.find(({ uid }) => uid === draft.uid);
          const changeType = (uid: string) => {
            const next = models.contentTypes.find((model) => model.uid === uid);
            if (!draft.label || draft.label === type?.label) onChange('label', next?.label ?? '');
            onChange('uid', uid);
            onChange('fields', { column: [] });
            onChange('templates', []);
            onChange('order', []);
            onChange('expand', '');
            onChange('status', '');
            setPendingType('');
          };

          return (
            <>
              <Blocker />
              <Layouts.Header
                title={title}
                navigationAction={
                  <Box display={{ initial: 'none', medium: 'block' }}>
                    <BackButton fallback="/settings/csv-exporter" />
                  </Box>
                }
                primaryAction={
                  <Button
                    type="submit"
                    size="S"
                    startIcon={<Check />}
                    loading={isSubmitting}
                    disabled={!modified && Boolean(entry)}
                  >
                    {entry ? 'Save changes' : 'Create export'}
                  </Button>
                }
              />
              <Layouts.Content>
                <Flex direction="column" alignItems="stretch" gap={5}>
                  <Flex
                    direction="column"
                    alignItems="stretch"
                    gap={4}
                    background="neutral0"
                    padding={{ initial: 4, large: 6 }}
                    shadow="filterShadow"
                    hasRadius
                  >
                    <Problems messages={entry?.problems ?? []} />
                    <Flex alignItems="flex-start" gap={4} wrap="wrap">
                      <Box flex="1 1 21rem" minWidth={0}>
                        <Field.Root error={errors.uid} required>
                          <Field.Label>Content type</Field.Label>
                          <SingleSelect
                            value={draft.uid}
                            disabled={Boolean(entry)}
                            placeholder="Select a content type"
                            onChange={(uid) => {
                              if (uid === draft.uid) return;
                              if (
                                draft.fields.column.length ||
                                draft.fields.relation ||
                                draft.templates.length
                              ) {
                                setPendingType(String(uid));
                              } else {
                                changeType(String(uid));
                              }
                            }}
                          >
                            {models.contentTypes.map(({ uid, label }) => (
                              <SingleSelectOption key={uid} value={uid}>
                                {label}
                              </SingleSelectOption>
                            ))}
                          </SingleSelect>
                          <Field.Error />
                        </Field.Root>
                      </Box>
                      <Box flex="1 1 21rem" minWidth={0}>
                        <Field.Root error={errors.label} required={requiresLabel}>
                          <Field.Label>Export name</Field.Label>
                          <TextInput
                            value={draft.label}
                            placeholder={entry?.label ?? 'Name shown in CSV Exporter'}
                            onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                              onChange('label', event.target.value)
                            }
                          />
                          <Field.Error />
                        </Field.Root>
                      </Box>
                      {type?.draftAndPublish && (
                        <Box flex="1 1 18rem" minWidth={0}>
                          <Field.Root>
                            <Field.Label>Content version</Field.Label>
                            <SingleSelect
                              value={draft.status || 'draft'}
                              onChange={(status) => onChange('status', status)}
                            >
                              <SingleSelectOption value="draft">Draft</SingleSelectOption>
                              <SingleSelectOption value="published">Published</SingleSelectOption>
                            </SingleSelect>
                          </Field.Root>
                        </Box>
                      )}
                    </Flex>
                    {!draft.uid && (
                      <Typography textColor="neutral600">
                        {models.contentTypes.length
                          ? 'Choose a content type to see its fields and start building your CSV.'
                          : 'Create a collection type in Strapi before setting up an export.'}
                      </Typography>
                    )}
                    {leftOut.length > 0 && (
                      <Typography textColor="warning700">
                        This copy leaves out the {leftOut.join(' and ')} from the config file.
                      </Typography>
                    )}
                    {entry && entry.source !== 'admin' && (
                      <Typography textColor="neutral600">
                        Saving overrides the config file for this export. You can reset it from the
                        exports list.
                      </Typography>
                    )}
                    {entry?.filter && (
                      <Box tag="details">
                        <Typography tag="summary" cursor="pointer" textColor="primary600">
                          View filter from config file
                        </Typography>
                        <Box
                          tag="pre"
                          padding={3}
                          background="neutral100"
                          marginTop={2}
                          overflow="auto"
                        >
                          {JSON.stringify(entry.filter, null, 2)}
                        </Box>
                      </Box>
                    )}
                  </Flex>
                  {draft.uid && (
                    <ColumnEditor
                      key={draft.uid}
                      draft={draft}
                      context={context}
                      models={models}
                      errors={errors}
                      onChange={onChange}
                    />
                  )}
                </Flex>
              </Layouts.Content>
              <Dialog.Root
                open={Boolean(pendingType)}
                onOpenChange={(open) => !open && setPendingType('')}
              >
                <ConfirmDialog
                  title="Change content type?"
                  onConfirm={() => changeType(pendingType)}
                >
                  Changing the content type clears the selected fields, template columns and row
                  layout.
                </ConfirmDialog>
              </Dialog.Root>
            </>
          );
        }}
      </Form>
    </Page.Main>
  );
};

export { ExportEditor };
