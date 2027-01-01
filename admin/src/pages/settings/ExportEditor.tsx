import { useMemo } from 'react';
import {
  BackButton,
  Blocker,
  Form,
  Layouts,
  Page,
  useFetchClient,
  useNotification,
  type FormErrors,
  type FormHelpers,
} from '@strapi/strapi/admin';
import {
  Button,
  Field,
  Flex,
  Grid,
  SingleSelect,
  SingleSelectOption,
  TextInput,
  Typography,
} from '@strapi/design-system';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { ColumnSorter } from '../../components/ColumnSorter';
import { Problems } from '../../components/Problems';
import { Section } from '../../components/Section';
import { useErrorMessage } from '../../utils/useErrorMessage';
import {
  draftColumns,
  emptyDraft,
  expandableRelations,
  orderForFields,
  templatePaths,
  toDraft,
  toPayload,
  validateDraft,
  type Draft,
} from './draft';
import type { SettingsProps } from './ExportList';
import { FieldPicker } from './FieldPicker';
import { TemplateColumns } from './TemplateColumns';

const ONE_ROW_PER_ENTRY = 'entry';

const ExportEditor = ({ settings, models, onChange: onSaved }: SettingsProps) => {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const { post, put } = useFetchClient();
  const { toggleNotification } = useNotification();
  const getErrorMessage = useErrorMessage();

  const find = (wanted: string | null | undefined) =>
    settings.exports.find((entry) => entry.id === wanted);
  const entry = find(id);
  const original = find(searchParams.get('from'));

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
  const customColumns = entry?.customColumns ?? [];
  const context = { ignore: settings.ignore, customColumns };
  const fromCode = entry && (entry.filter || customColumns.length > 0) ? entry : undefined;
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
      navigate('/settings/csv-exporter');
    } catch (error) {
      toggleNotification({
        type: 'danger',
        message: getErrorMessage(error),
        timeout: 10000,
      });
    }
  };

  return (
    <Page.Main>
      <Page.Title>CSV Exporter</Page.Title>
      <Form<Draft>
        method={entry ? 'PUT' : 'POST'}
        initialValues={initialValues}
        onSubmit={handleSubmit}
      >
        {({ values: draft, errors: formErrors, onChange, modified, isSubmitting }) => {
          const wasRejected = Object.keys(formErrors).length > 0;
          const errors = wasRejected ? validateDraft(draft, context, requiresLabel) : {};
          const type = models.contentTypes.find(({ uid }) => uid === draft.uid);
          const columns = draftColumns(draft, context);
          const expandable = expandableRelations(draft, models);

          return (
            <>
              <Blocker />
              <Layouts.Header
                title={entry ? entry.label : 'New export'}
                subtitle={entry ? type?.label : undefined}
                navigationAction={<BackButton fallback="/settings/csv-exporter" />}
                primaryAction={
                  <Button
                    type="submit"
                    loading={isSubmitting}
                    disabled={!modified && Boolean(entry)}
                  >
                    Save
                  </Button>
                }
              />
              <Layouts.Content>
                <Flex direction="column" alignItems="stretch" gap={6}>
                  <Problems messages={entry?.problems ?? []} />
                  <Section
                    title="General"
                    description={
                      leftOut.length > 0
                        ? `The ${leftOut.join(' and ')} of "${original?.label}" can only be set in config/csv-exporter.ts and will not be copied.`
                        : undefined
                    }
                  >
                    <Grid.Root gap={4}>
                      <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
                        <Field.Root error={errors.label} required={requiresLabel}>
                          <Field.Label>Name</Field.Label>
                          <TextInput
                            value={draft.label}
                            placeholder={requiresLabel ? undefined : entry?.label}
                            onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                              onChange('label', event.target.value)
                            }
                          />
                          <Field.Error />
                        </Field.Root>
                      </Grid.Item>
                      <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
                        <Field.Root error={errors.uid} required>
                          <Field.Label>Content type</Field.Label>
                          <SingleSelect
                            value={draft.uid}
                            disabled={Boolean(entry)}
                            placeholder="Select a content type"
                            onChange={(uid) => {
                              onChange('uid', uid);
                              onChange('fields', { column: [] });
                              onChange('templates', []);
                              onChange('order', []);
                              onChange('expand', '');
                              onChange('status', '');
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
                      </Grid.Item>
                      {type?.draftAndPublish && (
                        <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
                          <Field.Root>
                            <Field.Label>Version</Field.Label>
                            <SingleSelect
                              value={draft.status || 'draft'}
                              onChange={(status) => onChange('status', status)}
                            >
                              <SingleSelectOption value="draft">Draft</SingleSelectOption>
                              <SingleSelectOption value="published">Published</SingleSelectOption>
                            </SingleSelect>
                          </Field.Root>
                        </Grid.Item>
                      )}
                    </Grid.Root>
                  </Section>

                  {draft.uid && (
                    <>
                      <Section title="Fields">
                        <Problems messages={errors.fields ? [errors.fields] : []} />
                        <FieldPicker
                          uid={draft.uid}
                          models={models.models}
                          ignore={settings.ignore}
                          value={draft.fields}
                          onChange={(fields) => {
                            onChange('order', orderForFields(draft, fields, context));
                            onChange('fields', fields);
                          }}
                        />
                      </Section>

                      <Section
                        title="Template columns"
                        description={
                          'Combine text and fields in one column. Add ?? "text" to a field to show that text when it is empty.'
                        }
                      >
                        <TemplateColumns
                          value={draft.templates}
                          paths={templatePaths(draft.uid, models, settings.ignore)}
                          errors={errors.templates}
                          onChange={(templates) => onChange('templates', templates)}
                          onRename={(from, to) =>
                            onChange(
                              'order',
                              draft.order.map((name) => (name === from ? to : name))
                            )
                          }
                        />
                      </Section>

                      {fromCode && (
                        <Section
                          title="Set in the config file"
                          description="Change these in config/csv-exporter.ts"
                        >
                          {fromCode.customColumns.length > 0 && (
                            <Typography>
                              Custom columns: {fromCode.customColumns.join(', ')}
                            </Typography>
                          )}
                          {fromCode.filter && (
                            <Typography>Filter: {JSON.stringify(fromCode.filter)}</Typography>
                          )}
                        </Section>
                      )}

                      <Section title="Rows and columns">
                        <Field.Root
                          hint={
                            customColumns.length > 0
                              ? 'Cannot be changed because the custom columns depend on it'
                              : undefined
                          }
                        >
                          <Field.Label>One row per</Field.Label>
                          <SingleSelect
                            value={
                              expandable.includes(draft.expand) ? draft.expand : ONE_ROW_PER_ENTRY
                            }
                            disabled={customColumns.length > 0 || expandable.length === 0}
                            onChange={(value) =>
                              onChange('expand', value === ONE_ROW_PER_ENTRY ? '' : value)
                            }
                          >
                            <SingleSelectOption value={ONE_ROW_PER_ENTRY}>
                              {type?.label ?? 'Entry'}
                            </SingleSelectOption>
                            {expandable.map((name) => (
                              <SingleSelectOption key={name} value={name}>
                                {`Item in ${name}`}
                              </SingleSelectOption>
                            ))}
                          </SingleSelect>
                          <Field.Hint />
                        </Field.Root>
                        {columns.length > 0 && (
                          <ColumnSorter
                            columns={columns}
                            onColumnsReorder={(order) => onChange('order', order)}
                          />
                        )}
                      </Section>
                    </>
                  )}
                </Flex>
              </Layouts.Content>
            </>
          );
        }}
      </Form>
    </Page.Main>
  );
};

export { ExportEditor };
